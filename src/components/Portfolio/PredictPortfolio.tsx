import { useLanguage } from '../../contexts/LanguageContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { createWalletClient, custom } from 'viem';
import { polygon } from 'viem/chains';
import { ClobClient, Chain, SignatureTypeV2, type ApiKeyCreds } from '@polymarket/clob-client-v2';
import BridgeModal from '../Predict/BridgeModal';
import './PredictPortfolio.css';

interface PredictPosition {
  asset: string;
  conditionId?: string;
  title?: string;
  icon?: string;
  outcome?: string;
  size: number;
  avgPrice: number;
  curPrice: number;
  currentValue: number;
  cashPnl?: number;
  percentPnl?: number;
}

interface PredictActivity {
  timestamp: number;
  type: string;
  size?: number;
  usdcSize?: number;
  transactionHash?: string;
  price?: number;
  asset?: string;
  side?: string;
  title?: string;
  icon?: string;
  outcome?: string;
}

interface BuilderTrade {
  id: string;
  side?: string;
  size?: string;
  sizeUsdc?: string;
  price?: string;
  outcome?: string;
  status?: string;
  matchTime?: string;
  market?: string;
  title?: string;
}

interface OpenOrder {
  id: string;
  status?: string;
  side?: string;
  outcome?: string;
  price?: string;
  original_size?: string;
  size_matched?: string;
  market?: string;
  expiration?: string;
}

interface PredictPortfolioProps {
  address: string;
  proxyWallet: string | null;
}

