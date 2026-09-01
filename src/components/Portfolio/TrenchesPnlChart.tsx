import { useLanguage } from '../../contexts/LanguageContext';
import React, { useRef, useState } from 'react';

import './TrenchesPnlChart.css';

// the chart spans this many calendar days so its x axis is time proportional
// and every point lines up with the day of the same date on the calendar
const WINDOW_DAYS = 30;

export const TrenchesPnlChart: React.FC<{ dailyPnl: Record<string, any>; monUsdPrice: number }> = ({ dailyPnl, monUsdPrice }) => {
  const { t } = useLanguage();

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  if (Object.keys(dailyPnl).length === 0) {
    return <div className="trenches-pnl-placeholder">{t('noTradingData')}</div>;
  }

  // every calendar day in the window, not only the days that have a row. the
  // map holds trading days alone, so taking its last 30 entries stretched an
  // arbitrary span across the axis and put dates where the calendar has none
  const days: string[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  for (let i = WINDOW_DAYS - 1; i >= 0; i--) {
    const d = new Date(cursor);
    d.setDate(cursor.getDate() - i);
    days.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }

  // cumulative realized pnl as a smooth area line rather than per-day bars,
  // which read as visual noise at this size
  let cum = 0;
  const points = days.map((date) => {
    const v: any = dailyPnl[date];
    const daily = Number(v?.realized ?? 0) * monUsdPrice;
    cum += daily;
    return { date, daily, cum, trades: Number(v?.trades ?? 0) };
  });

  const vals = points.map((p) => p.cum);
  // symmetric around zero so the zero line always sits dead centre: an all
  // negative window used to pin zero to the top edge and read as a chart with
  // no baseline at all
  const bound = Math.max(Math.abs(Math.min(0, ...vals)), Math.abs(Math.max(0, ...vals))) || 1;
  const min = -bound;
  const range = 2 * bound;
  const xPct = (i: number) => (i / (points.length - 1)) * 100;
  const ySvg = (v: number) => 38 - ((v - min) / range) * 34;
  const yZero = ySvg(0);
  const pts = vals.map((v, i) => `${xPct(i).toFixed(2)},${ySvg(v).toFixed(2)}`);
  const line = `M${pts.join(' L')}`;
  const net = vals[vals.length - 1] >= 0;
  const color = net ? 'rgb(67, 254, 154)' : 'rgb(247, 127, 125)';
  const fill = net ? 'rgba(67, 254, 154, 0.10)' : 'rgba(247, 127, 125, 0.10)';

  const onMove = (e: React.MouseEvent) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(frac * (points.length - 1)));
  };

  const hover = hoverIdx != null ? points[Math.min(hoverIdx, points.length - 1)] : null;
  const hoverLeft = hoverIdx != null ? xPct(Math.min(hoverIdx, points.length - 1)) : 0;
  const hoverTop = hover ? (ySvg(hover.cum) / 40) * 100 : 0;
  const fmtUsd = (v: number) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;
  const fmtDate = (d: string) => (d.length >= 10 ? `${d.slice(5, 7)}/${d.slice(8, 10)}` : d);

  return (
    <div
      ref={boxRef}
      className="trenches-pnl-hover-layer"
      onMouseMove={onMove}
      onMouseLeave={() => setHoverIdx(null)}
    >
      {/* absolute fill: with height:100% in the sub-1020px column layout
          (height:auto chain) the svg fell back to its intrinsic 100:40
          aspect and inflated the section */}
      <svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      >
        <path d={`${line} L100,${yZero.toFixed(2)} L0,${yZero.toFixed(2)} Z`} fill={fill} stroke="none" />
        <line
          x1="0"
          y1={yZero.toFixed(2)}
          x2="100"
          y2={yZero.toFixed(2)}
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
          strokeDasharray="2 2"
          vectorEffect="non-scaling-stroke"
        />
        <path d={line} fill="none" stroke={color} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
      </svg>
      {hover && (
        <>
          <div className="trenches-pnl-hover-line" style={{ left: `${hoverLeft}%` }} />
          <div
            className="trenches-pnl-hover-dot"
            style={{ left: `${hoverLeft}%`, top: `${hoverTop}%`, borderColor: color }}
          />
          <div
            className="trenches-pnl-tooltip"
            style={{ left: `${Math.min(84, Math.max(16, hoverLeft))}%` }}
          >
            <div className="trenches-pnl-tooltip-date">{hover.date ? fmtDate(hover.date) : 'start'}</div>
            <div className={`trenches-pnl-tooltip-value ${hover.cum >= 0 ? 'positive' : 'negative'}`}>
              {fmtUsd(hover.cum)}
            </div>
            {hover.date && (
              <div className="trenches-pnl-tooltip-daily">
                {fmtUsd(hover.daily)} {t('on')} {hover.trades} {t('trade2')}{hover.trades === 1 ? '' : 's'}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
