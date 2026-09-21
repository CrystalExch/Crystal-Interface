import { useId } from 'react';

const VaultPerformanceChart = ({ series, className = '' }: { series: any; className?: string }) => {
  const gradientId = `vault-perf-${useId().replace(/:/g, "")}`;
  const pts = (Array.isArray(series) ? series : [])
    .map((p: any) => ({ ts: Number(p?.[0]), value: Number(p?.[1]) }))
    .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.value))
    .sort((a, b) => a.ts - b.ts);
  if (pts.length < 2) return <div className={`vault-perf-chart ${className}`} aria-hidden="true" />;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.value < lo) lo = p.value;
    if (p.value > hi) hi = p.value;
  }
  const mid = (lo + hi) / 2;
  const minSpan = Math.max(Math.abs(mid) * 0.02, 1e-9);
  if (hi - lo < minSpan) {
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const t0 = pts[0].ts;
  const tSpan = pts[pts.length - 1].ts - t0 || 1;
  const x = (ts: number) => (((ts - t0) / tSpan) * 100).toFixed(2);
  const y = (v: number) => (38 - ((v - lo) / (hi - lo)) * 24).toFixed(2);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.ts)},${y(p.value)}`).join(" ");
  const color = pts[pts.length - 1].value >= pts[0].value ? "#aaaecf" : "rgb(235, 112, 112)";
  return (
    <svg className={`vault-perf-chart ${className}`} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.16} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L100,40 L0,40 Z`} fill={`url(#${gradientId})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeOpacity={0.6}
        strokeWidth={1.25}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

export default VaultPerformanceChart;
