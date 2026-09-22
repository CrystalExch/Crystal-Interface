import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { useLanguage } from "../../contexts/LanguageContext";

const MIN_WINDOW_SECS = 6 * 3600;
const PAD_TOP = 8;
const PAD_BOTTOM = 2;

export const DEPOSIT_POOL = {
  vaults: ["0x020f863a6212a9ed5caa73a087e62acd371b7334"],
  poolUsd: 3750,
  periodDays: 30,
  closesAt: Date.UTC(2026, 8, 22, 14, 0, 0) / 1000,
};

type AprPoint = { ts: number; apr: number };

const pairs = (series: any) =>
  (Array.isArray(series) ? series : [])
    .map((p: any) => ({ ts: Number(p?.[0]), value: Number(p?.[1]) }))
    .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.value))
    .sort((a, b) => a.ts - b.ts);

const baseAprSeries = (tvlSeries: any, pnlSeries: any) => {
  const tvl = new Map(pairs(tvlSeries).map((p) => [p.ts, p.value]));
  const pnl = pairs(pnlSeries);
  if (pnl.length < 2) return [];
  const t0 = pnl[0].ts;
  let growth = 1;
  return pnl.map((p, i) => {
    if (i > 0) {
      const prevTvl = tvl.get(pnl[i - 1].ts) ?? 0;
      if (prevTvl > 0) growth *= 1 + (p.value - pnl[i - 1].value) / prevTvl;
    }
    const elapsed = p.ts - t0;
    return { ts: p.ts, base: elapsed >= MIN_WINDOW_SECS ? (growth - 1) * 100 : null };
  });
};

const poolAprAt = (vault: string, ts: number, tvlUsd: number): number | null => {
  if (!DEPOSIT_POOL.vaults.includes(vault) || ts >= DEPOSIT_POOL.closesAt || !(tvlUsd > 0)) return null;
  return (((DEPOSIT_POOL.poolUsd / DEPOSIT_POOL.periodDays) * 365) / tvlUsd) * 100;
};