// Same cache the Predict page writes after deriving L2 creds. Read-only here:
// the portfolio never derives creds itself (that would prompt a wallet
// signature), so open orders only show once the user has traded on Predict.
const readCachedClobCreds = (address: string): ApiKeyCreds | undefined => {
  try {
    const raw = localStorage.getItem(`polymarket_clob_creds_${address.toLowerCase()}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    const key = parsed?.key ?? parsed?.apiKey;
    if (key && parsed?.secret && parsed?.passphrase) {
      return { key, secret: parsed.secret, passphrase: parsed.passphrase };
    }
  } catch {
    // malformed cache — Predict.tsx owns eviction
  }
  return undefined;
};

const shortAddress = (addr: string) =>
  addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;

const formatUsd = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatCents = (price: number) => `${(price * 100).toFixed(1)}¢`;

const formatShares = (size: number) =>
  size.toLocaleString('en-US', { maximumFractionDigits: 1 });

const formatTimestamp = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

interface PricePoint {
  t: number;
  p: number;
}

interface SeriesPoint {
  time: number;
  value: number;
}

type ChartInterval = '1D' | '1W' | '1M' | '1Y' | 'ALL';

const CHART_INTERVALS: ChartInterval[] = ['1D', '1W', '1M', '1Y', 'ALL'];

const INTERVAL_SECONDS: Record<Exclude<ChartInterval, 'ALL'>, number> = {
  '1D': 86400,
  '1W': 7 * 86400,
  '1M': 30 * 86400,
  '1Y': 365 * 86400,
};

const parsePriceHistory = (json: any): PricePoint[] => {
  if (!Array.isArray(json?.history)) return [];
  return json.history
    .map((row: any) => ({ t: Number(row?.t), p: Number(row?.p) }))
    .filter((row: PricePoint) => Number.isFinite(row.t) && Number.isFinite(row.p))
    .sort((a: PricePoint, b: PricePoint) => a.t - b.t);
};

// Greatest history point at or before t; earliest point if t predates history.
const priceAt = (history: PricePoint[], t: number): number | null => {
  if (history.length === 0) return null;
  if (t < history[0].t) return history[0].p;
  let lo = 0;
  let hi = history.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (history[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return history[lo].p;
};

// Daily points for older history, hourly for the last 7 days, so the 1D/1W
// windows have meaningful resolution without extra network calls.
const buildSampleTimes = (firstTradeSec: number, nowSec: number): number[] => {
  const times: number[] = [];
  const hourlyStart = nowSec - 7 * 86400;
  const firstDay = new Date(firstTradeSec * 1000);
  firstDay.setHours(0, 0, 0, 0);
  for (let t = Math.floor(firstDay.getTime() / 1000); t < Math.min(hourlyStart, nowSec); t += 86400) {
    if (t >= firstTradeSec) times.push(t);
  }
  for (let t = Math.max(hourlyStart, firstTradeSec); t < nowSec; t += 3600) {
    times.push(t);
  }
  times.push(nowSec);
  return times;
};

const buildPortfolioSeries = (
  trades: PredictActivity[],
  histories: Record<string, PricePoint[]>,
  nowSec: number,
): SeriesPoint[] => {
  const sorted = [...trades].sort((a, b) => a.timestamp - b.timestamp);
  if (sorted.length === 0) return [];
  const sampleTimes = buildSampleTimes(sorted[0].timestamp, nowSec);
  const shares = new Map<string, number>();
  const lastTradePrice = new Map<string, number>();
  let tradeIdx = 0;
  const series: SeriesPoint[] = [];
  for (const time of sampleTimes) {
    while (tradeIdx < sorted.length && sorted[tradeIdx].timestamp <= time) {
      const trade = sorted[tradeIdx];
      tradeIdx += 1;
      const asset = trade.asset;
      if (!asset) continue;
      if (trade.type === 'REDEEM') {
        shares.set(asset, 0);
        continue;
      }
      const size = Number(trade.size);
      if (!Number.isFinite(size)) continue;
      const held = shares.get(asset) ?? 0;
      const delta = String(trade.side).toUpperCase() === 'SELL' ? -size : size;
      // Clamp: limit=500 may truncate older buys, leaving orphan sells.
      shares.set(asset, Math.max(0, held + delta));
      const price = Number(trade.price);
      if (Number.isFinite(price)) lastTradePrice.set(asset, price);
    }
    let value = 0;
    for (const [asset, held] of shares) {
      if (held <= 0) continue;
      const price = priceAt(histories[asset] ?? [], time) ?? lastTradePrice.get(asset) ?? 0;
      value += held * price;
    }
    series.push({ time, value });
  }
  return series;
};

const filterSeries = (series: SeriesPoint[], interval: ChartInterval): SeriesPoint[] => {
  if (series.length === 0 || interval === 'ALL') return series;
  const windowStart = Math.floor(Date.now() / 1000) - INTERVAL_SECONDS[interval];
  const inWindow = series.filter((point) => point.time > windowStart);
  // Synthetic boundary point pins the X axis to the full selected window
  // (otherwise short histories make 1D/1W/1M look identical) and provides
  // the P&L baseline. Carry the last value from before the window; 0 if the
  // account has no earlier history.
  let boundaryValue = 0;
  for (const point of series) {
    if (point.time > windowStart) break;
    boundaryValue = point.value;
  }
  return [{ time: windowStart, value: boundaryValue }, ...inWindow];
};

const formatChartTick = (unixSec: number, interval: ChartInterval): string => {
  const date = new Date(unixSec * 1000);
  if (interval === '1D' || interval === '1W') {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
    });
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const ChartTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const point: SeriesPoint = payload[0].payload;
  return (
    <div className="predict-portfolio-chart-tooltip">
      <span className="predict-portfolio-chart-tooltip-value">{formatUsd(point.value)}</span>
      <span className="predict-portfolio-chart-tooltip-date">{formatTimestamp(point.time)}</span>
    </div>
  );
};

const PredictPortfolio: React.FC<PredictPortfolioProps> = ({ address, proxyWallet }) => {
  const { t } = useLanguage();

  const [positionsValue, setPositionsValue] = useState<number | null>(null);
  const [positions, setPositions] = useState<PredictPosition[]>([]);
  const [activity, setActivity] = useState<PredictActivity[]>([]);
  const [builderTrades, setBuilderTrades] = useState<BuilderTrade[]>([]);
  const [openOrders, setOpenOrders] = useState<OpenOrder[]>([]);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [marketTitles, setMarketTitles] = useState<Record<string, string>>({});
  const [marketIcons, setMarketIcons] = useState<Record<string, string>>({});
  const requestedTitleIdsRef = useRef<Set<string>>(new Set());
  const clobClientRef = useRef<ClobClient | null>(null);
  const [loading, setLoading] = useState(false);
  const [priceHistories, setPriceHistories] = useState<Record<string, PricePoint[]> | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartInterval, setChartInterval] = useState<ChartInterval>('ALL');
  const [listTab, setListTab] = useState<'positions' | 'activity'>('positions');
  const [bridgeModalTab, setBridgeModalTab] = useState<'deposit' | 'withdraw' | null>(null);

  const fetchOpenOrders = async () => {
    const client = clobClientRef.current;
    if (!client) return;
    try {
      const orders = await client.getOpenOrders();
      setOpenOrders(Array.isArray(orders) ? orders : []);
    } catch (err) {
      console.error('[PredictPortfolio] failed to fetch open orders', err);
    }
  };

  // Same L2-authed path as the Predict page: SDK ClobClient with cached creds,
  // routed through VITE_SERVER_URL (direct CLOB calls are Cloudflare-blocked).
  // L2 headers only read the signer's address — no wallet prompt.
  useEffect(() => {
    clobClientRef.current = null;
    setOpenOrders([]);
    if (!address || !proxyWallet) return;
    const creds = readCachedClobCreds(address);
    const eth = (window as any).ethereum;
    if (!creds || !eth?.request) return;
    const walletClient = createWalletClient({
      account: address as `0x${string}`,
      chain: polygon,
      transport: custom(eth),
    });
    clobClientRef.current = new ClobClient({
      host: import.meta.env.VITE_SERVER_URL,
      chain: Chain.POLYGON,
      signer: walletClient as any,
      signatureType: SignatureTypeV2.POLY_1271,
      funderAddress: proxyWallet,
      creds,
      throwOnError: true,
    });
    void fetchOpenOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, proxyWallet]);

  const handleCancelOrder = async (orderId: string) => {
    const client = clobClientRef.current;
    if (!client) return;
    setCancellingOrderId(orderId);
    setCancelError(null);
    try {
      const resp = await client.cancelOrder({ orderID: orderId });
      const canceled: string[] = Array.isArray(resp?.canceled) ? resp.canceled : [];
      if (canceled.includes(orderId)) {
        await fetchOpenOrders();
      } else {
        const reason = resp?.not_canceled?.[orderId] ?? 'not confirmed by the CLOB';
        setCancelError(`Cancel failed: ${reason}`);
      }
    } catch (err: any) {
      setCancelError(`Cancel failed: ${err?.message ?? String(err)}`);
    } finally {
      setCancellingOrderId(null);
    }
  };

  // Builder attribution is site-wide, not tied to the connected wallet.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SERVER_URL}/builder-trades`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.trades)) setBuilderTrades(data.trades);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch builder trades', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve open-order condition IDs to market questions. Positions already
  // carry conditionId + title, so they seed the map for free; anything still
  // missing is batch-fetched from Gamma once (titles are immutable, so the
  // cache never needs invalidation).
  useEffect(() => {
    const fromPositions: Record<string, string> = {};
    const iconsFromPositions: Record<string, string> = {};
    for (const pos of positions) {
      if (pos.conditionId && pos.title && !requestedTitleIdsRef.current.has(pos.conditionId)) {
        fromPositions[pos.conditionId] = pos.title;
        if (pos.icon) iconsFromPositions[pos.conditionId] = pos.icon;
        requestedTitleIdsRef.current.add(pos.conditionId);
      }
    }
    if (Object.keys(fromPositions).length > 0) {
      setMarketTitles((prev) => ({ ...prev, ...fromPositions }));
    }
    if (Object.keys(iconsFromPositions).length > 0) {
      setMarketIcons((prev) => ({ ...prev, ...iconsFromPositions }));
    }
    const missing = [
      ...new Set(
        openOrders
          .map((order) => order.market)
          .filter((id): id is string => !!id && !requestedTitleIdsRef.current.has(id)),
      ),
    ];
    if (missing.length === 0) return;
    missing.forEach((id) => requestedTitleIdsRef.current.add(id));
    let cancelled = false;
    (async () => {
      try {
        // Gamma batches via REPEATED condition_ids params; the comma-separated
        // form silently returns [].
        const qs = missing.map((id) => `condition_ids=${id}`).join('&');
        const res = await fetch(
          `https://gamma-api.polymarket.com/markets?${qs}&limit=${missing.length}`,
        );
        if (!res.ok) throw new Error(`gamma responded ${res.status}`);
        const markets = await res.json();
        if (cancelled || !Array.isArray(markets)) return;
        const resolved: Record<string, string> = {};
        const resolvedIcons: Record<string, string> = {};
        for (const m of markets) {
          if (m?.conditionId && m?.question) resolved[m.conditionId] = m.question;
          if (m?.conditionId && (m?.icon || m?.image)) {
            resolvedIcons[m.conditionId] = m.icon || m.image;
          }
        }
        if (Object.keys(resolved).length > 0) {
          setMarketTitles((prev) => ({ ...prev, ...resolved }));
        }
        if (Object.keys(resolvedIcons).length > 0) {
          setMarketIcons((prev) => ({ ...prev, ...resolvedIcons }));
        }
      } catch (err) {
        // Allow a retry on the next orders/positions change.
        missing.forEach((id) => requestedTitleIdsRef.current.delete(id));
        console.error('[PredictPortfolio] failed to resolve market titles', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openOrders, positions]);

  useEffect(() => {
    if (!proxyWallet) {
      setPositionsValue(null);
      setPositions([]);
      setActivity([]);
      setPriceHistories(null);
      return;
    }
    let cancelled = false;
    setLoading(true);

    const fetchValue = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/value?user=${proxyWallet}`);
        if (!res.ok) return;
        const rows = await res.json();
        const value = Number(Array.isArray(rows) ? rows[0]?.value : rows?.value);
        if (!cancelled) setPositionsValue(Number.isFinite(value) ? value : null);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch positions value', err);
      }
    };

    const fetchPositions = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/positions?user=${proxyWallet}`);
        if (!res.ok) return;
        const rows = await res.json();
        if (!cancelled && Array.isArray(rows)) {
          setPositions(rows.filter((pos: any) => Number(pos?.size) > 0));
        }
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch positions', err);
      }
    };

    const fetchActivity = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/activity?user=${proxyWallet}&limit=500`);
        if (!res.ok) return;
        const rows = await res.json();
        if (!cancelled && Array.isArray(rows)) setActivity(rows);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch activity', err);
      }
    };

    void Promise.all([fetchValue(), fetchPositions(), fetchActivity()]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [proxyWallet]);

  useEffect(() => {
    const assets = [
      ...new Set(
        activity
          .filter((item) => item.type === 'TRADE' && item.asset)
          .map((item) => item.asset as string),
      ),
    ];
    if (assets.length === 0) {
      setPriceHistories({});
      return;
    }
    let cancelled = false;
    setChartLoading(true);
    (async () => {
      const record: Record<string, PricePoint[]> = {};
      for (let i = 0; i < assets.length && !cancelled; i += 5) {
        const chunk = assets.slice(i, i + 5);
        const results = await Promise.all(
          chunk.map(async (id): Promise<[string, PricePoint[]]> => {
            try {
              const res = await fetch(
                `${import.meta.env.VITE_SERVER_URL}/clob/prices-history?market=${encodeURIComponent(id)}&interval=max`,
              );
              if (!res.ok) return [id, []];
              return [id, parsePriceHistory(await res.json())];
            } catch {
              return [id, []];
            }
          }),
        );
        for (const [id, history] of results) record[id] = history;
      }
      if (!cancelled) {
        setPriceHistories(record);
        setChartLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activity]);

  const fullSeries = useMemo(() => {
    if (!priceHistories) return [];
    const trades = activity.filter(
      (item) => item.type === 'TRADE' || item.type === 'REDEEM',
    );
    if (trades.length === 0) return [];
    const series = buildPortfolioSeries(trades, priceHistories, Math.floor(Date.now() / 1000));
    // Anchor "now" to the live positions value so the chart matches the stat.
    if (series.length > 0 && positionsValue != null) {
      series[series.length - 1] = { ...series[series.length - 1], value: positionsValue };
    }
    return series;
  }, [activity, priceHistories, positionsValue]);

  const visibleSeries = useMemo(
    () => filterSeries(fullSeries, chartInterval),
    [fullSeries, chartInterval],
  );

  const firstValue = visibleSeries[0]?.value ?? 0;
  const lastValue = visibleSeries[visibleSeries.length - 1]?.value ?? 0;
  const pnl = lastValue - firstValue;
  const pnlPct = firstValue > 0 ? (pnl / firstValue) * 100 : 0;
  const pnlPositive = pnl >= 0;

  if (!address) {
    return (
      <div className="predict-portfolio">
        <div className="predict-portfolio-empty">{t('connectYourWalletToViewYourPredictionsPortfolio')}</div>
      </div>
    );
  }

  return (
    <div className="predict-portfolio">
      <div className="predict-portfolio-top">
        <div className="predict-portfolio-card predict-portfolio-profile-card">
          <div className="predict-portfolio-profile-header">
            <span className="predict-portfolio-username">{shortAddress(address)}</span>
            {proxyWallet && (
              <span className="predict-portfolio-proxy">{shortAddress(proxyWallet)}</span>
            )}
          </div>
          <div className="predict-portfolio-stats">
            <div className="predict-portfolio-stat">
              <span className="predict-portfolio-stat-value">
                {positionsValue != null ? formatUsd(positionsValue) : '—'}
              </span>
              <span className="predict-portfolio-stat-label">{t('positionsValue')}</span>
            </div>
            <div className="predict-portfolio-stat">
              <span className="predict-portfolio-stat-value">{positions.length}</span>
              <span className="predict-portfolio-stat-label">{t('predictions')}</span>
            </div>
          </div>
          <div className="predict-portfolio-actions">
            <button
              className="predict-portfolio-deposit-button"
              onClick={() => setBridgeModalTab('deposit')}
            >
              {t('deposit')}
            </button>
            <button
              className="predict-portfolio-withdraw-button"
              onClick={() => setBridgeModalTab('withdraw')}
            >
              {t('withdraw')}
            </button>
          </div>
        </div>
        <div className="predict-portfolio-card predict-portfolio-chart-card">
          <div className="predict-portfolio-chart-header">
            <div className="predict-portfolio-chart-heading">
              <span className="predict-portfolio-chart-title">{t('profitLoss')}</span>
              {visibleSeries.length >= 2 && (
                <span className={`predict-portfolio-chart-pnl ${pnlPositive ? 'positive' : 'negative'}`}>
                  {pnlPositive ? '+' : '-'}{formatUsd(Math.abs(pnl))} ({pnlPct.toFixed(2)}%)
                </span>
              )}
            </div>
            <div className="predict-portfolio-chart-intervals">
              {CHART_INTERVALS.map((interval) => (
                <button
                  key={interval}
                  className={`predict-portfolio-interval-button ${chartInterval === interval ? 'active' : ''}`}
                  onClick={() => setChartInterval(interval)}
                >
                  {interval}
                </button>
              ))}
            </div>
          </div>
          <div className="predict-portfolio-chart-body">
            {chartLoading || (loading && !priceHistories) ? (
              <div className="predict-portfolio-chart-placeholder">{t('loadingChart2')}</div>
            ) : visibleSeries.length < 2 ? (
              <div className="predict-portfolio-chart-placeholder">{t('noTradeHistoryYet')}</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={visibleSeries} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <XAxis
                    dataKey="time"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(t: number) => formatChartTick(t, chartInterval)}
                    stroke="rgba(255, 255, 255, 0.35)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={40}
                  />
                  <YAxis
                    orientation="right"
                    width={44}
                    domain={['auto', 'auto']}
                    tickFormatter={(v: number) => `$${Number(v).toFixed(0)}`}
                    stroke="rgba(255, 255, 255, 0.35)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={<ChartTooltip />}
                    cursor={{ stroke: 'rgba(255, 255, 255, 0.15)', strokeWidth: 1 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke={pnlPositive ? '#b6b8e1' : '#FF6B4A'}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 3, fill: '#b6b8e1' }}
                    animationDuration={400}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {openOrders.length > 0 && (
        <div className="predict-portfolio-positions">
          <div className="predict-portfolio-list-tabs">
            <span className="predict-portfolio-list-tab active">{t('openOrders')}</span>
          </div>
          {cancelError && (
            <div className="predict-portfolio-error">{cancelError}</div>
          )}
          <div className="predict-portfolio-table-header predict-portfolio-order-row">
            <span>{t('market')}</span>
            <span>{t('filled')}</span>
            <span>{t('total')}</span>
            <span>{t('expiration')}</span>
            <span />
          </div>
          {openOrders.map((order) => {
            const matched = Number(order.size_matched || 0);
            const original = Number(order.original_size || 0);
            const price = Number(order.price) || 0;
            const title = order.market ? marketTitles[order.market] : undefined;
            const icon = order.market ? marketIcons[order.market] : undefined;
            const expiration = Number(order.expiration || 0);
            return (
              <div className="predict-portfolio-row predict-portfolio-order-row" key={order.id}>
                <div className="predict-portfolio-market-col">
                  {icon && (
                    <img className="predict-portfolio-market-icon" src={icon} alt="" />
                  )}
                  <div className="predict-portfolio-market-info">
                    <span className="predict-portfolio-market-title">
                      {title ?? '…'}
                    </span>
                    <div className="predict-portfolio-market-meta">
                      <span className="predict-portfolio-shares">
                        {String(order.side).toUpperCase() === 'SELL' ? 'Sell' : 'Buy'}
                      </span>
                      <span className="predict-portfolio-outcome-badge">
                        {order.outcome ? `${order.outcome} ` : ''}{formatCents(price)}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">
                  {formatShares(matched)} / {formatShares(original)}
                </span>
                <span className="predict-portfolio-cell">
                  {formatUsd(original * price)}
                </span>
                <span className="predict-portfolio-cell predict-portfolio-activity-time">
                  {expiration > 0 ? formatTimestamp(expiration) : 'Until cancelled'}
                </span>
                <button
                  className="predict-portfolio-cancel-btn"
                  disabled={cancellingOrderId === order.id}
                  onClick={() => handleCancelOrder(order.id)}
                >
                  {cancellingOrderId === order.id ? 'Cancelling…' : 'Cancel'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="predict-portfolio-positions">
        <div className="predict-portfolio-list-tabs">
          <span
            className={`predict-portfolio-list-tab ${listTab === 'positions' ? 'active' : ''}`}
            onClick={() => setListTab('positions')}
          >
            {t('positions')}
          </span>
          <span
            className={`predict-portfolio-list-tab ${listTab === 'activity' ? 'active' : ''}`}
            onClick={() => setListTab('activity')}
          >
            {t('activity')}
          </span>
        </div>
        {listTab === 'activity' ? (
          loading && activity.length === 0 ? (
            <div className="predict-portfolio-empty">{t('loadingActivity')}</div>
          ) : activity.length === 0 ? (
            <div className="predict-portfolio-empty">{t('noActivityYet')}</div>
          ) : (
            activity.slice(0, 50).map((item, idx) => (
              <div className="predict-portfolio-row predict-portfolio-activity-row" key={`${item.transactionHash ?? idx}-${idx}`}>
                <div className="predict-portfolio-market-col">
                  {item.icon && (
                    <img className="predict-portfolio-market-icon" src={item.icon} alt="" />
                  )}
                  <div className="predict-portfolio-market-info">
                    <span className="predict-portfolio-market-title">{item.title}</span>
                    <div className="predict-portfolio-market-meta">
                      <span className={`predict-portfolio-side-badge ${String(item.side).toUpperCase() === 'SELL' ? 'sell' : 'buy'}`}>
                        {item.type === 'TRADE'
                          ? `${String(item.side).toUpperCase() === 'SELL' ? 'Sold' : 'Bought'} ${item.outcome ?? ''} at ${formatCents(Number(item.price) || 0)}`
                          : item.type}
                      </span>
                      {Number(item.size) > 0 && (
                        <span className="predict-portfolio-shares">
                          {formatShares(Number(item.size))} {t('shares')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">
                  {Number.isFinite(Number(item.usdcSize)) ? formatUsd(Number(item.usdcSize)) : '—'}
                </span>
                <span className="predict-portfolio-cell predict-portfolio-activity-time">
                  {formatTimestamp(item.timestamp)}
                </span>
              </div>
            ))
          )
        ) : (
        <>
        <div className="predict-portfolio-table-header">
          <span>{t('market')}</span>
          <span>{t('avg')}</span>
          <span>{t('current')}</span>
          <span>{t('value')}</span>
        </div>
        {loading && positions.length === 0 ? (
          <div className="predict-portfolio-empty">{t('loadingPositions')}</div>
        ) : positions.length === 0 ? (
          <div className="predict-portfolio-empty">{t('noOpenPositions')}</div>
        ) : (
          positions.map((pos) => {
            const cashPnl = Number(pos.cashPnl);
            const percentPnl = Number(pos.percentPnl);
            const hasPnl = Number.isFinite(cashPnl) && Number.isFinite(percentPnl);
            const pnlNegative = hasPnl && cashPnl < 0;
            return (
              <div className="predict-portfolio-row" key={pos.asset}>
                <div className="predict-portfolio-market-col">
                  {pos.icon && (
                    <img className="predict-portfolio-market-icon" src={pos.icon} alt="" />
                  )}
                  <div className="predict-portfolio-market-info">
                    <span className="predict-portfolio-market-title">{pos.title}</span>
                    <div className="predict-portfolio-market-meta">
                      {pos.outcome && (
                        <span className="predict-portfolio-outcome-badge">
                          {pos.outcome} {formatCents(Number(pos.curPrice) || 0)}
                        </span>
                      )}
                      <span className="predict-portfolio-shares">
                        {formatShares(Number(pos.size))} {t('shares')}
                      </span>
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">{formatCents(Number(pos.avgPrice) || 0)}</span>
                <span className="predict-portfolio-cell">{formatCents(Number(pos.curPrice) || 0)}</span>
                <div className="predict-portfolio-value-col">
                  <span className="predict-portfolio-cell">{formatUsd(Number(pos.currentValue) || 0)}</span>
                  {hasPnl && (
                    <span className={`predict-portfolio-pnl ${pnlNegative ? 'negative' : 'positive'}`}>
                      {pnlNegative ? '-' : '+'}{formatUsd(Math.abs(cashPnl))} ({percentPnl.toFixed(2)}%)
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        </>
        )}
      </div>

      {builderTrades.length > 0 && (
        <div className="predict-portfolio-card predict-portfolio-builder-card">
          <div className="predict-portfolio-builder-header">
            <span className="predict-portfolio-list-tab active">{t('builderTrades')}</span>
            <span className="predict-portfolio-builder-volume">
              {formatUsd(builderTrades.reduce((sum, t) => sum + (Number(t.sizeUsdc) || 0), 0))} {t('attributedVolume')}
            </span>
          </div>
          {[...builderTrades]
            .sort((a, b) => Number(b.matchTime) - Number(a.matchTime))
            .slice(0, 10)
            .map((trade) => (
              <div className="predict-portfolio-row predict-portfolio-activity-row" key={trade.id}>
                <div className="predict-portfolio-market-col">
                  <div className="predict-portfolio-market-info">
                    {trade.title && (
                      <span className="predict-portfolio-market-title">{trade.title}</span>
                    )}
                    <div className="predict-portfolio-market-meta">
                      <span className={`predict-portfolio-side-badge ${String(trade.side).toUpperCase() === 'SELL' ? 'sell' : 'buy'}`}>
                        {String(trade.side).toUpperCase() === 'SELL' ? 'Sold' : 'Bought'} {trade.outcome ?? ''} {t('at')} {formatCents(Number(trade.price) || 0)}
                      </span>
                      {Number(trade.size) > 0 && (
                        <span className="predict-portfolio-shares">
                          {formatShares(Number(trade.size))} {t('shares')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">
                  {Number.isFinite(Number(trade.sizeUsdc)) ? formatUsd(Number(trade.sizeUsdc)) : '—'}
                </span>
                <span className="predict-portfolio-cell predict-portfolio-activity-time">
                  {Number(trade.matchTime) > 0 ? formatTimestamp(Number(trade.matchTime)) : '—'}
                </span>
              </div>
            ))}
        </div>
      )}

      {bridgeModalTab && (
        <BridgeModal
          proxyWallet={proxyWallet}
          initialTab={bridgeModalTab}
          onClose={() => setBridgeModalTab(null)}
        />
      )}
    </div>
  );
};

export default PredictPortfolio;
