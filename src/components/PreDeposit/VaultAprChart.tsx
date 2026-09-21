import { useEffect, useId, useMemo, useRef, useState } from "react";
import type React from "react";
import { useLanguage } from "../../contexts/LanguageContext";

const YEAR_SECS = 365 * 86400;
const MIN_WINDOW_SECS = 6 * 3600;
const PAD_TOP = 8;
const PAD_BOTTOM = 2;

export const DEPOSIT_POOL = {
  vaults: ["0x020f863a6212a9ed5caa73a087e62acd371b7334"],
  poolUsd: 3750,
  periodsPerYear: 12,
  closesAt: Date.UTC(2026, 8, 22, 14, 0, 0) / 1000,
};

type AprPoint = { ts: number; base: number | null; boost: number };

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
    return { ts: p.ts, base: elapsed >= MIN_WINDOW_SECS ? (growth - 1) * (YEAR_SECS / elapsed) * 100 : null };
  });
};

const poolBoostAt = (vault: string, ts: number, tvlUsd: number): number => {
  if (!DEPOSIT_POOL.vaults.includes(vault) || ts >= DEPOSIT_POOL.closesAt || !(tvlUsd > 0)) return 0;
  return ((DEPOSIT_POOL.poolUsd * DEPOSIT_POOL.periodsPerYear) / tvlUsd) * 100;
};

const fmtPct = (n: number | null) => (n == null || !Number.isFinite(n) ? "—" : `${n.toFixed(2)}%`);

const fmtTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

interface VaultAprChartProps {
  snapshot: any;
  vaultAddress?: string;
  tvlUsd?: any;
  apyPct?: any;
  apyWindowSecs?: any;
}