const fmtPct = (n: number | null) => {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(Math.abs(n) < 0.005 ? 0 : n).toFixed(2)}%`;
};

export const formatAprPct = fmtPct;

const liveTvlOf = (snapshot: any, tvlUsd: any): number => {
  const tvl = pairs(snapshot?.tvl);
  return Number(tvlUsd) > 0 ? Number(tvlUsd) : tvl.length > 0 ? tvl[tvl.length - 1].value : 0;
};

export const vaultAprHeadline = ({
  snapshot,
  vaultAddress,
  tvlUsd,
  apyPct,
}: {
  snapshot: any;
  vaultAddress?: string;
  tvlUsd?: any;
  apyPct?: any;
  apyWindowSecs?: any;
}): number | null => {
  const vault = String(vaultAddress || "").toLowerCase();
  const pct = Number(apyPct);
  let base: number | null = apyPct != null && Number.isFinite(pct) ? pct : null;
  if (base == null) {
    const bases = baseAprSeries(snapshot?.tvl, snapshot?.pnl)
      .map((p) => p.base)
      .filter((b): b is number => b != null);
    base = bases.length > 0 ? bases[bases.length - 1] : null;
  }
  return poolAprAt(vault, Date.now() / 1000, liveTvlOf(snapshot, tvlUsd)) ?? base;
};

export const vaultAprIsAnnual = ({
  snapshot,
  vaultAddress,
  tvlUsd,
  apyMode,
}: {
  snapshot: any;
  vaultAddress?: string;
  tvlUsd?: any;
  apyMode?: any;
}): boolean => {
  const vault = String(vaultAddress || "").toLowerCase();
  if (poolAprAt(vault, Date.now() / 1000, liveTvlOf(snapshot, tvlUsd)) != null) return true;
  return apyMode === "year";
};

const fmtTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

interface VaultAprChartProps {
  snapshot: any;
  vaultAddress?: string;
  tvlUsd?: any;
  apyPct?: any;
  apyWindowSecs?: any;
  apyMode?: any;
  plot?: boolean;
}

const VaultAprChart: React.FC<VaultAprChartProps> = ({ snapshot, vaultAddress, tvlUsd, apyPct, apyWindowSecs, apyMode, plot = true }) => {
  const { t } = useLanguage();
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const vault = String(vaultAddress || "").toLowerCase();

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const baseByTs = useMemo(
    () => new Map(baseAprSeries(snapshot?.tvl, snapshot?.pnl).map((p) => [p.ts, p.base])),
    [snapshot],
  );

  const series: AprPoint[] = useMemo(
    () =>
      pairs(snapshot?.tvl)
        .map((p) => ({ ts: p.ts, apr: poolAprAt(vault, p.ts, p.value) ?? baseByTs.get(p.ts) ?? null }))
        .filter((p): p is AprPoint => p.apr != null),
    [snapshot, vault, baseByTs],
  );

  const headline = vaultAprHeadline({ snapshot, vaultAddress, tvlUsd, apyPct, apyWindowSecs });
  const label = vaultAprIsAnnual({ snapshot, vaultAddress, tvlUsd, apyMode })
    ? t("vaultApr")
    : `${t("periodReturn")} (${t("sinceLaunch")})`;

  const drawn: AprPoint[] =
    series.length >= 2
      ? series
      : [
          { ts: 0, apr: headline ?? 0 },
          { ts: 1, apr: headline ?? 0 },
        ];
  const hovered = hoverIndex != null && series.length >= 2 ? series[hoverIndex] : null;
  const shown = hovered ? hovered.apr : headline;

  const { w, h } = size;
  let hi = 0;
  let lo = 0;
  for (const p of drawn) {
    hi = Math.max(hi, p.apr);
    lo = Math.min(lo, p.apr);
  }
  if (hi <= 0) hi = 1;
  hi *= 1.04;
  if (lo < 0) lo *= 1.1;

  const t0 = drawn[0].ts;
  const tSpan = drawn[drawn.length - 1].ts - t0 || 1;
  const x = (ts: number) => ((ts - t0) / tSpan) * w;
  const y = (v: number) => PAD_TOP + ((hi - v) / (hi - lo || 1)) * Math.max(0, h - PAD_TOP - PAD_BOTTOM);
  const line = drawn.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p.apr).toFixed(1)}`).join(" ");
  const zeroY = y(0);
  const area = `${line} L${w.toFixed(1)},${zeroY.toFixed(1)} L0,${zeroY.toFixed(1)} Z`;

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (series.length < 2 || w <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ts = t0 + ((e.clientX - rect.left) / rect.width) * tSpan;
    let best = 0;
    for (let i = 1; i < series.length; i += 1) {
      if (Math.abs(series[i].ts - ts) < Math.abs(series[best].ts - ts)) best = i;
    }
    setHoverIndex(best);
  };

  const hoverX = hovered ? x(hovered.ts) : null;

  if (!plot) {
    return (
      <div className="vault-apr vault-apr-compact">
        <div className="vault-apr-head">
          <div className="predeposit-figure">
            <span className="predeposit-label">{label}</span>
            <span className="vault-apr-total">{fmtPct(headline)}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="vault-apr">
      <div className="vault-apr-head">
        <div className="predeposit-figure">
          <span className="predeposit-label">
            {label}
            {hovered && <span className="vault-apr-time">{fmtTime(hovered.ts)}</span>}
          </span>
          <span className="vault-apr-total">{fmtPct(shown)}</span>
        </div>
      </div>

      <div
        ref={plotRef}
        className="vault-apr-plot"
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverIndex(null)}
      >
        {w > 0 && h > 0 && (
          <svg width={w} height={h} className="vault-apr-svg" aria-hidden="true">
            <path d={area} fill="rgba(170, 174, 207, 0.18)" />
            <line x1={0} x2={w} y1={zeroY} y2={zeroY} stroke="rgba(179, 184, 249, 0.12)" />
            <path d={line} fill="none" stroke="#dfe1f7" strokeOpacity={0.85} strokeWidth={1.25} />
            {hovered && hoverX != null && (
              <>
                <line x1={hoverX} x2={hoverX} y1={PAD_TOP - 6} y2={h} stroke="rgba(224, 232, 253, 0.3)" />
                <circle cx={hoverX} cy={y(hovered.apr)} r={3} fill="#dfe1f7" />
              </>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};

export default VaultAprChart;
