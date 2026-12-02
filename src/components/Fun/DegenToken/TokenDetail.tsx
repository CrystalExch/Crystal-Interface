import React, { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { createPublicClient, http, parseUnits } from 'viem';
import { settings } from '../../../settings';
import { resolveCore } from '../../../utils/cores';
import { CrystalRouterAbi } from '../../../abis/CrystalRouterAbi';
import { useSharedContext } from '../../../contexts/SharedContext';
import { useLanguage } from '../../../contexts/LanguageContext';
import { subscribeBackendChannel } from '../../../utils/backendSocket';
import { formatSubscript } from '../../../utils/numberDisplayFormat';

import defaultPfp from '../../../assets/leaderboard_default.png';
import { useWalletPopup } from '../../MemeTransactionPopup/useWalletPopup';
import AnimatedNumber from '../AnimatedNumber';
import type { Format } from '@number-flow/react';

import './TokenDetail.css';
import SlippageSettingsPopup from './SlippageSettingsPopup/SlippageSettingsPopup';
import { ArrowLeft, ExternalLink } from 'lucide-react';

interface TokenDetailProps {
  onBuy?: (...args: any[]) => Promise<unknown>;
  onSell?: (...args: any[]) => Promise<unknown>;
  account: { connected: boolean; address: string; chainId: number };
  setChain: () => void;
  setpopup?: (popup: number) => void;
  terminalQueryData: any;
  terminalRefetch: any;
  walletTokenBalances: any;
  monUsdPrice: any;
  token: any;
  selectedInterval: any;
  setSelectedInterval: any;
  holders: any;
  chartData: any;
  trades: any;
  realtimeCallbackRef: any;
  selectedIntervalRef: any;
  tokenMissing?: boolean;
}

const TOTAL_SUPPLY = 1e9;
const LAUNCH_PRICE_WAD = 937.5;
const BOARD_SLIPPAGE_KEY = 'crystal_board_slippage';
const BOARD_TIP_KEY = 'crystal_board_tip';

const loadBoardSlippage = (): string => {
  try {
    const stored = localStorage.getItem(BOARD_SLIPPAGE_KEY);
    if (stored) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 100) return stored;
    }
  } catch { }
  return '2';
};

const loadBoardTip = (): string => {
  try {
    const stored = localStorage.getItem(BOARD_TIP_KEY);
    if (stored) {
      const parsed = Number(stored);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10000) return stored;
    }
  } catch { }
  return '50';
};

const saveBoardTip = (value: string): void => {
  try {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10000) {
      localStorage.setItem(BOARD_TIP_KEY, value);
    }
  } catch { }
};

const saveBoardSlippage = (value: string): void => {
  try {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 100) {
      localStorage.setItem(BOARD_SLIPPAGE_KEY, value);
    }
  } catch { }
};

type SocialKind = 'x' | 'telegram' | 'discord' | 'web';

const classifySocial = (raw: string): { kind: SocialKind; url: string } | null => {
  const value = String(raw || '').trim();
  if (!value) return null;
  const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
  if (!host) return null;
  if (host === 'x.com' || host === 'twitter.com') return { kind: 'x', url };
  if (host === 't.me' || host === 'telegram.me' || host === 'telegram.org') return { kind: 'telegram', url };
  if (host.endsWith('discord.com') || host.endsWith('discord.gg')) return { kind: 'discord', url };
  return { kind: 'web', url };
};

const SOCIAL_ICONS: Record<SocialKind, React.ReactNode> = {
  x: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  ),
  telegram: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.94 4.6l-3.02 14.24c-.23 1-.83 1.25-1.67.78l-4.62-3.4-2.23 2.14c-.25.25-.45.45-.92.45l.33-4.66 8.5-7.68c.37-.33-.08-.51-.57-.18L7.24 13.2 2.7 11.78c-.99-.31-1-.99.21-1.46l17.75-6.84c.82-.3 1.54.2 1.28 1.12z" />
    </svg>
  ),
  discord: (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.369a19.79 19.79 0 00-4.885-1.515.074.074 0 00-.079.037c-.21.375-.444.864-.608 1.249a18.27 18.27 0 00-5.487 0 12.64 12.64 0 00-.617-1.25.077.077 0 00-.079-.036A19.736 19.736 0 003.677 4.37a.07.07 0 00-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 00.031.057 19.9 19.9 0 005.993 3.03.078.078 0 00.084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 00-.041-.106 13.107 13.107 0 01-1.872-.892.077.077 0 01-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 01.077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 01.078.009c.12.099.246.198.373.292a.077.077 0 01-.006.127c-.598.35-1.22.645-1.873.891a.077.077 0 00-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 00.084.028 19.839 19.839 0 006.002-3.03.077.077 0 00.032-.056c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 00-.031-.028zM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.42 2.157-2.42 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.955 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.42 2.157-2.42 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.419-2.157 2.419z" />
    </svg>
  ),
  web: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18" />
    </svg>
  ),
};

const CURVE_INITIAL_TOKEN_RESERVE = 1000000000000000000000000000n;
const CURVE_SELLABLE_TOKENS = 800000000000000000000000000n;

const deriveBondingProgress = (token: any): number | null => {
  if (token?.source !== 'crystal' || token?.status === 'graduated') return null;
  const reserve = token?.reserveBase;
  if (typeof reserve !== 'bigint' || reserve <= 0n || reserve > CURVE_INITIAL_TOKEN_RESERVE) return null;
  const sold = CURVE_INITIAL_TOKEN_RESERVE - reserve;
  const pct = Number((sold * 1000000n) / CURVE_SELLABLE_TOKENS) / 10000;
  if (!Number.isFinite(pct)) return null;
  return Math.min(Math.max(pct, 0), 100);
};
const RESOLUTION_SECS: Record<string, number> = {
  '1s': 1,
  '5s': 5,
  '15s': 15,
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14400,
  '12h': 43200,
  '1d': 86400,
  '1w': 604800,
};

const DETAIL_CHART_RESOLUTIONS = ['1m', '5m', '15m', '1h', '4h'] as const;

const loadDisplayUsd = (): boolean => {
  try {
    return localStorage.getItem('crystal_fun_currency') === 'usd';
  } catch { }
  return false;
};

const chartKeyResolution = (interval: string): string => {
  if (interval.endsWith('s')) return interval.slice(0, -1).toUpperCase() + 'S';
  return (DETAIL_CHART_RESOLUTIONS as readonly string[]).includes(interval) ? interval : '1m';
};

const terminalChartKeyResolution = (interval: string): string => {
  const resolution = chartKeyResolution(interval);
  if (resolution.endsWith('S')) return resolution;
  if (resolution === '1d') return '1D';
  if (resolution.endsWith('h')) return String(Number(resolution.slice(0, -1)) * 60);
  return resolution.slice(0, -1);
};

const formatStatic = (value: number, format?: Format, prefix = '', suffix = '') => {
  if (!Number.isFinite(value)) return `${prefix}0${suffix}`;
  return `${prefix}${new Intl.NumberFormat(undefined, format).format(value)}${suffix}`;
};

const amountNumberFormat = (v: number): Format => {
  const a = Math.abs(Number(v) || 0);
  if (a === 0) return { maximumFractionDigits: 2 };
  if (a >= 1e4) return { notation: 'compact', maximumFractionDigits: 1 };
  if (a >= 1) return { maximumFractionDigits: 2 };
  const exponent = Math.floor(Math.log10(a));
  const decimals = Math.min(8, Math.max(2, -exponent + 2));
  return { maximumFractionDigits: decimals };
};

const SCRUB_ROLL_MS = 120;

const MCAP_NUMBER_FORMAT: Format = { notation: 'compact', maximumFractionDigits: 1 };
const USD_COMPACT_FORMAT: Format = { notation: 'compact', maximumFractionDigits: 1 };
const PERCENT_FORMAT_1DP: Format = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
const PERCENT_FORMAT_2DP: Format = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