const VaultAprChart: React.FC<VaultAprChartProps> = ({ snapshot, vaultAddress, tvlUsd, apyPct, apyWindowSecs }) => {
  const { t } = useLanguage();
  const hatchId = `vault-apr-hatch-${useId().replace(/:/g, "")}`;
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const vault = String(vaultAddress || "").toLowerCase();
  const inPool = DEPOSIT_POOL.vaults.includes(vault);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const series: AprPoint[] = useMemo(() => {
    const base = new Map(baseAprSeries(snapshot?.tvl, snapshot?.pnl).map((p) => [p.ts, p.base]));
    return pairs(snapshot?.tvl)
      .map((p) => ({ ts: p.ts, base: base.get(p.ts) ?? null, boost: poolBoostAt(vault, p.ts, p.value) }))
      .filter((p) => p.base != null || p.boost > 0);
  }, [snapshot, vault]);

  const lastTvl = useMemo(() => {
    const tvl = pairs(snapshot?.tvl);
    return tvl.length > 0 ? tvl[tvl.length - 1].value : 0;
  }, [snapshot]);

  const headlineBase = useMemo(() => {
    for (let i = series.length - 1; i >= 0; i -= 1) {
      if (series[i].base != null) return series[i].base;
    }
    const pct = Number(apyPct);
    const window = Number(apyWindowSecs);
    if (apyPct != null && Number.isFinite(pct) && window >= MIN_WINDOW_SECS) return pct * (YEAR_SECS / window);
    return null;
  }, [series, apyPct, apyWindowSecs]);

  const now = Date.now() / 1000;
  const liveTvl = Number(tvlUsd) > 0 ? Number(tvlUsd) : lastTvl;
  const headlineBoost = poolBoostAt(vault, now, liveTvl);
  const poolClosed = inPool && now >= DEPOSIT_POOL.closesAt;

  const drawn: AprPoint[] =
    series.length >= 2
      ? series
      : [
          { ts: 0, base: headlineBase, boost: headlineBoost },
          { ts: 1, base: headlineBase, boost: headlineBoost },
        ];
  const hovered = hoverIndex != null && series.length >= 2 ? series[hoverIndex] : null;
  const shownBase = hovered ? hovered.base : headlineBase;
  const shownBoost = hovered ? hovered.boost : headlineBoost;
  const shownTotal = shownBase == null && shownBoost === 0 ? null : (shownBase ?? 0) + shownBoost;

  const { w, h } = size;
  let hi = 0;
  let lo = 0;
  for (const p of drawn) {
    const b = p.base ?? 0;
    hi = Math.max(hi, Math.max(b, 0) + p.boost, b);
    lo = Math.min(lo, b);
  }
  if (hi <= 0) hi = 1;
  hi *= 1.04;
  if (lo < 0) lo *= 1.1;

  const t0 = drawn[0].ts;
  const tSpan = drawn[drawn.length - 1].ts - t0 || 1;
  const x = (ts: number) => ((ts - t0) / tSpan) * w;
  const y = (v: number) => PAD_TOP + ((hi - v) / (hi - lo || 1)) * Math.max(0, h - PAD_TOP - PAD_BOTTOM);
  const path = (pts: { ts: number; v: number }[]) =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");

  const floor = drawn.map((p) => ({ ts: p.ts, v: Math.max(p.base ?? 0, 0) }));
  const ceiling = drawn.map((p) => ({ ts: p.ts, v: Math.max(p.base ?? 0, 0) + p.boost }));
  const baseLine = drawn.map((p) => ({ ts: p.ts, v: p.base ?? 0 }));
  const totalLine = drawn.map((p) => ({ ts: p.ts, v: (p.base ?? 0) + p.boost }));
  const zeroY = y(0);
  const baseArea = `${path(baseLine)} L${w.toFixed(1)},${zeroY.toFixed(1)} L0,${zeroY.toFixed(1)} Z`;
  const boostArea = `${path(ceiling)} ${[...floor]
    .reverse()
    .map((p) => `L${x(p.ts).toFixed(1)},${y(p.v).toFixed(1)}`)
    .join(" ")} Z`;
  const hasBase = drawn.some((p) => p.base != null && p.base !== 0);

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

  return (
    <div className="vault-apr">
      <div className="vault-apr-head">
        <div className="predeposit-figure">
          <span className="predeposit-label">
            {t("vaultApr")}
            {hovered && <span className="vault-apr-time">{fmtTime(hovered.ts)}</span>}
          </span>
          <span className="vault-apr-total">{fmtPct(shownTotal)}</span>
        </div>
        <dl className="vault-apr-legend">
          <div className="vault-apr-legend-row">
            <dt className="predeposit-label">
              <i className="vault-apr-swatch is-base" aria-hidden="true" />
              {t("vaultBaseApr")}
            </dt>
            <dd>{fmtPct(shownBase)}</dd>
          </div>
          {inPool && (
            <div className="vault-apr-legend-row">
              <dt className="predeposit-label">
                <i className="vault-apr-swatch is-boost" aria-hidden="true" />
                {t("vaultBoostApr")}
              </dt>
              <dd className="vault-apr-boost-value">
                {poolClosed && !hovered ? t("vaultBoostClosed") : `+${fmtPct(shownBoost)}`}
              </dd>
            </div>
          )}
        </dl>
      </div>

      <div
        ref={plotRef}
        className="vault-apr-plot"
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverIndex(null)}
      >
        {w > 0 && h > 0 && (
          <svg width={w} height={h} className="vault-apr-svg" aria-hidden="true">
            <defs>
              <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="rgba(170, 174, 207, 0.06)" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(170, 174, 207, 0.3)" strokeWidth="1.5" />
              </pattern>
            </defs>
            <path d={boostArea} fill={`url(#${hatchId})`} />
            <path d={baseArea} fill="rgba(170, 174, 207, 0.38)" />
            <line x1={0} x2={w} y1={zeroY} y2={zeroY} stroke="rgba(179, 184, 249, 0.12)" />
            <path d={path(totalLine)} fill="none" stroke="#dfe1f7" strokeOpacity={0.85} strokeWidth={1.25} />
            {hasBase && <path d={path(baseLine)} fill="none" stroke="#aaaecf" strokeWidth={1.25} />}
            {hovered && hoverX != null && (
              <>
                <line x1={hoverX} x2={hoverX} y1={PAD_TOP - 6} y2={h} stroke="rgba(224, 232, 253, 0.3)" />
                {shownTotal != null && <circle cx={hoverX} cy={y(shownTotal)} r={3} fill="#dfe1f7" />}
                {shownBase != null && <circle cx={hoverX} cy={y(shownBase)} r={3} fill="#aaaecf" />}
              </>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};

export default VaultAprChart;
