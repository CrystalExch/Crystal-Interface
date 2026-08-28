import { useLanguage } from '../../contexts/LanguageContext';
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { createChart, ColorType, IChartApi, ISeriesApi } from 'lightweight-charts';
import OrderbookView from '../Orderbook/OrderbookView/OrderbookView';
import BridgeModal from './BridgeModal';
import OutcomeDetailPanel from './OutcomeDetailPanel';
import { formatCommas } from '../../utils/numberDisplayFormat';
import {
  createWalletClient,
  custom,
  encodeFunctionData,
  parseUnits,
  maxUint256,
  type Address,
} from 'viem';
import { polygon } from 'viem/chains';
import {
  ClobClient,
  Chain,
  Side,
  OrderType,
  SignatureTypeV2,
  AssetType,
  COLLATERAL_TOKEN_DECIMALS,
  type ApiKeyCreds,
  type TickSize,
} from '@polymarket/clob-client-v2';
import { TokenAbi } from '../../abis/TokenAbi';
import { ConditionalTokensAbi } from '../../abis/ConditionalTokensAbi';
import { CtfCollateralAdapterAbi } from '../../abis/CtfCollateralAdapterAbi';
import {
  getPolygonPublicClient,
  ensurePolygonChain,
  execViaDepositWallet,
  type DepositWalletCall,
  PUSD_ADDRESS,
  CONDITIONAL_TOKENS_ADDRESS,
  CTF_COLLATERAL_ADAPTER_ADDRESS,
  NEG_RISK_CTF_COLLATERAL_ADAPTER_ADDRESS,
  PARENT_COLLECTION_ID,
  BINARY_PARTITION,
} from './proxyExec';
import './Predict.css';

// Color palette for outcome lines
const OUTCOME_COLORS = [
  '#3B82F6', // blue
  '#F59E0B', // orange
  '#10B981', // green
  '#EC4899', // pink
  '#8B5CF6', // purple
  '#EF4444', // red
  '#06B6D4', // cyan
  '#84CC16', // lime
];
const DEFAULT_TICK_SIZE = 0.01;
const SERIES_REFRESH_MS = 5 * 60 * 1000;
const SERIES_FAILURE_TTL_MS = 5 * 60 * 1000;
const SERIES_BACKGROUND_REFRESH_MS = 10 * 60 * 1000;
const EVENT_REFRESH_MS = 60 * 1000;
const EVENT_CACHE_TTL_MS = 30 * 60 * 1000;
const LIVE_TRADES_MAX_ITEMS = 60;
const LIVE_TRADES_WS_RECONNECT_MS = 3000;
const LIVE_TRADES_WS_PING_MS = 10000;
const CHART_SPLIT_DEFAULT_RATIO = 52;
const CHART_SPLIT_MIN_RATIO = 30;
const CHART_SPLIT_MAX_RATIO = 75;

interface PredictProps {
  layoutSettings?: string;
  orderbookPosition?: string;
  windowWidth: number;
  mobileView: string;
  proxyWallet: string | null;
  isOrderbookVisible?: boolean;
  orderbookWidth?: number;
  setOrderbookWidth?: any;
  viewMode?: 'both' | 'buy' | 'sell';
  setViewMode?: any;
  activeTab?: 'orderbook' | 'trades';
  setActiveTab?: any;
  predictActiveMarketKey: string;
  setPredictActiveMarketKey: (key: string) => void;
  predictMarketsData: Record<string, any>;
  setPredictMarketsData: (data: any) => void;
  address?: string;
  router?: any;
  orderCenterHeight?: number;
  setSendTokenIn?: any;
  refetch?: () => void;
  setpopup?: (value: number) => void;
  sortConfig?: any;
  onSort?: (config: any) => void;
  activeSection?: 'balances' | 'orders' | 'tradeHistory' | 'orderHistory';
  setActiveSection?: any;
  filter?: 'all' | 'buy' | 'sell';
  setFilter?: any;
  onlyThisMarket?: boolean;
  setOnlyThisMarket?: any;
  sendUserOperationAsync?: any;
  setChain?: any;
  isOrderCenterVisible?: boolean;
  openEditOrderPopup?: (order: any) => void;
  openEditOrderSizePopup?: (order: any) => void;
  wethticker?: any;
  ethticker?: any;
  memoizedSortConfig?: any;
  emptyFunction?: any;
  handleSetChain?: any;
  selectedInterval?: string;
  setSelectedInterval?: any;
  predictFilterOptions?: any;
  setPredictFilterOptions?: any;
  signMessageAsync?: any;
  signTypedDataAsync?: any;
  leverage?: string;
  setLeverage?: (value: string) => void;
  signer?: any;
  setSigner?: any;
  setOrderCenterHeight?: (height: number) => void;
  isMarksVisible?: any;
  setIsMarksVisible?: any;
  setPerpsLimitChase?: any;
  perpsLimitChase?: any;
  handlePerpsMarketSelect?: any;
  scaAddress?: string;
  setTempLeverage?: any;
}

export interface OutcomeData {
  chartKey: string;
  name: string;
  probability: number;
  volume: number;
  marketVolume24hr: number;
  yesPrice: number;
  noPrice: number;
  color: string;
  isConcluded?: boolean;
  image?: string;
}

type IntervalType = '1H' | '24H' | '7D' | '30D' | 'ALL';
export type ChartPoint = { time: number; value: number };
type LiveTrade = {
  key: string;
  timestamp: number;
  side: 'BUY' | 'SELL' | 'UNKNOWN';
  price: number;
  size: number;
  assetId: string;
  conditionId: string;
  outcome: string;
  trader: string;
  txHash: string;
  source: 'stream';
};
type CachedEventSnapshot = {
  conditionId: string;
  cachedAt: number;
  marketData: any;
  chartData?: Record<string, ChartPoint[]>;
};
type SeriesEndpointConfig = { key: string; path: string };

const FAST_SERIES_ENDPOINT_KEYS = new Set(['prices-max']);

const buildSeriesEndpointConfigs = (seriesId: string): SeriesEndpointConfig[] => {
  const encoded = encodeURIComponent(seriesId);
  return [
    { key: 'series', path: `/clob/series?id=${encoded}` },
    { key: 'prices-max-fidelity', path: `/clob/prices-history?market=${encoded}&interval=max&fidelity=5` },
    { key: 'prices-max', path: `/clob/prices-history?market=${encoded}&interval=max` },
    { key: 'prices-default', path: `/clob/prices-history?market=${encoded}` },
  ];
};

const rankSeriesEndpointConfigs = (
  configs: SeriesEndpointConfig[],
  preferredKey: string | undefined,
  exhaustive: boolean,
): SeriesEndpointConfig[] => {
  const ranked = preferredKey
    ? [
        ...configs.filter((cfg) => cfg.key === preferredKey),
        ...configs.filter((cfg) => cfg.key !== preferredKey),
      ]
    : configs;

  if (exhaustive) return ranked;
  return ranked.filter((cfg) => FAST_SERIES_ENDPOINT_KEYS.has(cfg.key));
};

// Normalizes outcome labels so dynamic chart keys can be matched safely across APIs.
const normalizeOutcomeKey = (value: any): string =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9%+\-\s]/g, '')
    .replace(/\s+/g, ' ');

// Coerces polymarket-style mixed booleans ("0", "1", true/false) into a real boolean.
const toBooleanFlag = (value: any): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return false;
    if (['true', '1', 'yes', 'y'].includes(normalized)) return true;
    if (['false', '0', 'no', 'n'].includes(normalized)) return false;
  }
  return Boolean(value);
};

// A sub-market that is closed/resolved, explicitly inactive, or past its end date.
// Must stay in lockstep with the outcome-row filtering so chart series slots are
// spent on the same markets the UI displays.
const isConcludedOutcomeMarket = (market: any): boolean => {
  if (!market) return false;
  const closedFlag = toBooleanFlag(
    market.closed ?? market.resolved ?? market.isResolved ?? false,
  );
  const explicitlyInactive = market.active != null && !toBooleanFlag(market.active);
  const endDateRaw =
    market.endDate ?? market.end_date ?? market.endDatetime ?? market.endTime;
  const endDateMs = endDateRaw ? Date.parse(String(endDateRaw)) : NaN;
  const endedByDate = Number.isFinite(endDateMs) && endDateMs <= Date.now();
  return closedFlag || explicitlyInactive || endedByDate;
};

// Converts timestamps from multiple possible formats into unix seconds for charting.
const toEpochSeconds = (value: any): number | null => {
  if (value == null) return null;
  const numeric = Number(value);
  let parsed = Number.isFinite(numeric) ? numeric : Date.parse(String(value));
  if (!Number.isFinite(parsed)) return null;
  if (parsed > 1e12) parsed /= 1000;
  return Math.floor(parsed);
};

// Normalizes probability values from different scales into a 0-100 percentage.
const toProbabilityPercent = (value: any): number | null => {
  const numeric = Number(
    typeof value === 'string' ? value.replace(/,/g, '') : value,
  );
  if (!Number.isFinite(numeric)) return null;
  let normalized = numeric < 0 ? 0 : numeric;
  if (normalized <= 1.000001) {
    normalized *= 100;
  } else if (normalized <= 100.000001) {
    // already percent
  } else if (normalized <= 10_000.000001) {
    normalized /= 100;
  } else if (normalized <= 1_000_000.000001) {
    normalized /= 10_000;
  } else if (normalized <= 1_000_000_000.000001) {
    normalized /= 1_000_000;
  } else if (normalized <= 1_000_000_000_000_000_000.000001) {
    normalized /= 10_000_000_000_000_000;
  } else {
    while (normalized > 100.000001) normalized /= 10;
  }
  return Math.max(0, Math.min(100, normalized));
};

// Converts any probability representation into a 0-1 unit interval for UI math.
const toProbabilityUnit = (value: any): number => {
  const percent = toProbabilityPercent(value);
  if (percent == null) return 0;
  return Math.max(0, Math.min(1, percent / 100));
};

// Accepts many history payload shapes and returns sorted chart points in {time, value} form.
const normalizeSeriesHistory = (value: any): ChartPoint[] => {
  const zipSeriesArrays = (times: any[], probs: any[]): ChartPoint[] => {
    const size = Math.min(times.length, probs.length);
    if (!size) return [];
    const points: ChartPoint[] = [];
    for (let i = 0; i < size; i += 1) {
      const time = toEpochSeconds(times[i]);
      const prob = toProbabilityPercent(probs[i]);
      if (time == null || prob == null) continue;
      points.push({ time, value: prob });
    }
    return points;
  };

  const pickArraySeriesFromObject = (input: any): any[] => {
    if (!input || typeof input !== 'object') return [];
    const directCandidates = [
      input?.items,
      input?.points,
      input?.prices,
      input?.history,
      input?.series,
      input?.data,
      input?.result,
      input?.results,
    ];
    for (const candidate of directCandidates) {
      if (Array.isArray(candidate) && candidate.length > 0) return candidate;
    }
    const nestedObjectCandidates = [
      input?.history,
      input?.series,
      input?.data,
      input?.result,
      input?.results,
      input?.payload,
    ];
    for (const nested of nestedObjectCandidates) {
      if (!nested || typeof nested !== 'object') continue;
      const nestedPoints = pickArraySeriesFromObject(nested);
      if (nestedPoints.length) return nestedPoints;
    }
    return [];
  };

  const rawPoints = Array.isArray(value)
    ? value
    : Array.isArray(value?.history)
      ? value.history
      : Array.isArray(value?.history?.points)
        ? value.history.points
      : Array.isArray(value?.data)
        ? value.data
        : Array.isArray(value?.series)
          ? value.series
        : pickArraySeriesFromObject(value);

  const deduped = new Map<number, number>();

  if (!rawPoints.length) {
    const container = value?.history && !Array.isArray(value.history)
      ? value.history
      : value?.data && !Array.isArray(value.data)
        ? value.data
        : value;

    const timeArr =
      (Array.isArray(container?.t) && container.t) ||
      (Array.isArray(container?.time) && container.time) ||
      (Array.isArray(container?.ts) && container.ts) ||
      (Array.isArray(container?.timestamps) && container.timestamps) ||
      (Array.isArray(container?.x) && container.x) ||
      [];
    const probArr =
      (Array.isArray(container?.p) && container.p) ||
      (Array.isArray(container?.price) && container.price) ||
      (Array.isArray(container?.prices) && container.prices) ||
      (Array.isArray(container?.value) && container.value) ||
      (Array.isArray(container?.values) && container.values) ||
      (Array.isArray(container?.y) && container.y) ||
      (Array.isArray(container?.probability) && container.probability) ||
      (Array.isArray(container?.probabilities) && container.probabilities) ||
      [];

    const zipped = zipSeriesArrays(timeArr, probArr);
    zipped.forEach((point) => deduped.set(point.time, point.value));
  } else {
    rawPoints.forEach((point: any) => {
      const time = toEpochSeconds(
        point?.t ??
        point?.time ??
        point?.timestamp ??
        point?.ts ??
        point?.x ??
        point?.date ??
        point?.[0],
      );
      const prob = toProbabilityPercent(
        point?.p ??
        point?.price ??
        point?.prob ??
        point?.mid ??
        point?.last ??
        point?.open ??
        point?.value ??
        point?.y ??
        point?.probability ??
        point?.close ??
        point?.[1],
      );
      if (time == null || prob == null) return;
      deduped.set(time, prob);
    });
  }

  if (!deduped.size) return [];

  return Array.from(deduped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([time, value]) => ({ time, value }));
};

// Parses outcome prices from API payloads (JSON string, CSV-like string, or array) into 0-1 units.
const parseOutcomePrices = (value: any): number[] => {
  let parsed: any = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = parsed
        .split(',')
        .map((item: string) => item.trim())
        .filter(Boolean);
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map((item) => toProbabilityUnit(item ?? 0));
};

// Maps selected chart interval to a lower bound timestamp for history filtering.
const getIntervalStart = (interval: IntervalType, nowSec: number): number | null => {
  switch (interval) {
    case '1H':
      return nowSec - 60 * 60;
    case '24H':
      return nowSec - 24 * 60 * 60;
    case '7D':
      return nowSec - 7 * 24 * 60 * 60;
    case '30D':
      return nowSec - 30 * 24 * 60 * 60;
    default:
      return null;
  }
};

// Computes the preferred viewport for an interval while keeping the full history mounted in the chart.
const getIntervalViewport = (
  points: ChartPoint[],
  interval: IntervalType,
): { from: number; to: number } | null => {
  if (!points.length) return null;
  const firstTime = points[0]?.time;
  const lastTime = points[points.length - 1]?.time;
  if (!Number.isFinite(firstTime) || !Number.isFinite(lastTime)) return null;
  if (interval === 'ALL') {
    return {
      from: firstTime,
      to: lastTime,
    };
  }
  const start = getIntervalStart(interval, lastTime);
  if (start == null) {
    return {
      from: firstTime,
      to: lastTime,
    };
  }
  const boundedFrom = Math.max(firstTime, start);
  const visibleSpan = Math.max(60, lastTime - boundedFrom);
  const pad = Math.max(60, Math.min(Math.round(visibleSpan * 0.05), 6 * 60 * 60));
  return {
    from: Math.max(firstTime, boundedFrom - pad),
    to: lastTime + pad,
  };
};

// Picks a human-readable outcome label from polymarket market metadata with safe fallback.
// Normalizes token-id containers from various market fields into string token IDs.
const parseClobTokenIds = (value: any): string[] => {
  if (Array.isArray(value)) {
    return value.filter(Boolean).map((item) => String(item));
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.filter(Boolean).map((item) => String(item));
      }
    } catch {
      return value
        .split(/[,\s]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => String(item));
    }
  }
  return [];
};

// Returns token IDs in stable outcome order for orderbook pricing (prefer market.tokens order).
const getOrderbookTokenIdsForMarket = (marketData: any): string[] => {
  const tokenObjects = Array.isArray(marketData?.tokens) ? marketData.tokens : [];
  const tokenIdsFromObjects = tokenObjects
    .map((token: any) => token?.token_id ?? token?.tokenId ?? token?.id)
    .filter(Boolean)
    .map((item: any) => String(item));
  if (tokenIdsFromObjects.length) {
    return Array.from(new Set(tokenIdsFromObjects));
  }

  const clobTokenIds = parseClobTokenIds(marketData?.clobTokenIds);
  if (clobTokenIds.length) return clobTokenIds;

  const explicitTokenIds = parseClobTokenIds(
    marketData?.tokenIds ??
    marketData?.token_ids ??
    marketData?.outcomeTokenIds,
  );
  if (explicitTokenIds.length) return explicitTokenIds;

  const singular = [
    marketData?.yesTokenId,
    marketData?.noTokenId,
    marketData?.tokenID,
    marketData?.tokenId,
    marketData?.token_id,
  ]
    .filter(Boolean)
    .map((item: any) => String(item));
  return Array.from(new Set(singular));
};

const getOutcomeLabel = (market: any, index: number): string => {
  const label =
    market?.groupItemTitle ??
    market?.shortTitle ??
    market?.title ??
    market?.name ??
    market?.question;
  if (label) return String(label);
  return `Outcome ${index + 1}`;
};

// Computes movement amplitude for a time series; used to choose the best candidate history.
const getSeriesRange = (points: ChartPoint[]): number => {
  if (points.length < 2) return 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  points.forEach((point) => {
    if (point.value < min) min = point.value;
    if (point.value > max) max = point.value;
  });
  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;
  return max - min;
};

const hasRenderableChartData = (
  value: Record<string, ChartPoint[]> | null | undefined,
): boolean =>
  Object.values(value ?? {}).some(
    (points) => Array.isArray(points) && points.length > 1,
  );

const parseTradeTimestampSeconds = (value: any): number => {
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric);
  }
  const parsed = Date.parse(String(value ?? ''));
  if (Number.isFinite(parsed)) {
    return Math.floor(parsed / 1000);
  }
  return Math.floor(Date.now() / 1000);
};

const parseTradeSide = (value: any): 'BUY' | 'SELL' | 'UNKNOWN' => {
  const side = String(value ?? '').trim().toUpperCase();
  if (side === 'BUY') return 'BUY';
  if (side === 'SELL') return 'SELL';
  return 'UNKNOWN';
};

const decodeRouteMarketSlug = (value: any): string => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

const normalizeMarketSlug = (value: any): string =>
  decodeRouteMarketSlug(value).toLowerCase();

const normalizeTradeAssetId = (value: any): string =>
  String(value ?? '').trim().toLowerCase();