const priceNumberFormat = (p: number): Format => {
  if (!Number.isFinite(p) || p <= 0) return { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  if (p >= 1e4) return { notation: 'compact', maximumFractionDigits: 2 };
  if (p >= 1) return { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const exponent = Math.floor(Math.log10(p));
  const decimals = Math.min(20, Math.max(2, -exponent + 3));
  return { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
};

const subscriptPriceLabel = (p: number): string => {
  if (!Number.isFinite(p) || p <= 0) return '0.00';
  const exponent = Math.floor(Math.log10(p));
  const decimals = Math.min(20, Math.max(2, -exponent + 3));
  return formatSubscript(p.toFixed(decimals));
};

const GAS_RESERVE_MON = 0.35;

const QUOTE_PROBE_ACCOUNT = '0x000000000000000000000000000000000000dEaD' as `0x${string}`;

const sanitizeTradeInput = (raw: string): string => {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
};

const formatTradeAmount = (amount: number): string => {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const decimals = amount >= 1 ? 2 : 6;
  const scale = 10 ** decimals;
  const floored = Math.floor(amount * scale) / scale;
  if (floored <= 0) return '';
  return floored.toFixed(decimals).replace(/\.?0+$/, '');
};

const timeAgoLabel = (timestamp: number, compact = false): string => {
  const secondsAgo = Math.max(0, Date.now() / 1000 - timestamp);
  const suffix = compact ? '' : ' ago';
  if (secondsAgo < 60) return `${Math.floor(secondsAgo)}s${suffix}`;
  if (secondsAgo < 3600) return `${Math.floor(secondsAgo / 60)}m${suffix}`;
  if (secondsAgo < 86400) return `${Math.floor(secondsAgo / 3600)}h${suffix}`;
  if (secondsAgo < 604800) return `${Math.floor(secondsAgo / 86400)}d${suffix}`;
  if (secondsAgo < 2592000) return `${Math.floor(secondsAgo / 604800)}w${suffix}`;
  return `${Math.floor(secondsAgo / 2592000)}mo${suffix}`;
};

const LiveTimeAgo: React.FC<{ timestamp: number; compact?: boolean }> = ({ timestamp, compact }) => {
  const [label, setLabel] = useState(() => timeAgoLabel(timestamp, compact));

  useEffect(() => {
    if (!timestamp) return;
    let timer: any;
    const tick = () => {
      setLabel(timeAgoLabel(timestamp, compact));
      const age = Math.max(0, Date.now() / 1000 - timestamp);
      const next = age < 60 ? 1000 : age < 3600 ? 15000 : 60000;
      timer = setTimeout(tick, next);
    };
    tick();
    return () => clearTimeout(timer);
  }, [timestamp, compact]);

  return <>{label}</>;
};

const CHART_SKELETON_PATH =
  'M0,190 C120,150 180,140 300,175 C380,200 420,215 480,180 C560,135 600,110 680,140 C760,170 800,185 860,150 C920,115 950,95 1000,105';

const ChartSkeleton: React.FC = () => {
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" className="detail-line-chart-svg" aria-hidden="true">
      <defs>
        <linearGradient id="detailChartSkeletonFill" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.04)" />
          <stop offset="50%" stopColor="rgba(255, 255, 255, 0.16)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0.04)" />
          {!reduceMotion && (
            <animateTransform
              attributeName="gradientTransform"
              type="translate"
              from="-1 0"
              to="1 0"
              dur="1.6s"
              repeatCount="indefinite"
            />
          )}
        </linearGradient>
      </defs>
      <path d={`${CHART_SKELETON_PATH} L1000,300 L0,300 Z`} fill="url(#detailChartSkeletonFill)" />
      <path
        d={CHART_SKELETON_PATH}
        fill="none"
        stroke="rgba(255, 255, 255, 0.4)"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

type ChartCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  monUsd?: number;
};

const LAUNCH_PRICE_NATIVE = LAUNCH_PRICE_WAD / 1e9;

const MIN_RANGE_FRACTION = 0.04;
const RANGE_PADDING = 0.1;

const TokenPriceLineChart: React.FC<{
  candles: ChartCandle[];
  onHoverCandleChange: (candle: ChartCandle | null) => void;
  hoverLabel?: string | null;
  createdMs?: number | null;
  launchPrice?: number | null;
  viewKey?: string;
}> = ({ candles: rawCandles, onHoverCandleChange, hoverLabel, createdMs, launchPrice, viewKey }) => {
  const candles = useMemo<ChartCandle[]>(() => {
    const base = Array.isArray(rawCandles) ? rawCandles.filter((c) => Number.isFinite(c?.close)) : [];
    const seedPrice = Number(launchPrice ?? LAUNCH_PRICE_NATIVE);
    if (seedPrice <= 0) return base;
    const out = [...base];
    const anchorFrom = base.length > 0 ? base[0].time : (createdMs || Date.now());
    let step = 1;
    while (out.length < 3) {
      const at = anchorFrom - step * 60_000;
      out.unshift({ time: at, open: seedPrice, high: seedPrice, low: seedPrice, close: seedPrice });
      step += 1;
    }
    return out;
  }, [rawCandles, createdMs, launchPrice]);

  const width = 1000;
  const height = 300;
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const coordsRef = useRef<{ x: number; y: number }[]>([]);
  const pinnedRightRef = useRef(true);
  const dragRef = useRef<{ startX: number; startScroll: number; moved: boolean } | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [dotScale, setDotScale] = useState<{ sx: number; sy: number }>({ sx: 1, sy: 1 });
  const [viewport, setViewport] = useState({ left: 0, width: 0, total: 0 });
  const allCloses = candles.map((c) => c.close).filter((n) => Number.isFinite(n));
  const pxPerPoint = 16;
  const minWidthPx = Math.max(1, candles.length) * pxPerPoint;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (pinnedRightRef.current) {
      el.scrollLeft = el.scrollWidth;
      setViewport({ left: el.scrollLeft, width: el.clientWidth, total: el.scrollWidth });
    }
  }, [candles.length, minWidthPx]);

  useEffect(() => {
    pinnedRightRef.current = true;
    setHoverIndex(null);
    const el = scrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
      setViewport({ left: el.scrollLeft, width: el.clientWidth, total: el.scrollWidth });
    }
  }, [viewKey]);

  useEffect(() => {
    const scroll = scrollRef.current;
    const inner = innerRef.current;
    if (!scroll || !inner) return;
    const update = () => setViewport({ left: scroll.scrollLeft, width: scroll.clientWidth, total: scroll.scrollWidth });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [candles.length, minWidthPx]);

  useEffect(() => {
    if (hoverIndex === null) return;
    onHoverCandleChange(candles[hoverIndex] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles]);

  const positionLabel = useCallback((pointX: number | null) => {
    const label = labelRef.current;
    const scroll = scrollRef.current;
    const inner = innerRef.current;
    if (!label || !scroll || !inner || pointX === null) return;
    const contentWidth = inner.clientWidth || scroll.clientWidth;
    const center = (pointX / width) * contentWidth;
    const half = label.offsetWidth / 2;
    const edge = 6;
    const min = scroll.scrollLeft + half + edge;
    const max = scroll.scrollLeft + scroll.clientWidth - half - edge;
    const clamped = max <= min ? scroll.scrollLeft + scroll.clientWidth / 2 : Math.min(Math.max(center, min), max);
    label.style.left = `${clamped}px`;
  }, []);

  useLayoutEffect(() => {
    if (hoverIndex === null) return;
    positionLabel(coordsRef.current[hoverIndex]?.x ?? null);
  }, [hoverIndex, hoverLabel, positionLabel]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRightRef.current = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setViewport({ left: el.scrollLeft, width: el.clientWidth, total: el.scrollWidth });
    if (hoverIndex !== null) positionLabel(coordsRef.current[hoverIndex]?.x ?? null);
  };

  const setHover = (index: number | null) => {
    setHoverIndex(index);
    onHoverCandleChange(index === null ? null : candles[index] ?? null);
  };

  const syncDotScale = (rect: DOMRect) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = rect.width / width;
    const sy = rect.height / height;
    setDotScale((prev) => (Math.abs(prev.sx - sx) > 0.01 || Math.abs(prev.sy - sy) > 0.01 ? { sx, sy } : prev));
  };

  const handleMove = (event: React.MouseEvent<SVGSVGElement>) => {
    if (candles.length < 2 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    syncDotScale(rect);
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (candles.length - 1)));
  };

  const handleTouchMove = (event: React.TouchEvent<SVGSVGElement>) => {
    if (candles.length < 2 || !svgRef.current) return;
    const touch = event.touches[0];
    if (!touch) return;
    const rect = svgRef.current.getBoundingClientRect();
    syncDotScale(rect);
    const ratio = Math.min(1, Math.max(0, (touch.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (candles.length - 1)));
  };

  const handleDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    dragRef.current = { startX: event.clientX, startScroll: el.scrollLeft, moved: false };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch { }
  };

  const handleDragMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = scrollRef.current;
    if (!drag || !el) return;
    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > 3) drag.moved = true;
    el.scrollLeft = drag.startScroll - dx;
  };

  const handleDragEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch { }
  };

  if (allCloses.length < 2) {
    return (
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="detail-line-chart-svg" aria-hidden="true">
        {allCloses.length === 1 && (
          <circle cx={width / 2} cy={height / 2} r={5} fill="currentColor" />
        )}
      </svg>
    );
  }

  const visibleStart = viewport.total > 0 ? Math.max(0, Math.floor((viewport.left / viewport.total) * (candles.length - 1))) : 0;
  const visibleEnd = viewport.total > 0 ? Math.min(candles.length, Math.ceil(((viewport.left + viewport.width) / viewport.total) * (candles.length - 1)) + 1) : candles.length;
  const closes = candles.slice(visibleStart, visibleEnd).map((c) => c.close).filter((n) => Number.isFinite(n));
  const rawMin = Math.min(...closes);
  const rawMax = Math.max(...closes);
  const mid = (rawMin + rawMax) / 2 || rawMax || 1;
  const span = Math.max(rawMax - rawMin, Math.abs(mid) * MIN_RANGE_FRACTION);
  const padded = span * (1 + RANGE_PADDING);
  const min = mid - padded / 2;
  const range = padded || 1;

  const coords = candles.map((c, i) => ({
    x: (i / (candles.length - 1)) * width,
    y: height - ((c.close - min) / range) * height,
  }));

  const path = coords.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const hovered = hoverIndex !== null && hoverIndex < coords.length ? coords[hoverIndex] : null;
  coordsRef.current = coords;

  const dotRx = Math.max(2.2, 4 / (dotScale.sx || 1));
  const dotRy = Math.max(2.2, 4 / (dotScale.sy || 1));

  return (
    <div
      ref={scrollRef}
      className="detail-line-chart-scroll"
      onScroll={handleScroll}
      onPointerDown={handleDragStart}
      onPointerMove={handleDragMove}
      onPointerUp={handleDragEnd}
      onPointerLeave={handleDragEnd}
    >
    <div ref={innerRef} className="detail-line-chart-scroll-inner" style={{ minWidth: `${minWidthPx}px` }}>
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="detail-line-chart-svg detail-line-chart-svg-scrollable"
      onMouseMove={handleMove}
      onMouseLeave={() => setHover(null)}
      onTouchStart={handleTouchMove}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => setHover(null)}
      style={{ touchAction: 'pan-x' }}
    >
      <polyline
        points={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {hovered && (
        <>
          <line
            x1={hovered.x}
            y1={0}
            x2={hovered.x}
            y2={height}
            stroke="rgba(255, 255, 255, 0.35)"
            strokeWidth={1}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          <ellipse cx={hovered.x} cy={hovered.y} rx={dotRx} ry={dotRy} fill="#fff" />
        </>
      )}
    </svg>
    {hovered && hoverLabel && (
      <div
        ref={labelRef}
        className="detail-chart-hover-time detail-chart-hover-time-follow"
        style={{ left: `${(hovered.x / width) * 100}%` }}
      >
        {hoverLabel}
      </div>
    )}
    </div>
    </div>
  );
};

