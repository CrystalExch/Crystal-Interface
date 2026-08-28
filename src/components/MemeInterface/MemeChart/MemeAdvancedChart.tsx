import React, { useEffect, useRef, useState, useMemo } from 'react';

import { LocalStorageSaveLoadAdapter } from './LocalStorageSaveLoadAdapter';
import { memeOverrides } from './memeOverrides';
import { settings } from '../../../settings';

interface MemeAdvancedChartProps {
  data: any;
  token: any;
  selectedInterval: string;
  setSelectedInterval: any;
  setOverlayVisible: (visible: boolean) => void;
  tradehistory: any[];
  isMarksVisible?: boolean;
  realtimeCallbackRef: any;
  monUsdPrice?: number;
  address: any;
  devAddress: any;
  trackedAddresses: string[];
  subWalletAddresses?: string[];
  selectedIntervalRef: any;
  trackedWallets?: any;
}

const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
const toSub = (n: number) =>
  String(n)
    .split('')
    .map((d) => SUB[+d])
    .join('');

function formatMemePrice(price: number): string {
  if (!isFinite(price)) return '';
  if (Math.abs(price) < 1e-18) return '0';

  const neg = price < 0 ? '-' : '';
  const abs = Math.abs(price);

  if (abs >= 1_000_000_000)
    return neg + (abs / 1_000_000_000).toFixed(2).replace(/\.0$/, '') + 'B';
  if (abs >= 100_000_000)
    return neg + (abs / 1_000_000).toFixed(0).replace(/\.0$/, '') + 'M';
  if (abs >= 10_000_000)
    return neg + (abs / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (abs >= 1_000_000)
    return neg + (abs / 1_000_000).toFixed(2).replace(/\.0$/, '') + 'M';
  if (abs >= 100_000)
    return neg + (abs / 1_000).toFixed(0).replace(/\.0$/, '') + 'K';
  if (abs >= 10_000)
    return neg + (abs / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  if (abs >= 1_000)
    return neg + (abs / 1_000).toFixed(2).replace(/\.0$/, '') + 'K';

  if (abs >= 100) return neg + abs.toFixed(0).replace(/\.00$/, '');
  if (abs >= 10) return neg + abs.toFixed(1).replace(/\.00$/, '');
  if (abs >= 1) return neg + abs.toFixed(2).replace(/\.00$/, '');
  if (abs >= 1e-1) return neg + abs.toFixed(3).replace(/\.00$/, '');
  if (abs >= 1e-2) return neg + abs.toFixed(4).replace(/\.00$/, '');
  if (abs >= 1e-3) return neg + abs.toFixed(5).replace(/\.00$/, '');
  if (abs >= 1e-4) return neg + abs.toFixed(6).replace(/\.00$/, '');

  const exp = Math.floor(Math.log10(abs));
  let zeros = -exp - 1;
  if (zeros < 0) zeros = 0;

  const tailDigits = 2;
  const factor = Math.pow(10, tailDigits);
  let scaled = abs * Math.pow(10, zeros + 1);
  let t = Math.round(scaled * factor);

  if (t >= Math.pow(10, 1 + tailDigits)) {
    zeros = Math.max(0, zeros - 1);
    scaled = abs * Math.pow(10, zeros + 1);
    t = Math.round(scaled * factor);
  }

  const s = t.toString().padStart(1 + tailDigits, '0');
  const tail2 = s.slice(0, 3);

  return `${neg}0.0${toSub(zeros)}${tail2}`;
}

const RES_SECONDS: Record<string, number> = {
  '1s': 1, '5s': 5, '15s': 15,
  '1m': 60, '5m': 300, '15m': 900,
  '1h': 3600, '4h': 14400, '1d': 86400
};

function toSec(x: number) {
  return x >= 10_000_000_000 ? Math.floor(x / 1000) : x;
}

const MemeAdvancedChart: React.FC<MemeAdvancedChartProps> = ({
  data,
  token,
  selectedInterval,
  setSelectedInterval,
  setOverlayVisible,
  tradehistory,
  isMarksVisible = true,
  realtimeCallbackRef,
  monUsdPrice = 0,
  address,
  devAddress,
  trackedAddresses,
  subWalletAddresses,
  selectedIntervalRef,
  trackedWallets = []
}) => {
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartReady, setChartReady] = useState(false);

  const dataRef = useRef<any>({});
  const tradeHistoryRef = useRef<any[]>(tradehistory ?? []);
  const addressRef = useRef<any>(address);
  const devAddressRef = useRef<any>(devAddress);
  const trackedAddressesRef = useRef<string[]>(Array.isArray(trackedAddresses) ? trackedAddresses : []);
  const [marksVersion, setMarksVersion] = useState<number>(0);
  const marksRef = useRef<any>();
  const marksVersionRef = useRef<number>(0);
  const widgetRef = useRef<any>();
  const localAdapterRef = useRef<LocalStorageSaveLoadAdapter>();
  const subsRef = useRef<Record<string, string>>({});
  // getBars parks here until the series for its key arrives, instead of polling
  // a ref every 50ms and paying up to that much latency on the first candle
  const barWaitersRef = useRef<Array<{ key: string; resolve: () => void }>>([]);
  // range-keyed ttl cache + abort so live trading doesn't refetch 1000 rows per second
  const marksTradesCacheRef = useRef<Map<string, { at: number; rows: any[] }>>(new Map());
  const marksAbortRef = useRef<AbortController | null>(null);
  const [showMarketCap, setShowMarketCap] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('meme_chart_showMarketCap');
      return raw ? JSON.parse(raw) === true : true;
    } catch {
      return true;
    }
  });
  const [showUSD, setShowUSD] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('meme_chart_showUSD');
      return raw ? JSON.parse(raw) === true : true;
    } catch {
      return true;
    }
  });
  // the datafeed closes over these once at widget creation, and the widget must
  // not be recreated on toggle: tearing it down replays interval events that
  // upstream reacts to by refetching the whole token payload, trades list
  // included. refs keep the living closures current instead
  const showUSDRef = useRef(showUSD);
  const showMarketCapRef = useRef(showMarketCap);
  useEffect(() => { showUSDRef.current = showUSD; }, [showUSD]);
  useEffect(() => { showMarketCapRef.current = showMarketCap; }, [showMarketCap]);
  // denominating a chart in usd has to use the mon/usd rate from each candle's
  // own moment. multiplying the whole series by today's rate rewrites history
  // every time mon moves, and leaves the usd chart the same shape as the mon
  // one, which hides exactly the divergence the toggle exists to show.
  // rates come from indexed trades, kept sorted so a bar can binary search the
  // last rate at or before it
  const monRatesRef = useRef<{ ts: number[]; rate: number[]; before: number }>({ ts: [], rate: [], before: 0 });
  // what has actually been loaded, as one contiguous span per resolution. the
  // points all merge into monRatesRef above, so once a span is loaded any range
  // inside it is already answerable and must not refetch. one covered span:
  // rates are fetched at a resolution chosen from the span being filled, so a
  // wide historical gap arrives coarse and the live edge arrives fine. mon
  // moves under a percent an hour, so a coarse point standing in for a fine
  // one is within a tick — a deliberate trade against the request storm that
  // per-resolution coverage produced while scrolling
  const monRatesCoverRef = useRef<{ from: number; to: number } | null>(null);
  // tv paginates concurrently, so two calls can want the same gap at once
  const monRatesInflightRef = useRef<Map<string, Promise<void>>>(new Map());
  // the last close the series was actually handed, per chart key, and the open
  // assigned to the bar still forming. live bars arrive with an open matched to
  // the previous close in mon, which is the wrong anchor once converted
  const lastUsdCloseRef = useRef<Record<string, number>>({});
  // the bar time that close came from. getBars runs for every page tv asks for,
  // including old ones while scrolling back, so without this an ancient page
  // would overwrite the anchor and the next live bucket would open at a price
  // from hours ago: a candle stretching from old history to spot
  const lastUsdCloseAtRef = useRef<Record<string, number>>({});
  // pages of older history already requested, so a scroll that lingers over the
  // same boundary does not refetch it on every getBars call
  const olderPagesRef = useRef<Set<string>>(new Set());
  const liveUsdBarRef = useRef<Record<string, { time: number; open: number }>>({});

  // `extendsOldest` says this window starts earlier than anything loaded so far.
  // the api's `before` is the rate preceding the window it was asked for, so it
  // is only a valid pre-series fallback when the window is the earliest one;
  // taking it from a newer window would install a later rate as the fallback
  const mergeRatePoints = (body: any, extendsOldest: boolean) => {
    const merged = new Map<number, number>();
    const cur = monRatesRef.current;
    cur.ts.forEach((t, i) => merged.set(t, cur.rate[i]));
    (body?.points ?? []).forEach((p: any) => merged.set(Number(p.t), Number(p.rate)));
    const ts = Array.from(merged.keys()).sort((a, b) => a - b);
    monRatesRef.current = {
      ts,
      rate: ts.map((t) => merged.get(t) as number),
      before: extendsOldest ? (Number(body?.before ?? 0) || cur.before) : cur.before,
    };
  };

  // rate windows that arrived embedded in a chart page extend the covered span
  // exactly like a direct fetch, so ensureMonRates stops asking for them
  const markRateCover = (from: number, to: number) => {
    const c = monRatesCoverRef.current;
    monRatesCoverRef.current = {
      from: c ? Math.min(c.from, from) : from,
      to: c ? Math.max(c.to, to) : to,
    };
  };

  const fetchMonRates = async (fromSec: number, toSec: number, res: number, extendsOldest: boolean) => {
    const url = `${settings.backend}/mon-usd/series?from_ts=${Math.floor(fromSec)}&to_ts=${Math.ceil(toSec)}&resolution=${res}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`mon-usd/series ${r.status}`);
    mergeRatePoints(await r.json(), extendsOldest);
  };

  // resolution follows the span being filled, not the chart resolution. the api
  // caps a request at 5000 buckets, and at 60s that is three and a half days —
  // the exact horizon where scrolling used to push the request into a 400 and
  // the usd chart fell apart onto fallback rates
  const RATE_RES_LADDER = [60, 300, 900, 3600, 14400, 86400];
  const rateResForSpan = (spanSec: number): number =>
    RATE_RES_LADDER.find((r) => spanSec / r <= 4500) ?? 86400;

  const ensureMonRates = async (fromSec: number, toSec: number, _resolutionSec: number) => {
    if (!(toSec > fromSec)) toSec = fromSec + 60;
    const from = Math.floor(fromSec);
    const to = Math.ceil(toSec);

    const cover = monRatesCoverRef.current;
    if (cover && from >= cover.from && to <= cover.to) return;

    // ask only for what is missing. scrolling back extends the old edge, the
    // live chart extends the new one, so this is normally a single small gap
    const gaps: Array<{ from: number; to: number; extendsOldest: boolean }> = [];
    if (!cover) {
      gaps.push({ from, to, extendsOldest: true });
    } else {
      if (from < cover.from) gaps.push({ from, to: cover.from, extendsOldest: true });
      if (to > cover.to) gaps.push({ from: cover.to, to, extendsOldest: false });
    }
    if (!gaps.length) return;

    // claim the widened span up front so concurrent pagination doesn't refetch
    // the same gap; put it back on failure so a later pass can retry
    const previous = cover ? { ...cover } : null;
    markRateCover(from, to);

    try {
      await Promise.all(gaps.map((gap) => {
        const res = rateResForSpan(gap.to - gap.from);
        const key = `${res}:${gap.from}-${gap.to}`;
        const existing = monRatesInflightRef.current.get(key);
        if (existing) return existing;
        const p = fetchMonRates(gap.from, gap.to, res, gap.extendsOldest)
          .finally(() => { monRatesInflightRef.current.delete(key); });
        monRatesInflightRef.current.set(key, p);
        return p;
      }));
    } catch {
      monRatesCoverRef.current = previous;
    }
  };

  // the last known rate at or before a moment, falling back to the rate before
  // the loaded range and finally to the live price so a bar is never zeroed
  const monRateAt = (tsSec: number): number => {
    const { ts, rate, before } = monRatesRef.current;
    if (ts.length) {
      let lo = 0, hi = ts.length - 1, found = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (ts[mid] <= tsSec) { found = mid; lo = mid + 1; } else { hi = mid - 1; }
      }
      if (found >= 0) return rate[found];
    }
    return before || monUsdPrice || 0;
  };

  // volume is denominated in mon too, so it converts with the same rate.
  // a bar with no known rate must never pass through unconverted: one raw mon
  // bar inside a usd series lands ~35x off scale and reads as a spike into
  // nowhere. bars ahead of the first known rate borrow it, later holes carry
  // the last rate forward, and if no rate is known at all the whole series
  // stays coherently in mon rather than mixing spaces
  const toUsdBars = (bars: any[]): any[] => {
    if (!showUSDRef.current || !Array.isArray(bars) || bars.length === 0) return bars;
    const rates = bars.map((b: any) => monRateAt(Math.floor(Number(b.time) / 1000)));
    const firstKnown = rates.findIndex((r) => r > 0);
    if (firstKnown === -1) return bars;
    for (let i = firstKnown - 1; i >= 0; i--) rates[i] = rates[firstKnown];
    for (let i = firstKnown + 1; i < rates.length; i++) {
      if (!(rates[i] > 0)) rates[i] = rates[i - 1];
    }
    return bars.map((b: any, i: number) => ({
      ...b,
      open: Number(b.open) * rates[i],
      high: Number(b.high) * rates[i],
      low: Number(b.low) * rates[i],
      close: Number(b.close) * rates[i],
      volume: Number(b.volume ?? 0) * rates[i],
    }));
  };

  const subWalletAddressesRef = useRef<string[]>(
    Array.isArray(subWalletAddresses) ? subWalletAddresses.map(a => String(a).toLowerCase()) : []
  );

  useEffect(() => {
    subWalletAddressesRef.current = Array.isArray(subWalletAddresses)
      ? subWalletAddresses.map(a => String(a).toLowerCase())
      : [];
  }, [subWalletAddresses]);

  const trackedWalletsMap = useMemo(() => {
    const map = new Map<string, { name: string; emoji: string }>();
    trackedWallets.forEach((wallet: any) => {
      map.set(wallet.address.toLowerCase(), { name: wallet.name, emoji: wallet.emoji });
    });
    return map;
  }, [trackedWallets]);

  // a bucket nobody traded in produces no bar at all, so the series draws as
  // disconnected specks. filling those with a flat bar at the previous close
  // makes it continuous, and carrying the close into the next open means every
  // candle starts where the last one ended rather than jumping.
  // a bucket nobody traded in gets no bar at all: an empty bucket has no price
  // to draw, and standing one in with open=high=low=close renders as a flat
  // dash, so a quiet stretch turns into a run of them stitched end to end. only
  // real candles are drawn, and carrying the close forward is what connects
  // them across the quiet
  function enforceOpenEqualsPrevClose(bars: any[] = []) {
    if (!Array.isArray(bars) || bars.length === 0) return bars;
    const sorted = [...bars].sort((a, b) => a.time - b.time);

    const out: any[] = [];
    let prevClose: number | undefined = undefined;

    for (let i = 0; i < sorted.length; i++) {
      const b = { ...sorted[i] };
      if (prevClose !== undefined) {
        b.open = prevClose;
        if (b.high < b.open) b.high = b.open;
        if (b.low > b.open) b.low = b.open;
      }
      prevClose = b.close;
      out.push(b);
    }
    return out;
  }

  const chartPageCacheRef = useRef<Map<string, Promise<any>>>(new Map());

  const fetchChartPage = (tokenId: string, resSec: number): Promise<any> => {
    const cacheKey = `${tokenId}|${resSec}`;
    const existing = chartPageCacheRef.current.get(cacheKey);
    if (existing) return existing;
    const p = fetch(
      `${settings.backend}/chart/${tokenId}/${resSec}?limit=500` +
      (showUSDRef.current ? '&rates=1' : ''),
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (body?.monUsd) {
          const c = monRatesCoverRef.current;
          mergeRatePoints(body.monUsd, !c || Number(body.monUsd.from) < c.from);
          markRateCover(Number(body.monUsd.from), Number(body.monUsd.to));
        }
        return body;
      })
      .catch(() => null);
    chartPageCacheRef.current.set(cacheKey, p);
    return p;
  };

  const prefetchChartPage = (key: string, tokenId: string, resSec: number) => {
    if (!tokenId || dataRef.current[key]) return;
    fetchChartPage(tokenId, resSec).then((body) => {
      if (!body?.klines?.length || dataRef.current[key]) return;
      dataRef.current[key] = body.klines.map((k: any) => ({
        time: Number(k.time) * 1000,
        open: Number(k.open) / 1e9,
        high: Number(k.high) / 1e9,
        low: Number(k.low) / 1e9,
        close: Number(k.close) / 1e9,
        volume: Number(k.quoteVolume ?? 0) / 1e18,
      }));
      barWaitersRef.current
        .filter((w) => w.key === key)
        .forEach((w) => w.resolve());
      barWaitersRef.current = barWaitersRef.current.filter((w) => w.key !== key);
    });
  };

  useEffect(() => {
    const tokenId = String(token?.id ?? '').toLowerCase();
    if (!tokenId) return;
    const interval = selectedIntervalRef.current || selectedInterval;
    fetchChartPage(tokenId, RES_SECONDS[interval] ?? 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token.id]);

  useEffect(() => { addressRef.current = address; }, [address]);
  useEffect(() => { devAddressRef.current = devAddress; }, [devAddress]);
  useEffect(() => { trackedAddressesRef.current = Array.isArray(trackedAddresses) ? trackedAddresses : []; }, [trackedAddresses]);
  useEffect(() => { selectedIntervalRef.current = selectedInterval; }, [selectedInterval]);

  useEffect(() => {
    setMarksVersion((v) => v + 1);
  }, [JSON.stringify(trackedAddresses ?? [])]);

  useEffect(() => {
    try {
      const diff = tradehistory.slice(0, tradehistory.length - (tradeHistoryRef.current || []).length);
      const becameVisible = marksVersionRef.current != marksVersion;
      marksVersionRef.current = marksVersion;
      tradeHistoryRef.current = [...tradehistory];
      if (tradehistory.length > 0 && becameVisible) {
        if (chartReady) {
          widgetRef.current?.activeChart()?.clearMarks();
        }
        if (
          chartReady &&
          typeof marksRef.current === 'function' &&
          widgetRef.current?.activeChart()?.symbol()
        ) {
          const you = String(addressRef.current || '').toLowerCase();
          const dev = String(devAddressRef.current || '').toLowerCase();

          const tracked = Array.isArray(trackedAddressesRef.current)
            ? trackedAddressesRef.current.map(a => String(a || '').toLowerCase()).filter(Boolean)
            : [];

          const includeCaller = (raw: string | undefined) => {
            const c = String(raw || '').toLowerCase();
            if (!c) return false;
            return c === you || c === dev || tracked.includes(c);
          };

          const labelFor = (caller: string, isBuy: boolean) => {
            const c = caller.toLowerCase();
            const dev = String(devAddressRef.current || '').toLowerCase();
            const you = String(addressRef.current || '').toLowerCase();

            if (c === dev && c !== you) return isBuy ? 'DB' : 'DS';
            
            const trackedWallet = trackedWalletsMap.get(c);
            if (trackedWallet && trackedWallet.emoji) {
              return trackedWallet.emoji;
            }
            
            if (c === you || trackedAddresses.includes(c)) return isBuy ? 'B' : 'S';
            
            return isBuy ? 'B' : 'S';
          };

          const rows = (tradehistory ?? [])
            .map((t: any) => ({
              ...t,
              tsSec: toSec(Number(t.timestamp ?? t.blockTimestamp ?? t.time ?? 0)),
              caller: String(t.caller ?? t.account?.id ?? '')
            }))
            .filter(t => includeCaller(t.caller));

          const step = RES_SECONDS[selectedIntervalRef.current] ?? 60;
          const bucket = (sec: number) => Math.floor(sec / step) * step;

          type Agg = {
            buys: number;
            sells: number;
            last?: any;
          };
          const byBucket = new Map<number, Agg>();

          for (const tr of rows) {
            const k = bucket(tr.tsSec);
            const isBuy = !!tr.isBuy;
            const rec = byBucket.get(k) ?? { buys: 0, sells: 0 };
            if (isBuy) rec.buys++; else rec.sells++;
            if (!rec.last || tr.tsSec >= rec.last.tsSec) rec.last = tr;
            byBucket.set(k, rec);
          }

          const marks = rows.map(tr => {
            const isBuy = !!tr.isBuy
            const caller = tr.caller
            const label = labelFor(caller, isBuy)
            const amt = Number(tr.nativeAmount ?? 0)
            return {
              id: `${tr.tsSec}-${label}-${amt}`,
              time: bucket(tr.tsSec),
              hoveredBorderWidth: 0,
              borderWidth: 0,
              color: isBuy
                ? { background: 'rgb(131, 251, 155)', border: '' }
                : { background: 'rgb(210, 82, 82)', border: '' },
              label,
              labelFontColor: 'black',
              minSize: 20,
              text: `${label} • ${amt.toFixed(2)} ${'MON'} at ` + formatMemePrice(tr.price),
            }
          }).sort((a, b) => a.time - b.time)          
          marksRef.current(marks);
        }
      } else if (tradehistory.length > 0 && isMarksVisible) {
        if (
          chartReady &&
          typeof marksRef.current === 'function' &&
          widgetRef.current?.activeChart()?.symbol()
        ) {
          const you = String(addressRef.current || '').toLowerCase();
          const dev = String(devAddressRef.current || '').toLowerCase();

          const tracked = Array.isArray(trackedAddressesRef.current)
            ? trackedAddressesRef.current.map(a => String(a || '').toLowerCase()).filter(Boolean)
            : [];

          const includeCaller = (raw: string | undefined) => {
            const c = String(raw || '').toLowerCase();
            if (!c) return false;
            return c === you || c === dev || tracked.includes(c);
          };

          const labelFor = (caller: string, isBuy: boolean) => {
            const c = caller.toLowerCase();
            const dev = String(devAddressRef.current || '').toLowerCase();
            const you = String(addressRef.current || '').toLowerCase();

            // Check if this is the dev wallet
            if (c === dev && c !== you) return isBuy ? 'DB' : 'DS';
            
            // Check if this is a tracked wallet with an emoji
            const trackedWallet = trackedWalletsMap.get(c);
            if (trackedWallet && trackedWallet.emoji) {
              return trackedWallet.emoji;
            }
            
            // Check if this is the user's wallet or a sub-wallet
            if (c === you || trackedAddresses.includes(c)) return isBuy ? 'B' : 'S';
            
            return isBuy ? 'B' : 'S';
          };
          const rows = (diff ?? [])
            .map((t: any) => ({
              ...t,
              tsSec: toSec(Number(t.timestamp ?? t.blockTimestamp ?? t.time ?? 0)),
              caller: String(t.caller ?? t.account?.id ?? '')
            }))
            .filter(t => includeCaller(t.caller));

          const step = RES_SECONDS[selectedIntervalRef.current] ?? 60;
          const bucket = (sec: number) => Math.floor(sec / step) * step;

          type Agg = {
            buys: number;
            sells: number;
            last?: any;
          };
          const byBucket = new Map<number, Agg>();

          for (const tr of rows) {
            const k = bucket(tr.tsSec);
            const isBuy = !!tr.isBuy;
            const rec = byBucket.get(k) ?? { buys: 0, sells: 0 };
            if (isBuy) rec.buys++; else rec.sells++;
            if (!rec.last || tr.tsSec >= rec.last.tsSec) rec.last = tr;
            byBucket.set(k, rec);
          }

          const marks = rows.map(tr => {
            const isBuy = !!tr.isBuy
            const caller = tr.caller
            const label = labelFor(caller, isBuy)
            const amt = Number(tr.nativeAmount ?? 0)
            return {
              id: `${tr.tsSec}-${label}-${amt}`,
              time: bucket(tr.tsSec),
              hoveredBorderWidth: 0,
              borderWidth: 0,
              color: isBuy
                ? { background: 'rgb(131, 251, 155)', border: '' }
                : { background: 'rgb(210, 82, 82)', border: '' },
              label,
              labelFontColor: 'black',
              minSize: 20,
              text: `${label} • ${amt.toFixed(2)} ${'MON'} at ` + formatMemePrice(tr.price),
            }
          }).sort((a, b) => a.time - b.time)
          
          marksRef.current(marks);
        }
      } else {
        if (chartReady) {
          widgetRef.current?.activeChart()?.clearMarks();
        }
      }
    } catch (e) {}
  }, [tradehistory.length, trackedWalletsMap]);

  useEffect(() => {
    if (!chartReady || !isMarksVisible) return;
    const timer = setTimeout(() => {
      try {
        const chart = widgetRef.current?.activeChart?.();
        if (chart && typeof chart.refreshMarks === 'function') {
          chart.refreshMarks();
        }
      } catch { }
    }, 800);
    return () => clearTimeout(timer);
  }, [tradehistory.length, chartReady, isMarksVisible]);

  useEffect(() => {
    dataRef.current[data[1]] = enforceOpenEqualsPrevClose(data[0]);
    // wake whoever was waiting on this key rather than letting them poll for it
    barWaitersRef.current = barWaitersRef.current.filter((w) => {
      if (!dataRef.current[w.key]) return true;
      w.resolve();
      return false;
    });
  }, [data]);

  useEffect(() => {
    if (!token.id) return;
    localAdapterRef.current = new LocalStorageSaveLoadAdapter();
    widgetRef.current = new (window as any).TradingView.widget({
      container: chartRef.current,
      library_path: `/charting_library/`,
      autosize: true,
      symbol: `${token.symbol}/${showUSD ? 'USD' : 'MON'}${showMarketCap ? '|MC' : ''}`,
      interval:
        selectedInterval === '1d'
          ? '1D'
          : selectedInterval === '4h'
            ? '240'
            : selectedInterval === '1h'
              ? '60'
              : selectedInterval.endsWith('s')
                ? selectedInterval.slice(0, -1).toUpperCase() + 'S'
                : selectedInterval.slice(0, -1),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: 'en',
      debug: false,
      theme: 'dark',
      supported_resolutions: [
        '1S',
        '5S',
        '15S',
        '1',
        '5',
        '15',
        '60',
        '240',
        '1D',
      ],
      enabled_features: ['seconds_resolution', 'two_character_bar_marks_labels', 'iframe_loading_compatibility_mode', 'iframe_loading_same_origin'],
      auto_save_delay: 0.5,
      disabled_features: [
        'header_symbol_search',
        'symbol_search_hot_key',
        'header_compare',
        'header_undo_redo',
        'header_settings',
        'header_screenshot',
        'header_saveload',
        'edit_buttons_in_legend',
        'use_localstorage_for_settings',
        'symbol_info',
      ],
      custom_formatters: {
        priceFormatterFactory: (_symbolInfo: any, _minTick: number) => {
          return {
            format: (price: number) => {
              // bars are already converted to usd when the toggle is on, so the
              // only scaling left here is supply for market cap mode
              const adjusted = showMarketCapRef.current ? price * 1_000_000_000 : price;
              return formatMemePrice(adjusted);
            },
          };
        },
      },

      custom_css_url: `/AdvancedTradingChart.css`,
      custom_font_family: 'Funnel Display',
      loading_screen: {
        backgroundColor: 'rgb(6,6,6)',
        foregroundColor: 'rgb(209, 209, 250)',
      },
      favorites: {
        intervals: ['1S', '5S', '15S', '1', '5', '15', '60', '240', '1D'],
      },
      overrides: {
        ...memeOverrides,
        ...(token.symbol === 'TKN'
          ? { 'paneProperties.legendProperties.showSeriesTitle': false }
          : {}),
      },
      studies: ['Volume@tv-basicstudies'],
      studies_overrides: {
        'volume.volume.color.0': 'rgba(239, 81, 81, 0.4)',
        'volume.volume.color.1': 'rgba(131, 251, 145, 0.4)',
        'volume.volume.transparency': 10,
      },
      save_load_adapter: localAdapterRef.current,

      datafeed: {
        onReady: (callback: Function) => {
          setTimeout(() => {
            callback({
              supported_resolutions: [
                '1S',
                '5S',
                '15S',
                '1',
                '5',
                '15',
                '60',
                '240',
                '1D',
              ],
              exchanges: [
                {
                  value: 'crystal.exchange',
                  name: 'Crystal Exchange',
                  desc: 'Crystal Exchange',
                },
              ],
              supports_marks: true,
            });
          }, 0);
        },

        resolveSymbol: (symbolName: string, onResolve: Function) => {
          const [pure] = String(symbolName).split('|');
          setTimeout(() => {
            onResolve({
              name: pure,
              full_name: pure,
              description: pure,
              type: 'crypto',
              session: '24x7',
              timezone: 'Etc/UTC',
              exchange: 'crystal.exchange',
              minmov: 1,
              pricescale:
                10 ** Math.max(0, 5 - Math.floor(Math.log10(0.000001)) - 1),
              has_intraday: true,
              has_seconds: true,
              seconds_multipliers: ['1', '5', '15'],
              has_volume: true,
              volume_precision: 4,
              supported_resolutions: [
                '1S',
                '5S',
                '15S',
                '1',
                '5',
                '15',
                '60',
                '240',
                '1D',
              ],
              data_status: 'streaming',
            });
          }, 0);
        },

        getBars: async (
          symbolInfo: any,
          resolution: string,
          periodParams: any,
          onHistoryCallback: Function,
          onErrorCallback: Function,
        ) => {
          const { from, to } = periodParams || {};

          try {
            const intervalKey =
              resolution.endsWith('S')
                ? `${resolution.slice(0, -1)}s`
                : resolution === '1D'
                  ? '1d'
                  : resolution === '240'
                    ? '4h'
                    : resolution === '60'
                      ? '1h'
                      : resolution + 'm';
            // deliberately NOT setSelectedInterval here. tv calls getBars once per
            // page while scrolling, and the interval effect upstream reacts to that
            // state by refetching the entire token payload, so a scroll turned into
            // a series refetch. the user's interval control and onIntervalChanged
            // already own this state

            const key =
              symbolInfo.name.split('/')[0] +
              'MON' +
              resolution;

            // the rate series resolution follows the chart resolution, which is
            // known before any bars are: deriving it from the gap between the
            // first two bars instead would overstate it whenever the series is
            // sparse, and would also land on a different cache key than the
            // prefetch below
            const spacing = Math.max(60, RES_SECONDS[intervalKey] ?? 3600);
            // the token payload this chart waits on takes ~1s, so the rates for
            // the requested window are fetched alongside that wait rather than
            // after it. the series-span call below is then normally covered
            // already, or needs only a small edge
            const ratesPrefetch = showUSDRef.current
              ? ensureMonRates(from, to, spacing).catch(() => { })
              : null;

            // the prop-fed cache comes from the token overview, which also
            // assembles holders, top traders, snipers, dev tokens and 50 trades —
            // roughly 1.3s of work for a chart that needs one field of it. race
            // the dedicated candles endpoint against that wait: it answers in
            // about half the time, and whichever lands first paints
            if (!dataRef.current[key]) {
              prefetchChartPage(key, String(token?.id ?? '').toLowerCase(), RES_SECONDS[intervalKey] ?? 60);
            }

            // park until the series for this key lands, with a deadline so a
            // token whose data never arrives can't hang the loading overlay
            await new Promise<void>((resolve) => {
              if (dataRef.current[key]) { resolve(); return; }
              const entry = {
                key,
                resolve: () => { clearTimeout(timer); resolve(); },
              };
              const timer = setTimeout(() => {
                barWaitersRef.current = barWaitersRef.current.filter((w) => w !== entry);
                resolve();
              }, 15000);
              barWaitersRef.current.push(entry);
            });
            let bars = [...(dataRef.current[key] || [])].sort(
              (a: any, b: any) => a.time - b.time,
            );

            // the prop-fed cache is one window of history. scrolling past its
            // oldest bar used to hand tv nothing, which is what stopped the chart
            // dead at that point; fetch the page before it instead and keep the
            // result so the same range is never asked for twice.
            //
            // only when the whole requested window sits older than everything we
            // hold. tv's first call asks for a generous range that starts before
            // the cache does, and paging on `from` alone made first paint wait on
            // a thousand extra bars it was not going to draw. if any part of the
            // window is covered, answer from cache — tv comes back for the rest
            const oldestMs = bars.length ? Number(bars[0].time) : null;
            if (oldestMs !== null && to * 1000 <= oldestMs) {
              const tokenId = String(token?.id ?? '').toLowerCase();
              const resSec = RES_SECONDS[intervalKey] ?? 60;
              const pageKey = `${key}|${Math.floor(oldestMs / 1000)}`;
              if (tokenId && !olderPagesRef.current.has(pageKey)) {
                olderPagesRef.current.add(pageKey);
                try {
                  const r = await fetch(
                    `${settings.backend}/chart/${tokenId}/${resSec}` +
                    `?before_ts=${Math.floor(oldestMs / 1000)}&limit=1000` +
                    (showUSDRef.current ? '&rates=1' : ''),
                  );
                  if (r.ok) {
                    const body = await r.json();
                    if (body?.monUsd) {
                      const c = monRatesCoverRef.current;
                      mergeRatePoints(body.monUsd, !c || Number(body.monUsd.from) < c.from);
                      markRateCover(Number(body.monUsd.from), Number(body.monUsd.to));
                    }
                    const older = (body?.klines ?? []).map((k: any) => ({
                      time: Number(k.time) * 1000,
                      open: Number(k.open) / 1e9,
                      high: Number(k.high) / 1e9,
                      low: Number(k.low) / 1e9,
                      close: Number(k.close) / 1e9,
                      volume: Number(k.quoteVolume ?? 0) / 1e18,
                    }));
                    if (older.length) {
                      const merged = new Map<number, any>();
                      for (const b of [...older, ...bars]) merged.set(b.time, b);
                      bars = Array.from(merged.values()).sort((a, b) => a.time - b.time);
                      dataRef.current[key] = bars;
                    }
                  }
                } catch { }
              }
            }
            if (showUSDRef.current && bars.length) {
              // these bars are the whole locally cached series and toUsdBars
              // converts all of them, so the rates have to span the data, not
              // the page tv happens to be asking for. asking per page both left
              // every out-of-window bar converting on a fallback rate and made
              // pagination refetch rates for data already in hand; spanning the
              // series covers it once and every later page needs no request
              const firstSec = Math.floor(bars[0].time / 1000);
              const lastSec = Math.ceil(bars[bars.length - 1].time / 1000);
              if (ratesPrefetch) await ratesPrefetch;
              await ensureMonRates(Math.min(firstSec, from), Math.max(lastSec, to), spacing);
              bars = toUsdBars(bars);
            }
            // continuity has to be enforced in the space the chart actually
            // draws. every bar converts at the rate of its own moment, so a bar
            // whose open was matched to the previous close in mon lands
            // somewhere else in usd as soon as the rate moves between them. the
            // series then breaks into disconnected pieces at every rate change,
            // which is most of them: the rate feed only carries a point where
            // mon itself traded
            bars = enforceOpenEqualsPrevClose(bars) || [];
            const nextTime =
              bars
                .map((bar: any) => bar.time / 1000)
                .filter((t: number) => t < from)
                .pop() || null;
            bars = bars.filter(
              (bar: any) => bar.time >= from * 1000 && bar.time <= to * 1000,
            );
            if (bars.length) {
              // only the newest page may set the anchor; an older page carries an
              // older close and must not drag the live bar's open back with it
              const newest = bars[bars.length - 1];
              const anchoredAt = lastUsdCloseAtRef.current[key] ?? -Infinity;
              if (Number(newest.time) >= anchoredAt) {
                lastUsdCloseAtRef.current[key] = Number(newest.time);
                lastUsdCloseRef.current[key] = Number(newest.close);
              }
            }
            setTimeout(() => {
              if (bars && bars.length) {
                onHistoryCallback(bars, { noData: false });
              } else {
                // no older bar left means the cache is exhausted; telling tv
                // noData stops it paginating back through the same empty range
                onHistoryCallback([], { nextTime, noData: nextTime == null });
              }
            }, 0);
          } catch (error) {
            console.error('Error fetching meme chart bars:', error);
            onErrorCallback(error);
          }
        },

        getMarks: async (
          _symbolInfo: any,
          from: number,
          to: number,
          onDataCallback: (marks: any[]) => void,
        ) => {
          try {
            const you = String(addressRef.current || '').toLowerCase();
            const dev = String(devAddressRef.current || '').toLowerCase();

            const tracked = Array.isArray(trackedAddressesRef.current)
              ? trackedAddressesRef.current.map(a => String(a || '').toLowerCase()).filter(Boolean)
              : [];

            const includeCaller = (raw: string | undefined) => {
              const c = String(raw || '').toLowerCase();
              if (!c) return false;
              return c === you || c === dev || tracked.includes(c);
            };

            const labelFor = (caller: string, isBuy: boolean) => {
              const c = caller.toLowerCase();
              const dev = String(devAddressRef.current || '').toLowerCase();
              const you = String(addressRef.current || '').toLowerCase();

              // Check if this is the dev wallet
              if (c === dev && c !== you) return isBuy ? 'DB' : 'DS';
              
              // Check if this is a tracked wallet with an emoji
              const trackedWallet = trackedWalletsMap.get(c);
              if (trackedWallet && trackedWallet.emoji) {
                return trackedWallet.emoji;
              }
              
              // Check if this is the user's wallet or a sub-wallet
              if (c === you || trackedAddresses.includes(c)) return isBuy ? 'B' : 'S';
              
              return isBuy ? 'B' : 'S';
            };

            const fetchRangeTrades = async () => {
              const tokenId = String(token?.id ?? '').toLowerCase();
              if (!tokenId) return null;
              const callers = [you, dev, ...tracked].filter(Boolean);
              const uniqueCallers = Array.from(new Set(callers));
              if (uniqueCallers.length === 0) return [];
              const cacheKey = `${tokenId}|${uniqueCallers.join(',')}|${Math.floor(from)}|${Math.ceil(to)}`;
              const cached = marksTradesCacheRef.current.get(cacheKey);
              // live trades reach the chart through the incremental marks effect;
              // this fetch only backfills a range, so short staleness is fine
              if (cached && Date.now() - cached.at < 10000) return cached.rows;
              marksAbortRef.current?.abort();
              const ac = new AbortController();
              marksAbortRef.current = ac;
              const params = new URLSearchParams({
                from: String(Math.floor(from)),
                to: String(Math.ceil(to)),
                limit: '1000',
                callers: uniqueCallers.join(','),
              });
              const res = await fetch(`${settings.backend}/token/${tokenId}/trades?${params}`, { signal: ac.signal });
              if (!res.ok) return null;
              const body = await res.json();
              const list = Array.isArray(body?.trades) ? body.trades : [];
              const rows = list.map((t: any) => ({
                timestamp: Number(t.time ?? 0),
                isBuy: !!t.isBuy,
                price: Number(t.price ?? 0) / 1e9,
                nativeAmount: Number(t.nativeAmount ?? 0) / 1e18,
                tokenAmount: Number(t.tokenAmount ?? 0) / 1e18,
                caller: String(t.caller ?? ''),
              }));
              marksTradesCacheRef.current.set(cacheKey, { at: Date.now(), rows });
              if (marksTradesCacheRef.current.size > 40) {
                const oldest = marksTradesCacheRef.current.keys().next().value;
                if (oldest !== undefined) marksTradesCacheRef.current.delete(oldest);
              }
              return rows;
            };

            let source: any[] | null = null;
            try {
              source = await fetchRangeTrades();
            } catch {
              source = null;
            }
            if (!source) source = tradeHistoryRef.current ?? [];

            const rows = source
              .map((t: any) => ({
                ...t,
                tsSec: toSec(Number(t.timestamp ?? t.blockTimestamp ?? t.time ?? 0)),
                caller: String(t.caller ?? t.account?.id ?? '')
              }))
              .filter(t => t.tsSec >= from && t.tsSec <= to)
              .filter(t => includeCaller(t.caller));

            const step = RES_SECONDS[selectedIntervalRef.current] ?? 60;
            const bucket = (sec: number) => Math.floor(sec / step) * step;

            type Agg = {
              buys: number;
              sells: number;
              last?: any;
            };
            const byBucket = new Map<number, Agg>();

            for (const tr of rows) {
              const k = bucket(tr.tsSec);
              const isBuy = !!tr.isBuy;
              const rec = byBucket.get(k) ?? { buys: 0, sells: 0 };
              if (isBuy) rec.buys++; else rec.sells++;
              if (!rec.last || tr.tsSec >= rec.last.tsSec) rec.last = tr;
              byBucket.set(k, rec);
            }

            const marks = rows.map(tr => {
              const isBuy = !!tr.isBuy
              const caller = tr.caller
              const label = labelFor(caller, isBuy)
              const amt = Number(tr.nativeAmount ?? 0)
              return {
                id: `${tr.tsSec}-${label}-${amt}`,
                time: bucket(tr.tsSec),
                hoveredBorderWidth: 0,
                borderWidth: 0,
                color: isBuy
                  ? { background: 'rgb(131, 251, 155)', border: '' }
                  : { background: 'rgb(210, 82, 82)', border: '' },
                label,
                labelFontColor: 'black',
                minSize: 20,
                text: `${label} • ${amt.toFixed(2)} ${'MON'} at ` + formatMemePrice(tr.price),
              }
            }).sort((a, b) => a.time - b.time)            

            marksRef.current = onDataCallback;
            setTimeout(() => {
              onDataCallback(marks);
            }, 0);
          } catch (e) {
            console.error('getMarks error', e);
            onDataCallback([]);
          }
        },

        subscribeBars: (
          symbolInfo: any,
          resolution: string,
          onRealtimeCallback: (bar: any) => void,
          subscriberUID: string,
        ) => {
          const key = `${symbolInfo.name.split('/')[0]}MON${resolution}`;
          // live bars arrive denominated in mon like the history does, so they
          // go through the same conversion before the series sees them
          realtimeCallbackRef.current[key] = (bar: any) => {
            if (!showUSDRef.current) {
              onRealtimeCallback(bar);
              return;
            }
            const conv = { ...toUsdBars([bar])[0] };
            const forming = liveUsdBarRef.current[key];
            if (!forming || forming.time !== conv.time) {
              // a new bucket opens where the drawn series left off
              const prevClose = lastUsdCloseRef.current[key];
              if (prevClose !== undefined) conv.open = prevClose;
              liveUsdBarRef.current[key] = { time: conv.time, open: conv.open };
            } else {
              // the same bucket ticking again keeps the open it was given
              conv.open = forming.open;
            }
            if (conv.high < conv.open) conv.high = conv.open;
            if (conv.low > conv.open) conv.low = conv.open;
            lastUsdCloseRef.current[key] = Number(conv.close);
            lastUsdCloseAtRef.current[key] = Number(conv.time);
            onRealtimeCallback(conv);
          };
          subsRef.current[subscriberUID] = key;
        },

        unsubscribeBars: (subscriberUID: string) => {
          const key = subsRef.current[subscriberUID];
          delete subsRef.current[subscriberUID];
          if (!key) return;
          // tv subscribes the replacement stream before dropping the old one, and
          // both map to the same key, so dropping the callback on any unsubscribe
          // killed the live feed that had just been registered. only clear it once
          // no subscriber is left holding the key
          const stillSubscribed = Object.values(subsRef.current).includes(key);
          if (!stillSubscribed) delete realtimeCallbackRef.current[key];
        },
      },
    });

    widgetRef.current.onChartReady(async () => {
      setChartReady(true);
      widgetRef.current.headerReady().then(() => {
        if (!widgetRef.current.activeChart()) {
          console.warn('Chart not ready yet');
          return;
        }

        const monBtn = widgetRef.current.createButton();
        monBtn.setAttribute('title', 'Switch Currencies');
        monBtn.innerHTML = showUSD
          ? `<span style="color:rgb(209,209,250)">USD</span> / <span>MON</span>`
          : `<span>USD</span> / <span style="color:rgb(209,209,250)">MON</span>`;
        monBtn.addEventListener('click', () => {
          setOverlayVisible(true);
          try {
            setShowUSD((prev) => {
              const next = !prev;
              localStorage.setItem('meme_chart_showUSD', JSON.stringify(next));
              return next;
            });
          } catch (error) {
            setOverlayVisible(false);
            console.error('Error toggling currency:', error);
          }
        });

        const priceBtn = widgetRef.current.createButton();
        priceBtn.setAttribute('title', 'Toggle Market Cap');
        priceBtn.innerHTML = showMarketCap
          ? `<span style="color:rgb(209,209,250)">Market Cap</span> / <span>Price</span>`
          : `<span>Market Cap</span> / <span style="color:rgb(209,209,250)">Price</span>`;
        priceBtn.addEventListener('click', () => {
          setOverlayVisible(true);
          try {
            setShowMarketCap((prev) => {
              const next = !prev;
              localStorage.setItem('meme_chart_showMarketCap', JSON.stringify(next));
              return next;
            });
          } catch (error) {
            setOverlayVisible(false);
            console.error('Error toggling MarketCap:', error);
          }
        });
      });
      const chartId = `meme_layout_${token.symbol}`;

      localAdapterRef.current
        ?.getChartContent(chartId)
        .then((content) => {
          if (content) {
            let layout =
              typeof content === 'string' ? JSON.parse(content) : content;
            if (layout) {
              widgetRef.current.load(layout);
            }
          }
        })
        .catch((err: string) => {
          console.error('Error loading meme chart layout:', err);
        });

      widgetRef.current.subscribe('onAutoSaveNeeded', () => {
        widgetRef.current.save((layout: any) => {
          if (layout.charts && Array.isArray(layout.charts)) {
            layout.charts.forEach((chart: any) => {
              if (chart.timeScale) {
                chart.timeScale.m_barSpacing = 6;
              } else {
                chart.timeScale = { m_barSpacing: 6 };
              }
            });
          }
          layout.overrides = {
            ...memeOverrides,
            ...(layout.overrides || {}),
          };

          const chartData = {
            symbol: `${token.symbol}/MON`,
            name: `chart for ${token.symbol}/MON`,
            content: JSON.stringify(layout),
            id: undefined,
            resolution: selectedInterval,
            timestamp: Math.round(Date.now() / 1000),
          };

          localAdapterRef.current?.saveChart(chartData);
        });
      });

      widgetRef.current.activeChart().onIntervalChanged().subscribe(null, (interval: string) => {
        setOverlayVisible(true);
        const mapped =
          interval.endsWith('S')
            ? `${interval.slice(0, -1)}s`
            : interval === '1D'
              ? '1d'
              : interval === '240'
                ? '4h'
                : interval === '60'
                  ? '1h'
                  : interval + 'm';
        localStorage.setItem('meme_chart_timeframe', mapped);
        setSelectedInterval(mapped);
      });

      widgetRef.current.activeChart().onDataLoaded().subscribe(null, () => {
        setOverlayVisible(false)
      });

      setOverlayVisible(false);
    });

    return () => {
      setChartReady(false);
      marksAbortRef.current?.abort();
      localAdapterRef.current?.dispose();
      // the dead widget's realtime callbacks would otherwise sit in the shared
      // ref forever, each retaining the removed chart
      Object.values(subsRef.current).forEach((key) => {
        delete realtimeCallbackRef.current[key];
      });
      subsRef.current = {};
      widgetRef.current.remove();
    };
    // deliberately NOT keyed on the denomination toggles. recreating the widget
    // replayed interval events that upstream reacts to by refetching the whole
    // token payload; toggles re-symbol the living widget below instead
  }, [!!token.id]);

  useEffect(() => {
    try {
      if (chartReady) {
        setOverlayVisible(true);
        widgetRef.current.setSymbol(
          `${token.symbol}/${showUSD ? 'USD' : 'MON'}${showMarketCap ? '|MC' : ''}`,
          selectedInterval === '1d'
            ? '1D'
            : selectedInterval === '4h'
              ? '240'
              : selectedInterval === '1h'
                ? '60'
                : selectedInterval.endsWith('s')
                  ? selectedInterval.slice(0, -1).toUpperCase() + 'S'
                  : selectedInterval.slice(0, -1),
          () => {
            setOverlayVisible(false);
          },
        );
        if (token.symbol !== 'TKN') {
          widgetRef.current.applyOverrides({
            'paneProperties.legendProperties.showSeriesTitle': true,
          });
        }
      }
    } catch (e) {
      console.log(e)
      setOverlayVisible(false);
    }
  }, [token.symbol]);

  // denomination toggles re-symbol the live widget instead of recreating it.
  // the |MC suffix never renders — resolveSymbol strips past '|' — but makes
  // the symbol distinct, so tv re-requests bars (served from the local cache)
  // and repaints the price axis through the formatter, which reads the refs
  useEffect(() => {
    if (!chartReady) return;
    try {
      setOverlayVisible(true);
      widgetRef.current.setSymbol(
        `${token.symbol}/${showUSD ? 'USD' : 'MON'}${showMarketCap ? '|MC' : ''}`,
        selectedInterval === '1d'
          ? '1D'
          : selectedInterval === '4h'
            ? '240'
            : selectedInterval === '1h'
              ? '60'
              : selectedInterval.endsWith('s')
                ? selectedInterval.slice(0, -1).toUpperCase() + 'S'
                : selectedInterval.slice(0, -1),
        () => setOverlayVisible(false),
      );
    } catch {
      setOverlayVisible(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showUSD, showMarketCap]);

  return (
    <div className="advanced-chart-container">
      <div ref={chartRef} />
    </div>
  );
};

export default MemeAdvancedChart;
