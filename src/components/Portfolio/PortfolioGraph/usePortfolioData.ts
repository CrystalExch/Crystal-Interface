import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import PortfolioCache from './portfolioCache';

import { settings } from '../../../settings.ts';
import normalizeTicker from '../../../utils/normalizeTicker';

const PARTIAL_HOLD_MS = 10000;
const PARTIAL_HOLD_RETRY_MS = 2500;
const BUCKET_SECS = 3600;

const visibleWindowFilled = (points: any[], chartDays: number) => {
  const now = Math.floor(Date.now() / 1000);
  const lastClosed = Math.floor(now / BUCKET_SECS) * BUCKET_SECS - BUCKET_SECS;
  const windowStart = Math.ceil((now - chartDays * 86400) / BUCKET_SECS) * BUCKET_SECS;
  const stored = new Set(points.filter((p: any) => !p?.live).map((p: any) => Number(p.t)));
  let oldest = Infinity;
  stored.forEach((t) => { if (t < oldest) oldest = t; });
  if (oldest > windowStart) return false;
  for (let t = lastClosed; t >= windowStart; t -= BUCKET_SECS) {
    if (!stored.has(t)) return false;
  }
  return true;
};

export interface ScaledDataPoint {
  time: string;
  value: number;
}

export interface PortfolioData {
  chartData: ScaledDataPoint[];
  balanceResults: Record<string, any>;
  portChartLoading: boolean;
  firstActivityTs?: number | null;
  chartDays: any;
}