const CopyableAddress: React.FC<{
  address?: string | null;
  className?: string;
  truncate?: { start: number; end: number };
  labelPrefix?: string;
}> = ({ address, className, truncate = { start: 6, end: 4 }, labelPrefix }) => {

  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [copyTooltipVisible, setCopyTooltipVisible] = useState(false);
  const [showHoverTooltip, setShowHoverTooltip] = useState(false);

  if (!address) return <span className={className}>{labelPrefix ?? ''}Unknown</span>;

  const short = `${address.slice(0, truncate.start)}...${address.slice(-truncate.end)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = address;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } finally {
      setCopied(true);
      setCopyTooltipVisible(true);
      setShowHoverTooltip(false);
      setTimeout(() => {
        setCopied(false);
        setCopyTooltipVisible(false);
      }, 1200);
    }
  };

  return (
    <span className="copyable-address-wrap">
      {labelPrefix ? <span className="copyable-address-label">{labelPrefix.trim()}</span> : null}
      <span className="copyable-address-anchor">
        <button
          type="button"
          onClick={copy}
          onMouseEnter={() => !copyTooltipVisible && setShowHoverTooltip(true)}
          onMouseLeave={() => setShowHoverTooltip(false)}
          className={className ? `${className} copyable-address` : 'copyable-address'}
          aria-label={t('boardCopyAddress')}
        >
          {short}
        </button>

        {copyTooltipVisible && (
          <div className="wallet-popup-copy-tooltip">
            {t('boardCopied')}
          </div>
        )}
        {!copyTooltipVisible && showHoverTooltip && (
          <div className="wallet-popup-hover-tooltip">
            {t('boardCopyAddress')}
          </div>
        )}
      </span>
    </span>
  );
};

const TokenDetail: React.FC<TokenDetailProps> = ({
  onBuy,
  onSell,
  account,
  setChain,
  setpopup,
  walletTokenBalances,
  monUsdPrice,
  token,
  selectedInterval,
  setSelectedInterval,
  holders,
  chartData,
  trades,
  realtimeCallbackRef,
  selectedIntervalRef,
  tokenMissing,
}) => {
  const { tokenAddress } = useParams<{ tokenAddress: string }>();
  const navigate = useNavigate();
  const { activechain } = useSharedContext();
  const { t } = useLanguage();

  useEffect(() => {
    document.querySelector('.app-container')?.scrollTo({ top: 0, behavior: 'auto' });
  }, [tokenAddress]);

  useEffect(() => {
    setSelectedInterval('1m');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenAddress]);

  const walletPopup = useWalletPopup();
  const [activeTab, setActiveTab] = useState<'trades' | 'holders'>('trades');
  const [holderSearch, setHolderSearch] = useState('');
  const [remoteHolders, setRemoteHolders] = useState<{ rows: any[]; total: number } | null>(null);

  useEffect(() => {
    if (activeTab !== 'holders' || !tokenAddress) return;
    const term = holderSearch.trim();
    let cancelled = false;

    const load = async () => {
      try {
        const params = new URLSearchParams({ limit: '50', offset: '0', sort: 'balance' });
        if (term) params.set('q', term);
        const res = await fetch(`${settings.backend}/holders/${tokenAddress.toLowerCase()}?${params}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        const list = Array.isArray(body?.holders) ? body.holders : (Array.isArray(body) ? body : null);
        if (!list) throw new Error('shape');
        if (cancelled) return;
        const rows = list.map((p: any) => {
          const balance = Number(p.tokens ?? p.balance_token ?? 0) / 1e18;
          return {
            address: p.account?.id ?? p.address ?? '',
            balance,
            tokenNet: balance,
            valueNet: Number(p.total_pnl_native ?? 0),
          };
        });
        setRemoteHolders({ rows, total: Number(body?.total ?? rows.length) });
      } catch {
        if (!cancelled) setRemoteHolders(null);
      }
    };

    const delay = term ? 250 : 0;
    const timer = setTimeout(load, delay);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeTab, tokenAddress, holderSearch]);
  const explorer = settings.chainConfig[activechain]?.explorer;
  const [tradeAmount, setTradeAmount] = useState('');
  const [isAmountInputFocused, setIsAmountInputFocused] = useState(false);
  const [amountDisplaySource, setAmountDisplaySource] = useState<'type' | 'preset'>('type');
  const amountAnimTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setTradeAmountFromPreset = useCallback((value: string) => {
    setTradeAmount(value);
    setAmountDisplaySource('preset');
    if (amountAnimTimeoutRef.current) clearTimeout(amountAnimTimeoutRef.current);
    // safety net only — the real swap-back happens on NumberFlow's
    // onAnimationsFinish so it never cuts away mid-roll
    amountAnimTimeoutRef.current = setTimeout(() => setAmountDisplaySource('type'), 2000);
  }, []);

  // grouped with commas while resting (matches the preset roll animation's
  // formatting) so they don't visibly vanish right after a preset click;
  // switches to the raw value the instant the field is focused so typing
  // never has to fight cursor-position math around inserted commas
  const displayedTradeAmount = (() => {
    if (isAmountInputFocused || !tradeAmount) return tradeAmount;
    const num = Number(tradeAmount);
    return Number.isFinite(num) ? num.toLocaleString(undefined, { maximumFractionDigits: 8 }) : tradeAmount;
  })();

  useEffect(() => () => {
    if (amountAnimTimeoutRef.current) clearTimeout(amountAnimTimeoutRef.current);
  }, []);
  const [tradeType, setTradeType] = useState<'buy' | 'sell'>('buy');
  const loading = !token || !token.id;
  const [isSigning, setIsSigning] = useState(false);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [slippageTooltipVisible, setSlippageTooltipVisible] = useState(false);
  const [terminalTooltipVisible, setTerminalTooltipVisible] = useState(false);
  const [showTerminalHint, setShowTerminalHint] = useState(false);
  const [terminalHintShift, setTerminalHintShift] = useState(0);
  const terminalHintRef = useRef<HTMLDivElement>(null);
  const [slippagePct, setSlippagePct] = useState(loadBoardSlippage);
  const [txSpeed, setTxSpeed] = useState<'Fast' | 'Turbo' | 'Ultra'>('Turbo');
  const [frontRunProt, setFrontRunProt] = useState(false);
  const [tipAmount, setTipAmount] = useState(loadBoardTip);
  const ethToken = settings.chainConfig[activechain]?.eth;
  const [imageError, setImageError] = useState(false);

  const [priceStats, setPriceStats] = useState({
    ath: 0,
    change5m: 0,
    change1h: 0,
    change6h: 0,
    change24h: 0,
    vol24hUsd: 0,
  });

  const changeBaselineRef = useRef({ p5m: 0, p1h: 0, p6h: 0, p24h: 0 });
  const statsWsAtRef = useRef(0);

  const [userPosition, setUserPosition] = useState<{
    tokens: number;
    valueNative: number;
    pnlNative: number;
    pnlPct: number;
  } | null>(null);

  useEffect(() => {
    const addr = String(account?.address || '').toLowerCase();
    const tok = String(tokenAddress || '').toLowerCase();
    setUserPosition(null);
    if (!addr || !tok) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/fun/user/${addr}?token=${tok}`, { cache: 'no-store' });
        if (!res.ok) return;
        const body = await res.json();
        const p = (body?.positions || []).find(
          (row: any) => String(row?.token || '').toLowerCase() === tok,
        );
        if (cancelled) return;
        if (!p) {
          setUserPosition({ tokens: 0, valueNative: 0, pnlNative: 0, pnlPct: 0 });
          return;
        }
        const tokens = Number(p.balance_token ?? 0) / 1e18;
        const valueNative = Number(p.balance_native ?? 0) / 1e18;
        const spent = Number(p.native_spent ?? 0) / 1e18;
        const pnlNative = Number(p.total_pnl_native ?? 0) / 1e18;
        setUserPosition({
          tokens,
          valueNative,
          pnlNative,
          pnlPct: spent > 0 ? (pnlNative / spent) * 100 : 0,
        });
      } catch {}
    };
    load();
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, 15000);
    const unsub = subscribeBackendChannel(tok, 'trades', (msg: any) => {
      const added: any[] = Array.isArray(msg?.added) ? msg.added : [];
      if (added.some((tr: any) => String(tr?.caller || '').toLowerCase() === addr)) load();
    });
    return () => {
      cancelled = true;
      clearInterval(id);
      unsub?.();
    };
  }, [account?.address, tokenAddress]);

  useEffect(() => {
    setPriceStats({ ath: 0, change5m: 0, change1h: 0, change6h: 0, change24h: 0, vol24hUsd: 0 });
    changeBaselineRef.current = { p5m: 0, p1h: 0, p6h: 0, p24h: 0 };
    statsWsAtRef.current = 0;
  }, [tokenAddress]);

  useEffect(() => {
    if (!tokenAddress) return;
    return subscribeBackendChannel(tokenAddress, 'token', (msg: any) => {
      const s = msg?.stats;
      if (!s) return;
      statsWsAtRef.current = Date.now();
      const ref = (v: any) => {
        const n = Number(v ?? 0);
        return Number.isFinite(n) && n > 0 ? n : 0;
      };
      const prevRefs = changeBaselineRef.current;
      changeBaselineRef.current = {
        p5m: ref(s.price_ref_5m) || prevRefs.p5m,
        p1h: ref(s.price_ref_1h) || prevRefs.p1h,
        p6h: ref(s.price_ref_6h) || prevRefs.p6h,
        p24h: ref(s.price_ref_24h) || prevRefs.p24h,
      };
      setPriceStats(prev => ({
        ...prev,
        change5m: ref(s.price_ref_5m) > 0 ? Number(s.change_pct_5m ?? 0) : prev.change5m,
        change1h: ref(s.price_ref_1h) > 0 ? Number(s.change_pct_1h ?? 0) : prev.change1h,
        change6h: ref(s.price_ref_6h) > 0 ? Number(s.change_pct_6h ?? 0) : prev.change6h,
        change24h: ref(s.price_ref_24h) > 0 ? Number(s.change_pct_24h ?? 0) : prev.change24h,
        vol24hUsd: Number(s.volume_usd_24h ?? 0) || prev.vol24hUsd,
      }));
    });
  }, [tokenAddress]);

  useEffect(() => {
    if (!tokenAddress) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/stats/${tokenAddress.toLowerCase()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const s = await res.json();
        if (cancelled) return;
        const ref = (v: any) => {
          const n = Number(v ?? 0);
          return Number.isFinite(n) && n > 0 ? n : 0;
        };
        const prevRefs = changeBaselineRef.current;
        changeBaselineRef.current = {
          p5m: ref(s.price_ref_5m) || prevRefs.p5m,
          p1h: ref(s.price_ref_1h) || prevRefs.p1h,
          p6h: ref(s.price_ref_6h) || prevRefs.p6h,
          p24h: ref(s.price_ref_24h) || prevRefs.p24h,
        };
        setPriceStats(prev => ({
          ...prev,
          change5m: ref(s.price_ref_5m) > 0 ? Number(s.change_pct_5m ?? 0) : prev.change5m,
          change1h: ref(s.price_ref_1h) > 0 ? Number(s.change_pct_1h ?? 0) : prev.change1h,
          change6h: ref(s.price_ref_6h) > 0 ? Number(s.change_pct_6h ?? 0) : prev.change6h,
          change24h: ref(s.price_ref_24h) > 0 ? Number(s.change_pct_24h ?? 0) : prev.change24h,
          vol24hUsd: Number(s.volume_usd_24h ?? 0) || prev.vol24hUsd,
        }));
      } catch { }
    };
    const seedGrace = setTimeout(() => {
      if (cancelled) return;
      if (Date.now() - statsWsAtRef.current < 45000) return;
      load();
    }, 2500);
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - statsWsAtRef.current < 45000) return;
      load();
    }, 15000);
    return () => { cancelled = true; clearTimeout(seedGrace); clearInterval(id); };
  }, [tokenAddress]);

  useEffect(() => {
    const ath = Number(token?.athMarketcap ?? 0);
    if (!Number.isFinite(ath) || ath <= 0) return;
    setPriceStats(prev => (prev.ath === ath ? prev : { ...prev, ath }));
  }, [token?.athMarketcap]);
  // quotes are read from the core the token trades on. an unknown core leaves it unquoted
  const routerAddress = (resolveCore(activechain, token?.core, settings.chainConfig[activechain]?.launchpadRouter) ?? undefined) as `0x${string}` | undefined;
  const tradeClient = useMemo(() => createPublicClient({
    transport: http(settings.chainConfig[activechain]?.httpurl),
  }), [activechain]);

  const isHeaderLoading = token?.symbol === 'TKN' && token?.name === 'Token';

  useEffect(() => {
    if (isHeaderLoading) return;
    try {
      if (localStorage.getItem('crystal_seen_terminal_hint')) return;
    } catch {
      return;
    }
    const showTimer = setTimeout(() => {
      setShowTerminalHint(true);
      try { localStorage.setItem('crystal_seen_terminal_hint', '1'); } catch { /* noop */ }
    }, 900);
    const hideTimer = setTimeout(() => setShowTerminalHint(false), 6500);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHeaderLoading]);

  useLayoutEffect(() => {
    if (!showTerminalHint) {
      setTerminalHintShift(0);
      return;
    }
    const el = terminalHintRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 10;
    let shift = 0;
    if (rect.left < margin) shift = margin - rect.left;
    else if (rect.right > window.innerWidth - margin) shift = window.innerWidth - margin - rect.right;
    setTerminalHintShift(Math.round(shift));
  }, [showTerminalHint]);

  const currentPrice = Number(token?.price ?? 0) || 0;
  const liveMarketcapNative = Number(token?.marketCap ?? 0);

  const liveChange = (fallback: number, baseline: number) => {
    if (!(liveMarketcapNative > 0) || !(baseline > 0)) return fallback;
    const pct = (liveMarketcapNative / baseline - 1) * 100;
    return Number.isFinite(pct) ? pct : fallback;
  };

  const change5m = liveChange(priceStats.change5m, changeBaselineRef.current.p5m);
  const change1h = liveChange(priceStats.change1h, changeBaselineRef.current.p1h);
  const change6h = liveChange(priceStats.change6h, changeBaselineRef.current.p6h);
  const change24hSeed = Number(token?.change24h);
  const change24h = changeBaselineRef.current.p24h > 0
    ? liveChange(priceStats.change24h, changeBaselineRef.current.p24h)
    : (Number.isFinite(change24hSeed) ? change24hSeed : null);

  const holderPct = (h: any) => (Number(h?.tokenNet ?? 0) / 1e9) * 100;

  const devAddress = String(token?.dev || token?.creator?.id || '').toLowerCase();

  const sortedHolders = useMemo(() => {
    const term = holderSearch.trim().toLowerCase();
    const liveRows = Array.isArray(holders) ? holders : [];
    if (remoteHolders && (term || liveRows.length === 0)) {
      return remoteHolders.rows
        .map((h: any) => ({ ...h, percentage: (Number(h.tokenNet ?? 0) / 1e9) * 100 }))
        .sort((a: any, b: any) => Number(b?.balance ?? 0) - Number(a?.balance ?? 0));
    }
    const base = term
      ? liveRows.filter((h: any) => String(h?.address ?? '').toLowerCase().includes(term))
      : liveRows;
    return [...base]
      .map((h: any) => ({ ...h, percentage: holderPct(h) }))
      .sort((a: any, b: any) => Number(b?.balance ?? 0) - Number(a?.balance ?? 0))
      .slice(0, 50);
  }, [remoteHolders, holders, holderSearch]);

  const holdersTotal = remoteHolders?.total
    ?? (Number(token?.holders) > 0 ? Number(token?.holders) : (Array.isArray(holders) ? holders.length : 0));

  const getCurrentMONBalance = useCallback(() => {
    if (!account?.address) return 0;
    const balances = walletTokenBalances?.[account.address]
      ?? walletTokenBalances?.[account.address.toLowerCase()];
    if (!balances) return 0;
    const rawBalance = ethToken
      ? (balances[ethToken] ?? balances[ethToken.toLowerCase()])
      : 0;
    if (rawBalance) {
      return Number(rawBalance) / 1e18;
    }
    return 0;
  }, [account?.address, walletTokenBalances, activechain]);

  const walletTokenBalance = useMemo(() => {
    const balances = walletTokenBalances?.[account?.address]
      ?? walletTokenBalances?.[account?.address?.toLowerCase()];
    const tokenId = String(token?.id ?? '');
    const raw = balances?.[tokenId] ?? balances?.[tokenId.toLowerCase()];
    return (Number(raw) || 0) / 1e18;
  }, [walletTokenBalances, account?.address, token?.id]);

  const walletMonBalance = useMemo(() => {
    return getCurrentMONBalance();
  }, [getCurrentMONBalance]);

  const currentCurrency = tradeType === 'buy' ? 'MON' : (token?.symbol || 'TOKEN');
  const currentBalance = tradeType === 'buy' ? walletMonBalance : walletTokenBalance;

  const [tradeQuote, setTradeQuote] = useState<{ out: number; side: 'buy' | 'sell' } | null>(null);
  const [tradeQuoteState, setTradeQuoteState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  useEffect(() => {
    const typed = Number(tradeAmount);
    if (!routerAddress || !tokenAddress || !Number.isFinite(typed) || typed <= 0) {
      setTradeQuote(null);
      setTradeQuoteState('idle');
      return;
    }
    let cancelled = false;
    setTradeQuoteState('loading');
    const timer = window.setTimeout(async () => {
      try {
        const amountWei = parseUnits(tradeAmount, 18);
        const simulation = await tradeClient.simulateContract({
          address: routerAddress,
          abi: CrystalRouterAbi,
          functionName: tradeType === 'buy' ? 'quoteBuy' : 'quoteSell',
          args: [true, tokenAddress as `0x${string}`, amountWei, 0n],
          account: (account.address as `0x${string}`) || QUOTE_PROBE_ACCOUNT,
        });
        if (cancelled) return;
        const quoted = simulation.result as readonly bigint[];
        setTradeQuote({ out: Number(quoted[1]) / 1e18, side: tradeType });
        setTradeQuoteState('ready');
      } catch {
        if (cancelled) return;
        setTradeQuote(null);
        setTradeQuoteState('error');
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tradeAmount, tradeType, tokenAddress, routerAddress, account.address, tradeClient]);

  const handleMaxClick = () => {
    if (tradeType === 'sell') {
      setTradeAmountFromPreset(walletTokenBalance > 0 ? String(walletTokenBalance) : '');
    } else {
      setTradeAmountFromPreset(formatTradeAmount(Math.max(0, getCurrentMONBalance() - GAS_RESERVE_MON)));
    }
  };

  const handlePercentageClick = (percentage: number) => {
    if (tradeType === 'sell') {
      const base = (walletTokenBalance * percentage) / 100;
      setTradeAmountFromPreset(formatTradeAmount(base));
    } else {
      setTradeAmountFromPreset(formatTradeAmount((walletMonBalance * percentage) / 100));
    }
  };

  const socialLinks = useMemo(() => {
    const raw = [token?.social1, token?.social2, token?.social3, token?.social4, token?.website, token?.twitterHandle];
    const seen = new Set<string>();
    const out: { kind: SocialKind; url: string }[] = [];
    for (const entry of raw) {
      const parsed = classifySocial(entry);
      if (!parsed) continue;
      const key = parsed.url.toLowerCase().replace(/\/+$/, '');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(parsed);
    }
    return out;
  }, [token?.social1, token?.social2, token?.social3, token?.social4, token?.website, token?.twitterHandle]);


  const chartLoading = useMemo(() => {
    if (!Array.isArray(chartData)) return true;
    // The route address changes before the token and chartData props catch up,
    // and while both still hold the previous coin they agree with each other, so
    // the symbol check below passes and the old chart paints for a frame. Anchor
    // on the address instead: anything not yet matching the url is stale.
    const loadedAddress = String(token?.id ?? '').toLowerCase();
    const routeAddress = String(tokenAddress ?? '').toLowerCase();
    if (loadedAddress && routeAddress && loadedAddress !== routeAddress) return true;
    const key = String(chartData[1] ?? '');
    const symbol = String(token?.symbol ?? '');
    if (symbol && !key.startsWith(symbol + 'MON')) return true;
    if (!key.endsWith('MON' + chartKeyResolution(selectedInterval)) && !key.endsWith('MON' + terminalChartKeyResolution(selectedInterval))) return true;
    const bars = chartData[0];
    if (Array.isArray(bars) && bars.length > 0) return false;
    const traded = Number(token?.buyTransactions ?? 0) + Number(token?.sellTransactions ?? 0);
    return traded > 0;
  }, [
    chartData,
    selectedInterval,
    tokenAddress,
    token?.id,
    token?.symbol,
    token?.buyTransactions,
    token?.sellTransactions,
  ]);

  const [displayUsd, setDisplayUsdState] = useState<boolean>(loadDisplayUsd);
  const setDisplayUsd = (value: boolean) => {
    setDisplayUsdState(value);
    try {
      localStorage.setItem('crystal_fun_currency', value ? 'usd' : 'mon');
    } catch { }
  };

  const monUsdSeries = Array.isArray(chartData) ? chartData[3] : null;
  const rateAtTime = useMemo(() => {
    const raw = Array.isArray(monUsdSeries?.points) ? monUsdSeries.points : [];
    const points = raw
      .map((p: any) => ({ t: Number(p?.t ?? 0), rate: Number(p?.rate ?? 0) }))
      .filter((p: any) => p.t > 0 && p.rate > 0)
      .sort((a: any, b: any) => a.t - b.t);
    const before = Number(monUsdSeries?.before ?? 0);
    const live = Number(monUsdPrice) > 0 ? Number(monUsdPrice) : 0;
    return (timeMs: number): number => {
      if (points.length === 0) return before > 0 ? before : live;
      const t = timeMs / 1000;
      if (t < points[0].t) return before > 0 ? before : points[0].rate;
      let lo = 0;
      let hi = points.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (points[mid].t <= t) lo = mid;
        else hi = mid - 1;
      }
      return points[lo].rate;
    };
  }, [monUsdSeries, monUsdPrice]);

  const chartCandles = useMemo<ChartCandle[]>(() => {
    const bars = Array.isArray(chartData) ? chartData[0] : null;
    if (!Array.isArray(bars) || bars.length === 0) {
      if (!Number.isFinite(currentPrice) || currentPrice <= 0) return [];
      const created = Number(token?.created ?? token?.timestamp ?? Date.now() / 1000);
      const time = (created > 1e12 ? created : created * 1000) || Date.now();
      return [{ time, open: currentPrice, high: currentPrice, low: currentPrice, close: currentPrice }];
    }
    const visible = [...bars]
      .filter((bar: any) => Number.isFinite(bar?.close))
      .sort((a: any, b: any) => a.time - b.time)
      .map((bar: any) => ({
        time: Number(bar.time),
        open: Number(bar.open),
        high: Number(bar.high),
        low: Number(bar.low),
        close: Number(bar.close),
        monUsd: Number(bar.monUsd ?? 0),
      }));
    return visible;
  }, [chartData, currentPrice, selectedInterval, token?.created, token?.timestamp]);

  const displayCandles = useMemo<ChartCandle[]>(() => {
    if (!displayUsd) return chartCandles;
    return chartCandles.map((c) => {
      const r = Number(c.monUsd) > 0 ? Number(c.monUsd) : rateAtTime(c.time);
      return { time: c.time, open: c.open * r, high: c.high * r, low: c.low * r, close: c.close * r, monUsd: r };
    });
  }, [chartCandles, displayUsd, rateAtTime]);

  const [hoveredCandle, setHoveredCandle] = useState<ChartCandle | null>(null);
  useEffect(() => setHoveredCandle(null), [selectedInterval, displayUsd, tokenAddress]);
  const liveRate = displayUsd ? (Number(monUsdPrice) > 0 ? Number(monUsdPrice) : rateAtTime(Date.now())) : 1;
  const unitLabel = displayUsd ? 'USD' : 'MON';
  const unitPrefix = displayUsd ? '$' : '';
  const heroPrice = hoveredCandle ? hoveredCandle.close : currentPrice * liveRate;
  const heroMarketCap = heroPrice * TOTAL_SUPPLY;
  const chartFirstClose = displayCandles[0]?.close ?? 0;
  const heroChangePct = chartFirstClose > 0 ? ((heroPrice - chartFirstClose) / chartFirstClose) * 100 : 0;
  const heroTimeLabel = hoveredCandle
    ? new Date(hoveredCandle.time).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    : null;

  const handleTrade = async () => {
    if (!tradeAmount || !token) return;
    if (!account.connected) {
      setpopup?.(4);
      return;
    }
    const parsedAmount = parseFloat(tradeAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;
    const trade = tradeType === 'buy' ? onBuy : onSell;
    if (!trade) return;
    const noSlider = () => {};
    try {
      setIsSigning(true);
      if (tradeType === 'buy') {
        await trade(tradeAmount, token, setTradeAmount, noSlider, setIsSigning, slippagePct, tipAmount);
      } else {
        const pct = walletTokenBalance > 0 ? Math.min(100, (parsedAmount / walletTokenBalance) * 100) : 0;
        if (pct <= 0) return;
        await trade(String(pct >= 99.99 ? 100 : pct), token, 'percentage', setTradeAmount, noSlider, setIsSigning, slippagePct, tipAmount);
      }
    } finally {
      setIsSigning(false);
    }
  };

  const getButtonText = () => {
    if (!account.connected) return walletPopup.texts.CONNECT_WALLET;
    const targetChainId = settings.chainConfig[activechain]?.chainId || activechain;
    if (account.chainId !== targetChainId)
      return `${walletPopup.texts.SWITCH_CHAIN} to ${settings.chainConfig[activechain]?.name || 'Monad'}`;
    return `${tradeType === 'buy' ? 'Buy' : 'Sell'} ${token.symbol}`;
  };

  const isTradeDisabled = () => {
    if (!account.connected) return false;
    const targetChainId = settings.chainConfig[activechain]?.chainId || activechain;
    if (account.chainId !== targetChainId) return false;
    if (isSigning) return true;
    if (!tradeAmount) return true;
    if (!(parseFloat(tradeAmount) > 0)) return true;
    return false;
  };

  if (loading) {
    return (
      <div className="detail-loading" role="status" aria-live="polite">
        <div className="detail-loading-spinner" aria-hidden="true" />
        <span>{t('boardLoadingToken')}</span>
      </div>
    );
  }

  const formatTimeAgo = (timestamp: number): string => {
    const now = Date.now() / 1000;
    const secondsAgo = Math.max(0, now - timestamp);

    if (secondsAgo < 60) return `${Math.floor(secondsAgo)}s ago`;
    if (secondsAgo < 3600) return `${Math.floor(secondsAgo / 60)}m ago`;
    if (secondsAgo < 86400) return `${Math.floor(secondsAgo / 3600)}h ago`;
    if (secondsAgo < 604800) return `${Math.floor(secondsAgo / 86400)}d ago`;
    if (secondsAgo < 2592000) return `${Math.floor(secondsAgo / 604800)}w ago`;
    return `${Math.floor(secondsAgo / 2592000)}mo ago`;
  };

  if (!token || tokenMissing) {
    return (
      <div className="detail-error">
        <h2>{t('boardTokenNotFound')}</h2>
        <button type="button" onClick={() => navigate('/launchpad')} className="detail-back-button">
          {t('boardBackToBoard')}
        </button>
      </div>
    );
  }

  const backendBondingPct = Number(token.bondingPercentage ?? NaN);
  const bondingProgress = Number.isFinite(backendBondingPct)
    ? Math.min(Math.max(backendBondingPct, 0) * 100, 100)
    : (deriveBondingProgress(token) ?? 0);
  const isGraduated = token.status === 'graduated' || !!token.migrated || !!token.market;

  return (
    <div className="detail-container" aria-labelledby="detail-token-title">
      <div className="detail-main">

        <header className="detail-header">
          <div className="detail-token-header">
            <button type="button" onClick={() => navigate('/launchpad')} className="detail-back-button">
          <span aria-hidden="true"><ArrowLeft size={15}/></span> 
        </button>

            {isHeaderLoading ? (
              <div className="detail-token-image" aria-hidden="true">
                <span className="detail-shimmer-block" />
              </div>
            ) : token.image && !imageError ? (
              <img
                src={token.image}
                className="detail-token-image"
                onError={() => setImageError(true)}
                alt={token.symbol}
              />
            ) : (
              <div className="detail-token-image detail-token-image-fallback" aria-hidden="true">
                {token.symbol.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="detail-token-info">
              <div className="detail-token-name-row">
                {isHeaderLoading ? (
                  <span className="detail-shimmer-line detail-shimmer-line-title" aria-hidden="true" />
                ) : (
                  <h1 id="detail-token-title" className="detail-token-name">{token.name}</h1>
                )}
              </div>
              <div className="detail-token-symbol">
                {isHeaderLoading ? (
                  <span className="detail-shimmer-line detail-shimmer-line-small" aria-hidden="true" />
                ) : (
                  <>
                    <span>{token.symbol}</span>
                    <CopyableAddress address={token.id ?? tokenAddress ?? null} className="detail-token-ca" />
                    <span
                      className="detail-terminal-anchor"
                      onMouseEnter={() => setTerminalTooltipVisible(true)}
                      onMouseLeave={() => setTerminalTooltipVisible(false)}
                    >
                      <Link
                        to={`/meme/${token.id ?? tokenAddress ?? ''}`}
                        className="detail-terminal-link"
                        aria-label={t('boardViewOnTerminal')}
                      >
                        <ExternalLink size={13} />
                      </Link>
                      {terminalTooltipVisible && (
                        <div className="wallet-popup-hover-tooltip">{t('boardViewOnTerminal')}</div>
                      )}
                      {showTerminalHint && (
                        <div
                          className="detail-terminal-hint"
                          role="status"
                          ref={terminalHintRef}
                          style={{ transform: `translateX(calc(-50% + ${terminalHintShift}px))` }}
                        >
                          <div className="detail-terminal-hint-bubble">
                            <span
                              className="detail-terminal-hint-arrow"
                              aria-hidden="true"
                              style={{ transform: `translateX(calc(-50% - ${terminalHintShift}px)) rotate(45deg)` }}
                            />
                            {t('boardTerminalHintText')}
                            <button
                              type="button"
                              className="detail-terminal-hint-dismiss"
                              aria-label={t('boardDismiss')}
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowTerminalHint(false); }}
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      )}
                    </span>
                  </>
                )}
              </div>
            </div>

          </div>

        </header>

        <div className="detail-content">
          <div className="detail-chart-section">
            <div className="detail-hero">
              <div className="detail-hero-primary">
                <div className="detail-hero-mcap">
                  <AnimatedNumber
                    value={heroMarketCap}
                    format={MCAP_NUMBER_FORMAT}
                    prefix={unitPrefix || undefined}
                    durationMs={hoveredCandle ? SCRUB_ROLL_MS : undefined}
                  />
                  <span className="detail-hero-label">{unitLabel} MCAP</span>
                </div>
                {hoveredCandle ? (
                  <div className={`detail-hero-change ${heroChangePct >= 0 ? 'positive' : 'negative'}`}>
                    <span aria-hidden="true">{heroChangePct >= 0 ? '▲' : '▼'}</span>
                    {heroChangePct >= 0 ? '+' : ''}
                    <AnimatedNumber
                      value={heroChangePct}
                      format={PERCENT_FORMAT_2DP}
                      suffix="%"
                      durationMs={SCRUB_ROLL_MS}
                    />
                  </div>
                ) : (
                  change24h === null ? (
                    <div className="detail-hero-change is-unknown">
                      <span>—</span>
                      <span className="detail-hero-change-window">24h</span>
                    </div>
                  ) : (
                  <div className={`detail-hero-change ${change24h >= 0 ? 'positive' : 'negative'}`}>
                    <span aria-hidden="true">{change24h >= 0 ? '▲' : '▼'}</span>
                    {change24h >= 0 ? '+' : ''}
                    <AnimatedNumber value={change24h} format={PERCENT_FORMAT_2DP} suffix="%" />
                    <span className="detail-hero-change-window">24h</span>
                  </div>
                  )
                )}
              </div>
              <div className="detail-hero-price">
                <div className="detail-hero-price-value">
                  {heroPrice > 0 && heroPrice < 1 ? (
                    unitPrefix + subscriptPriceLabel(heroPrice)
                  ) : (
                    <AnimatedNumber
                      value={heroPrice}
                      format={priceNumberFormat(heroPrice)}
                      prefix={unitPrefix || undefined}
                      durationMs={hoveredCandle ? SCRUB_ROLL_MS : undefined}
                    />
                  )}
                </div>
                <span className="detail-hero-label">{unitLabel} PRICE</span>
                {Number(monUsdPrice) > 0 && (
                  <span className="detail-hero-usd">MON ${Number(monUsdPrice).toFixed(4)}</span>
                )}
              </div>
            </div>

            <div className="detail-line-chart">
              {!chartLoading && displayCandles.length > 0 ? (
                <TokenPriceLineChart
                  candles={displayCandles}
                  onHoverCandleChange={setHoveredCandle}
                  hoverLabel={heroTimeLabel}
                  viewKey={`${tokenAddress}:${selectedInterval}`}
                  createdMs={(() => {
                    const c = Number(token?.created ?? token?.timestamp ?? 0);
                    if (!c) return null;
                    return c > 1e12 ? c : c * 1000;
                  })()}
                  launchPrice={displayUsd ? LAUNCH_PRICE_NATIVE * liveRate : LAUNCH_PRICE_NATIVE}
                />
              ) : (
                <ChartSkeleton />
              )}
            </div>
            <div className="detail-line-chart-timeframes" role="group" aria-label="Chart resolution and currency">
              {DETAIL_CHART_RESOLUTIONS.map((res) => (
                <button
                  key={res}
                  type="button"
                  className={`detail-line-chart-tf ${selectedInterval === res ? 'active' : ''}`}
                  onClick={() => setSelectedInterval(res)}
                >
                  {res}
                </button>
              ))}
              <span className="detail-line-chart-currency">
              <span className="detail-line-chart-tf-divider" aria-hidden="true" />
              <button
                type="button"
                className={`detail-line-chart-tf ${!displayUsd ? 'active' : ''}`}
                onClick={() => setDisplayUsd(false)}
              >
                MON
              </button>
              <button
                type="button"
                className={`detail-line-chart-tf ${displayUsd ? 'active' : ''}`}
                onClick={() => setDisplayUsd(true)}
              >
                USD
              </button>
              </span>
            </div>
          </div>

          <div className="detail-info-grid">
            <section className="detail-info-section" aria-label={`About ${t('boardTrades')} ${t('boardHolders')}`}>
              <div className="detail-tabs-header" data-active={activeTab}>
                <div className="detail-tabs-header-tabs" role="tablist" aria-label="Token activity">
                  <button
                    type="button"
                    id="detail-trades-tab"
                    role="tab"
                    aria-selected={activeTab === 'trades'}
                    aria-controls="detail-trades-panel"
                    className={`detail-tab ${activeTab === 'trades' ? 'active' : ''}`}
                    onClick={() => setActiveTab('trades')}
                  >
                    Activity
                  </button>
                  <button
                    type="button"
                    id="detail-holders-tab"
                    role="tab"
                    aria-selected={activeTab === 'holders'}
                    aria-controls="detail-holders-panel"
                    className={`detail-tab ${activeTab === 'holders' ? 'active' : ''}`}
                    onClick={() => setActiveTab('holders')}
                  >
                    {t('boardHolders')}
                  </button>
                </div>

                {activeTab === 'holders' && (
                  <div className="detail-holders-controls">
                    {holdersTotal > sortedHolders.length && (
                      <span className="detail-holders-count">
                        {sortedHolders.length} / {holdersTotal.toLocaleString()}
                      </span>
                    )}
                    <div className="detail-holders-search">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <circle cx="11" cy="11" r="7" />
                      <path d="M20 20l-3.5-3.5" />
                    </svg>
                    <input
                      type="text"
                      value={holderSearch}
                      onChange={(e) => setHolderSearch(e.target.value)}
                      placeholder={t('boardSearchAddress')}
                      aria-label={t('boardSearchAddress')}
                      spellCheck={false}
                    />
                    {holderSearch && (
                      <button
                        type="button"
                        className="detail-holders-search-clear"
                        onClick={() => setHolderSearch('')}
                        aria-label={t('boardReset')}
                      >
                        ×
                      </button>
                    )}
                    </div>
                  </div>
                )}
              </div>

              {activeTab === 'trades' ? (
                <div id="detail-trades-panel" role="tabpanel" aria-labelledby="detail-trades-tab" className="detail-trades-section">
                  <div className="detail-activity-list" role="table" aria-label={t('boardTrades')}>
                    {trades.length === 0 && (
                      <div className="detail-trades-empty">{t('boardNoTrades')}</div>
                    )}
                    {trades.map((trade: any) => {
                      const isDev = String(trade.caller ?? '').toLowerCase() === devAddress;
                      const shortAddr = `${String(trade.caller ?? '').slice(0, 6)}...${String(trade.caller ?? '').slice(-4)}`;
                      const nativeAmount = Number(trade.nativeAmount ?? 0);
                      const openTx = () => {
                        const raw = String(trade.id ?? '');
                        const cut = raw.indexOf('-');
                        const h = cut > 0 ? raw.slice(0, cut) : raw;
                        if (h) window.open(`${explorer}/tx/${h}`, '_blank');
                      };
                      return (
                        <div key={trade.id} className="detail-activity-row" role="row">
                          <span className={`detail-activity-badge ${trade.isBuy ? 'buy' : 'sell'}`}>
                            {trade.isBuy ? 'Buy' : 'Sell'}
                          </span>
                          <span className="detail-activity-avatar">
                            <img src={defaultPfp} alt="" />
                          </span>
                          <span className="detail-activity-address">
                            {shortAddr}
                            {isDev && <span className="detail-trades-dev-tag">({t('boardDev')})</span>}
                          </span>
                          <span className="detail-activity-right">
                            <button type="button" className="detail-activity-amount" onClick={openTx} aria-label={t('boardViewTx')}>
                              <AnimatedNumber value={nativeAmount * liveRate} format={amountNumberFormat(nativeAmount * liveRate)} prefix={unitPrefix || undefined} /> {displayUsd ? '' : 'MON'}
                            </button>
                            <span className="detail-activity-time"><LiveTimeAgo timestamp={trade.timestamp} compact /></span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div id="detail-holders-panel" role="tabpanel" aria-labelledby="detail-holders-tab" className="detail-holders-section">
                  <div className="detail-holders-grid">
                    {sortedHolders.length > 0 ? (
                      sortedHolders.map((holder: any, index: any) => (
                        <div key={holder.address} className="detail-holder-card">
                          <div className="detail-holder-info">
                            <div className="detail-holder-address-main">
                              {holder.address === 'bonding curve' ? (
                                <span>{t('boardLiquidityPool')}</span>
                              ) : (
                                <CopyableAddress
                                  address={holder.address}
                                  className="detail-holder-address-copy"
                                  truncate={{ start: 4, end: 4 }}
                                />
                              )}
                            </div>
                          </div>
                          <div className="detail-holder-stats">
                            <span className="detail-holder-balance">
                              <AnimatedNumber value={Number(holder.balance ?? holder.tokenNet ?? 0)} format={amountNumberFormat(Number(holder.balance ?? holder.tokenNet ?? 0))} /> {token.symbol}
                            </span>
                            <span className="detail-holder-percentage-badge">
                              <AnimatedNumber value={holder.percentage} format={PERCENT_FORMAT_2DP} suffix="%" />
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="detail-no-holders-main">
                        <span>{holderSearch.trim() ? t('boardNoHolderMatch') : t('boardNoHolders')}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      <aside className="detail-trading-panel-container" aria-label={`Trade ${token.symbol}`}>
        <div className="detail-trading-panel">
          <div className="detail-trade-header" role="group" aria-label="Trade direction">
            <button type="button" aria-pressed={tradeType === 'buy'} className={`detail-trade-tab ${tradeType === 'buy' ? 'active' : ''}`} onClick={() => { setTradeType('buy'); setTradeAmount(''); }}>
              Buy
            </button>
            <button type="button" aria-pressed={tradeType === 'sell'} className={`detail-trade-tab ${tradeType === 'sell' ? 'active' : ''}`} onClick={() => { setTradeType('sell'); setTradeAmount(''); }}>
              Sell
            </button>
          </div>

          <div className="detail-trade-form">
            <div className="detail-trade-input-group">
              <div className="detail-balance-info">
                <div className="detail-balance-info-left">
                  <span className="detail-trade-currency-label">
                    {tradeType === 'buy' ? 'Pay with MON' : `Sell ${token?.symbol || 'TOKEN'}`}
                  </span>
                  <span
                    className="detail-slippage-anchor"
                    onMouseEnter={() => setSlippageTooltipVisible(true)}
                    onMouseLeave={() => setSlippageTooltipVisible(false)}
                  >
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="detail-slippage-chip"
                      aria-label={t('boardTradeSettings')}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                      <span className="detail-slippage-chip-value"><AnimatedNumber value={Number(slippagePct)} suffix="%" /></span>
                    </button>
                    {slippageTooltipVisible && (
                      <div className="wallet-popup-hover-tooltip detail-slippage-tooltip">{t('boardTradeSettings')}</div>
                    )}
                  </span>
                </div>
                <span>
                  {t('boardBalance')} <AnimatedNumber value={currentBalance} format={USD_COMPACT_FORMAT} /> {currentCurrency}
                </span>
              </div>
              <div className="detail-trade-input-wrapper">
                <div className="detail-trade-input-stack">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`${tradeType === 'buy' ? 'Buy' : 'Sell'} amount in ${currentCurrency}`}
                    placeholder="0.00"
                    value={displayedTradeAmount}
                    onChange={(e) => setTradeAmount(sanitizeTradeInput(e.target.value))}
                    onFocus={() => setIsAmountInputFocused(true)}
                    onBlur={() => setIsAmountInputFocused(false)}
                    className={`detail-trade-input ${amountDisplaySource === 'preset' ? 'detail-trade-input-roll-hidden' : ''}`}
                    style={{ width: `${Math.max((displayedTradeAmount || '0.00').length, 1)}ch` }}
                  />
                  <span
                    className={`detail-trade-input detail-trade-input-display ${amountDisplaySource === 'preset' ? '' : 'detail-trade-input-roll-hidden'}`}
                    aria-hidden={amountDisplaySource !== 'preset'}
                    onClick={() => setAmountDisplaySource('type')}
                  >
                    <AnimatedNumber
                      value={Number(tradeAmount) || 0}
                      format={{ maximumFractionDigits: 2 }}
                      onAnimationsFinish={() => setAmountDisplaySource('type')}
                    />
                  </span>
                </div>
                <span className="detail-trade-unit">{currentCurrency}</span>
              </div>

              <div className="detail-trade-estimate">
                <span>{t('boardYouReceive')}</span>
                {tradeQuoteState === 'ready' && tradeQuote && tradeQuote.side === tradeType ? (
                  <strong>
                    ≈ <AnimatedNumber value={tradeQuote.out} format={USD_COMPACT_FORMAT} />{' '}
                    {tradeType === 'buy' ? (token?.symbol || 'TOKEN') : 'MON'}
                  </strong>
                ) : (
                  <strong className="is-pending">—</strong>
                )}
              </div>

              <div className="detail-preset-buttons">
                <div className="detail-preset-buttons-right">
                  {tradeType === 'buy' ? (
                    <>
                      {['1', '10', '100'].map(a => (
                        <button
                          type="button"
                          key={a}
                          onClick={() => {
                            if (!account.connected) {
                              setTradeAmountFromPreset(a);
                              return;
                            }
                            const maxAmount = getCurrentMONBalance();
                            setTradeAmountFromPreset(formatTradeAmount(Math.min(Number(a), maxAmount)));
                          }}
                          className="detail-preset-button"
                        >
                          {a} MON
                        </button>
                      ))}
                      <button type="button" onClick={handleMaxClick} className="detail-preset-button">{t('boardMax')}</button>
                    </>
                  ) : (
                    ['25', '50', '75', '100'].map(p => (
                      <button type="button" key={p} onClick={() => handlePercentageClick(Number(p))} className="detail-preset-button">{p}%</button>
                    ))
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!account.connected) {
                  setpopup?.(4);
                } else {
                  const targetChainId =
                    settings.chainConfig[activechain]?.chainId || activechain;
                  if (account.chainId !== targetChainId) {
                    walletPopup.showChainSwitchRequired(
                      settings.chainConfig[activechain]?.name || 'Monad',
                    );
                    setChain();
                  } else {
                    handleTrade();
                  }
                }
              }}
              className={`detail-trade-button ${tradeType}`}
              disabled={isTradeDisabled()}
            >
              {isSigning ? (
                <div className="detail-button-spinner"></div>
              ) : (
                getButtonText()
              )}
            </button>
          </div>
        </div>

        {userPosition && (
          <section className="detail-rail-card" aria-label="Your position">
            <h4 className="detail-rail-card-title">{t('funYourPosition')}</h4>
            <div className="detail-rail-list">
              <div className="detail-about-row">
                <span>{token.symbol}</span>
                <span>{formatStatic(userPosition.tokens, amountNumberFormat(userPosition.tokens))}</span>
              </div>
              <div className="detail-about-row">
                <span>{unitLabel}</span>
                <span>{`${unitPrefix}${formatStatic(userPosition.valueNative * liveRate, amountNumberFormat(userPosition.valueNative * liveRate))}`}</span>
              </div>
              <div className="detail-about-row">
                <span>{t('funPnl')}</span>
                <span className={userPosition.pnlNative >= 0 ? 'detail-rail-positive' : 'detail-rail-negative'}>
                  {`${userPosition.pnlNative >= 0 ? '+' : '-'}${unitPrefix}${formatStatic(Math.abs(userPosition.pnlNative) * liveRate, amountNumberFormat(Math.abs(userPosition.pnlNative) * liveRate))}${displayUsd ? '' : ' MON'}`}
                  <span className="detail-your-position-pct">
                    {` (${userPosition.pnlPct >= 0 ? '+' : ''}${userPosition.pnlPct.toFixed(1)}%)`}
                  </span>
                </span>
              </div>
            </div>
          </section>
        )}

        <section className="detail-rail-card" aria-label="About">
          <div className="detail-rail-card-head">
            <h4 className="detail-rail-card-title">{t('funAbout')}</h4>
            {socialLinks.length > 0 && (
              <div className="detail-about-socials">
                {socialLinks.map(({ kind, url }) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="detail-social-link"
                    aria-label={`Open ${kind} link`}
                  >
                    {SOCIAL_ICONS[kind]}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="detail-rail-graduation">
            <div className="detail-rail-graduation-head">
              <span>{isGraduated ? t('boardGraduated') : t('funBondingCurve')}</span>
              <span className={isGraduated ? 'detail-rail-positive' : undefined}>
                {isGraduated ? '100%' : `${bondingProgress.toFixed(1)}%`}
              </span>
            </div>
            <div className="detail-rail-graduation-track">
              <div
                className={`detail-rail-graduation-fill ${isGraduated ? 'graduated' : ''}`}
                style={{ width: `${isGraduated ? 100 : Math.min(Math.max(bondingProgress, 0), 100)}%` }}
              />
            </div>
          </div>

          {token.description && token.description.trim() && (
            <p className="detail-rail-description">{token.description}</p>
          )}

          <div className="detail-rail-list">
            <div className="detail-about-row">
              <span>{t('boardCreatedBy')}</span>
              <span className="detail-about-creator">
                {token.creator?.id ? (
                  <CopyableAddress address={token.creator.id} className="detail-meta-address" />
                ) : (
                  <span className="detail-shimmer-line" aria-hidden="true" />
                )}
              </span>
            </div>
            <div className="detail-about-row">
              <span>{t('boardPrice')} {unitLabel}</span>
              <span><AnimatedNumber value={currentPrice * liveRate} format={priceNumberFormat(currentPrice * liveRate)} prefix={unitPrefix || undefined} /></span>
            </div>
            <div className="detail-about-row">
              <span>{t('boardVol24h')}</span>
              <span><AnimatedNumber value={displayUsd ? (priceStats.vol24hUsd || Number(token?.volume24h ?? 0) * liveRate) : Number(token?.volume24h ?? 0)} format={USD_COMPACT_FORMAT} prefix={unitPrefix || undefined} /> {displayUsd ? '' : unitLabel}</span>
            </div>
            <div className="detail-about-row">
              <span>{t('funAthMc')}</span>
              <span>
                <AnimatedNumber
                  value={priceStats.ath * liveRate}
                  format={priceNumberFormat(priceStats.ath * liveRate)}
                  prefix={unitPrefix || undefined}
                />
                {` ${unitLabel}`}
              </span>
            </div>
            <div className="detail-about-row">
              <span>{t('funChangeWindows')}</span>
              <span>
                <AnimatedNumber value={change5m} format={PERCENT_FORMAT_1DP} suffix="%" /> / <AnimatedNumber value={change1h} format={PERCENT_FORMAT_1DP} suffix="%" /> / <AnimatedNumber value={change6h} format={PERCENT_FORMAT_1DP} suffix="%" />
              </span>
            </div>
            <div className="detail-about-row">
              <span>{t('funTotalSupply')}</span>
              <span><AnimatedNumber value={TOTAL_SUPPLY} format={USD_COMPACT_FORMAT} /></span>
            </div>
            <div className="detail-about-row">
              <span>{t('funCreatedLabel')}</span>
              <span><LiveTimeAgo timestamp={token.created} /></span>
            </div>
            <div className="detail-about-row">
              <span>{t('funChain')}</span>
              <span>{settings.chainConfig[activechain]?.name || 'Monad'}</span>
            </div>
            <div className="detail-about-row">
              <span>{t('funContractAddress')}</span>
              <CopyableAddress address={token.id ?? tokenAddress ?? null} className="detail-meta-address" />
            </div>
          </div>
        </section>
      </aside>

      {isChatModalOpen && (
        <div className="detail-chat-modal-overlay" onClick={() => setIsChatModalOpen(false)}>
          <div className="detail-chat-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="detail-chat-title">
            <button type="button" className="detail-chat-modal-close" onClick={() => setIsChatModalOpen(false)} aria-label="Close chat dialog">
              ×
            </button>

            <div className="detail-chat-modal-content">
              <h3 id="detail-chat-title">{t('funTokenChat')}</h3>
              <p>Join the token conversation in the mobile app.</p>

              <div className="detail-chat-qr-section">
                <div className="detail-chat-qr-code">
                  <div className="detail-qr-placeholder">
                    <div className="detail-qr-pattern" />
                    <div className="detail-qr-center" aria-hidden="true">◇</div>
                  </div>
                </div>
                <span className="detail-chat-scan-text">{t('funScanToDownload')}</span>
              </div>

              <button type="button" className="detail-chat-learn-more">{t('funLearnMore')}</button>
            </div>
          </div>
        </div>
      )}

      {isSettingsOpen && (
        <SlippageSettingsPopup
          onClose={() => setIsSettingsOpen(false)}
          initial={{ slippage: slippagePct, fr: frontRunProt, tip: tipAmount }}
          onApply={(v) => {
            setSlippagePct(v.slippage);
            saveBoardSlippage(v.slippage);
            setTipAmount(v.tip);
            saveBoardTip(v.tip);
            setFrontRunProt(v.fr);
            setTipAmount(v.tip);
            setIsSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
};

export default TokenDetail;
