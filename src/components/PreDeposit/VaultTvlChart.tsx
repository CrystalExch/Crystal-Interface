import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { settings } from "../../settings";

const PAD_TOP = 8;
const PAD_BOTTOM = 2;
const REFRESH_MS = 60000;

export type TvlPoint = { ts: number; value: number };

export const formatTvlTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

const parseSeries = (rows: any): TvlPoint[] =>
  (Array.isArray(rows) ? rows : [])
    .map((p: any) => ({ ts: Number(p?.timestamp ?? p?.[0]), value: Number(p?.tvlUsd ?? p?.[1]) }))
    .filter((p) => Number.isFinite(p.ts) && p.ts > 0 && Number.isFinite(p.value))
    .sort((a, b) => a.ts - b.ts);

interface VaultTvlChartProps {
  vaultAddress?: string;
  tvlUsd?: number;
  onHover?: (point: TvlPoint | null) => void;
}

const VaultTvlChart: React.FC<VaultTvlChartProps> = ({ vaultAddress, tvlUsd, onHover }) => {
  const plotRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [history, setHistory] = useState<TvlPoint[]>([]);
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

  useEffect(() => {
    if (!vault) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/vaults/${vault}/history/all`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled) setHistory(parseSeries(body?.series?.tvl));
      } catch {
        return;
      }
    };
    load();
    const interval = window.setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [vault]);

  const series = useMemo<TvlPoint[]>(() => {
    const live = Number(tvlUsd);
    const last = history[history.length - 1];
    if (!(live > 0)) return history;
    const now = Math.floor(Date.now() / 1000);
    if (!last) return [{ ts: now, value: live }];
    return now > last.ts ? [...history, { ts: now, value: live }] : history;
  }, [history, tvlUsd]);

  const hovered = hoverIndex != null && series.length >= 2 ? series[hoverIndex] : null;

  useEffect(() => {
    onHover?.(hovered);
  }, [hovered, onHover]);

  const drawn: TvlPoint[] =
    series.length >= 2
      ? series
      : [
          { ts: 0, value: series[0]?.value ?? 0 },
          { ts: 1, value: series[0]?.value ?? 0 },
        ];

  const { w, h } = size;
  let hi = 0;
  for (const p of drawn) hi = Math.max(hi, p.value);
  if (hi <= 0) hi = 1;
  hi *= 1.06;

  const t0 = drawn[0].ts;
  const tSpan = drawn[drawn.length - 1].ts - t0 || 1;
  const x = (ts: number) => ((ts - t0) / tSpan) * w;
  const y = (v: number) => PAD_TOP + ((hi - v) / hi) * Math.max(0, h - PAD_TOP - PAD_BOTTOM);
  const line = drawn.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const baseY = y(0);
  const area = `${line} L${w.toFixed(1)},${baseY.toFixed(1)} L0,${baseY.toFixed(1)} Z`;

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
    <div className="vault-tvl">
      <div
        ref={plotRef}
        className="vault-tvl-plot"
        onPointerMove={onPointerMove}
        onPointerLeave={() => setHoverIndex(null)}
      >
        {w > 0 && h > 0 && (
          <svg width={w} height={h} className="vault-tvl-svg" aria-hidden="true">
            <path d={area} fill="rgba(170, 174, 207, 0.18)" />
            <line x1={0} x2={w} y1={baseY} y2={baseY} stroke="rgba(179, 184, 249, 0.12)" />
            <path d={line} fill="none" stroke="#dfe1f7" strokeOpacity={0.85} strokeWidth={1.25} />
            {hovered && hoverX != null && (
              <>
                <line x1={hoverX} x2={hoverX} y1={PAD_TOP - 6} y2={h} stroke="rgba(224, 232, 253, 0.3)" />
                <circle cx={hoverX} cy={y(hovered.value)} r={3} fill="#dfe1f7" />
              </>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};

export default VaultTvlChart;