const formatActivityTime = (tsSeconds: number): string => {
  const now = Math.floor(Date.now() / 1000);
  const delta = Math.max(0, now - tsSeconds);
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`;
  return `${Math.floor(delta / 86400)}d ago`;
};

const formatActivityPrice = (rawPrice: number): string => {
  if (!Number.isFinite(rawPrice)) return '--';
  if (rawPrice <= 1.000001) return `${(rawPrice * 100).toFixed(1)}%`;
  if (rawPrice <= 100.000001) return `${rawPrice.toFixed(1)}%`;
  return `$${formatCommas(rawPrice.toFixed(2))}`;
};

const formatActivitySize = (rawSize: number): string => {
  if (!Number.isFinite(rawSize) || rawSize <= 0) return '0';
  const rounded = rawSize >= 1000
    ? rawSize.toFixed(0)
    : rawSize.toFixed(2).replace(/\.?0+$/, '');
  return formatCommas(rounded);
};

const Predict: React.FC<PredictProps> = ({
  layoutSettings,
  orderbookPosition,
  viewMode,
  setViewMode,
  activeTab,
  setActiveTab,
  windowWidth,
  mobileView,
  proxyWallet: proxyWalletProp,
  predictActiveMarketKey,
  setPredictActiveMarketKey,
  predictMarketsData,
  setPredictMarketsData,
  address,
  setpopup,
  signTypedDataAsync,
}) => {
  const { t } = useLanguage();

  const { marketSlug } = useParams<{ marketSlug?: string }>();
  const activeRequestRef = useRef<AbortController | null>(null);
  const selectedOutcomeRef = useRef<string | null>(null);
  const seriesCacheRef = useRef<Map<string, { fetchedAt: number; history: ChartPoint[] }>>(new Map());
  const failedSeriesCacheRef = useRef<Map<string, { failedAt: number }>>(new Map());
  const seriesEndpointPreferenceRef = useRef<Map<string, string>>(new Map());
  const seriesInFlightRef = useRef<Map<string, Promise<ChartPoint[]>>>(new Map());

  // Chart state
  const [selectedInterval, setSelectedInterval] = useState<IntervalType>('ALL');
  const [chartData, setChartData] = useState<Record<string, ChartPoint[]>>({});
  const [chartHistoryState, setChartHistoryState] = useState<'loading' | 'ready' | 'empty'>('loading');

  // Order state
  const [selectedOutcome, setSelectedOutcome] = useState<string | null>(null);
  const [selectedSide, setSelectedSide] = useState<'Yes' | 'No'>('Yes');
  const [amount, setAmount] = useState('');
  const [orderType, setOrderType] = useState<'Market' | 'Limit' | 'Merge' | 'Split'>('Market');
  const [tradeAction, setTradeAction] = useState<'Buy' | 'Sell'>('Buy');
  const [isOrderTypeDropdownOpen, setIsOrderTypeDropdownOpen] = useState(false);

  // Merge/Split (pair actions) state
  const [pairActionAmount, setPairActionAmount] = useState('');
  const [isPairActionRunning, setIsPairActionRunning] = useState(false);

  // Which outcome row has its detail panel (order book / graph) expanded,
  // identified by chartKey so it survives re-sorting.
  const [expandedOutcome, setExpandedOutcome] = useState<string | null>(null);
  const outcomeBooksInFlightRef = useRef<Set<string>>(new Set());

  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  // Limit order state
  const [limitPrice, setLimitPrice] = useState(0);
  const [limitPriceInput, setLimitPriceInput] = useState('0');
  const [shares, setShares] = useState('');
  const [expirationEnabled, setExpirationEnabled] = useState(false);
  const [expirationDuration, setExpirationDuration] = useState('5m');
  const [expirationCustom, setExpirationCustom] = useState('');
  const [expirationDropdownOpen, setExpirationDropdownOpen] = useState(false);
  const expirationDropdownRef = useRef<HTMLDivElement>(null);

  // Table state
  const [sortConfig, setSortConfig] = useState<{ column: string; direction: 'asc' | 'desc' }>({
    column: 'probability',
    direction: 'desc'
  });
  const [activityTab, setActivityTab] = useState<'all' | 'orderbook'>('all');
  const [isActivityHidden, setIsActivityHidden] = useState(false);
  const [chartSplitRatio, setChartSplitRatio] = useState<number>(CHART_SPLIT_DEFAULT_RATIO);
  const [isChartSplitResizing, setIsChartSplitResizing] = useState(false);
  const [liveTrades, setLiveTrades] = useState<LiveTrade[]>([]);
  const [liveTradesConnected, setLiveTradesConnected] = useState(false);
  const [liveTradesError, setLiveTradesError] = useState<string | null>(null);
  const [obInterval, setOBInterval] = useState<number>(DEFAULT_TICK_SIZE);
  const [amountsQuote, setAmountsQuote] = useState<string>(() => {
    const stored = localStorage.getItem('predict_ob_amounts_quote');
    return stored === 'Quote' || stored === 'Base' ? stored : 'Quote';
  });
  const [localViewMode, setLocalViewMode] = useState<'both' | 'buy' | 'sell'>('both');
  const [localActiveTab, setLocalActiveTab] = useState<'orderbook' | 'trades'>('orderbook');


  // User proxy wallet address: resolved once at App level and passed down.
  // handlePlaceOrder's fallback fetch fills fallbackProxyWallet when the
  // App-level fetch failed or hasn't completed yet.
  const [fallbackProxyWallet, setFallbackProxyWallet] = useState<string | null>(null);
  const proxyWallet = proxyWalletProp ?? fallbackProxyWallet;
  const [polyCreds, setPolyCreds] = useState<any>(null);
  const [userOrders, setUserOrders] = useState<any[]>([]);
  const [userPositions, setUserPositions] = useState<any[]>([]);
  const [usdcBalance, setUsdcBalance] = useState<number | null>(null);
  const [portfolioValue, setPortfolioValue] = useState<number | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [bridgeModalTab, setBridgeModalTab] = useState<'deposit' | 'withdraw' | null>(null);
  // The authed ClobClient built during order placement; reused for open-order
  // fetching and cancellation. (The user-channel effect lives further down,
  // after activeMarket is derived.)
  const clobClientRef = useRef<ClobClient | null>(null);
  // Once the address and the App-resolved proxy wallet are available,
  // initialize the Polymarket session up front: load cached L2 creds (or
  // derive them, which prompts one wallet signature). handlePlaceOrder keeps
  // its own fetch/derive flow as a fallback for when this hasn't run or
  // failed.
  useEffect(() => {
    if (!address || !proxyWallet) return;
    let cancelled = false;

    const init = async () => {
      try {
        const eth = (window as any).ethereum;
        if (!eth?.request) return;
        const walletClient = createWalletClient({
          account: address as `0x${string}`,
          chain: polygon,
          transport: custom(eth),
        });

        let creds = readCachedClobCreds(address);
        const client = new ClobClient({
          host: import.meta.env.VITE_SERVER_URL,
          chain: Chain.POLYGON,
          signer: walletClient as any,
          signatureType: SignatureTypeV2.POLY_1271,
          funderAddress: proxyWallet,
          creds,
          throwOnError: true,
        });
        if (!creds) {
          creds = await client.createOrDeriveApiKey();
          writeCachedClobCreds(address, creds);
          (client as { creds?: ApiKeyCreds }).creds = creds;
        }
        if (cancelled) return;
        clobClientRef.current = client;
        setPolyCreds(creds);
      } catch (err) {
        console.error('[Predict] Polymarket session init failed:', err);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [address, proxyWallet]);

  // Chart refs
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRefs = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const chartYRangeRef = useRef<{ min: number; max: number } | null>(null);
  const chartViewportStateRef = useRef<{ marketKey: string; interval: IntervalType } | null>(null);
  const predictMarketsRef = useRef<Record<string, any>>({});
  const activityOutcomeByAssetRef = useRef<Map<string, string>>(new Map());
  const lastActivityStreamRef = useRef<string | null>(null);
  const leftPanelRef = useRef<HTMLDivElement>(null);
  const chartSplitResizeStateRef = useRef<{ startY: number; startRatio: number; panelHeight: number } | null>(null);

  // Get current market data
  const routeMarketSlug = decodeRouteMarketSlug(marketSlug);
  const normalizedRouteMarketSlug = normalizeMarketSlug(routeMarketSlug);
  const activeRouteSlugRef = useRef(normalizedRouteMarketSlug);
  useEffect(() => {
    activeRouteSlugRef.current = normalizedRouteMarketSlug;
  }, [normalizedRouteMarketSlug]);
  const activeMarketFromStore = predictMarketsData[predictActiveMarketKey] || {};
  const fallbackActiveMarketFromStore = useMemo(() => {
    if (!normalizedRouteMarketSlug) return null;
    const markets = Object.values(predictMarketsData || {});
    for (const marketData of markets) {
      const candidateSlugs = [
        normalizeMarketSlug((marketData as any)?.eventSlug),
        normalizeMarketSlug((marketData as any)?.marketSlug),
        normalizeMarketSlug((marketData as any)?.slug),
      ].filter(Boolean);
      if (candidateSlugs.includes(normalizedRouteMarketSlug)) {
        return marketData;
      }
    }
    return null;
  }, [normalizedRouteMarketSlug, predictMarketsData]);
  const normalizedActiveMarketSlugs = [
    normalizeMarketSlug(activeMarketFromStore?.eventSlug),
    normalizeMarketSlug(activeMarketFromStore?.marketSlug),
    normalizeMarketSlug(activeMarketFromStore?.slug),
  ].filter(Boolean);
  const activeMarket =
    normalizedRouteMarketSlug &&
    !normalizedActiveMarketSlugs.includes(normalizedRouteMarketSlug)
      ? (fallbackActiveMarketFromStore || {})
      : activeMarketFromStore;
  const effectiveViewMode = viewMode ?? localViewMode;
  const handleViewMode = setViewMode ?? setLocalViewMode;
  const effectiveActiveTab = activeTab ?? localActiveTab;
  const handleActiveTab = setActiveTab ?? setLocalActiveTab;
  const effectiveOrderbookPosition = orderbookPosition ?? 'right';
  const activityTokenIds = useMemo(() => {
    const out = new Set<string>();
    const collect = (value: any) => {
      if (value == null) return;
      if (Array.isArray(value)) {
        value.forEach(collect);
        return;
      }
      if (typeof value === 'object') {
        collect(value?.token_id ?? value?.tokenId ?? value?.id);
        return;
      }
      if (typeof value === 'string') {
        const raw = value.trim();
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed.forEach(collect);
            return;
          }
        } catch {
          const split = raw
            .split(/[,\s]+/)
            .map((item) => item.trim())
            .filter(Boolean);
          if (split.length > 1) {
            split.forEach(collect);
            return;
          }
        }
        out.add(raw);
        return;
      }
      out.add(String(value));
    };

    collect(activeMarket?.orderbookTokenIds);
    if (Array.isArray(activeMarket?.markets)) {
      activeMarket.markets.forEach((marketItem: any) => {
        collect(marketItem?.clobTokenIds);
        collect(marketItem?.tokenIds);
        collect(marketItem?.token_ids);
        collect(marketItem?.outcomeTokenIds);
        collect(marketItem?.yesTokenId);
        collect(marketItem?.noTokenId);
        if (Array.isArray(marketItem?.tokens)) {
          marketItem.tokens.forEach((tokenItem: any) => collect(tokenItem));
        }
      });
    }
    return Array.from(out).sort((a, b) => a.localeCompare(b));
  }, [activeMarket?.orderbookTokenIds, activeMarket?.markets, activeMarket?.contractId]);
  const activityTokenIdsKey = useMemo(() => activityTokenIds.join('|'), [activityTokenIds]);

  const activityOutcomeByAsset = useMemo(() => {
    const lookup = new Map<string, string>();
    const outcomesList = Array.isArray(activeMarket?.outcomes) ? activeMarket.outcomes : [];
    const tokenGroups = Array.isArray(activeMarket?.orderbookTokenIds) ? activeMarket.orderbookTokenIds : [];
    const isSingleBinary = tokenGroups.length === 1 && outcomesList.length === 2;
    const setOutcomeLabel = (assetId: any, rawLabel: any) => {
      const asset = String(assetId ?? '').trim();
      const label = String(rawLabel ?? '').trim();
      if (!asset || !label) return;
      lookup.set(asset, label);
      lookup.set(normalizeTradeAssetId(asset), label);
    };
    const collectTokenIds = (value: any, output: string[]) => {
      if (value == null) return;
      if (Array.isArray(value)) {
        value.forEach((item) => collectTokenIds(item, output));
        return;
      }
      if (typeof value === 'object') {
        collectTokenIds(value?.token_id ?? value?.tokenId ?? value?.id, output);
        return;
      }
      if (typeof value === 'string') {
        const raw = value.trim();
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed.forEach((item) => collectTokenIds(item, output));
            return;
          }
        } catch {
          const split = raw
            .split(/[,\s]+/)
            .map((item) => item.trim())
            .filter(Boolean);
          if (split.length > 1) {
            split.forEach((item) => collectTokenIds(item, output));
            return;
          }
        }
        output.push(raw);
        return;
      }
      output.push(String(value));
    };

    tokenGroups.forEach((group: any, idx: number) => {
      if (!Array.isArray(group)) return;
      const baseLabel = String(outcomesList[idx] ?? `Outcome ${idx + 1}`);
      const yesAsset = group[0];
      const noAsset = group[1];
      if (yesAsset) {
        setOutcomeLabel(
          yesAsset,
          isSingleBinary ? String(outcomesList[0] ?? 'Yes') : `${baseLabel} Yes`,
        );
      }
      if (noAsset) {
        setOutcomeLabel(
          noAsset,
          isSingleBinary ? String(outcomesList[1] ?? 'No') : `${baseLabel} No`,
        );
      }
    });

    if (Array.isArray(activeMarket?.markets)) {
      activeMarket.markets.forEach((marketItem: any, idx: number) => {
        const baseLabel = String(
          outcomesList[idx] ??
            marketItem?.groupItemTitle ??
            marketItem?.shortTitle ??
            marketItem?.title ??
            marketItem?.name ??
            marketItem?.question ??
            `Outcome ${idx + 1}`,
        ).trim();
        const tokenIds: string[] = [];
        collectTokenIds(marketItem?.clobTokenIds, tokenIds);
        collectTokenIds(marketItem?.tokenIds, tokenIds);
        collectTokenIds(marketItem?.token_ids, tokenIds);
        collectTokenIds(marketItem?.outcomeTokenIds, tokenIds);
        collectTokenIds(marketItem?.yesTokenId, tokenIds);
        collectTokenIds(marketItem?.noTokenId, tokenIds);
        if (Array.isArray(marketItem?.tokens)) {
          marketItem.tokens.forEach((tokenItem: any) => {
            const tokenId = tokenItem?.token_id ?? tokenItem?.tokenId ?? tokenItem?.id ?? tokenItem;
            const tokenLabel = String(
              tokenItem?.outcome ?? tokenItem?.title ?? tokenItem?.name ?? '',
            ).trim();
            if (tokenLabel) {
              setOutcomeLabel(tokenId, tokenLabel);
            }
            collectTokenIds(tokenId, tokenIds);
          });
        }

        const uniqueTokenIds = Array.from(
          new Set(
            tokenIds
              .map((item) => String(item ?? '').trim())
              .filter(Boolean),
          ),
        );
        if (!uniqueTokenIds.length) return;

        if (uniqueTokenIds.length === 1) {
          setOutcomeLabel(uniqueTokenIds[0], baseLabel);
          return;
        }

        if (isSingleBinary) {
          setOutcomeLabel(uniqueTokenIds[0], String(outcomesList[0] ?? 'Yes'));
          setOutcomeLabel(uniqueTokenIds[1], String(outcomesList[1] ?? 'No'));
          uniqueTokenIds.slice(2).forEach((tokenId) => setOutcomeLabel(tokenId, baseLabel));
          return;
        }

        setOutcomeLabel(uniqueTokenIds[0], `${baseLabel} Yes`);
        setOutcomeLabel(uniqueTokenIds[1], `${baseLabel} No`);
        uniqueTokenIds.slice(2).forEach((tokenId) => setOutcomeLabel(tokenId, baseLabel));
      });
    }

    return lookup;
  }, [activeMarket?.outcomes, activeMarket?.orderbookTokenIds, activeMarket?.markets, activeMarket?.contractId]);

  useEffect(() => {
    activityOutcomeByAssetRef.current = activityOutcomeByAsset;
  }, [activityOutcomeByAsset]);

  useEffect(() => {
    selectedOutcomeRef.current = selectedOutcome;
  }, [selectedOutcome]);

  useEffect(() => {
    predictMarketsRef.current = predictMarketsData || {};
  }, [predictMarketsData]);

  // Fetch market data when marketSlug changes
  useEffect(() => {
    if (marketSlug) {
      const requestedRouteSlug = decodeRouteMarketSlug(marketSlug);
      const normalizedRequestedSlug = normalizeMarketSlug(requestedRouteSlug);
      const cacheKey = `predict:event:${requestedRouteSlug}`;

      // Reads last good event payload for this slug so transient API outages don't blank the page.
      const readCachedEvent = (): CachedEventSnapshot | null => {
        if (typeof window === 'undefined') return null;
        try {
          const raw = window.sessionStorage.getItem(cacheKey);
          if (!raw) return null;
          const parsed = JSON.parse(raw) as CachedEventSnapshot;
          if (!parsed?.conditionId || !parsed?.marketData || !parsed?.cachedAt) return null;
          if (Date.now() - parsed.cachedAt > EVENT_CACHE_TTL_MS) return null;
          return parsed;
        } catch {
          return null;
        }
      };

      // Persists last known-good event payload for this slug to session storage.
      const writeCachedEvent = (payload: CachedEventSnapshot) => {
        if (typeof window === 'undefined') return;
        try {
          window.sessionStorage.setItem(cacheKey, JSON.stringify(payload));
        } catch {
          // Ignore storage write failures.
        }
      };

      // Applies cached data to store/chart so UI remains usable when live fetch fails.
      const applyCachedEvent = (cached: CachedEventSnapshot) => {
        if (!cached?.conditionId || !cached?.marketData) return false;
        setPredictActiveMarketKey(cached.conditionId);
        setPredictMarketsData((prev: any) => ({
          ...prev,
          [cached.conditionId]: {
            ...(prev?.[cached.conditionId] || {}),
            ...cached.marketData,
            orderbooks: {
              ...(prev?.[cached.conditionId]?.orderbooks || {}),
              ...(cached.marketData?.orderbooks || {}),
            },
          },
        }));
        if (hasRenderableChartData(cached.chartData)) {
          setChartData(cached.chartData ?? {});
          setChartHistoryState('ready');
        } else {
          setChartData({});
          setChartHistoryState('loading');
        }
        return true;
      };

      const existingEntry = Object.entries(predictMarketsRef.current || {}).find(([, marketData]) => {
        const candidateSlugs = [
          normalizeMarketSlug(marketData?.eventSlug),
          normalizeMarketSlug(marketData?.marketSlug),
          normalizeMarketSlug(marketData?.slug),
        ].filter(Boolean);
        return candidateSlugs.includes(normalizedRequestedSlug);
      });
      if (existingEntry) {
        const [conditionId, marketData] = existingEntry;
        setPredictActiveMarketKey(conditionId);
        if (hasRenderableChartData(marketData?.chartData)) {
          setChartData(marketData.chartData ?? {});
          setChartHistoryState('ready');
        } else {
          setChartData({});
          setChartHistoryState('loading');
        }
      } else {
        const cached = readCachedEvent();
        if (!cached || !applyCachedEvent(cached)) {
          setChartData({});
          setChartHistoryState('loading');
        }
      }

      // Merges partial or complete event payloads into the shared predict store and session cache.
      const commitMarketData = (
        conditionId: string,
        marketData: any,
        chartDataOverride?: Record<string, ChartPoint[]> | null,
        orderbooksOverride?: Record<string, any>,
        syncChartHistoryState = false,
      ) => {
        const nextChartData =
          chartDataOverride ??
          marketData?.chartData ??
          predictMarketsRef.current?.[conditionId]?.chartData ??
          null;
        const nextOrderbooks = orderbooksOverride ?? marketData?.orderbooks ?? {};

        setPredictMarketsData((prev: any) => ({
          ...prev,
          [conditionId]: {
            ...(prev?.[conditionId] || {}),
            ...marketData,
            chartData: nextChartData ?? prev?.[conditionId]?.chartData,
            orderbooks: {
              ...(prev?.[conditionId]?.orderbooks || {}),
              ...nextOrderbooks,
            },
          },
        }));

        if (hasRenderableChartData(nextChartData)) {
          setChartData(nextChartData);
        } else if (syncChartHistoryState) {
          setChartData({});
        }

        if (syncChartHistoryState) {
          setChartHistoryState(hasRenderableChartData(nextChartData) ? 'ready' : 'empty');
        }

        writeCachedEvent({
          conditionId,
          cachedAt: Date.now(),
          chartData: nextChartData ?? undefined,
          marketData: {
            ...marketData,
            chartData: nextChartData ?? undefined,
            // Keep cache light; live orderbooks are re-fetched when available.
            orderbooks: {},
          },
        });
      };

      // Shared JSON fetch wrapper for predictapi endpoints with explicit error context.
      const fetchPolymarketJson = async (path: string, signal: AbortSignal) => {
        const response = await fetch(path, { signal });
        if (!response.ok) {
          const body = await response.text().catch(() => '');
          throw new Error(`Polymarket request failed (${response.status}) for ${path}: ${body.slice(0, 200)}`);
        }
        const text = await response.text();
        try {
          return JSON.parse(text);
        } catch {
          throw new Error(`Polymarket response not JSON for ${path}: ${text.slice(0, 200)}`);
        }
      };

      // Collects all possible token-id representations for one market and deduplicates them.
      const getTokenIdsForMarket = (marketData: any): string[] => {
        const clobTokenIds = parseClobTokenIds(marketData?.clobTokenIds);
        const explicitTokenIds = parseClobTokenIds(
          marketData?.tokenIds ??
          marketData?.token_ids ??
          marketData?.outcomeTokenIds,
        );
        const tokens = Array.isArray(marketData?.tokens)
          ? marketData.tokens
              .map((token: any) => token?.token_id ?? token?.tokenId ?? token?.id)
              .filter(Boolean)
          : [];
        const singular = [
          marketData?.tokenID,
          marketData?.tokenId,
          marketData?.token_id,
          marketData?.yesTokenId,
          marketData?.noTokenId,
        ].filter(Boolean);

        return Array.from(
          new Set(
            [...clobTokenIds, ...explicitTokenIds, ...tokens, ...singular]
              .filter(Boolean)
              .map((item: any) => String(item)),
          ),
        );
      };

      // Batch-fetches orderbooks for the requested token IDs from the clob books endpoint.
      const fetchOrderbooks = async (tokenIds: string[], signal: AbortSignal) => {
        if (!tokenIds.length) return {};
        try {
          const response = await fetch('/clob/books', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(tokenIds.map((tokenId) => ({ token_id: tokenId }))),
            signal,
          });
          if (!response.ok) {
            const body = await response.text().catch(() => '');
            throw new Error(`Orderbook request failed (${response.status}): ${body.slice(0, 200)}`);
          }
          const books = await response.json().catch(() => []);
          if (!Array.isArray(books)) return {};
          return books.reduce((acc: Record<string, any>, book: any) => {
            if (book?.asset_id) {
              acc[String(book.asset_id)] = book;
            }
            return acc;
          }, {});
        } catch (error) {
          if ((error as Error).name === 'AbortError') return {};
          console.warn('Failed to fetch orderbooks:', error);
          return {};
        }
      };

      const fetchEventBySlug = async (
        slugValue: string,
        signal: AbortSignal,
        includeChat: boolean,
      ) => {
        const includeChatParam = includeChat ? '&include_chat=true' : '';
        const slugParam = `slug=${encodeURIComponent(slugValue)}${includeChatParam}&include_history=true`;
        try {
          const activeData = await fetchPolymarketJson(
            `/predictapi/events?active=true&closed=false&${slugParam}`,
            signal,
          );
          if (Array.isArray(activeData) && activeData.length > 0) {
            return activeData;
          }
        } catch {
          // Fall through to non-filtered lookup.
        }
        return fetchPolymarketJson(`/predictapi/events?${slugParam}`, signal);
      };

      // Fetches one event for the route slug; supports both event slugs and market slugs.
      const fetchEvent = async (signal: AbortSignal, includeChat: boolean) => {
        const direct = await fetchEventBySlug(requestedRouteSlug, signal, includeChat);
        if (Array.isArray(direct) && direct.length > 0) {
          return direct;
        }

        try {
          const marketLookup = await fetchPolymarketJson(
            `/predictapi/markets?slug=${encodeURIComponent(requestedRouteSlug)}&limit=1`,
            signal,
          );
          const marketRow = Array.isArray(marketLookup) ? marketLookup[0] : null;
          const eventSlugFromMarket = String(
            marketRow?.eventSlug ??
              marketRow?.events?.[0]?.slug ??
              '',
          ).trim();
          if (eventSlugFromMarket) {
            const resolved = await fetchEventBySlug(eventSlugFromMarket, signal, includeChat);
            if (Array.isArray(resolved) && resolved.length > 0) {
              return resolved;
            }
          }
        } catch {
          // Ignore fallback lookup failures.
        }

        return direct;
      };

      // Retries event lookup once to smooth transient DNS/proxy failures from the dev server.
      const fetchEventWithRetry = async (signal: AbortSignal, includeChat: boolean) => {
        let lastError: unknown = null;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            return await fetchEvent(signal, includeChat);
          } catch (error) {
            lastError = error;
            if ((error as Error)?.name === 'AbortError' || signal.aborted) throw error;
            if (attempt === 0) {
              await new Promise((resolve) => {
                window.setTimeout(resolve, 400);
              });
            }
          }
        }
        throw lastError;
      };

      // Returns ranked history endpoints, biased toward the last endpoint that succeeded.
      const getRankedSeriesEndpoints = (seriesId: string, exhaustive: boolean): SeriesEndpointConfig[] => {
        const configs = buildSeriesEndpointConfigs(seriesId);
        return rankSeriesEndpointConfigs(
          configs,
          seriesEndpointPreferenceRef.current.get(seriesId),
          exhaustive,
        );
      };

      // Fetches and caches a history series with fast vs exhaustive modes, failure TTL, and in-flight dedupe.
      const fetchSeriesHistory = async (
        seriesId: string,
        signal: AbortSignal,
        options?: { exhaustive?: boolean; allowFailedRetry?: boolean },
      ) => {
        const exhaustive = Boolean(options?.exhaustive);
        const allowFailedRetry = Boolean(options?.allowFailedRetry);
        const cached = seriesCacheRef.current.get(seriesId);
        const now = Date.now();
        if (cached && now - cached.fetchedAt < SERIES_REFRESH_MS) {
          return cached.history;
        }
        const failed = failedSeriesCacheRef.current.get(seriesId);
        if (!allowFailedRetry && failed && now - failed.failedAt < SERIES_FAILURE_TTL_MS) {
          return [];
        }

        const inFlightKey = `${seriesId}:${exhaustive ? 'full' : 'fast'}`;
        const inFlight = seriesInFlightRef.current.get(inFlightKey);
        if (inFlight) {
          return inFlight;
        }

        const loadPromise = (async () => {
          if (signal.aborted) return [];
          const endpoints = getRankedSeriesEndpoints(seriesId, exhaustive);
          for (const endpoint of endpoints) {
            const seriesResponse = await fetch(endpoint.path, { signal }).catch(() => null);
            if (signal.aborted) return [];
            if (!seriesResponse?.ok) continue;
            const seriesData = seriesResponse ? await seriesResponse.json().catch(() => null) : null;
            const normalizedHistory = normalizeSeriesHistory(seriesData);
            if (normalizedHistory.length > 0) {
              seriesCacheRef.current.set(seriesId, {
                fetchedAt: now,
                history: normalizedHistory,
              });
              failedSeriesCacheRef.current.delete(seriesId);
              seriesEndpointPreferenceRef.current.set(seriesId, endpoint.key);
              return normalizedHistory;
            }
          }
          if (!signal.aborted) {
            failedSeriesCacheRef.current.set(seriesId, { failedAt: now });
          }
          return [];
        })();

        seriesInFlightRef.current.set(inFlightKey, loadPromise);
        try {
          return await loadPromise;
        } finally {
          seriesInFlightRef.current.delete(inFlightKey);
        }
      };

      // Tries all candidate IDs for a market and chooses the best non-flat history for chart rendering.
      const fetchBestSeriesHistory = async (
        marketItem: any,
        signal: AbortSignal,
        options?: { exhaustive?: boolean; allowFailedRetry?: boolean },
      ) => {
        const conditionKey = String(
          marketItem?.conditionId ||
          marketItem?.condition_id ||
          marketItem?.id ||
          marketItem?.marketId ||
          '',
        ).trim();
        const tokenKeys = getTokenIdsForMarket(marketItem);
        const candidateIds = Array.from(new Set(
          (options?.exhaustive
            ? [...tokenKeys, conditionKey]
            : (tokenKeys.length ? tokenKeys : [conditionKey])
          ).filter(Boolean),
        ));
        let bestHistory: ChartPoint[] = [];
        for (const candidateId of candidateIds) {
          const history = await fetchSeriesHistory(candidateId, signal, {
            exhaustive: options?.exhaustive,
            allowFailedRetry: options?.allowFailedRetry,
          });
          if (history.length <= 1) continue;
          if (!bestHistory.length || getSeriesRange(history) > getSeriesRange(bestHistory)) {
            bestHistory = history;
          }
          const isGoodEnough = getSeriesRange(history) > 0.15 || history.length >= 40;
          if (!options?.exhaustive || isGoodEnough) {
            break;
          }
        }

        if (!bestHistory.length) {
          const inlineCandidates = [
            marketItem?.series,
            marketItem?.history,
            marketItem?.priceHistory,
            marketItem?.priceHistoryData,
            marketItem?.chartData,
          ];
          const inlineHistories = inlineCandidates
            .map((candidate) => normalizeSeriesHistory(candidate))
            .filter((history) => history.length > 1);
          if (!inlineHistories.length) return [];
          inlineHistories.sort((a, b) => {
            const rangeDelta = getSeriesRange(b) - getSeriesRange(a);
            if (Math.abs(rangeDelta) > 0.0001) return rangeDelta;
            return b.length - a.length;
          });
          return inlineHistories[0];
        }
        return bestHistory;
      };

      // Main event-page refresh pipeline: event fetch, chart history fetch, orderbook fetch, and store update.
      const fetchMarketData = async (
        options: {
          includeChat: boolean;
          includeSeries: boolean;
          allowSeriesFailedRetry?: boolean;
        },
      ) => {
        activeRequestRef.current?.abort();
        const controller = new AbortController();
        activeRequestRef.current = controller;

        try {
          const data = await fetchEventWithRetry(controller.signal, options.includeChat);

          if (data && data.length > 0) {
            const event = data[0];
            const markets = event.markets || [];

            if (markets.length > 0) {
              const market = markets[0];
              const conditionId = market.conditionId;
              const tokenID = market.tokenID || market.tokens?.[0]?.token_id;
              const isMultiOutcome = markets.length > 1;

              // Store under the same key PredictExplorer uses (event-<slug>
              // for grouped events, conditionId otherwise). Writing a second
              // entry under the raw conditionId made the event appear twice
              // in the explorer list after navigating back.
              const eventOpen =
                !event.archived && !event.closed && event.active !== false;
              const openMarkets = eventOpen
                ? markets.filter(
                    (m: any) => !m?.archived && !m?.closed && m?.active !== false,
                  )
                : [];
              const shouldGroupAsEvent =
                openMarkets.length > 2 ||
                (openMarkets.some((m: any) => m.groupItemTitle) &&
                  openMarkets.length > 1);
              const storeKey =
                existingEntry?.[0] ??
                (shouldGroupAsEvent
                  ? `event-${event.slug || event.id}`
                  : conditionId);

              if (
                controller.signal.aborted ||
                activeRouteSlugRef.current !== normalizedRequestedSlug
              ) {
                return;
              }
              setPredictActiveMarketKey(storeKey);

              const outcomePrices = parseOutcomePrices(market.outcomePrices);
              const baseOutcomePrices = isMultiOutcome
                ? markets.map((m: any) => {
                    const prices = parseOutcomePrices(m.outcomePrices);
                    return prices[0] ?? 0;
                  })
                : outcomePrices;

              const orderbookTokenIdGroups: string[][] = isMultiOutcome
                ? markets.map((m: any) => getOrderbookTokenIdsForMarket(m))
                : [getOrderbookTokenIdsForMarket(market)];
              const outcomeLabels = isMultiOutcome
                ? markets.map((m: any) => getOutcomeLabel(m, 0))
                : (typeof market.outcomes === 'string' ? JSON.parse(market.outcomes) : market.outcomes) || ['Yes', 'No'];
              const displayOutcomePrices = baseOutcomePrices.map((basePrice: number) => {
                const normalized = toProbabilityUnit(basePrice);
                return Number.isFinite(normalized) ? normalized : 0;
              });
              const chatChannels = Array.isArray(event.series)
                ? event.series.flatMap((series: any) => series?.chats || [])
                : [];
              const openInterestValue = Number(event.openInterest ?? market.openInterest ?? 0);
              const holdersValue = market.holders ?? event.holders;
              const baseMarketData = {
                contractId: storeKey,
                baseAsset: event.title || market.question,
                quoteAsset: 'USD',
                lastPrice: displayOutcomePrices[0] || 0,
                value: market.volume || market.volume24hr || 0,
                liquidity: market.liquidity || 0,
                openInterest: Number.isFinite(openInterestValue) ? openInterestValue : 0,
                holders: holdersValue,
                commentCount: Number(event.commentCount ?? 0),
                chats: chatChannels,
                outcomes: isMultiOutcome
                  ? markets.map((m: any) => m.groupItemTitle || m.question)
                  : (typeof market.outcomes === 'string' ? JSON.parse(market.outcomes) : market.outcomes) || ['Yes', 'No'],
                outcomePrices: displayOutcomePrices,
                eventTitle: event.title,
                eventSlug: event.slug,
                marketSlug: requestedRouteSlug,
                iconURL: event.image || event.icon,
                icon: event.icon,
                image: event.image,
                question: market.question,
                endDate: market.endDate,
                startDate: market.startDate || market.creationDate,
                enableDisplay: true,
                activeRaw: market.active,
                closedRaw: market.closed ?? event.closed ?? false,
                active: toBooleanFlag(market.active),
                closed: toBooleanFlag(market.closed ?? event.closed ?? false),
                tokenID: tokenID,
                orderbooks: {},
                orderbookTokenIds: orderbookTokenIdGroups,
                markets: markets,
                volume24hr: market.volume24hr || 0,
                volumeNum: market.volumeNum || 0,
                description: market.description || event.description,
                tags: event.tags || [],
                source: 'polymarket',
                chartData: predictMarketsRef.current?.[storeKey]?.chartData ?? null,
              };

              if (baseMarketData.outcomes?.length > 0 && !selectedOutcomeRef.current) {
                setSelectedOutcome(baseMarketData.outcomes[0]);
              }
              commitMarketData(storeKey, baseMarketData);

              const selectedOutcomeIndex = Math.max(
                0,
                outcomeLabels.indexOf(selectedOutcomeRef.current || outcomeLabels[0]),
              );
              const orderbookGroupsToFetch = options.includeSeries
                ? orderbookTokenIdGroups
                : [orderbookTokenIdGroups[selectedOutcomeIndex] || orderbookTokenIdGroups[0]];
              const orderbookFetchTokenIds = Array.from(
                new Set(orderbookGroupsToFetch.flat().filter(Boolean)),
              );
              const orderbooksPromise = fetchOrderbooks(orderbookFetchTokenIds, controller.signal);
              const chartDataPromise = options.includeSeries
                ? (async () => {
                    type RankedSeriesMarket = {
                      marketItem: any;
                      index: number;
                      probability: number;
                    };
                    // Rank only open sub-markets: concluded/resolved ones sit at
                    // ~1.0 raw price and would otherwise consume the four series
                    // slots with dead 100% lines (and slow, failing token fetches).
                    const allRankedMarkets: RankedSeriesMarket[] = markets.map(
                      (marketItem: any, index: number) => ({
                        marketItem,
                        index,
                        probability: Number(baseOutcomePrices[index] ?? 0),
                      }),
                    );
                    const openRankedMarkets = allRankedMarkets.filter(
                      ({ marketItem }: RankedSeriesMarket) => !isConcludedOutcomeMarket(marketItem),
                    );
                    const rankedSeriesMarkets = isMultiOutcome
                      ? (openRankedMarkets.length ? openRankedMarkets : allRankedMarkets)
                          .slice()
                          .sort((a: RankedSeriesMarket, b: RankedSeriesMarket) => b.probability - a.probability)
                          .slice(0, 4)
                      : [{ marketItem: market, index: 0, probability: Number(baseOutcomePrices[0] ?? 0) }];

                    const seriesEntries = await Promise.all(
                      rankedSeriesMarkets.map(async ({ marketItem, index }: RankedSeriesMarket) => {
                        let history = await fetchBestSeriesHistory(marketItem, controller.signal, {
                          exhaustive: false,
                          allowFailedRetry: options.allowSeriesFailedRetry,
                        });
                        if (history.length === 0) {
                          history = await fetchBestSeriesHistory(marketItem, controller.signal, {
                            exhaustive: true,
                            allowFailedRetry: options.allowSeriesFailedRetry,
                          });
                        }
                        if (history.length === 0) return null;
                        return {
                          index,
                          label: getOutcomeLabel(marketItem, index),
                          normalizedLabel: normalizeOutcomeKey(getOutcomeLabel(marketItem, index)),
                          history,
                        };
                      }),
                    );

                    const chartPoints = seriesEntries
                      .filter(Boolean)
                      .reduce((acc: Record<string, ChartPoint[]>, item: any) => {
                        acc[item.label] = item.history;
                        acc[`__index_${item.index}`] = item.history;
                        acc[`__label_${item.normalizedLabel}`] = item.history;
                        return acc;
                      }, {});

                    if (Object.keys(chartPoints).length > 0) {
                      const firstSeries = (seriesEntries.find(Boolean) as any)?.history;
                      if (firstSeries?.length) {
                        chartPoints.Primary = firstSeries;
                      }
                      return chartPoints;
                    }

                    const fallbackSeries = await fetchSeriesHistory(conditionId, controller.signal, {
                      exhaustive: true,
                      allowFailedRetry: options.allowSeriesFailedRetry,
                    });
                    if (fallbackSeries.length > 0) {
                      return { Primary: fallbackSeries };
                    }
                    return null;
                  })()
                : Promise.resolve<Record<string, ChartPoint[]> | null>(null);

              const [orderbooksByTokenId, nextChartData] = await Promise.all([
                orderbooksPromise,
                chartDataPromise,
              ]);

              if (
                controller.signal.aborted ||
                activeRouteSlugRef.current !== normalizedRequestedSlug
              ) {
                return;
              }

              commitMarketData(
                storeKey,
                {
                  ...baseMarketData,
                  orderbooks: orderbooksByTokenId,
                  chartData: nextChartData ?? baseMarketData.chartData,
                },
                nextChartData,
                orderbooksByTokenId,
                options.includeSeries,
              );
            }
          }
        } catch (error) {
          if ((error as Error).name !== 'AbortError') {
            console.error('Error fetching market data:', error);
            const cached = readCachedEvent();
            if (cached) {
              applyCachedEvent(cached);
            } else if (options.includeSeries) {
              setChartHistoryState('empty');
            }
          }
        }
      };

      // Track last heavy chart-series refresh; light refresh still runs every EVENT_REFRESH_MS.
      let lastSeriesRefreshAt = Date.now();
      fetchMarketData({ includeChat: false, includeSeries: true, allowSeriesFailedRetry: true });

      const refreshId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const now = Date.now();
        const shouldRefreshSeries = now - lastSeriesRefreshAt >= SERIES_BACKGROUND_REFRESH_MS;
        fetchMarketData({
          includeChat: false,
          includeSeries: shouldRefreshSeries,
          allowSeriesFailedRetry: shouldRefreshSeries,
        });
        if (shouldRefreshSeries) {
          lastSeriesRefreshAt = now;
        }
      }, EVENT_REFRESH_MS);
      return () => {
        window.clearInterval(refreshId);
        activeRequestRef.current?.abort();
      };
    }
    return undefined;
  }, [marketSlug, setPredictActiveMarketKey, setPredictMarketsData]);

  // Process outcomes data
  const outcomes: OutcomeData[] = useMemo(() => {
    if (!activeMarket || Object.keys(activeMarket).length === 0) return [];
    const outcomeLabels = Array.isArray(activeMarket?.outcomes)
      ? activeMarket.outcomes.filter((item: any) => item != null && String(item).trim() !== '')
      : [];
    const outcomePrices = Array.isArray(activeMarket?.outcomePrices) ? activeMarket.outcomePrices : [];
    if (!outcomeLabels.length || !outcomePrices.length) return [];
    const markets = activeMarket?.markets || [];
    const isMultiOutcome = markets.length > 1;

    const outcomeData = outcomeLabels.map((label: string, idx: number) => {
      const price = Number(outcomePrices[idx] ?? 0);
      const marketForOutcome = isMultiOutcome ? markets[idx] : markets[0];
      const marketVolume =  marketForOutcome?.volume || 0;
      const marketVolume24hr = marketForOutcome?.volume24hr || 0;

      const isConcluded = isMultiOutcome && isConcludedOutcomeMarket(marketForOutcome);

      return {
        chartKey: `__index_${idx}`,
        name: label,
        probability: price,
        volume: marketVolume || (activeMarket?.volume24hr || 0) / outcomeLabels.length,
        marketVolume24hr: marketVolume24hr,
        yesPrice: price,
        noPrice: Math.max(0, Math.min(1, 1 - price)),
        color: OUTCOME_COLORS[idx % OUTCOME_COLORS.length],
        isConcluded,
        image: marketForOutcome?.image || marketForOutcome?.icon || activeMarket?.iconURL || '',
      };
    });

    const filteredOutcomeData = isMultiOutcome
      ? outcomeData.filter((outcome: OutcomeData) => !outcome.isConcluded)
      : outcomeData;
    const displayOutcomeData = filteredOutcomeData.length ? filteredOutcomeData : outcomeData;

    if (displayOutcomeData.length > 2) {
      displayOutcomeData.sort((a: OutcomeData, b: OutcomeData) => b.probability - a.probability);
    }

    return displayOutcomeData;
  }, [activeMarket]);
  const chartOutcomes = useMemo(() => outcomes.slice(0, 4), [outcomes]);
  // Mutually exclusive outcomes can't sum far past 100%, so a big overshoot in
  // the plotted top-4 means resolved sub-markets are polluting the ranking and
  // the chart would be nonsense. Remove this gate once the ranking is trusted.
  const chartLooksInconsistent = useMemo(() => {
    const isMultiOutcomeEvent =
      Array.isArray(activeMarket?.markets) && activeMarket.markets.length > 1;
    if (!isMultiOutcomeEvent) return false;
    const probabilitySum = chartOutcomes.reduce(
      (sum: number, outcome: OutcomeData) =>
        sum + (Number.isFinite(outcome.probability) ? outcome.probability : 0),
      0,
    );
    return probabilitySum > 1.1;
  }, [activeMarket, chartOutcomes]);
  const showChartOverlay = chartHistoryState !== 'ready' || chartOutcomes.length === 0;
  const chartOverlayMessage =
    chartHistoryState === 'empty' ? 'History unavailable' : 'Loading chart...';

  // Sort outcomes
  const sortedOutcomes = useMemo(() => {
    return [...outcomes].sort((a, b) => {
      const mult = sortConfig.direction === 'asc' ? 1 : -1;
      if (sortConfig.column === 'probability') {
        return (a.probability - b.probability) * mult;
      }
      return a.name.localeCompare(b.name) * mult;
    });
  }, [outcomes, sortConfig]);

  const leaderOutcomeName = useMemo(() => {
    if (!outcomes.length) return null;
    return outcomes.reduce((leader, current) => (
      current.probability > leader.probability ? current : leader
    )).name;
  }, [outcomes]);

  // Get selected outcome data
  const selectedOutcomeData = useMemo(() => {
    return outcomes.find(o => o.name === selectedOutcome);
  }, [outcomes, selectedOutcome]);

  useEffect(() => {
    if (!outcomes.length) return;
    if (!selectedOutcome || !outcomes.some((outcome: OutcomeData) => outcome.name === selectedOutcome)) {
      setSelectedOutcome(outcomes[0].name);
    }
  }, [outcomes, selectedOutcome]);

  useEffect(() => {
    localStorage.setItem('predict_ob_amounts_quote', amountsQuote);
  }, [amountsQuote]);

  const baseInterval = useMemo(() => {
    const market = activeMarket?.markets?.[0];
    const tickSizeRaw = market?.minimum_tick_size ?? market?.tickSize ?? market?.minTickSize;
    const tickSize = Number(tickSizeRaw ?? DEFAULT_TICK_SIZE);
    return Number.isFinite(tickSize) && tickSize > 0 ? tickSize : DEFAULT_TICK_SIZE;
  }, [activeMarket?.markets, activeMarket?.contractId]);

  useEffect(() => {
    setOBInterval(baseInterval);
  }, [baseInterval]);

  // Streams recent-activity rows from Polymarket market WS only (no historical pre-seeding).
  useEffect(() => {
    const conditionId = String(activeMarket?.contractId || '').trim();
    if (!conditionId) {
      lastActivityStreamRef.current = null;
      setLiveTrades([]);
      setLiveTradesConnected(false);
      setLiveTradesError(null);
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupTimers = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const mergeTrades = (incoming: LiveTrade[]) => {
      if (!incoming.length) return;
      setLiveTrades((prev) => {
        const deduped = new Map<string, LiveTrade>();
        [...incoming, ...prev].forEach((trade) => {
          if (!deduped.has(trade.key)) {
            deduped.set(trade.key, trade);
          }
        });
        return Array.from(deduped.values())
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, LIVE_TRADES_MAX_ITEMS);
      });
    };

    const mapTrade = (raw: any, source: 'stream'): LiveTrade | null => {
      const assetId = String(raw?.asset ?? raw?.asset_id ?? '').trim();
      const side = parseTradeSide(raw?.side);
      const price = Number(raw?.price ?? raw?.last_trade_price ?? raw?.lastTradePrice ?? 0);
      const size = Number(raw?.size ?? raw?.amount ?? raw?.quantity ?? 0);
      if (!assetId || !Number.isFinite(price) || !Number.isFinite(size)) {
        return null;
      }
      const timestamp = parseTradeTimestampSeconds(raw?.timestamp ?? raw?.time ?? raw?.createdAt);
      const txHash = String(raw?.transactionHash ?? raw?.txHash ?? raw?.tx_hash ?? '').trim();
      const trader = String(raw?.proxyWallet ?? raw?.maker ?? raw?.taker ?? raw?.user ?? '').trim();
      const activityLookup = activityOutcomeByAssetRef.current;
      const outcome = String(
        raw?.outcome ??
          activityLookup.get(assetId) ??
          activityLookup.get(normalizeTradeAssetId(assetId)) ??
          '',
      ).trim();
      const stableKey = txHash
        ? `${txHash}:${assetId}:${side}`
        : `${assetId}:${timestamp}:${side}:${price}:${size}`;
      return {
        key: stableKey,
        timestamp,
        side,
        price,
        size,
        assetId,
        conditionId,
        outcome,
        trader,
        txHash,
        source,
      };
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      cleanupTimers();
      reconnectTimer = setTimeout(() => {
        if (!cancelled) connectLiveStream();
      }, LIVE_TRADES_WS_RECONNECT_MS);
    };

    const connectLiveStream = () => {
      if (!activityTokenIds.length || cancelled) {
        setLiveTradesConnected(false);
        return;
      }

      try {
        ws = new WebSocket('wss://ws-subscriptions-clob.polymarket.com/ws/market');
      } catch (error) {
        console.warn('Predict trade stream init failed:', error);
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (cancelled || !ws) return;
        setLiveTradesConnected(true);
        setLiveTradesError(null);
        try {
          ws.send(JSON.stringify({ assets_ids: activityTokenIds, type: 'market' }));
        } catch (error) {
          console.warn('Predict trade stream subscribe failed:', error);
        }

        cleanupTimers();
        pingTimer = setInterval(() => {
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          try {
            ws.send('PING');
          } catch (error) {
            console.warn('Predict trade stream ping failed:', error);
          }
        }, LIVE_TRADES_WS_PING_MS);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const rawData = typeof event.data === 'string' ? event.data : String(event.data);
          if (rawData === 'PONG' || rawData === 'CONNECTED') return;
          const payload = JSON.parse(rawData);
          const events = Array.isArray(payload) ? payload : [payload];
          const updates = events
            .filter((item: any) => item?.event_type === 'last_trade_price')
            .map((item: any) => mapTrade(item, 'stream'))
            .filter(Boolean) as LiveTrade[];
          mergeTrades(updates);
        } catch (error) {
          // Ignore unknown frames.
          if (import.meta.env.DEV) {
            console.debug('Predict trade stream parse skipped:', error);
          }
        }
      };

      ws.onerror = (error) => {
        if (cancelled) return;
        console.warn('Predict trade stream error:', error);
        setLiveTradesConnected(false);
        setLiveTradesError('Trade stream disconnected');
      };

      ws.onclose = () => {
        if (cancelled) return;
        setLiveTradesConnected(false);
        scheduleReconnect();
      };
    };

    const shouldResetTrades = lastActivityStreamRef.current !== conditionId;
    lastActivityStreamRef.current = conditionId;
    if (shouldResetTrades) {
      setLiveTrades([]);
    }
    setLiveTradesConnected(false);
    setLiveTradesError(null);
    connectLiveStream();

    return () => {
      cancelled = true;
      cleanupTimers();
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close failures.
        }
      }
    };
  }, [activeMarket?.contractId, activityTokenIdsKey]);

  // Canonical outcome-index -> [yesTokenId, noTokenId] resolution. Token ids
  // are read off markets[idx] — the same object whose label produced the row —
  // because outcomes[] and markets[] are always written together (by this
  // component and by PredictExplorer, which shares the store entry and
  // rewrites those two arrays with an open-markets-only list on its price
  // refresh). The parallel orderbookTokenIds array is NOT rewritten in that
  // path, so indexing into it can point at a different (even never-listed)
  // market's tokens — breaking order placement and per-row charts together.
  // It survives only as a fallback for entries whose market objects carry no
  // token ids.
  const getTokenPairForOutcomeIndex = useCallback(
    (outcomeIdx: number): string[] => {
      const marketsList = Array.isArray(activeMarket?.markets) ? activeMarket.markets : [];
      const isMulti = marketsList.length > 1;
      const marketForOutcome = marketsList[isMulti ? outcomeIdx : 0];
      const fromMarket = getOrderbookTokenIdsForMarket(marketForOutcome);
      if (fromMarket.length) return fromMarket;
      const groups = Array.isArray(activeMarket?.orderbookTokenIds)
        ? activeMarket.orderbookTokenIds
        : [];
      return (groups[isMulti ? outcomeIdx : 0] || []).map(String);
    },
    [activeMarket?.markets, activeMarket?.orderbookTokenIds],
  );

  const orderbookInfo = useMemo(() => {
    const outcomesList = Array.isArray(activeMarket?.outcomes) ? activeMarket.outcomes : [];
    const outcomeIndex = outcomesList.indexOf(selectedOutcome ?? '');
    const safeOutcomeIndex = outcomeIndex >= 0 ? outcomeIndex : 0;
    const isMultiOutcome = Array.isArray(activeMarket?.markets) && activeMarket.markets.length > 1;

    const tokenSet = getTokenPairForOutcomeIndex(safeOutcomeIndex);
    const yesTokenId = tokenSet?.[0];
    const noTokenId = tokenSet?.[1];
    const tokenId = isMultiOutcome
      ? (selectedSide === 'No' ? noTokenId : yesTokenId)
      : (outcomeIndex === 1 ? noTokenId : yesTokenId) ?? (selectedSide === 'No' ? noTokenId : yesTokenId);

    const book = tokenId ? activeMarket?.orderbooks?.[tokenId] : null;
    return { book: book ?? null, tokenId: tokenId ?? null };
  }, [
    getTokenPairForOutcomeIndex,
    activeMarket?.orderbooks,
    activeMarket?.markets,
    activeMarket?.outcomes,
    selectedOutcome,
    selectedSide,
  ]);

  const orderbookData = useMemo(() => {
    const book = orderbookInfo.book;
    // Converts raw book levels into typed numeric {price, size} rows.
    const normalizeOrders = (orders: any[]) =>
      orders
        .map((order) => {
          const price = Number(order?.price ?? order?.[0]);
          const size = Number(order?.size ?? order?.[1]);
          if (!Number.isFinite(price) || !Number.isFinite(size)) return null;
          return { price, size };
        })
        .filter(Boolean) as Array<{ price: number; size: number }>;

    const bids = Array.isArray(book?.bids)
      ? normalizeOrders(book.bids).sort((a, b) => b.price - a.price)
      : [];
    const asks = Array.isArray(book?.asks)
      ? normalizeOrders(book.asks).sort((a, b) => a.price - b.price)
      : [];

    let runningBid = 0;
    const processedBids = bids.map((order) => {
      const sizeVal = amountsQuote === 'Quote' ? order.size * order.price : order.size;
      runningBid += sizeVal;
      return { ...order, size: sizeVal, totalSize: runningBid, shouldFlash: false, userPrice: false };
    });

    let runningAsk = 0;
    const processedAsks = asks.map((order) => {
      const sizeVal = amountsQuote === 'Quote' ? order.size * order.price : order.size;
      runningAsk += sizeVal;
      return { ...order, size: sizeVal, totalSize: runningAsk, shouldFlash: false, userPrice: false };
    });

    let highestBid = processedBids[0]?.price;
    let lowestAsk = processedAsks[0]?.price;
    if (highestBid == null && lowestAsk != null) highestBid = lowestAsk;
    if (lowestAsk == null && highestBid != null) lowestAsk = highestBid;
    const avgPrice =
      highestBid !== undefined && lowestAsk !== undefined
        ? (highestBid + lowestAsk) / 2
        : null;
    const spreadValue =
      highestBid !== undefined && lowestAsk !== undefined
        ? Math.max(0, lowestAsk - highestBid)
        : null;
    const spreadData = {
      spread: spreadValue != null ? formatActivityPrice(spreadValue) : '',
      averagePrice: avgPrice != null ? formatActivityPrice(avgPrice) : '',
    };

    return {
      roundedBuyOrders: processedBids,
      roundedSellOrders: processedAsks,
      spreadData,
    };
  }, [orderbookInfo.book, amountsQuote, baseInterval]);

  const clampChartSplitRatio = useCallback((value: number) => {
    if (!Number.isFinite(value)) return CHART_SPLIT_DEFAULT_RATIO;
    return Math.min(CHART_SPLIT_MAX_RATIO, Math.max(CHART_SPLIT_MIN_RATIO, value));
  }, []);

  const beginChartSplitResize = useCallback((clientY: number) => {
    const leftPanel = leftPanelRef.current;
    if (!leftPanel) return;
    const panelHeight = leftPanel.getBoundingClientRect().height;
    if (!Number.isFinite(panelHeight) || panelHeight <= 0) return;
    chartSplitResizeStateRef.current = {
      startY: clientY,
      startRatio: chartSplitRatio,
      panelHeight,
    };
    setIsChartSplitResizing(true);
  }, [chartSplitRatio]);

  const handleChartSplitMouseDown = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    beginChartSplitResize(event.clientY);
  }, [beginChartSplitResize]);

  const handleChartSplitTouchStart = useCallback((event: React.TouchEvent<HTMLButtonElement>) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    beginChartSplitResize(touch.clientY);
  }, [beginChartSplitResize]);

  useEffect(() => {
    if (!isChartSplitResizing) return;

    const applyClientY = (clientY: number) => {
      const state = chartSplitResizeStateRef.current;
      if (!state || state.panelHeight <= 0) return;
      const deltaPx = clientY - state.startY;
      const deltaRatio = (deltaPx / state.panelHeight) * 100;
      const nextRatio = clampChartSplitRatio(state.startRatio + deltaRatio);
      setChartSplitRatio(nextRatio);
    };

    const handleMouseMove = (event: MouseEvent) => {
      applyClientY(event.clientY);
    };

    const handleTouchMove = (event: TouchEvent) => {
      const touch = event.touches?.[0];
      if (!touch) return;
      event.preventDefault();
      applyClientY(touch.clientY);
    };

    const stopResize = () => {
      setIsChartSplitResizing(false);
      chartSplitResizeStateRef.current = null;
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', stopResize);
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', stopResize);
    document.body.style.userSelect = 'none';

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', stopResize);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', stopResize);
      document.body.style.userSelect = '';
    };
  }, [clampChartSplitRatio, isChartSplitResizing]);

  const orderbookIsLoading = Boolean(orderbookInfo.tokenId && !orderbookInfo.book);
  const orderbookSymbol = selectedOutcome || 'Shares';
  // Converts selected orderbook row price into a prefilled limit-order value (in cents).
  const handleOrderbookLimit = useCallback((price: number) => {
    if (!Number.isFinite(price)) return;
    setOrderType('Limit');
    setLimitPrice(Math.round(price * 100));
  }, []);

  useEffect(() => {
    setLimitPriceInput(String(limitPrice));
  }, [limitPrice]);

  const clampLimitPrice = useCallback((value: number) => {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(99, Math.round(value)));
  }, []);

  const handleLimitPriceInputChange = useCallback((rawValue: string) => {
    const digitsOnly = rawValue.replace(/[^0-9]/g, '');
    if (digitsOnly === '') {
      setLimitPriceInput('');
      setLimitPrice(0);
      return;
    }
    const parsed = clampLimitPrice(Number(digitsOnly));
    setLimitPriceInput(String(parsed));
    setLimitPrice(parsed);
  }, [clampLimitPrice]);

  const handleLimitPriceInputBlur = useCallback(() => {
    const parsed = clampLimitPrice(Number(limitPriceInput || '0'));
    setLimitPriceInput(String(parsed));
    setLimitPrice(parsed);
  }, [clampLimitPrice, limitPriceInput]);

  // Calculate potential win
  const toWin = useMemo(() => {
    if (!amount || !selectedOutcomeData) return '0.00';
    const price = selectedSide === 'Yes' ? selectedOutcomeData.yesPrice : selectedOutcomeData.noPrice;
    if (price <= 0) return '0.00';
    const potentialWin = (Number(amount) / price) - Number(amount);
    return potentialWin.toFixed(2);
  }, [amount, selectedOutcomeData, selectedSide]);

  // Builds a compact "Xd Yh" / "Xh Ym" countdown string from the event end date.
  const getCountdown = useCallback((endDate: string) => {
    if (!endDate) return null;
    const end = new Date(endDate).getTime();
    const now = Date.now();
    const diff = end - now;

    if (diff <= 0) return 'Ended';

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (days > 0) return `${days}d ${hours}h`;
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  }, []);

  // Initialize chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Clear existing chart
    if (chartRef.current) {
      chartRef.current.remove();
      chartRef.current = null;
      seriesRefs.current.clear();
    }

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: 'rgba(255, 255, 255, 0.5)',
      },
      grid: {
        vertLines: { color: 'rgba(170, 174, 207, 0.06)' },
        horzLines: { color: 'rgba(170, 174, 207, 0.06)' },
      },
      crosshair: {
        vertLine: { color: 'rgba(170, 174, 207, 0.3)', width: 1, style: 2 },
        horzLine: { color: 'rgba(170, 174, 207, 0.3)', width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: 'rgba(170, 174, 207, 0.1)',
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: 'rgba(170, 174, 207, 0.1)',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true },
      handleScale: { mouseWheel: true, pinch: true },
    });

    chartRef.current = chart;
    chartViewportStateRef.current = null;

    // Add line series for top outcomes only
    chartOutcomes.forEach((outcome) => {
      const lineSeries = chart.addLineSeries({
        color: outcome.color,
        lineWidth: 2,
        priceFormat: {
          type: 'custom',
          formatter: (price: number) => `${price.toFixed(0)}%`,
        },
        autoscaleInfoProvider: () => {
          const range = chartYRangeRef.current;
          if (!range) return null;
          return {
            priceRange: {
              minValue: range.min,
              maxValue: range.max,
            },
          };
        },
      });
      seriesRefs.current.set(outcome.chartKey, lineSeries);
    });

    // Keeps chart dimensions synced with the container on viewport changes.
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight,
        });
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, [chartOutcomes]);

  useEffect(() => {
    if (!chartRef.current || !chartContainerRef.current) return;
    const rafId = window.requestAnimationFrame(() => {
      if (!chartRef.current || !chartContainerRef.current) return;
      chartRef.current.applyOptions({
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight,
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [chartSplitRatio]);

  // Update chart data
  useEffect(() => {
    if (!chartRef.current || chartOutcomes.length === 0) return;
    const plottedValues: number[] = [];
    const plottedTimes: number[] = [];
    const primaryData = chartData['Primary'] || [];
    const isBinaryMarket = chartOutcomes.length === 2;

    chartOutcomes.forEach((outcome, index) => {
      const series = seriesRefs.current.get(outcome.chartKey);
      if (!series) return;

      const directByIndex = chartData[outcome.chartKey] || [];
      const directByLabel = chartData[outcome.name] || [];
      const normalizedKey = normalizeOutcomeKey(outcome.name);
      const directByNormalized = chartData[`__label_${normalizedKey}`] || [];
      const directCandidates = [directByLabel, directByNormalized, directByIndex]
        .filter((candidate) => candidate.length > 1)
        .sort((a, b) => {
          const rangeDelta = getSeriesRange(b) - getSeriesRange(a);
          if (Math.abs(rangeDelta) > 0.0001) return rangeDelta;
          return b.length - a.length;
        });
      const directOutcomeData = directCandidates[0] || [];
      let pointsToPlot: ChartPoint[] = [];
      const directRange = getSeriesRange(directOutcomeData);
      const primaryRange = getSeriesRange(primaryData);

      if (directOutcomeData.length > 1 && (!isBinaryMarket || directRange > 0.2 || primaryRange <= 0.2)) {
        pointsToPlot = directOutcomeData;
      } else if (isBinaryMarket && primaryData.length > 1) {
        pointsToPlot = index === 0
          ? primaryData
          : primaryData.map((point) => ({
              time: point.time,
              value: Math.max(0, Math.min(100, 100 - point.value)),
            }));
      }

      const data = pointsToPlot.map((point) => ({
        time: point.time as any,
        value: Math.max(0, Math.min(100, point.value)),
      }));

      data.forEach((point) => {
        plottedValues.push(point.value);
        plottedTimes.push(Number(point.time));
      });
      series.setData(data);
    });

    if (plottedValues.length > 0) {
      let min = Math.min(...plottedValues);
      let max = Math.max(...plottedValues);
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        chartYRangeRef.current = null;
      } else {
        if (max === min) {
          min = Math.max(0, min - 1.5);
          max = Math.min(100, max + 1.5);
        }
        const span = max - min;
        const pad = Math.max(span * 0.18, 1.1);
        chartYRangeRef.current = {
          min: Math.max(0, min - pad),
          max: Math.min(100, max + pad),
        };
      }
    } else {
      chartYRangeRef.current = null;
    }

    const marketKey = String(activeMarket?.contractId || '').trim();
    const shouldResetViewport =
      !chartViewportStateRef.current ||
      chartViewportStateRef.current.marketKey !== marketKey ||
      chartViewportStateRef.current.interval !== selectedInterval;

    if (shouldResetViewport && plottedTimes.length > 0) {
      const timePoints = Array.from(new Set(plottedTimes))
        .filter((time) => Number.isFinite(time))
        .sort((a, b) => a - b)
        .map((time) => ({ time, value: 0 }));
      const viewport = getIntervalViewport(timePoints, selectedInterval);
      if (selectedInterval === 'ALL' || !viewport) {
        chartRef.current.timeScale().fitContent();
      } else {
        chartRef.current.timeScale().setVisibleRange({
          from: viewport.from as any,
          to: viewport.to as any,
        });
      }
      chartViewportStateRef.current = {
        marketKey,
        interval: selectedInterval,
      };
    }
  }, [activeMarket?.contractId, chartData, chartOutcomes, selectedInterval]);

  // Toggles outcome table sorting by column and direction.
  const handleSort = (column: string) => {
    setSortConfig(prev => ({
      column,
      direction: prev.column === column && prev.direction === 'desc' ? 'asc' : 'desc',
    }));
  };

  // Adds quick-select dollar presets to the market-order amount.
  const handlePreset = (value: number) => {
    setAmount(prev => (Number(prev || 0) + value).toString());
  };

  // Logs the complete error (raw object + response payload when present) to
  // devtools, then returns a UI-safe message: HTML blobs (e.g. Cloudflare
  // error pages) are stripped and everything is truncated, since the inline
  // error element can't fit them — the full version is always in console.
  const ORDER_ERROR_UI_MAX_CHARS = 400;
  const reportOrderError = (
    context: string,
    err: any,
    fallback = 'Transaction failed',
  ): string => {
    console.error(`[Predict] ${context} error:`, err);
    if (err?.response?.data !== undefined) {
      console.error(`[Predict] ${context} error response data:`, err.response.data);
    }
    let msg = String(err?.shortMessage ?? err?.message ?? err ?? '').trim();
    if (/<\/?[a-z][^>]*>/i.test(msg)) {
      msg = msg.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (msg.length > ORDER_ERROR_UI_MAX_CHARS) {
      msg = `${msg.slice(0, ORDER_ERROR_UI_MAX_CHARS)}… (full error in console)`;
    }
    return msg || fallback;
  };

  // GTD expiration in unix seconds, or null for GTC. The CLOB enforces a
  // 1-minute security threshold past the stated expiration (an order meant
  // to live 30s must be sent with expiration = now + 1min + 30s), and the
  // SDK passes the value through untouched — so the buffer is added here to
  // make orders rest for the duration the user actually picked.
  const computeExpirationSeconds = (): number | null => {
    if (orderType !== 'Limit' || !expirationEnabled) return null;
    const GTD_SECURITY_BUFFER_SECONDS = 60;
    const now = Date.now();
    let target: number;
    switch (expirationDuration) {
      case '5m':
        target = now + 5 * 60_000;
        break;
      case '1h':
        target = now + 60 * 60_000;
        break;
      case '12h':
        target = now + 12 * 60 * 60_000;
        break;
      case '24h':
        target = now + 24 * 60 * 60_000;
        break;
      case 'End of day': {
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);
        target = endOfDay.getTime();
        break;
      }
      case 'Custom': {
        target = Date.parse(expirationCustom);
        if (!Number.isFinite(target)) {
          throw new Error('Enter a valid expiration date and time');
        }
        break;
      }
      default:
        return null;
    }
    if (target <= now) {
      throw new Error('Expiration must be in the future');
    }
    return Math.floor(target / 1000) + GTD_SECURITY_BUFFER_SECONDS;
  };

  const handlePlaceOrder = async () => {
    if (!selectedOutcome) return;
    if (orderType === 'Market' && (!amount || Number(amount) <= 0)) return;
    if (orderType === 'Limit' && (!shares || Number(shares) <= 0)) return;

    const tokenID = orderbookInfo.tokenId;
    if (!tokenID) {
      setOrderError('No token ID found for this outcome');
      return;
    }

    const eth = (window as any).ethereum;
    if (!eth?.request) {
      setOrderError(
        'Install an EOA browser wallet (MetaMask, Rabby) to place predictions',
      );
      return;
    }

    setIsPlacingOrder(true);
    setOrderError(null);
    setOrderSuccess(null);

    try {
      // 1) Make sure the wallet is on Polygon (137 / 0x89). Polymarket's CLOB
      //    only accepts signatures from chainId 137.
      await ensurePolygonChain(eth);

      // 2) Resolve the active EOA from window.ethereum (Polymarket validates
      //    the signature against this address — it must match the WalletClient).
      const accounts = (await eth.request({
        method: 'eth_accounts',
      })) as string[] | undefined;
      let signerAddress = accounts?.[0];
      if (!signerAddress) {
        const requested = (await eth.request({
          method: 'eth_requestAccounts',
        })) as string[] | undefined;
        signerAddress = requested?.[0];
      }
      if (!signerAddress || !/^0x[a-fA-F0-9]{40}$/.test(signerAddress)) {
        throw new Error('No valid wallet account available to sign with');
      }

      // 3) Build a viem WalletClient bound to the injected provider. This is
      //    what the SDK expects as `signer`.
      const walletClient = createWalletClient({
        account: signerAddress as `0x${string}`,
        chain: polygon,
        transport: custom(eth),
      });

      // 4) Pull negRisk + tickSize off the active market. Fall back to
      //    `minimum_tick_size` if the snake_case field is what came back from
      //    Polymarket's API, and 0.01 as a safe ultimate default.
      const marketForOutcome = activeMarket?.markets?.[0];
      const negRisk = Boolean(marketForOutcome?.negRisk);
      const rawTickSize =
        marketForOutcome?.orderPriceMinTickSize ??
        marketForOutcome?.minimum_tick_size ??
        '0.01';
      const tickSize = String(rawTickSize) as TickSize;

      // 5) Get / cache the L2 API credentials. createOrDeriveApiKey prompts the
      //    wallet once to sign the auth payload; we cache the result per wallet
      //    so subsequent orders only require one signature (the order itself).
      let creds: ApiKeyCreds | undefined = readCachedClobCreds(signerAddress);

      // Resolve the user's Polymarket proxy wallet: orders are funded from
      // and made by the proxy wallet (POLY_1271 signature type). The App
      // resolves it once at wallet connect; only fetch here if that lookup
      // failed or hasn't completed yet.
      let resolvedProxy: string | null = proxyWallet;
      if (!resolvedProxy) {
        try {
          const profileRes = await fetch(
            `https://gamma-api.polymarket.com/public-profile?address=${signerAddress}`,
          );
          if (profileRes.ok) {
            const profile = await profileRes.json();
            resolvedProxy = profile?.proxyWallet || null;
          }
        } catch {
          resolvedProxy = null;
        }
      }
      if (!resolvedProxy) {
        throw new Error(
          'No Polymarket account found. Please create an account at polymarket.com first.',
        );
      }

      const HOST = import.meta.env.VITE_SERVER_URL;
      const client = new ClobClient({
        host: HOST,
        chain: Chain.POLYGON,
        signer: walletClient as any,
        signatureType: SignatureTypeV2.POLY_1271,
        funderAddress: resolvedProxy,
        creds,
        throwOnError: true,
      });

      if (!creds) {
        try {
          creds = await client.createOrDeriveApiKey();
          writeCachedClobCreds(signerAddress, creds);
        } catch (apiErr: any) {
          const reason =
            apiErr?.shortMessage ?? apiErr?.message ?? String(apiErr);
          throw new Error(`Could not derive Polymarket API key: ${reason}`);
        }
        // Attach the freshly-derived creds so L2-authed endpoints (incl.
        // order posting) carry them. `creds` is readonly in the SDK types
        // but is a plain runtime property read at call time.
        (client as { creds?: ApiKeyCreds }).creds = creds;
      }

      clobClientRef.current = client;
      setFallbackProxyWallet(resolvedProxy);
      setPolyCreds(creds);

      // 6) Seed the SDK's market-info caches. createOrder/createMarketOrder
      //    otherwise resolve tick size / neg-risk / fees via
      //    /markets-by-token + /clob-markets, and the latter must return the
      //    compact MarketDetails shape ({t: [...], mts, nr, fd}) or the SDK
      //    throws "failed to fetch market info for condition id". Seeding
      //    feeInfos short-circuits _ensureMarketInfoCached; zero fees are
      //    safe because v2 signed orders carry no fee fields and fee info is
      //    only consumed by balance-capped buys (userUSDCBalance), which we
      //    never pass.
      client.tickSizes[tokenID] = tickSize;
      client.negRisk[tokenID] = negRisk;
      client.feeInfos[tokenID] = { rate: 0, exponent: 0 };

      // 7) Build price / side and dispatch via the SDK. "Market" orders are
      //    placed as GTC limit orders at the current market price with one
      //    tick of slippage tolerance in the trade direction (buys bid a
      //    tick above, sells offer a tick below) so small book moves between
      //    quote and submission still fill.
      const side = tradeAction === 'Buy' ? Side.BUY : Side.SELL;
      const tick = Number(tickSize);
      const marketPrice =
        (selectedSide === 'Yes'
          ? selectedOutcomeData?.yesPrice
          : selectedOutcomeData?.noPrice) ?? 0;
      const price =
        orderType === 'Market'
          ? Math.min(
              Math.max(
                side === Side.BUY ? marketPrice + tick : marketPrice - tick,
                tick,
              ),
              1 - tick,
            )
          : limitPrice / 100;

      const expirationSeconds = computeExpirationSeconds();

      console.log('[Predict] placing order', {
        signerAddress,
        tokenID,
        orderType,
        side,
        price,
        amount,
        shares,
        tickSize,
        negRisk,
        expiration: expirationSeconds,
      });

      let result: any;
      try {
        // "Market" orders are placed as GTC limit orders; `amount` is USDC
        // notional, converted to shares at the unadjusted market price so the
        // slippage tolerance only widens the limit price, not the size.
        // Limit orders with an expiration go out as GTD instead of GTC.
        result = await client.createAndPostOrder(
          {
            tokenID,
            price,
            side,
            size:
              orderType === 'Market'
                ? Number(amount) / (marketPrice || price)
                : Number(shares),
            ...(expirationSeconds != null
              ? { expiration: expirationSeconds }
              : {}),
            ...(import.meta.env.VITE_BUILDER_CODE
              ? { builderCode: import.meta.env.VITE_BUILDER_CODE }
              : {}),
          },
          { tickSize, negRisk },
          expirationSeconds != null ? OrderType.GTD : OrderType.GTC,
        );
      } catch (postErr: any) {
        // SDK throws ApiError with { message, status, data }
        const reason =
          postErr?.message ?? postErr?.shortMessage ?? String(postErr);
        // If our cached creds went stale (rotated / revoked), drop them so the
        // next attempt re-derives.
        if (postErr?.status === 401 || /api[_ ]?key/i.test(String(reason))) {
          localStorage.removeItem(getClobCredsKey(signerAddress));
        }
        throw new Error(`Order failed: ${reason}`);
      }

      if (result && result.success === false) {
        throw new Error(result.errorMsg || 'Order rejected by CLOB');
      }

      setOrderSuccess('Order placed successfully');
      setAmount('');
      setShares('');
      // The user-channel WS also delivers a PLACEMENT message, but it may
      // not be connected yet on the very first order — refresh directly.
      void fetchOpenOrders();
    } catch (err: any) {
      setOrderError(reportOrderError('place order', err, 'Order failed'));
    } finally {
      setIsPlacingOrder(false);
    }
  };

  // pUSD has 6 decimals, so cap merge/split inputs there to keep parseUnits happy.
  const sanitizePairAmount = (raw: string): string => {
    let v = raw.replace(/[^0-9.]/g, '');
    const firstDot = v.indexOf('.');
    if (firstDot !== -1) {
      v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, '');
      const [whole, frac] = v.split('.');
      v = `${whole}.${(frac ?? '').slice(0, 6)}`;
    }
    return v;
  };

  // Merge/Split run against Polymarket's CTF collateral adapters on-chain
  // (the CLOB SDK has no such methods), keeping the whole flow in pUSD.
  // Funds live in the user's Polymarket deposit wallet — a contract, so it
  // can't be the raw tx sender. The EOA signs an EIP-712 batch and submits
  // it to the deposit wallet factory, which executes the calls with the
  // deposit wallet as msg.sender.
  const handleMergeSplit = async () => {
    if (orderType !== 'Merge' && orderType !== 'Split') return;
    const isMerge = orderType === 'Merge';
    if (!selectedOutcomeConditionId) {
      setOrderError('No condition ID found for this outcome');
      return;
    }
    const amountNum = Number(pairActionAmount);
    if (!pairActionAmount || !Number.isFinite(amountNum) || amountNum <= 0) return;
    const maxAllowed = isMerge ? maxMergePairs : maxSplitUsdc;
    if (amountNum > maxAllowed) {
      setOrderError(
        isMerge
          ? 'Not enough Yes/No pairs to merge that amount'
          : 'Amount exceeds your pUSD balance',
      );
      return;
    }
    const eth = (window as any).ethereum;
    if (!eth?.request) {
      setOrderError(
        'Install an EOA browser wallet (MetaMask, Rabby) to merge/split',
      );
      return;
    }

    setIsPairActionRunning(true);
    setOrderError(null);
    setOrderSuccess(null);

    try {
      await ensurePolygonChain(eth);

      const accounts = (await eth.request({
        method: 'eth_accounts',
      })) as string[] | undefined;
      let signerAddress = accounts?.[0];
      if (!signerAddress) {
        const requested = (await eth.request({
          method: 'eth_requestAccounts',
        })) as string[] | undefined;
        signerAddress = requested?.[0];
      }
      if (!signerAddress || !/^0x[a-fA-F0-9]{40}$/.test(signerAddress)) {
        throw new Error('No valid wallet account available to sign with');
      }
      const owner = signerAddress as Address;

      let proxy: string | null = proxyWallet;
      if (!proxy) {
        try {
          const profileRes = await fetch(
            `https://gamma-api.polymarket.com/public-profile?address=${owner}`,
          );
          if (profileRes.ok) {
            const profile = await profileRes.json();
            proxy = profile?.proxyWallet || null;
          }
        } catch {
          proxy = null;
        }
      }
      if (!proxy || !/^0x[a-fA-F0-9]{40}$/.test(proxy)) {
        throw new Error(
          'No Polymarket account found. Please create an account at polymarket.com first.',
        );
      }
      const proxyAddr = proxy as Address;

      const publicClient = getPolygonPublicClient();
      // The injected wallet only signs the EIP-712 batch as the EOA; the
      // deposit wallet's calls are executed gaslessly by Polymarket's relayer.
      const walletClient = createWalletClient({
        account: owner,
        chain: polygon,
        transport: custom(eth),
      });
      const adapter = selectedOutcomeNegRisk
        ? NEG_RISK_CTF_COLLATERAL_ADAPTER_ADDRESS
        : CTF_COLLATERAL_ADAPTER_ADDRESS;
      const conditionId = selectedOutcomeConditionId as `0x${string}`;
      const amountBase = parseUnits(pairActionAmount, COLLATERAL_TOKEN_DECIMALS);

      // Batch the one-time approval (when missing) together with the action —
      // a single signature and a single transaction. Polymarket's own
      // onboarding usually grants approvals already, so read-check first.
      const calls: DepositWalletCall[] = [];
      if (isMerge) {
        const approved = await publicClient.readContract({
          address: CONDITIONAL_TOKENS_ADDRESS,
          abi: ConditionalTokensAbi,
          functionName: 'isApprovedForAll',
          args: [proxyAddr, adapter],
        });
        if (!approved) {
          calls.push({
            target: CONDITIONAL_TOKENS_ADDRESS,
            value: 0n,
            data: encodeFunctionData({
              abi: ConditionalTokensAbi,
              functionName: 'setApprovalForAll',
              args: [adapter, true],
            }),
          });
        }
      } else {
        const allowance = (await publicClient.readContract({
          address: PUSD_ADDRESS,
          abi: TokenAbi,
          functionName: 'allowance',
          args: [proxyAddr, adapter],
        })) as bigint;
        if (allowance < amountBase) {
          calls.push({
            target: PUSD_ADDRESS,
            value: 0n,
            data: encodeFunctionData({
              abi: TokenAbi,
              functionName: 'approve',
              args: [adapter, maxUint256],
            }),
          });
        }
      }
      calls.push({
        target: adapter,
        value: 0n,
        data: encodeFunctionData({
          abi: CtfCollateralAdapterAbi,
          functionName: isMerge ? 'mergePositions' : 'splitPosition',
          args: [
            PUSD_ADDRESS,
            PARENT_COLLECTION_ID,
            conditionId,
            [...BINARY_PARTITION],
            amountBase,
          ],
        }),
      });

      console.log(`[merge/split] ${isMerge ? 'mergePositions' : 'splitPosition'} batch:`, {
        adapter,
        signer: owner,
        depositWallet: proxyAddr,
        collateralToken: PUSD_ADDRESS,
        parentCollectionId: PARENT_COLLECTION_ID,
        conditionId,
        partition: BINARY_PARTITION.map((p) => `${p}n (${typeof p})`),
        amount: `${amountBase}n (${typeof amountBase})`,
        includesApproval: calls.length > 1,
      });
      await execViaDepositWallet({
        walletClient,
        owner,
        wallet: proxyAddr,
        calls,
        metadata: isMerge ? 'Merge positions' : 'Split position',
      });

      setOrderSuccess(
        isMerge
          ? `Merged ${pairActionAmount} pairs into $${amountNum.toFixed(2)}`
          : `Split $${amountNum.toFixed(2)} into ${pairActionAmount} Yes/No pairs`,
      );
      setPairActionAmount('');
      void fetchUserPositions();
      void fetchUsdcBalance();
      void fetchPortfolioValue();
    } catch (err: any) {
      const uiMessage = reportOrderError('merge/split', err);
      if (err?.code === 4001 || /rejected/i.test(String(err?.message ?? ''))) {
        setOrderError('Transaction rejected');
      } else {
        setOrderError(uiMessage);
      }
    } finally {
      setIsPairActionRunning(false);
    }
  };

  const getClobCredsKey = (address: string) =>
    `polymarket_clob_creds_${address.toLowerCase()}`;

  const readCachedClobCreds = (address: string): ApiKeyCreds | undefined => {
    const storageKey = getClobCredsKey(address);
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return undefined;
      const parsed = JSON.parse(raw);
      // Accept legacy caches that stored the raw `apiKey` field name.
      const key = parsed?.key ?? parsed?.apiKey;
      if (
        typeof key === 'string' && key &&
        typeof parsed?.secret === 'string' && parsed.secret &&
        typeof parsed?.passphrase === 'string' && parsed.passphrase
      ) {
        return { key, secret: parsed.secret, passphrase: parsed.passphrase };
      }
    } catch {
      // fall through to eviction
    }
    localStorage.removeItem(storageKey); // stale or malformed — drop it
    return undefined;
  };

  const writeCachedClobCreds = (address: string, creds: ApiKeyCreds) => {
    const { key, secret, passphrase } = creds;
    if (!key || !secret || !passphrase) return; // don't cache partial creds
    try {
      localStorage.setItem(
        getClobCredsKey(address),
        JSON.stringify({ key, secret, passphrase }),
      );
    } catch {
      // Storage full/blocked — safe to ignore, next order re-derives.
    }
  };

  // Condition id of the event's first market — fallback for scoping when
  // the full market list is unavailable.
  const activeConditionId =
    activeMarket?.markets?.[0]?.conditionId || activeMarket?.conditionId || null;

  // Every condition id in the active event. Multi-outcome events have one
  // market (own conditionId) per outcome, so scoping to activeConditionId
  // alone would miss orders resting on the other outcomes.
  const eventConditionIds = useMemo(() => {
    const markets: any[] = Array.isArray(activeMarket?.markets) ? activeMarket.markets : [];
    const ids = markets
      .map((m: any) => String(m?.conditionId ?? m?.condition_id ?? '').trim())
      .filter(Boolean);
    if (ids.length === 0 && activeConditionId) ids.push(activeConditionId);
    return [...new Set(ids)];
  }, [activeMarket?.markets, activeConditionId]);
  const eventConditionIdsKey = eventConditionIds.join('|');

  // How many markets in the active event use each icon URL. An icon shared
  // by 2+ markets is duplicated artwork (e.g. the same headshot on 5 of 6
  // fed-decision markets), not an outcome-distinct image.
  const eventIconCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const markets: any[] = Array.isArray(activeMarket?.markets) ? activeMarket.markets : [];
    for (const m of markets) {
      const urls = new Set(
        [m?.image, m?.icon].map((u: any) => String(u ?? '').trim()).filter(Boolean),
      );
      urls.forEach((url) => counts.set(url, (counts.get(url) ?? 0) + 1));
    }
    return counts;
  }, [activeMarket?.markets]);

  // Open orders come from the CLOB's L2-authed GET /data/orders via the SDK
  // (routed through VITE_SERVER_URL — direct clob.polymarket.com calls are
  // Cloudflare-blocked in the browser). The maker is implicit in the auth.
  // One unfiltered call covers all outcome markets of the event (per-market
  // fetches would cost N round-trips); scoped client-side to the event.
  const fetchOpenOrders = async () => {
    const client = clobClientRef.current;
    if (!client || eventConditionIds.length === 0) return;
    try {
      const orders = await client.getOpenOrders();
      const conditionIdSet = new Set(eventConditionIds);
      const seenIds = new Set<string>();
      const scoped = (Array.isArray(orders) ? orders : []).filter((order: any) => {
        if (!conditionIdSet.has(String(order?.market))) return false;
        const id = String(order?.id ?? '');
        if (!id || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      });
      setUserOrders(scoped);
    } catch (err) {
      console.error('[Predict] failed to fetch open orders', err);
    }
  };

  // data-api.polymarket.com is not Cloudflare-restricted, so no proxy needed.
  const fetchUserPositions = async () => {
    if (!proxyWallet) return;
    try {
      const params = new URLSearchParams({ user: proxyWallet });
      // Multi-outcome events have one market per outcome; scoping to
      // markets[0] alone drops holdings on every other outcome. The API
      // accepts comma-separated condition ids (verified).
      if (eventConditionIds.length > 0) {
        params.set('market', eventConditionIds.join(','));
      }
      const res = await fetch(
        `https://data-api.polymarket.com/positions?${params.toString()}`,
      );
      if (res.ok) {
        const positions = await res.json();
        setUserPositions(Array.isArray(positions) ? positions : []);
      }
    } catch (err) {
      console.error('[Predict] failed to fetch positions', err);
    }
  };

  // Spendable USDC collateral from the CLOB's L2-authed balance-allowance
  // endpoint (the SDK builds the POLY_* headers and appends signature_type,
  // and requests route through VITE_SERVER_URL). The server-side cache is
  // synced via /balance-allowance/update before reading.
  const fetchUsdcBalance = async () => {
    const client = clobClientRef.current;
    if (!client) return;
    try {
      const params = { asset_type: AssetType.COLLATERAL };
      await client.updateBalanceAllowance(params);
      const res = await client.getBalanceAllowance(params);
      console.log('[Predict] balance-allowance response:', res);
      const balance = Number(res?.balance);
      setUsdcBalance(Number.isFinite(balance) ? balance / 1e6 : null);
    } catch (err) {
      console.error('[Predict] failed to fetch USDC balance', err);
    }
  };

  // Total value of open positions, from the unrestricted data API.
  const fetchPortfolioValue = async () => {
    if (!proxyWallet) return;
    try {
      const res = await fetch(
        `https://data-api.polymarket.com/value?user=${proxyWallet}`,
      );
      if (res.ok) {
        const rows = await res.json();
        const value = Number(Array.isArray(rows) ? rows[0]?.value : rows?.value);
        setPortfolioValue(Number.isFinite(value) ? value : null);
      }
    } catch (err) {
      console.error('[Predict] failed to fetch portfolio value', err);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    const client = clobClientRef.current;
    if (!client) {
      setOrderError('Session expired — place an order to reconnect first');
      return;
    }
    setCancellingOrderId(orderId);
    setOrderError(null);
    try {
      await client.cancelOrder({ orderID: orderId });
      await fetchOpenOrders();
    } catch (err: any) {
      setOrderError(`Cancel failed: ${reportOrderError('cancel order', err)}`);
    } finally {
      setCancellingOrderId(null);
    }
  };

  const connectUserChannel = (creds: any, conditionIds: string[]) => {
    const ws = new WebSocket('wss://ws-subscriptions-clob.polymarket.com/ws/user');

    ws.onopen = () => {
      ws.send(JSON.stringify({
        auth: {
          apiKey: creds.key,
          secret: creds.secret,
          passphrase: creds.passphrase,
        },
        markets: conditionIds,
        type: 'user',
      }));
    };

    ws.onmessage = (event) => {
      let messages: any;
      try {
        messages = JSON.parse(event.data);
      } catch {
        return; // e.g. PONG frames
      }
      const arr = Array.isArray(messages) ? messages : [messages];
      arr.forEach((msg: any) => {
        const eventType = String(msg?.event_type ?? msg?.type ?? '').toUpperCase();
        const orderAction = String(msg?.type ?? '').toUpperCase();

        if (eventType === 'TRADE') {
          // A fill changes positions, spendable balance, and the remaining
          // open size, and trade messages don't carry full state — refetch all.
          void fetchUserPositions();
          void fetchOpenOrders();
          void fetchUsdcBalance();
          void fetchPortfolioValue();
          return;
        }

        // Order lifecycle messages carry the OpenOrder shape, so the list
        // can be patched in place.
        if (
          orderAction === 'PLACEMENT' ||
          orderAction === 'UPDATE' ||
          orderAction === 'CANCELLATION'
        ) {
          const id = msg?.id ?? msg?.order_id;
          if (!id) return;
          setUserOrders(prev => {
            const rest = prev.filter(o => o.id !== id);
            if (orderAction === 'CANCELLATION') return rest;
            const original = Number(msg?.original_size ?? 0);
            const matched = Number(msg?.size_matched ?? 0);
            if (original > 0 && matched >= original) return rest; // fully filled
            return [...rest, { ...msg, id }];
          });
        }
      });
    };

    ws.onerror = (err) => console.error('User WS error:', err);
    ws.onclose = () => console.log('User WS closed');

    return ws;
  };

  // Connect the user channel once creds + proxy wallet exist (set after the
  // first order placement) and resync whenever the active market changes.
  useEffect(() => {
    if (!polyCreds || !proxyWallet || eventConditionIds.length === 0) return;

    void fetchOpenOrders();
    void fetchUserPositions();

    const ws = connectUserChannel(polyCreds, eventConditionIds);
    return () => {
      ws.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyCreds, proxyWallet, eventConditionIdsKey]);

  // Position value loads as soon as the proxy wallet resolves; the cash
  // balance additionally needs the L2-authed client, which is ready once
  // polyCreds is set by the session init.
  useEffect(() => {
    if (!proxyWallet) {
      setUsdcBalance(null);
      setPortfolioValue(null);
      return;
    }
    void fetchPortfolioValue();
    if (polyCreds && clobClientRef.current) void fetchUsdcBalance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proxyWallet, polyCreds]);

  // Formats large volume figures into compact currency strings.
  const formatVolume = (vol: number | string | undefined | null) => {
    const numVol = Number(vol) || 0;
    if (numVol >= 1e9) return `$${(numVol / 1e9).toFixed(1)}B`;
    if (numVol >= 1e6) return `$${(numVol / 1e6).toFixed(1)}M`;
    if (numVol >= 1e3) return `$${(numVol / 1e3).toFixed(1)}K`;
    return `$${numVol.toFixed(0)}`;
  };

  // Renders Yes/No prices as cents so they always sum to 100.0c.
  // Rounding each side independently can overshoot (e.g. 0.0005 → "0.1c" + "100.0c").
  const formatYesNoCents = (yesPrice: number) => {
    const clamped = Math.max(0, Math.min(1, Number(yesPrice) || 0));
    const yes = (clamped * 100).toFixed(1);
    const no = (100 - parseFloat(yes)).toFixed(1);
    return { yes, no };
  };

  // Formats event dates for header display.
  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Extract market info
  const eventTitle = activeMarket?.eventTitle || activeMarket?.baseAsset || 'Loading...';
  const eventImage = activeMarket?.iconURL || '';
  const eventTags = activeMarket?.tags || [];
  const volume24h = activeMarket?.volume24hr || activeMarket?.value || 0;
  const liquidity = activeMarket?.liquidity || 0;
  const endDate = activeMarket?.endDate || '';
  const countdown = getCountdown(endDate);
  const isClosed = toBooleanFlag(activeMarket?.closed ?? activeMarket?.closedRaw);
  const isActive = toBooleanFlag(activeMarket?.active ?? activeMarket?.activeRaw ?? true);
  const isResolved = isClosed || !isActive;
  const statusLabel = isResolved ? 'Resolved' : 'Live';
  const statusTitle = endDate
    ? `${isResolved ? 'Resolved' : 'Ends'} ${formatDate(endDate)}`
    : statusLabel;
  const isTradingDisabled = isResolved;

  // Positions are matched to outcome rows by token id. Each outcome retains
  // its index into outcomes[]/markets[] in its chartKey (`__index_${idx}`)
  // even after filtering/sorting; the token pair comes from markets[idx] via
  // getTokenPairForOutcomeIndex. Binary markets have a single [yesToken,
  // noToken] pair where the row index selects the side; multi-outcome
  // markets have one pair per outcome.
  const getOutcomeTokenIds = (outcome: OutcomeData): string[] => {
    const idx = Number(String(outcome.chartKey).replace('__index_', ''));
    if ((activeMarket?.markets?.length || 0) > 1) {
      return getTokenPairForOutcomeIndex(idx);
    }
    const pair = getTokenPairForOutcomeIndex(0);
    return pair[idx] != null ? [pair[idx]] : pair;
  };

  const getOutcomePositions = (outcome: OutcomeData) => {
    const tokenIds = getOutcomeTokenIds(outcome);
    if (!tokenIds.length) return [];
    return userPositions.filter(
      (pos: any) => tokenIds.includes(String(pos?.asset)) && Number(pos?.size) > 0,
    );
  };

  const formatShares = (size: number) =>
    size.toLocaleString('en-US', { maximumFractionDigits: 1 });

  // Gamma copies the parent event's artwork into a market's icon when the
  // market has no unique one, so an outcome image matching the event-level
  // art — or one shared by 2+ markets in the event — is inherited/duplicated,
  // not distinct; rendering it would repeat the same image across rows.
  const isDistinctOutcomeImage = (image: string | undefined | null): boolean =>
    Boolean(
      image &&
        image !== activeMarket?.icon &&
        image !== activeMarket?.image &&
        image !== activeMarket?.iconURL &&
        (eventIconCounts.get(image) ?? 0) < 2,
    );

  // Only fills count here — resting limit orders are excluded.
  const filledOrdersCount = userOrders.filter((order: any) => {
    const status = String(order?.status ?? '').toUpperCase();
    return status === 'MATCHED' || status === 'CONFIRMED';
  }).length;

  const selectedOutcomePosition = selectedOutcomeData
    ? getOutcomePositions(selectedOutcomeData)[0] ?? null
    : null;

  // Merge/Split derived values. Unlike handlePlaceOrder (which always reads
  // markets[0]), merge/split must target the specific per-outcome market in
  // multi-outcome events — each has its own conditionId.
  const selectedOutcomeIndex = selectedOutcomeData
    ? Number(String(selectedOutcomeData.chartKey).replace('__index_', ''))
    : null;
  const isMultiOutcomeEvent = (activeMarket?.markets?.length || 0) > 1;
  const selectedOutcomeMarket =
    selectedOutcomeIndex != null && Number.isFinite(selectedOutcomeIndex)
      ? activeMarket?.markets?.[isMultiOutcomeEvent ? selectedOutcomeIndex : 0] ?? null
      : null;
  const selectedOutcomeNegRisk = Boolean(
    selectedOutcomeMarket?.negRisk ?? selectedOutcomeMarket?.neg_risk,
  );
  const selectedOutcomeConditionId: string | null =
    selectedOutcomeMarket?.conditionId ?? selectedOutcomeMarket?.condition_id ?? null;
  const selectedTokenPair: string[] = (() => {
    if (selectedOutcomeIndex == null || !Number.isFinite(selectedOutcomeIndex)) return [];
    return getTokenPairForOutcomeIndex(isMultiOutcomeEvent ? selectedOutcomeIndex : 0);
  })();
  const getPositionSizeByToken = (tokenId: string | undefined): number => {
    if (!tokenId) return 0;
    const pos = userPositions.find((p: any) => String(p?.asset) === tokenId);
    const size = Number(pos?.size);
    return Number.isFinite(size) && size > 0 ? size : 0;
  };
  const yesPositionSize = getPositionSizeByToken(selectedTokenPair[0]);
  const noPositionSize = getPositionSizeByToken(selectedTokenPair[1]);
  const maxMergePairs = Math.min(yesPositionSize, noPositionSize);
  const maxSplitUsdc = usdcBalance ?? 0;

  const commentsCount = Number(activeMarket?.commentCount ?? NaN);
  const holdersCount = Number(activeMarket?.holders ?? NaN);
  const commentsAvailable = Number.isFinite(commentsCount);
  const holdersAvailable = Number.isFinite(holdersCount);
  const chatChannels = Array.isArray(activeMarket?.chats) ? activeMarket.chats : [];
  const activityTrades = activityTab === 'all' ? liveTrades : [];
  const activityOrderbookHasData =
    orderbookIsLoading ||
    Boolean(orderbookInfo.tokenId) ||
    (Array.isArray(orderbookData?.roundedBuyOrders) && orderbookData.roundedBuyOrders.length > 0) ||
    (Array.isArray(orderbookData?.roundedSellOrders) && orderbookData.roundedSellOrders.length > 0);
  const activityOrderbookPriceFactor = Number.isFinite(1 / baseInterval) ? 1 / baseInterval : 100;

  // Last trade price per token id (liveTrades is sorted newest-first).
  const lastTradePriceByAsset = useMemo(() => {
    const map: Record<string, number> = {};
    for (const trade of liveTrades) {
      const asset = String(trade.assetId ?? '').trim();
      if (asset && map[asset] === undefined && Number.isFinite(trade.price)) {
        map[asset] = trade.price;
      }
    }
    return map;
  }, [liveTrades]);

  // Series loader for the outcome detail panel — covers outcomes beyond the
  // top-4 that the main chart prefetches. Shares seriesCacheRef with the
  // chart pipeline so nothing is fetched twice.
  const loadOutcomeSeries = useCallback(
    async (candidateIds: Array<string | undefined>): Promise<ChartPoint[]> => {
      const ids = candidateIds.filter(Boolean) as string[];
      const now = Date.now();
      for (const id of ids) {
        const cached = seriesCacheRef.current.get(id);
        if (cached && now - cached.fetchedAt < SERIES_REFRESH_MS && cached.history.length) {
          return cached.history;
        }
      }
      for (const id of ids) {
        const encoded = encodeURIComponent(id);
        const paths = [
          `/clob/prices-history?market=${encoded}&interval=max&fidelity=5`,
          `/clob/prices-history?market=${encoded}&interval=max`,
        ];
        for (const path of paths) {
          try {
            const res = await fetch(path);
            if (!res.ok) continue;
            const data = await res.json().catch(() => null);
            const history = normalizeSeriesHistory(data);
            if (history.length) {
              seriesCacheRef.current.set(id, { fetchedAt: now, history });
              return history;
            }
          } catch {
            // try the next endpoint / candidate
          }
        }
      }
      return [];
    },
    [],
  );

  // On-demand orderbook fetch for tokens the event-refresh pipeline hasn't
  // loaded yet; merges results into the market's book map in the store.
  const ensureOutcomeOrderbooks = useCallback(
    (tokenIds: string[]) => {
      const books = activeMarket?.orderbooks || {};
      const missing = tokenIds.filter(
        (id) => id && !books[id] && !outcomeBooksInFlightRef.current.has(id),
      );
      if (!missing.length) return;
      missing.forEach((id) => outcomeBooksInFlightRef.current.add(id));
      const contractId = String(activeMarket?.contractId || '').trim();
      void (async () => {
        try {
          const response = await fetch('/clob/books', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(missing.map((tokenId) => ({ token_id: tokenId }))),
          });
          if (!response.ok) return;
          const fetched = await response.json().catch(() => []);
          if (!Array.isArray(fetched) || !fetched.length) return;
          const byId = fetched.reduce((acc: Record<string, any>, book: any) => {
            if (book?.asset_id) acc[String(book.asset_id)] = book;
            return acc;
          }, {});
          if (!Object.keys(byId).length) return;
          setPredictMarketsData((prev: any) => {
            const entries = Object.entries(prev || {}) as Array<[string, any]>;
            const match =
              entries.find(([, v]) => contractId && v?.contractId === contractId) ??
              entries.find(([k]) => k === predictActiveMarketKey);
            if (!match) return prev;
            const [key, current] = match;
            return {
              ...prev,
              [key]: {
                ...current,
                orderbooks: { ...(current?.orderbooks || {}), ...byId },
              },
            };
          });
        } catch (err) {
          console.warn('Failed to fetch outcome orderbooks:', err);
        } finally {
          missing.forEach((id) => outcomeBooksInFlightRef.current.delete(id));
        }
      })();
    },
    [activeMarket, predictActiveMarketKey, setPredictMarketsData],
  );

  // Collapse any expanded outcome panel when navigating to another event.
  useEffect(() => {
    setExpandedOutcome(null);
  }, [activeMarket?.contractId]);

  // If the selection moves to a market without a conditionId, Merge/Split
  // no longer applies — fall back to Market.
  useEffect(() => {
    if ((orderType === 'Merge' || orderType === 'Split') && !selectedOutcomeConditionId) {
      setOrderType('Market');
      setPairActionAmount('');
    }
  }, [orderType, selectedOutcomeConditionId]);

  // Close expiration dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (expirationDropdownRef.current && !expirationDropdownRef.current.contains(e.target as Node)) {
        setExpirationDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className={`predict-event-page ${isResolved ? 'predict-event-resolved' : ''}`}>
      {/* HEADER */}
      <div className="predict-event-header">
        <div className="predict-event-header-left">
          <div className="predict-event-image">
            {eventImage ? (
              <img src={eventImage} alt={eventTitle} />
            ) : (
              <span>{eventTitle.charAt(0)}</span>
            )}
          </div>
          <div className="predict-event-info">
            {eventTags.length > 0 && (
              <div className="predict-event-tags">
                {eventTags.slice(0, 3).map((tag: any, idx: number) => (
                  <span key={idx} className="predict-event-tag">
                    {tag.label || tag.name || tag}
                  </span>
                ))}
              </div>
            )}
            <div className="predict-event-title-row">
              <h1 className="predict-event-title">{eventTitle}</h1>
              <span
                className={`predict-event-status-pill ${isResolved ? 'resolved' : 'live'}`}
                title={statusTitle}
              >
                {statusLabel}
              </span>
            </div>
            <span className="predict-event-header-volume">{formatVolume(volume24h)} {t('vol')}</span>
            {(filledOrdersCount > 0 || selectedOutcomePosition) && (
              <div className="predict-event-header-pills">
                {filledOrdersCount > 0 && (
                  <span className="predict-event-header-pill">
                    {filledOrdersCount} {t('filledOrder')}{filledOrdersCount === 1 ? '' : 's'}
                  </span>
                )}
                {selectedOutcomePosition && (
                  <span className="predict-event-header-pill">
                    {selectedOutcomePosition.outcome || selectedOutcomeData?.name}{' '}
                    {formatShares(Number(selectedOutcomePosition.size))}
                    {' · '}
                    {Math.round(Number(selectedOutcomePosition.avgPrice) * 100)}&cent;
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="predict-event-header-stats">
          {usdcBalance != null && (
            <div className="predict-event-stat">
              <span className="predict-event-stat-value">
                ${usdcBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="predict-event-stat-label">{t('cash')}</span>
            </div>
          )}
          {portfolioValue != null && (
            <div className="predict-event-stat">
              <span className="predict-event-stat-value">
                ${portfolioValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="predict-event-stat-label">{t('positions')}</span>
            </div>
          )}
          <div className="predict-event-stat">
            <span className="predict-event-stat-value">{formatDate(endDate)}</span>
            <span className="predict-event-stat-label">{t('endDate')}</span>
          </div>
          {countdown && (
            <div className="predict-event-stat predict-event-countdown-stat">
              <span className="predict-event-stat-value predict-event-countdown-value">{countdown}</span>
            </div>
          )}
        </div>
      </div>

      <div className="predict-event-main-content">
        {/* LEFT PANEL */}
        <div
          className={`predict-event-left-panel ${isChartSplitResizing ? 'resizing-split' : ''}`}
          ref={leftPanelRef}
        >
          {/* Chart Section */}
          {!chartLooksInconsistent && (
          <div className="predict-event-chart-section" style={{ flex: `0 0 ${chartSplitRatio}%` }}>
            {/* Chart Legend */}
            <div className="predict-event-chart-legend">
              {chartOutcomes.map((outcome, idx) => (
                <div key={`${outcome.chartKey}-${idx}`} className="predict-event-legend-item">
                  <span className="predict-event-legend-color" style={{ backgroundColor: outcome.color }} />
                  <span className="predict-event-legend-name">{outcome.name}</span>
                  <span className="predict-event-legend-value">{(outcome.probability * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>

            {/* Chart Container */}
            <div className="predict-event-chart-shell">
              <div className="predict-event-chart-container" ref={chartContainerRef} />
              {showChartOverlay && (
                <div className="predict-event-chart-overlay">
                  <span>{chartOverlayMessage}</span>
                </div>
              )}
            </div>

            {/* Interval Selector */}
            <div className="predict-event-interval-selector">
              {(['1H', '24H', '7D', '30D', 'ALL'] as IntervalType[]).map(interval => (
                <button
                  key={interval}
                  className={`predict-event-interval-btn ${selectedInterval === interval ? 'active' : ''}`}
                  onClick={() => setSelectedInterval(interval)}
                >
                  {interval}
                </button>
              ))}
            </div>
          </div>
          )}

          {!chartLooksInconsistent && (
          <button
            type="button"
            className={`predict-event-panel-splitter ${isChartSplitResizing ? 'active' : ''}`}
            onMouseDown={handleChartSplitMouseDown}
            onTouchStart={handleChartSplitTouchStart}
            aria-label={t('resizeChartAndOutcomesPanels')}
            aria-orientation="horizontal"
          >
            <span className="predict-event-panel-splitter-grip" />
          </button>
          )}

          {/* Outcomes Table */}
          <div
            className="predict-event-outcomes-table"
            style={{ flex: chartLooksInconsistent ? '1 1 100%' : `1 1 ${100 - chartSplitRatio}%` }}
          >
            <div className="predict-event-outcomes-header">
              <div
                className="predict-event-outcome-col predict-event-outcome-name-col"
                onClick={() => handleSort('name')}
              >
                {t('outcome')}
                {sortConfig.column === 'name' && (
                  <span className="predict-event-sort-arrow">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                )}
              </div>
              <div
                className="predict-event-outcome-col predict-event-outcome-prob-col"
                onClick={() => handleSort('probability')}
              >
                {t('chance2')}
                {sortConfig.column === 'probability' && (
                  <span className="predict-event-sort-arrow">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                )}
              </div>
              <div className="predict-event-outcome-col predict-event-outcome-actions-col">
                {/* Empty header for actions */}
              </div>
            </div>
            <div className="predict-event-outcomes-body">
              {sortedOutcomes.map((outcome, idx) => {
                const cents = formatYesNoCents(outcome.yesPrice);
                const rowPositions = getOutcomePositions(outcome);
                const rowTokenIds = getOutcomeTokenIds(outcome);
                const rowOrders = userOrders.filter((order: any) => {
                  const remaining =
                    Number(order?.original_size || 0) - Number(order?.size_matched || 0);
                  return remaining > 0 && rowTokenIds.includes(String(order?.asset_id));
                });
                const outcomeIdx = Number(String(outcome.chartKey).replace('__index_', ''));
                const tokenPair = getTokenPairForOutcomeIndex(
                  isMultiOutcomeEvent ? outcomeIdx : 0,
                );
                const rowYesTokenId = tokenPair[0];
                const rowNoTokenId = tokenPair[1];
                const rowInitialSide: 'Yes' | 'No' =
                  !isMultiOutcomeEvent && outcomeIdx === 1 ? 'No' : 'Yes';
                const rowConditionId =
                  activeMarket?.markets?.[isMultiOutcomeEvent ? outcomeIdx : 0]?.conditionId;
                const rowChartPoints =
                  [
                    chartData[outcome.chartKey],
                    chartData[outcome.name],
                    chartData[`__label_${normalizeOutcomeKey(outcome.name)}`],
                  ].find((candidate) => Array.isArray(candidate) && candidate.length > 1) ??
                  null;
                const rowSeriesTokenId =
                  rowInitialSide === 'No' ? rowNoTokenId ?? rowYesTokenId : rowYesTokenId;
                const isExpanded = expandedOutcome === outcome.chartKey;
                return (
                <React.Fragment key={`${outcome.chartKey}-${idx}`}>
                <div
                  className={`predict-event-outcome-row ${selectedOutcome === outcome.name ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedOutcome(outcome.name);
                    setExpandedOutcome((prev) =>
                      prev === outcome.chartKey ? null : outcome.chartKey,
                    );
                  }}
                >
                  <div className="predict-event-outcome-col predict-event-outcome-name-col">
                    <div className="predict-event-outcome-label-row">
                      {isDistinctOutcomeImage(outcome.image) ? (
                        <img
                          className="predict-event-outcome-image"
                          src={outcome.image}
                          alt=""
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : !outcome.image ? (
                        <span className="predict-event-outcome-image predict-event-outcome-image-fallback">
                          {outcome.name.charAt(0)}
                        </span>
                      ) : null}
                      <span className="predict-event-outcome-label">{outcome.name}</span>
                    </div>
                    <span className="predict-event-outcome-volume">{formatVolume(outcome.volume)} {t('vol')}</span>
                    {rowPositions.length > 0 && (
                      <span className="predict-event-outcome-position">
                        {rowPositions
                          .map((pos: any) =>
                            `${formatShares(Number(pos.size))} ${pos.outcome ? `${pos.outcome} ` : ''}shares`,
                          )
                          .join(' · ')}
                      </span>
                    )}
                  </div>
                  <div className="predict-event-outcome-col predict-event-outcome-prob-col">
                    <span className="predict-event-probability-value">{(outcome.probability * 100).toFixed(0)}%</span>
                  </div>
                  <div
                    className="predict-event-outcome-col predict-event-outcome-actions-col"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="predict-event-buy-yes-btn"
                      disabled={isTradingDisabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOutcome(outcome.name);
                        setSelectedSide('Yes');
                      }}
                    >
                      {t('buyYes')} {cents.yes}c
                    </button>
                    <button
                      type="button"
                      className="predict-event-buy-no-btn"
                      disabled={isTradingDisabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOutcome(outcome.name);
                        setSelectedSide('No');
                      }}
                    >
                      {t('buyNo')} {cents.no}c
                    </button>
                  </div>
                  {rowOrders.length > 0 && (
                    <div
                      className="predict-event-outcome-orders"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {rowOrders.map((order: any) => {
                        const remaining =
                          Number(order.original_size || 0) -
                          Number(order.size_matched || 0);
                        return (
                          <div
                            key={order.id}
                            className="predict-event-outcome-order-line"
                          >
                            <span className="predict-event-outcome-position">
                              {String(order.side).toUpperCase() === 'SELL' ? 'Sell' : 'Buy'}{' '}
                              {order.outcome ?? ''} · {formatShares(remaining)} @{' '}
                              {(Number(order.price) * 100).toFixed(1)}c
                            </span>
                            <button
                              className="predict-event-open-order-cancel"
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
                </div>
                {isExpanded && (
                  <OutcomeDetailPanel
                    outcome={outcome}
                    yesTokenId={rowYesTokenId}
                    noTokenId={rowNoTokenId}
                    initialSide={rowInitialSide}
                    orderbooks={activeMarket?.orderbooks || {}}
                    lastTradePriceByAsset={lastTradePriceByAsset}
                    chartPoints={rowChartPoints}
                    loadSeries={() => loadOutcomeSeries([rowSeriesTokenId, rowConditionId])}
                    ensureOrderbook={ensureOutcomeOrderbooks}
                    onClose={() => setExpandedOutcome(null)}
                  />
                )}
                </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL - Order Panel */}
        <div className="predict-event-right-panel">
          {/* Deposit / Withdraw via the Polymarket bridge */}
          <div className="predict-event-deposit-withdraw-section">
            <button
              className="predict-event-deposit-button"
              onClick={() => setBridgeModalTab('deposit')}
            >
              {t('deposit')}
            </button>
            <button
              className="predict-event-withdraw-button"
              onClick={() => setBridgeModalTab('withdraw')}
            >
              {t('withdraw')}
            </button>
          </div>
          {bridgeModalTab && (
            <BridgeModal
              proxyWallet={proxyWallet}
              initialTab={bridgeModalTab}
              onClose={() => setBridgeModalTab(null)}
            />
          )}

          {/* Selected Outcome */}
          {selectedOutcomeData && (
            <div className="predict-event-selected-outcome-display">
              {isDistinctOutcomeImage(selectedOutcomeData.image) && (
                <div className="predict-event-selected-outcome-image">
                  <img
                    src={selectedOutcomeData.image}
                    alt={selectedOutcomeData.name}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
              <span className="predict-event-selected-outcome-name">{selectedOutcomeData.name}</span>
            </div>
          )}

          {/* Buy/Sell Toggle + Order Type */}
          <div className="predict-event-trade-header-row">
            <div className="predict-event-trade-toggle">
              <button
                type="button"
                className={`predict-event-trade-toggle-btn buy ${tradeAction === 'Buy' ? 'active' : ''}`}
                disabled={isTradingDisabled}
                onClick={() => setTradeAction('Buy')}
              >
                {t('boardBuy')}
              </button>
              <button
                type="button"
                className={`predict-event-trade-toggle-btn sell ${tradeAction === 'Sell' ? 'active' : ''}`}
                disabled={isTradingDisabled}
                onClick={() => setTradeAction('Sell')}
              >
                {t('boardSell')}
              </button>
            </div>
            <div className="predict-event-order-type-dropdown">
              <button
                className="predict-event-order-type-button"
                disabled={isTradingDisabled}
                onClick={() => {
                  if (isTradingDisabled) return;
                  setIsOrderTypeDropdownOpen(!isOrderTypeDropdownOpen);
                }}
              >
                {orderType}
                <svg width="10" height="6" viewBox="0 0 10 6" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
              {isOrderTypeDropdownOpen && !isTradingDisabled && (
                <div className="predict-event-order-type-dropdown-menu">
                  {(['Market', 'Limit'] as const).map((option) => (
                    <div
                      key={option}
                      className={`predict-event-order-type-option ${orderType === option ? 'active' : ''}`}
                      onClick={() => {
                        setOrderType(option);
                        setIsOrderTypeDropdownOpen(false);
                      }}
                    >
                      {option}
                    </div>
                  ))}
                  <div className="predict-event-order-type-divider" />
                  {(['Merge', 'Split'] as const).map((option) =>
                    selectedOutcomeConditionId ? (
                      <div
                        key={option}
                        className={`predict-event-order-type-option ${orderType === option ? 'active' : ''}`}
                        onClick={() => {
                          setOrderType(option);
                          setIsOrderTypeDropdownOpen(false);
                          setPairActionAmount('');
                          setOrderError(null);
                          setOrderSuccess(null);
                        }}
                      >
                        {option}
                      </div>
                    ) : (
                      <div
                        key={option}
                        className="predict-event-order-type-option disabled"
                        aria-disabled="true"
                      >
                        {option}
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Yes/No Selection */}
          {(orderType === 'Market' || orderType === 'Limit') && (
            <div className="predict-event-outcome-selection">
              <button
                className={`predict-event-outcome-btn yes ${selectedSide === 'Yes' ? 'active' : ''}`}
                disabled={isTradingDisabled}
                onClick={() => setSelectedSide('Yes')}
              >
                <span className="predict-event-outcome-btn-label">{t('yes')}</span>
                {selectedOutcomeData && (
                  <span className="predict-event-outcome-btn-price">{formatYesNoCents(selectedOutcomeData.yesPrice).yes}c</span>
                )}
              </button>
              <button
                className={`predict-event-outcome-btn no ${selectedSide === 'No' ? 'active' : ''}`}
                disabled={isTradingDisabled}
                onClick={() => setSelectedSide('No')}
              >
                <span className="predict-event-outcome-btn-label">{t('no')}</span>
                {selectedOutcomeData && (
                  <span className="predict-event-outcome-btn-price">{formatYesNoCents(selectedOutcomeData.yesPrice).no}c</span>
                )}
              </button>
            </div>
          )}

          {/* Market Order - Amount Section */}
          {orderType === 'Market' && (
            <>
              <div className="predict-event-amount-section">
                <div className="predict-event-amount-header">
                  <span className="predict-event-amount-label">{t('boardAmount')}</span>
                  <div className="predict-event-amount-input-wrapper">
                    <span className="predict-event-amount-currency">$</span>
                    <input
                      type="text"
                      value={amount}
                      disabled={isTradingDisabled}
                      onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                      placeholder="0.00"
                      className="predict-event-amount-input"
                    />
                  </div>
                </div>
                <div className="predict-event-amount-presets">
                  <button onClick={() => handlePreset(1)} disabled={isTradingDisabled}>+$1</button>
                  <button onClick={() => handlePreset(20)} disabled={isTradingDisabled}>+$20</button>
                  <button onClick={() => handlePreset(100)} disabled={isTradingDisabled}>+$100</button>
                  <button onClick={() => setAmount('0')} disabled={isTradingDisabled}>{t('boardMax')}</button>
                </div>
              </div>

              {/* Market Order Summary */}
              <div className="predict-event-order-summary">
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('toWin')}</span>
                  <span className="predict-event-summary-value to-win">
                    ${(Number(toWin) + Number(amount || 0)).toFixed(2)}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Limit Order - Price & Shares Section */}
          {orderType === 'Limit' && (
            <>
              {/* Limit Price */}
              <div className="predict-event-limit-section">
                <div className="predict-event-limit-row">
                  <span className="predict-event-limit-label">{t('limitPrice')}</span>
                  <div className="predict-event-limit-control">
                    <button
                      className="predict-event-limit-btn"
                      disabled={isTradingDisabled}
                      onClick={() => setLimitPrice((prev) => clampLimitPrice(prev - 1))}
                    >
                      −
                    </button>
                    <div className="predict-event-limit-value">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={limitPriceInput}
                        disabled={isTradingDisabled}
                        onChange={(e) => handleLimitPriceInputChange(e.target.value)}
                        onBlur={handleLimitPriceInputBlur}
                        className="predict-event-limit-value-input"
                        aria-label={t('limitPriceInCents')}
                      />
                      <span className="predict-event-limit-value-suffix">¢</span>
                    </div>
                    <button
                      className="predict-event-limit-btn"
                      disabled={isTradingDisabled}
                      onClick={() => setLimitPrice((prev) => clampLimitPrice(prev + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Shares */}
              <div className="predict-event-amount-section">
                <div className="predict-event-amount-header">
                  <span className="predict-event-amount-label">{t('shares2')}</span>
                </div>
                <div className="predict-event-amount-input-wrapper">
                  <input
                    type="text"
                    value={shares}
                    disabled={isTradingDisabled}
                    onChange={(e) => setShares(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="0"
                    className="predict-event-amount-input predict-event-shares-input"
                  />
                </div>
                <div className="predict-event-amount-presets">
                  <button onClick={() => setShares(prev => String(Math.max(0, Number(prev || 0) - 100)))} disabled={isTradingDisabled}>-100</button>
                  <button onClick={() => setShares(prev => String(Math.max(0, Number(prev || 0) - 10)))} disabled={isTradingDisabled}>-10</button>
                  <button onClick={() => setShares(prev => String(Number(prev || 0) + 10))} disabled={isTradingDisabled}>+10</button>
                  <button onClick={() => setShares(prev => String(Number(prev || 0) + 100))} disabled={isTradingDisabled}>+100</button>
                </div>
              </div>

              {/* Set Expiration */}
              <div className="predict-event-expiration-row">
                <span className="predict-event-expiration-label">{t('setExpiration')}</span>
                <button
                  className={`predict-event-toggle ${expirationEnabled ? 'active' : ''}`}
                  disabled={isTradingDisabled}
                  onClick={() => setExpirationEnabled(!expirationEnabled)}
                >
                  <span className="predict-event-toggle-knob" />
                </button>
              </div>

              {expirationEnabled && (
                <div className="predict-event-expiration-dropdown-wrapper" ref={expirationDropdownRef}>
                  <button
                    className={`predict-event-expiration-trigger ${expirationDropdownOpen ? 'open' : ''}`}
                    onClick={() => setExpirationDropdownOpen(o => !o)}
                  >
                    <span>{expirationDuration}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`predict-event-expiration-arrow ${expirationDropdownOpen ? 'open' : ''}`}>
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  <div className={`predict-event-expiration-panel ${expirationDropdownOpen ? 'visible' : ''}`}>
                    {['5m', '1h', '12h', '24h', 'End of day', 'Custom'].map(opt => (
                      <button
                        key={opt}
                        className={`predict-event-expiration-option ${expirationDuration === opt ? 'selected' : ''}`}
                        onClick={() => { setExpirationDuration(opt); setExpirationDropdownOpen(false); }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {expirationDuration === 'Custom' && (
                    <input
                      type="datetime-local"
                      className="predict-event-expiration-custom-input"
                      value={expirationCustom}
                      onChange={(e) => setExpirationCustom(e.target.value)}
                    />
                  )}
                </div>
              )}

              {/* Total */}
              <div className="predict-event-order-summary">
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('totalCost')}</span>
                  <span className="predict-event-summary-value">
                    ${((Number(shares) || 0) * (limitPrice / 100)).toFixed(2)}
                  </span>
                </div>
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('toWin')}</span>
                  <span className="predict-event-summary-value to-win">
                    ${shares || '0'}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Merge - combine Yes+No pairs back into USDC */}
          {orderType === 'Merge' && (
            <>
              <div className="predict-event-amount-section">
                <div className="predict-event-amount-header">
                  <span className="predict-event-amount-label">{t('pairsToMerge')}</span>
                  <div className="predict-event-amount-input-wrapper">
                    <input
                      type="text"
                      value={pairActionAmount}
                      disabled={isTradingDisabled || isPairActionRunning}
                      onChange={(e) => setPairActionAmount(sanitizePairAmount(e.target.value))}
                      placeholder="0.00"
                      className="predict-event-amount-input"
                    />
                  </div>
                </div>
                <div className="predict-event-amount-presets">
                  <button
                    onClick={() => setPairActionAmount(maxMergePairs > 0 ? String(Math.floor(maxMergePairs * 1e6) / 1e6) : '')}
                    disabled={isTradingDisabled || isPairActionRunning || maxMergePairs <= 0}
                  >
                    {t('boardMax')}
                  </button>
                </div>
              </div>
              <div className="predict-event-order-summary">
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('youHold')}</span>
                  <span className="predict-event-summary-value">
                    {formatShares(yesPositionSize)} {t('yes2')} {formatShares(noPositionSize)} {t('no')}
                  </span>
                </div>
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('boardYouReceive')}</span>
                  <span className="predict-event-summary-value to-win">
                    ${(Number(pairActionAmount) || 0).toFixed(2)}
                  </span>
                </div>
              </div>
              {/* Passive guidance, not an error: it also trips right after a
                  successful merge consumes the pairs, so it must not look
                  like a failure (and stays hidden while success shows). */}
              {maxMergePairs <= 0 && !orderSuccess && (
                <div className="predict-event-order-hint">
                  {t('youNeedBothYesAndNoSharesOf')}
                </div>
              )}
            </>
          )}

          {/* Split - turn USDC into equal Yes+No pairs */}
          {orderType === 'Split' && (
            <>
              <div className="predict-event-amount-section">
                <div className="predict-event-amount-header">
                  <span className="predict-event-amount-label">{t('boardAmount')}</span>
                  <div className="predict-event-amount-input-wrapper">
                    <span className="predict-event-amount-currency">$</span>
                    <input
                      type="text"
                      value={pairActionAmount}
                      disabled={isTradingDisabled || isPairActionRunning}
                      onChange={(e) => setPairActionAmount(sanitizePairAmount(e.target.value))}
                      placeholder="0.00"
                      className="predict-event-amount-input"
                    />
                  </div>
                </div>
                <div className="predict-event-amount-presets">
                  <button
                    onClick={() => setPairActionAmount(maxSplitUsdc > 0 ? String(Math.floor(maxSplitUsdc * 1e6) / 1e6) : '')}
                    disabled={isTradingDisabled || isPairActionRunning || maxSplitUsdc <= 0}
                  >
                    {t('boardMax')}
                  </button>
                </div>
              </div>
              <div className="predict-event-order-summary">
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('bal')}</span>
                  <span className="predict-event-summary-value">
                    ${maxSplitUsdc.toFixed(2)}
                  </span>
                </div>
                <div className="predict-event-summary-row">
                  <span className="predict-event-summary-label">{t('boardYouReceive')}</span>
                  <span className="predict-event-summary-value to-win">
                    {formatShares(Number(pairActionAmount) || 0)} {t('yes3')} {formatShares(Number(pairActionAmount) || 0)} {t('no')}
                  </span>
                </div>
              </div>
            </>
          )}

          {orderError && (
            <div className="predict-event-order-error">
              <div className="predict-event-order-error-text">{orderError}</div>
              <button
                className="predict-event-order-error-dismiss"
                onClick={() => setOrderError(null)}
                aria-label={t('dismissError')}
              >
                ✕
              </button>
            </div>
          )}
          {orderSuccess && (
            <div className="predict-event-order-success">
              {orderSuccess}
            </div>
          )}

          <button
            className="predict-event-place-order-btn"
            disabled={
              isTradingDisabled ||
              isPlacingOrder ||
              isPairActionRunning ||
              !selectedOutcome ||
              (orderType === 'Market' && (!amount || Number(amount) <= 0)) ||
              (orderType === 'Limit' && (!shares || Number(shares) <= 0)) ||
              ((orderType === 'Merge' || orderType === 'Split') &&
                (!pairActionAmount ||
                  Number(pairActionAmount) <= 0 ||
                  Number(pairActionAmount) >
                    (orderType === 'Merge' ? maxMergePairs : maxSplitUsdc)))
            }
            onClick={
              orderType === 'Merge' || orderType === 'Split'
                ? handleMergeSplit
                : handlePlaceOrder
            }
          >
            {orderType === 'Merge' || orderType === 'Split'
              ? isPairActionRunning
                ? 'Confirming...'
                : orderType === 'Merge'
                  ? 'Merge shares'
                  : 'Split USDC'
              : isPlacingOrder
                ? 'Placing...'
                : `${tradeAction} ${selectedSide} ${orderType}`}
          </button>

          <p className="predict-event-terms-text">
            {t('byTradingYouAgreeToThe')}{' '}
            <a
              href="https://polymarket.com/tos"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('terms')}
            </a>
            .
          </p>

          {/* Recent Activity */}
          <div className="predict-event-recent-activity">
            <div className="predict-event-activity-header">
              <span className="predict-event-activity-title">{t('recentActivity')}</span>
              <div className="predict-event-activity-controls">
                {activityTab === 'all' && (
                  <span
                    className={`predict-event-activity-status-pill ${
                      liveTradesConnected ? 'connected' : 'disconnected'
                    }`}
                  >
                    {liveTradesConnected ? 'Live' : 'Reconnecting'}
                  </span>
                )}
                <button
                  type="button"
                  className="predict-event-activity-hide-btn"
                  onClick={() => setIsActivityHidden((prev) => !prev)}
                >
                  {isActivityHidden ? 'Show' : 'Hide'}
                </button>
              </div>
            </div>
            {!isActivityHidden && (
              <>
                <div className="predict-event-activity-tabs">
                  <button
                    type="button"
                    className={`predict-event-activity-tab ${activityTab === 'all' ? 'active' : ''}`}
                    onClick={() => setActivityTab('all')}
                  >
                    {t('all')}
                  </button>
                  <button
                    type="button"
                    className={`predict-event-activity-tab ${activityTab === 'orderbook' ? 'active' : ''}`}
                    onClick={() => setActivityTab('orderbook')}
                  >
                    {t('orderbook2')}
                  </button>
                </div>
                <div className="predict-event-activity-list">
                  {activityTab === 'all' && liveTradesError && (
                    <div className="predict-event-activity-message error">
                      {liveTradesError}
                    </div>
                  )}
                  {activityTab === 'all' && activityTrades.length === 0 && (
                    <div className="predict-event-activity-empty">
                      {liveTradesConnected ? 'Waiting for trades...' : 'Connecting to trade stream...'}
                    </div>
                  )}
                  {activityTab === 'all' && activityTrades.length > 0 && (
                    <div className="predict-event-activity-rows">
                      {activityTrades.map((trade) => {
                        const sideClass = trade.side === 'BUY'
                          ? 'buy'
                          : trade.side === 'SELL'
                            ? 'sell'
                            : 'unknown';
                        const sideLabel = trade.side === 'UNKNOWN' ? 'TRADE' : trade.side;
                        const tradeOutcome = String(
                          trade.outcome ||
                            activityOutcomeByAsset.get(trade.assetId) ||
                            activityOutcomeByAsset.get(normalizeTradeAssetId(trade.assetId)) ||
                            'Unknown outcome',
                        ).trim();

                        return (
                          <div key={trade.key} className={`predict-event-activity-row ${sideClass}`}>
                            <div className="predict-event-activity-main">
                              <span className={`predict-event-activity-side ${sideClass}`}>
                                {sideLabel}
                              </span>
                              <span className="predict-event-activity-outcome" title={tradeOutcome}>
                                {tradeOutcome}
                              </span>
                            </div>
                            <div className="predict-event-activity-metrics">
                              <span className="predict-event-activity-price">
                                {formatActivityPrice(trade.price)}
                              </span>
                              <span className="predict-event-activity-size">
                                {formatActivitySize(trade.size)}
                              </span>
                              <span className="predict-event-activity-time">
                                {formatActivityTime(trade.timestamp)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {activityTab === 'orderbook' && !activityOrderbookHasData && (
                    <div className="predict-event-activity-empty">
                      {t('noOrderbookAvailableForThisMarketYet')}
                    </div>
                  )}
                  {activityTab === 'orderbook' && activityOrderbookHasData && (
                    <div className="predict-event-activity-orderbook">
                      <OrderbookView
                        roundedBuy={orderbookData?.roundedBuyOrders ?? []}
                        roundedSell={orderbookData?.roundedSellOrders ?? []}
                        spreadData={orderbookData?.spreadData ?? { spread: '', averagePrice: '' }}
                        priceFactor={activityOrderbookPriceFactor}
                        symbolQuote="USDC"
                        symbolBase={orderbookSymbol}
                        marketType={0}
                        orderbookPosition={effectiveOrderbookPosition}
                        interval={baseInterval}
                        amountsQuote={amountsQuote}
                        setAmountsQuote={setAmountsQuote}
                        obInterval={obInterval}
                        setOBInterval={setOBInterval}
                        viewMode={effectiveViewMode}
                        setViewMode={handleViewMode}
                        show={true}
                        updateLimitAmount={handleOrderbookLimit}
                        reserveQuote={0}
                        reserveBase={0}
                        isOrderbookLoading={orderbookIsLoading}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Predict;