export const usePortfolioData = (
  address: string | undefined,
  tokenList: TokenType[],
  chartDays: number,
  tokenBalances: any,
  setTotalAccountValue: any,
  marketsData: any,
  stateIsLoading: boolean,
  shouldFetchGraph: boolean,
  activeAddress: any,
): PortfolioData => {
  const [firstActivityTs, setFirstActivityTs] = useState<number | null>(null);
  const [state, setState] = useState<PortfolioData>({
    chartData: [],
    balanceResults: {},
    portChartLoading: false,
    chartDays: 1,
  });
  const cache = PortfolioCache.getInstance();
  // the raw hourly server series, kept so a range switch resamples locally with
  // zero latency and zero loading state instead of refetching
  const rawPointsRef = useRef<{ addr: string; points: any[]; at: number; complete: boolean; total?: number } | null>(null);

  const marketDataMap = useMemo(() => {
    const map: Record<string, any> = {};
    marketsData.forEach((market: Market) => {
      if (market) {
        const key = `${market.baseAsset}${market.quoteAsset}`;
        map[key] = market;
      }
    });
    return map;
  }, [marketsData]);

  useEffect(() => {
    if (address && !stateIsLoading) {
      let totalValue = 0;
      const ethTicker = settings.chainConfig[activechain].ethticker;
      const ethMarket = marketDataMap[`${ethTicker}USDC`];
  
      tokenList.forEach((token) => {
        const bal = Number(tokenBalances[token.address]) / 10 ** Number(token.decimals) || 0;
        const normalized = normalizeTicker(token.ticker, activechain);
        let price = 0;
        const usdcMkt = marketDataMap[`${normalized}USDC`];
        if (usdcMkt?.currentPrice) {
          price = parseFloat(usdcMkt.currentPrice);
        } else if (normalized === 'USDC') {
          price = 1;
        } else {
          const tokenEth = marketDataMap[`${normalized}${ethTicker}`];
          if (
            tokenEth?.currentPrice &&
            ethMarket?.currentPrice
          ) {
            price = parseFloat(tokenEth.currentPrice) * parseFloat(ethMarket.currentPrice);
          }
        }
  
        totalValue += bal * price;
      });
      setTotalAccountValue(totalValue);
    }
    else {
      setTotalAccountValue(null);
    }
  }, [tokenList, tokenBalances, marketsData]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();
    const fetchData = async () => {
      if (cancelled) return;
      if (!address) {
        setState((prev) => ({
          ...prev,
          portChartLoading: false,
          chartData: [],
        }));
        return;
      }

      if (marketsData.length === 0) {
        setState(prev => ({ ...prev, portChartLoading: true }));
        return;
      }

      // resample the server series to the range's cadence so each range renders
      // a visibly different shape, labelled in local time. the cadence is half
      // the old one everywhere, which doubles the points a range draws and keeps
      // the real movement between them instead of smoothing it away. a step the
      // server does not have buckets for simply yields fewer points, so this is
      // safe to run ahead of the finer buckets arriving
      const resampleServerPoints = (points: any[]) => {
        const cutoff = Math.floor(Date.now() / 1000) - chartDays * 86400;
        const stepSecs = chartDays === 1 ? 1800 : chartDays === 7 ? 5400 : chartDays === 14 ? 10800 : 21600;
        const inRange = points.filter((p: any) => Number(p.t) >= cutoff);
        const sampled = new Map<number, any>();
        inRange.forEach((p: any) => sampled.set(Math.floor(Number(p.t) / stepSecs), p));
        return Array.from(sampled.values())
          .map((p: any) => {
            const dt = new Date(Number(p.t) * 1000);
            const pad = (n: number) => String(n).padStart(2, '0');
            return {
              time: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}`,
              value: Number(p.v),
            };
          });
      };

      const pinTail = (chart: any[], total: number | undefined) =>
        Number.isFinite(total) && chart.length > 0
          ? [...chart.slice(0, -1), { ...chart[chart.length - 1], value: total as number }]
          : chart;

      // a fresh raw series serves every range instantly with no loading state
      const addrKey = String(address).toLowerCase();
      const raw = rawPointsRef.current;
      if (raw && raw.addr === addrKey && raw.complete && raw.points.length > 0 && Date.now() - raw.at < 600_000) {
        setState({ chartData: pinTail(resampleServerPoints(raw.points), raw.total), balanceResults: {}, portChartLoading: false, chartDays: chartDays });
        return;
      }

      const cacheKey = cache.getCacheKey(activechain, address, chartDays);
      const cachedData = cache.get(cacheKey);
      if (cachedData) {
        setState({
          chartData: cachedData.chartData,
          balanceResults: cachedData.balanceResults,
          portChartLoading: false,
          chartDays: chartDays
        });
        return;
      }
      // only show the loading overlay when there is no chart at all yet; a
      // range switch or refresh keeps the current chart until data lands
      setState((prev) => ({ ...prev, portChartLoading: prev.chartData.length === 0 }));

      // server bucket series first: the backend computes each historical hour
      // once from a single archive read and serves it forever, replacing the
      // per-load archive loop below. a partial fill re-polls until complete
      if (shouldFetchGraph) {
        try {
          const res = await fetch(`${settings.backend}/spot/${addrKey}`);
          if (res.ok) {
            const body = await res.json();
            if (cancelled) return;
            // the backend only carries wallets that have interacted with
            // crystal; anything else renders empty instead of burning a few
            // hundred archive reads on a wallet we do not serve
            if (body?.supported === false) {
              setState({ chartData: [], balanceResults: {}, portChartLoading: false, chartDays: chartDays });
              return;
            }
            const fa = Number(body?.summary?.firstActivityTs ?? 0);
            setFirstActivityTs(fa > 0 ? fa : null);
            const points: any[] = body?.graph?.points ?? [];
            // the newest bucket is sampled up to a resolution ago and priced at that
            // time, while the summary total is computed now off the same components.
            // pin the tail to the live number so the curve ends where the headline
            // account value says it does, on every surface that draws this series
            const serverTotal = Number(body?.summary?.totalAccountValue);
            const hasServerTotal = Number.isFinite(serverTotal);
            const serverChart = pinTail(resampleServerPoints(points), hasServerTotal ? serverTotal : undefined);
            if (hasServerTotal) setTotalAccountValue(serverTotal);
            const graphComplete = !!body?.graph?.complete;
            const firstDrawForWallet = !(raw && raw.addr === addrKey && raw.points.length > 0);
            const visible = typeof document === 'undefined' || !document.hidden;
            const windowFilled = graphComplete || visibleWindowFilled(points, chartDays);
            if (!windowFilled && firstDrawForWallet && visible && Date.now() - startedAt < PARTIAL_HOLD_MS) {
              retryTimer = setTimeout(fetchData, PARTIAL_HOLD_RETRY_MS);
              return;
            }
            if (serverChart.length > 0) {
              rawPointsRef.current = {
                addr: addrKey,
                points,
                at: Date.now(),
                complete: graphComplete,
                total: hasServerTotal ? serverTotal : undefined,
              };
              setState({ chartData: serverChart, balanceResults: {}, portChartLoading: false, chartDays: chartDays });
              if (graphComplete) {
                cache.set(cacheKey, serverChart, {}, chartDays);
              } else if (typeof document === 'undefined' || !document.hidden) {
                retryTimer = setTimeout(fetchData, 5000);
              }
              return;
            }
            if (!graphComplete && (typeof document === 'undefined' || !document.hidden)) {
              retryTimer = setTimeout(fetchData, 5000);
            }
          }
        } catch {
          // fall through to the legacy archive-read loop
        }
      }

      // the server series is the only data path. when it is unreachable the
      // chart stays on what it has, or shows empty, rather than falling back to
      // hundreds of guessed-block archive reads that drew a wrong series anyway
      if (!cancelled) setState((prev) => ({ ...prev, portChartLoading: false }));
    };

    fetchData();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [address, shouldFetchGraph, activeAddress, chartDays, marketsData.length]);

  return { ...state, firstActivityTs };
};
