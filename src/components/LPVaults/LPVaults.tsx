import { useLanguage } from '../../contexts/LanguageContext';
import {
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  Search,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { encodeFunctionData } from 'viem';
// the local checksum helper returns '' for malformed input instead of throwing
// out of render like viem's getAddress does
import getAddress from '../../utils/getAddress';

import { CrystalVaultsAbi } from '../../abis/CrystalVaultsAbi';
import { settings } from '../../settings';
import { formatSig } from '../OrderCenter/utils';
import SortArrow from '../OrderCenter/SortArrow/SortArrow';

import './LPVaults.css';
import { createPortal } from 'react-dom';

interface LPVaultsProps {
  setpopup: (value: number) => void;
  onSelectToken: (token: { symbol: string; icon: string }) => void;
  setOnSelectTokenCallback?: (
    callback: ((token: { symbol: string; icon: string }) => void) | null,
  ) => void;
  tokendict: { [address: string]: any };
  currentRoute?: string;
  onRouteChange?: (route: string) => void;
  connected: boolean;
  account: any;
  isVaultWithdrawSigning: boolean;
  setIsVaultWithdrawSigning: (signing: boolean) => void;
  sendUserOperationAsync: any;
  setChain: () => void;
  address: string;
  activechain: number;
  crystalVaultsAddress: any;
  formatUSDDisplay: any;
  calculateUSDValue: any;
  tradesByMarket: any;
  getMarket: any;
  vaultList: any;
  vaultListSearchQuery: string;
  setVaultListSearchQuery: (q: string) => void;
  vaultListStatusFilter: 'Active' | 'Closed' | 'All';
  setVaultListStatusFilter: (f: 'Active' | 'Closed' | 'All') => void;
  vaultListSortBy: 'latest_deposit' | 'tvl' | 'user_position';
  vaultListSortOrder: 'asc' | 'desc';
  onVaultListSortChange: (sortBy: 'latest_deposit' | 'tvl' | 'user_position', order: 'asc' | 'desc') => void;
  onVaultActionSettled?: () => void;
  isLoading: any;
  depositors: any;
  depositHistory: any;
  withdrawHistory: any;
  selectedVaultStrategy: any;
  setSelectedVaultStrategy: any;
  valueSeries: Array<{ name: string; value: number; ts: number }>;
  pnlSeries: Array<{ name: string; value: number; ts: number }>
  seriesLoading: boolean;
  seriesError: any;
  activeVaultPerformance: any;
  vaultStrategyTimeRange: '1D' | '1W' | '1M' | 'All';
  setVaultStrategyTimeRange: (r: '1D' | '1W' | '1M' | 'All') => void;
  vaultStrategyChartType: 'value' | 'pnl';
  setVaultStrategyChartType: (t: 'value' | 'pnl') => void;
  chartData: any;
}

const VAULT_CHART_SCALE_FORMATTER = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

interface VaultSnapshotProps {
  vaultId: string;
  snapshot?: {
    tvl?: Array<[number, number]>;
    pnl?: Array<[number, number]>;
    stats?: {
      pctChange?: number;
      pctChangeUsd?: number;
      basis?: string;
      lastUsd?: number;
      min?: number;
      max?: number;
    };
    timeframe?: number;
  };
  className?: string;
}

const VaultSnapshot: React.FC<VaultSnapshotProps> = ({
  vaultId,
  snapshot,
  className = '',
}) => {
  const pts = useMemo(() => {
    const series = Array.isArray(snapshot?.pnl) && snapshot!.pnl!.length > 0
      ? snapshot!.pnl!
      : snapshot?.tvl;
    const arr = Array.isArray(series)
      ? series
        .map(([ts, usd]) => ({ ts: Number(ts), value: Number(usd) }))
        .filter(p => Number.isFinite(p.ts) && Number.isFinite(p.value))
        .sort((a, b) => a.ts - b.ts)
      : [];
    return arr;
  }, [snapshot]);

  const pct = Number(snapshot?.stats?.pctChange ?? 0);
  const stroke = pct >= 0 ? "#aaaecf" : "rgb(235, 112, 112)";

  const spark = useMemo(() => {
    if (pts.length === 0) return null;

    let yMin = Number.POSITIVE_INFINITY;
    let yMax = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      if (p.value < yMin) yMin = p.value;
      if (p.value > yMax) yMax = p.value;
    }
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
      yMin = 0;
      yMax = 1;
    }
    if (yMin === yMax) {
      const domainPad = Math.max(1, Math.abs(yMax) * 0.001);
      yMin -= domainPad;
      yMax += domainPad;
    } else {
      const domainPad = (yMax - yMin) * 0.06;
      yMin -= domainPad;
      yMax += domainPad;
    }

    // without a floor the axis zooms into fractions of a percent and ordinary
    // noise is drawn as a canyon. keep at least a 2% band around the midpoint
    const domainMid = (yMin + yMax) / 2;
    const minSpan = Math.abs(domainMid) * 0.02;
    if (minSpan > 0 && yMax - yMin < minSpan) {
      yMin = domainMid - minSpan / 2;
      yMax = domainMid + minSpan / 2;
    }

    const width = 80;
    const height = 32;
    const pad = 2;
    const innerW = Math.max(1, width - pad * 2);
    const innerH = Math.max(1, height - pad * 2);
    const denom = Math.max(1, pts.length - 1);
    const ySpan = Math.max(1e-12, yMax - yMin);
    const single = pts.length === 1;

    const xy = pts.map((p, i) => {
      const x = single ? (pad + innerW / 2) : (pad + (innerW * i) / denom);
      const t = (Number(p.value) - yMin) / ySpan;
      const y = pad + (1 - t) * innerH;
      return { x, y };
    });

    const line = xy.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const area = single ? '' : `${line} L ${pad + innerW} ${pad + innerH} L ${pad} ${pad + innerH} Z`;
    const dot = single ? xy[0] : null;
    return { width, height, line, area, dot };
  }, [pts]);

  if (!spark) {
    return (
      <div className={`vault-snapshot ${className}`}>
        <div className="snapshot-chart" />
      </div>
    );
  }

  return (
    <div className={`vault-snapshot ${className}`}>
      <div className="snapshot-chart">
        <svg
          viewBox={`0 0 ${spark.width} ${spark.height}`}
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`gradient-${vaultId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.3} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          {spark.area ? <path d={spark.area} fill={`url(#gradient-${vaultId})`} /> : null}
          {spark.dot ? (
            <circle cx={spark.dot.x} cy={spark.dot.y} r="1.8" fill={stroke} />
          ) : null}
          <path d={spark.line} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
};

const formatLockupDuration = (secs: number) => {
  const s = Math.max(0, Math.floor(Number(secs || 0)));
  if (s <= 0) return '0s';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
};

const formatLockupTimestamp = (ts: number) => {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts * 1000);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatLockupCountdown = (secs: number) => {
  const s = Math.max(0, Math.floor(Number(secs || 0)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
};

const TooltipLabel: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}> = ({ content, children, position = 'top' }) => {
  const [shouldRender, setShouldRender] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current || !tooltipRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop;

    let top = 0;
    let left = 0;

    switch (position) {
      case 'top':
        top = rect.top + scrollY - tooltipRect.height - 10;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'bottom':
        top = rect.bottom + scrollY + 10;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'left':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.left + scrollX - tooltipRect.width - 10;
        break;
      case 'right':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.right + scrollX + 10;
        break;
    }

    const margin = 10;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (position === 'top' || position === 'bottom') {
      left = Math.min(
        Math.max(left, margin + tooltipRect.width / 2),
        viewportWidth - margin - tooltipRect.width / 2,
      );
    } else {
      top = Math.min(
        Math.max(top, margin),
        viewportHeight - margin - tooltipRect.height,
      );
    }

    setTooltipPosition({ top, left });
  }, [position]);

  const handleMouseEnter = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(false);
    setShouldRender(true);

    fadeTimeoutRef.current = setTimeout(() => {
      setIsVisible(true);
      fadeTimeoutRef.current = null;
    }, 10);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(true);
    setIsVisible(false);

    fadeTimeoutRef.current = setTimeout(() => {
      setShouldRender(false);
      setIsLeaving(false);
      fadeTimeoutRef.current = null;
    }, 150);
  }, []);

  useEffect(() => {
    if (shouldRender && !isLeaving) {
      updatePosition();
      window.addEventListener('scroll', updatePosition);
      window.addEventListener('resize', updatePosition);
      return () => {
        window.removeEventListener('scroll', updatePosition);
        window.removeEventListener('resize', updatePosition);
      };
    }
  }, [shouldRender, updatePosition, isLeaving]);

  useEffect(() => {
    return () => {
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="tooltip-container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
      {shouldRender &&
        createPortal(
          <div
            ref={tooltipRef}
            className={`tooltip tooltip-${position} ${isVisible ? 'tooltip-entering' : isLeaving ? 'tooltip-leaving' : ''}`}
            style={{
              position: 'absolute',
              top: `${tooltipPosition.top - 20}px`,
              left: `${tooltipPosition.left}px`,
              transform: `${position === 'top' || position === 'bottom'
                ? 'translateX(-50%)'
                : position === 'left' || position === 'right'
                  ? 'translateY(-50%)'
                  : 'none'
                } scale(${isVisible ? 1 : 0})`,
              opacity: isVisible ? 1 : 0,
              zIndex: 9999,
              pointerEvents: 'none',
              transition:
                'opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1), transform 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
              willChange: 'transform, opacity',
            }}
          >
            <div className="tooltip-content">{content}</div>
          </div>,
          document.body,
        )}
    </div>
  );
};


const effectiveCapUsd = (vault: any, tvl: number): number | null => {
  try {
    const eff = BigInt(vault?.effectiveMaxShares ?? 0);
    const total = BigInt(vault?.totalShares ?? 0);
    if (eff <= 0n || total <= 0n || !(tvl > 0)) return null;
    return tvl * (Number(eff) / Number(total));
  } catch {
    return null;
  }
};

const apyWindowLabel = (secs: any): string => {
  const s = Number(secs || 0);
  if (!s) return '';
  const days = s / 86400;
  return days >= 2 ? `${Math.round(days)}d` : `${Math.max(1, Math.round(s / 3600))}h`;
};

const apyDisplay = (pct: any): string => {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '—';
  if (n > 999) return '>+999%';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
};

const vaultPnlUsd = (pnl: any): number => {
  if (!pnl) return 0;
  const open = pnl.entryNav != null;
  return open ? Number(pnl.unrealizedPnlUsd ?? 0) : Number(pnl.realizedPnlUsd ?? 0);
};

const vaultPnlTone = (pnl: any): string => {
  if (!pnl) return '';
  const open = pnl.entryNav != null;
  if (!open && !Number(pnl.realizedPnlUsd ?? 0)) return '';
  return vaultPnlUsd(pnl) >= 0 ? 'metric-positive' : 'metric-negative';
};

const vaultPnlText = (pnl: any): string => {
  if (!pnl) return '—';
  const money = (v: number) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(2)}`;
  const realized = Number(pnl.realizedPnlUsd ?? 0);
  if (pnl.entryNav == null) {
    return realized ? money(realized) : '—';
  }
  const pct = Number(pnl.unrealizedPnlPct ?? 0);
  const open = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% (${money(Number(pnl.unrealizedPnlUsd ?? 0))})`;
  return realized ? `${open} · ${money(realized)}` : open;
};

const LPVaults: React.FC<LPVaultsProps> = ({
  setpopup,
  tokendict,
  currentRoute = '/earn/vaults',
  onRouteChange,
  connected,
  account,
  sendUserOperationAsync,
  setChain,
  address,
  activechain,
  crystalVaultsAddress,
  formatUSDDisplay,
  calculateUSDValue,
  tradesByMarket,
  getMarket,
  vaultList,
  vaultListSearchQuery,
  setVaultListSearchQuery,
  vaultListStatusFilter,
  setVaultListStatusFilter,
  vaultListSortBy,
  vaultListSortOrder,
  onVaultListSortChange,
  onVaultActionSettled,
  isLoading,
  depositors,
  depositHistory,
  withdrawHistory,
  selectedVaultStrategy,
  setSelectedVaultStrategy,
  valueSeries,
  pnlSeries,
  seriesLoading,
  seriesError,
  activeVaultPerformance,
  vaultStrategyTimeRange,
  setVaultStrategyTimeRange,
  vaultStrategyChartType,
  setVaultStrategyChartType,
  chartData,
}) => {
  const { t } = useLanguage();

  const [activeVaultTab, setActiveVaultTab] = useState<'all' | 'deposited' | 'my-vaults'>(
    'all',
  );
  const [showManagementMenu, setShowManagementMenu] = useState(false);
  const [activeVaultStrategyTab, setActiveVaultStrategyTab] = useState<
    'Balances' | 'Open Orders' | 'Depositors' | 'Deposit History' | 'Withdraw History'
  >('Balances');
  const [showTimeRangeDropdown, setShowTimeRangeDropdown] = useState(false);
  const [vaultNowTs, setVaultNowTs] = useState(() => Math.floor(Date.now() / 1000));

  const vaultStrategyIndicatorRef = useRef<HTMLDivElement>(null);
  const vaultStrategyTabsRef = useRef<(HTMLDivElement | null)[]>([]);

  const explorer = settings.chainConfig[activechain]?.explorer ?? '';
  const addresstomarket = settings.chainConfig[activechain].addresstomarket;
  const markets = settings.chainConfig[activechain].markets;

  const filteredVaultStrategies = (vaultList || []).filter((vault: any) => {
    const typeMatch = vaultListStatusFilter === 'All' || (vaultListStatusFilter == 'Active' && vault.closed == false) || (vaultListStatusFilter == 'Closed' && vault.closed == true);
    const myVaultsMatch =
      activeVaultTab === 'all' || (activeVaultTab === 'deposited' &&
        address &&
        vault.userShares > 0) ||
      (activeVaultTab === 'my-vaults' &&
        address &&
        String(vault.owner || '').toLowerCase() === address.toLowerCase());
    const searchMatch =
      vaultListSearchQuery === '' ||
      String(vault.name || '').toLowerCase().includes(vaultListSearchQuery.toLowerCase()) ||
      String(vault.owner || '').toLowerCase().includes(vaultListSearchQuery.toLowerCase());

    return typeMatch && myVaultsMatch && searchMatch;
  });

  const toggleServerSort = (sortBy: 'tvl' | 'user_position') => {
    const nextOrder =
      vaultListSortBy === sortBy && vaultListSortOrder === 'desc' ? 'asc' : 'desc';
    onVaultListSortChange(sortBy, nextOrder);
  };

  const sortArrowDirection = (sortBy: 'tvl' | 'user_position') =>
    vaultListSortBy === sortBy
      ? (vaultListSortOrder === 'asc' ? 'desc' : 'asc')
      : undefined;

  const selectedVaultRef = useRef<any>(null);
  const stableSelectedVault = React.useMemo(() => {
    if (!selectedVaultStrategy) return null;
    const fromList = (vaultList || []).find((v: any) => v.address === selectedVaultStrategy);
    const next = fromList ?? selectedVaultRef.current;
    if (next) selectedVaultRef.current = next;
    return next;
  }, [vaultList, selectedVaultStrategy]);
  const stableSelectedVaultUserShares = React.useMemo(() => {
    try {
      return BigInt(String(stableSelectedVault?.userShares ?? 0));
    } catch {
      return 0n;
    }
  }, [stableSelectedVault]);

  const stableSelectedVaultUserHasShares = stableSelectedVaultUserShares > 0n;
  const stableSelectedVaultWithdrawLockRemainingRaw = Math.max(0, Number(stableSelectedVault?.withdrawLockupRemaining ?? 0));
  const lockAnchorRef = useRef<{ remaining: number; at: number } | null>(null);
  useEffect(() => {
    if (stableSelectedVault?.withdrawLockupRemaining == null) return;
    lockAnchorRef.current = {
      remaining: Math.max(0, Number(stableSelectedVault?.withdrawLockupRemaining ?? 0)),
      at: Math.floor(Date.now() / 1000),
    };
  }, [
    stableSelectedVault?.address,
    stableSelectedVault?.withdrawLockupRemaining,
    stableSelectedVault?.withdrawUnlockAt,
  ]);
  const stableSelectedVaultWithdrawLockRemaining = lockAnchorRef.current
    ? Math.max(0, lockAnchorRef.current.remaining - Math.max(0, vaultNowTs - lockAnchorRef.current.at))
    : stableSelectedVaultWithdrawLockRemainingRaw;
  const stableSelectedVaultWithdrawLocked =
    !!stableSelectedVault?.withdrawLocked && stableSelectedVaultWithdrawLockRemaining > 0;
  const stableSelectedVaultWithdrawUnlockAt = Number(stableSelectedVault?.withdrawUnlockAt ?? 0);
  const stableSelectedVaultOwnerIsViewer =
    !!address &&
    !!stableSelectedVault?.owner &&
    String(stableSelectedVault.owner).toLowerCase() === String(address).toLowerCase();
  const stableSelectedVaultCanClose =
    !stableSelectedVault?.closed &&
    stableSelectedVaultOwnerIsViewer &&
    stableSelectedVaultUserHasShares &&
    !stableSelectedVaultWithdrawLocked;
  const stableSelectedVaultCloseDisabledReason =
    !stableSelectedVaultOwnerIsViewer
      ? ''
      : stableSelectedVault?.closed
        ? 'Vault is closed'
        : !stableSelectedVaultUserHasShares
          ? 'Close requires owner shares'
          : stableSelectedVaultWithdrawLocked
            ? `Lockup active until ${formatLockupTimestamp(stableSelectedVaultWithdrawUnlockAt)}`
            : '';
  const stableSelectedVaultCloseLockedByTimer =
    stableSelectedVaultOwnerIsViewer &&
    !stableSelectedVault?.closed &&
    stableSelectedVaultUserHasShares &&
    stableSelectedVaultWithdrawLocked;

  useEffect(() => {
    if (!stableSelectedVaultWithdrawLocked) return;
    const id = window.setInterval(() => {
      setVaultNowTs(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [stableSelectedVaultWithdrawLocked]);

  const getTokenIcon = (tokenIdentifier: string) => {
    return tokendict[tokenIdentifier]?.image;
  };

  const getTokenName = (tokenIdentifier: string, fallback = '') => {
    return tokendict[tokenIdentifier]?.name ?? fallback;
  };

  const getTokenTicker = (tokenIdentifier: string, fallback = '') => {
    return tokendict[tokenIdentifier]?.ticker ?? fallback;
  };

  const formatDisplayValue = (rawAmount: bigint, decimals = 18): string => {
    let amount = Number(rawAmount) / 10 ** decimals;
    if (amount >= 1e12) return `${(amount / 1e12).toFixed(2)}T`;
    if (amount >= 1e9) return `${(amount / 1e9).toFixed(2)}B`;
    if (amount >= 1e6) return `${(amount / 1e6).toFixed(2)}M`;
    const fixedAmount = amount.toFixed(2);
    const [integerPart, decimalPart] = fixedAmount.split('.');
    const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${formattedInteger}.${decimalPart}`;
  };

  const calculateTVL = (vault: any) => {
    const tvl = Number(vault?.tvlUsd);
    if (Number.isFinite(tvl) && tvl > 0) return tvl;

    try {
      const m = getMarket(vault?.quoteAsset, vault?.baseAsset);
      // tradesByMarket keys use the native ticker, so WMON must map to MON here
      // like every other call site; the old identity mapping made this always
      // miss for wrapped-native pairs and silently return $0
      const k =
        (({ baseAsset, quoteAsset }) =>
          (baseAsset === settings.chainConfig[activechain].wethticker
            ? settings.chainConfig[activechain].ethticker
            : baseAsset) +
          (quoteAsset === settings.chainConfig[activechain].wethticker
            ? settings.chainConfig[activechain].ethticker
            : quoteAsset))(m);

      const q = calculateUSDValue(vault.quoteBalance, tradesByMarket[k], vault?.quoteAsset, m);
      const b = calculateUSDValue(vault.baseBalance, tradesByMarket[k], vault?.baseAsset, m);
      return q + b;
    } catch {
      return 0;
    }
  };

  const calculateUserPositionValue = (vault: any) => {
    const tvl = calculateTVL(vault);
    const user = BigInt(vault?.userShares ?? 0);
    const total = BigInt(vault?.totalShares ?? 0);

    if (total === 0n || tvl <= 0) return 0;

    const ratio = Number(user) / Number(total);
    return tvl * ratio;
  };

  const showVaultStrategyDetail = (vaultAddress: string) => {
    setSelectedVaultStrategy(vaultAddress);
    setActiveVaultStrategyTab('Balances');
    onRouteChange?.(`/earn/vaults/${vaultAddress}`);
  };

  const backToList = () => {
    setSelectedVaultStrategy(null);
    setShowManagementMenu(false);
    onRouteChange?.('/earn/vaults');
  };

  const handleVaultManagement = async (action: string) => {
    if (!stableSelectedVault?.address || stableSelectedVault?.closed) {
      setShowManagementMenu(false);
      return;
    }
    if (action === 'close') {
      let ownerShares = 0n;
      try {
        ownerShares = BigInt(String(stableSelectedVault?.userShares ?? 0));
      } catch {
        ownerShares = 0n;
      }
      const withdrawLocked = !!stableSelectedVault?.withdrawLocked && Number(stableSelectedVault?.withdrawLockupRemaining ?? 0) > 0;
      if (ownerShares <= 0n || withdrawLocked) {
        setShowManagementMenu(false);
        return;
      }
    }
    setShowManagementMenu(false);
    await setChain();
    let deployUo = {
      target: crystalVaultsAddress as `0x${string}`,
      data: '',
      value: 0n,
    };
    switch (action) {
      case 'disable-deposits':
        !stableSelectedVault?.locked
          ? (deployUo.data = encodeFunctionData({
            abi: CrystalVaultsAbi,
            functionName: 'lock',
            args: [stableSelectedVault?.address],
          }))
          : (deployUo.data = encodeFunctionData({
            abi: CrystalVaultsAbi,
            functionName: 'unlock',
            args: [stableSelectedVault?.address],
          }));
        break;
      case 'decrease':
        !stableSelectedVault?.decreaseOnWithdraw
          ? (deployUo.data = encodeFunctionData({
            abi: CrystalVaultsAbi,
            functionName: 'changeDecreaseOnWithdraw',
            args: [stableSelectedVault?.address, true],
          }))
          : (deployUo.data = encodeFunctionData({
            abi: CrystalVaultsAbi,
            functionName: 'changeDecreaseOnWithdraw',
            args: [stableSelectedVault?.address, false],
          }));
        break;
      case 'close':
        deployUo.data = encodeFunctionData({
          abi: CrystalVaultsAbi,
          functionName: 'close',
          args: [stableSelectedVault?.address],
        });
        break;
    }
    
    await sendUserOperationAsync({ uo: deployUo });
    window.setTimeout(() => {
      try {
        onVaultActionSettled?.();
      } catch (e) {
        console.error('Vault post-action refresh failed:', e);
      }
    }, 0);
  };

  const updateVaultStrategyIndicatorPosition = useCallback(
    (activeTab: string) => {
      if (!vaultStrategyIndicatorRef.current || !vaultStrategyTabsRef.current) {
        return;
      }

      const availableTabs = [
        'Balances',
        'Depositors',
        'Deposit History',
        'Withdraw History'
      ];
      const activeTabIndex = availableTabs.findIndex(
        (tab) => tab === activeTab,
      );

      if (activeTabIndex !== -1) {
        const activeTabElement = vaultStrategyTabsRef.current[activeTabIndex];
        if (activeTabElement) {
          const indicator = vaultStrategyIndicatorRef.current;
          indicator.style.width = `${activeTabElement.offsetWidth}px`;
          indicator.style.left = `${activeTabElement.offsetLeft}px`;
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (selectedVaultStrategy && stableSelectedVault) {
      setTimeout(() => {
        updateVaultStrategyIndicatorPosition(activeVaultStrategyTab);
      }, 0);
    }
  }, [
    activeVaultStrategyTab,
    selectedVaultStrategy,
    stableSelectedVault,
    updateVaultStrategyIndicatorPosition,
    currentRoute,
  ]);

  useEffect(() => {
    const handleResize = () => {
      if (selectedVaultStrategy && stableSelectedVault) {
        updateVaultStrategyIndicatorPosition(activeVaultStrategyTab);
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (
        showManagementMenu &&
        !(event.target as Element).closest('.vault-management-menu') &&
        !(event.target as Element).closest('.vault-management-trigger')
      ) {
        setShowManagementMenu(false);
      }
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [
    activeVaultStrategyTab,
    selectedVaultStrategy,
    stableSelectedVault,
    updateVaultStrategyIndicatorPosition,
    showManagementMenu,
  ]);

  const [deepLinkMissAddr, setDeepLinkMissAddr] = useState<string | null>(null);
  useEffect(() => {
    if (!currentRoute.startsWith('/earn/vaults')) return;

    const parts = currentRoute.split('/');
    const addr = parts.length >= 4 ? parts[3] : null;

    if (!addr) {
      setSelectedVaultStrategy(null);
      setDeepLinkMissAddr(null);
      return;
    }

    const v = (vaultList || []).find(
      (x: any) => String(x.address || '').toLowerCase() === String(addr).toLowerCase(),
    );
    if (v) {
      setDeepLinkMissAddr(null);
      if (selectedVaultStrategy !== v.address) {
        setSelectedVaultStrategy(v.address);
        setActiveVaultStrategyTab('Balances');
      }
    } else if (!isLoading) {
      // a direct link to a vault outside the loaded list used to silently render
      // the grid; say so instead
      setDeepLinkMissAddr(addr);
    }
  }, [currentRoute, vaultList, selectedVaultStrategy, isLoading]);

  return (
    <div className="vaults-page-container">
      <div className="lp-content-wrapper">
        {!selectedVaultStrategy && (
          <>
            {deepLinkMissAddr && (
              <div className="no-vaults-message">
                <p>
                  {t('vault')} {String(deepLinkMissAddr).slice(0, 6)}...{String(deepLinkMissAddr).slice(-4)} {t('wasNotFound')}
                </p>
              </div>
            )}
            <div className="vaults-filters">
              <div className="vault-tabs" data-active={activeVaultTab}>
                <button
                  className={`vault-tab ${activeVaultTab === 'all' ? 'active' : ''}`}
                  onClick={() => setActiveVaultTab('all')}
                >
                  {t('allVaults')}
                </button>
                <button
                  className={`vault-tab ${activeVaultTab === 'deposited' ? 'active' : ''}`}
                  onClick={() => setActiveVaultTab('deposited')}
                >
                  {t('deposited')}
                  {
                    (vaultList || []).filter(
                      (vault: any) =>
                        address &&
                        vault.userShares > 0 && (vaultListStatusFilter === 'All' || (vaultListStatusFilter == 'Active' && vault.closed == false) || (vaultListStatusFilter == 'Closed' && vault.closed == true)),
                    ).length
                  }
                  )
                </button>
                <button
                  className={`vault-tab ${activeVaultTab === 'my-vaults' ? 'active' : ''}`}
                  onClick={() => setActiveVaultTab('my-vaults')}
                >
                  {t('myVaults')}
                  {
                    (vaultList || []).filter(
                      (vault: any) =>
                        address &&
                        vault.owner.toLowerCase() === address.toLowerCase() && (vaultListStatusFilter === 'All' || (vaultListStatusFilter == 'Active' && vault.closed == false) || (vaultListStatusFilter == 'Closed' && vault.closed == true)),
                    ).length
                  }
                  )
                </button>
              </div>

              <div className="filter-controls">
                <div className="type-filters">
                  {(['Active', 'Closed', 'All'] as const).map((filter) => (
                    <button
                      key={filter}
                      className={`filter-button ${vaultListStatusFilter === filter ? 'active' : ''}`}
                      onClick={() => setVaultListStatusFilter(filter)}
                    >
                      {filter}
                    </button>
                  ))}
                </div>

                <div className="vaults-search-container">
                  <Search size={16} className="lp-search-icon" />
                  <input
                    type="text"
                    placeholder={t('search')}
                    value={vaultListSearchQuery}
                    onChange={(e) => setVaultListSearchQuery(e.target.value)}
                    className="vaults-search-input"
                  />
                </div>
              </div>
            </div>

            <div className="vaults-list">
              <div className="vaults-list-header">
                <div className="col vault-name-col">{t('vault')}</div>
                <div className="col vault-leader-col">{t('leader')}</div>
                <div className="col vault-tokens-col">{t('assets')}</div>
                <div
                  className="col vault-apy-col"
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleServerSort('tvl')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleServerSort('tvl');
                    }
                  }}
                  title={t('sortByTvl')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                    TVL
                    <SortArrow
                      sortDirection={sortArrowDirection('tvl')}
                      onClick={() => toggleServerSort('tvl')}
                    />
                  </span>
                </div>
                <div className="col vault-deposits-col">{t('depositCap')}</div>
                <div
                  className="col vault-your-deposits-col"
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleServerSort('user_position')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleServerSort('user_position');
                    }
                  }}
                  title={t('sortByYourPositionValue')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {t('yourPosition')}
                    <SortArrow
                      sortDirection={sortArrowDirection('user_position')}
                      onClick={() => toggleServerSort('user_position')}
                    />
                  </span>
                </div>
                <div className="col vault-age-col">{t('status')}</div>
                <div className="col vault-actions-col">{t('snapshot')}</div>
              </div>

              {isLoading ? (
                Array.from({ length: 8 }).map((_, index) => (
                  <div
                    key={`skeleton-vault-${index}`}
                    className="vault-row vault-loading"
                  >
                    <div className="col vault-name-col" data-label="Vault">
                      <div className="vault-name-container">
                        <div className="vault-skeleton vault-skeleton-name"></div>
                      </div>
                    </div>
                    <div className="col vault-leader-col" data-label="Leader">
                      <div className="vault-skeleton vault-skeleton-leader"></div>
                    </div>
                    <div className="col vault-tokens-col" data-label="Assets">
                      <div className="vault-tokens">
                        <div className="vault-skeleton vault-skeleton-token-icon"></div>
                        <div className="vault-skeleton vault-skeleton-token-icon"></div>
                      </div>
                    </div>
                    <div className="col vault-apy-col" data-label="TVL">
                      <div className="vault-skeleton vault-skeleton-value"></div>
                    </div>
                    <div className="col vault-deposits-col" data-label="Deposit Cap">
                      <div className="vault-skeleton vault-skeleton-value"></div>
                    </div>
                    <div className="col vault-your-deposits-col" data-label="Your Position">
                      <div className="vault-skeleton vault-skeleton-value"></div>
                    </div>
                    <div className="col vault-age-col" data-label="Status">
                      <div className="vault-skeleton vault-skeleton-status"></div>
                    </div>
                    <div className="col vault-actions-col" data-label="Snapshot">
                      <div className="vault-skeleton vault-skeleton-chart"></div>
                    </div>
                  </div>
                ))
              ) : filteredVaultStrategies.length > 0 ? (
                filteredVaultStrategies.map((vault: any) => (
                  <div
                    key={vault.address}
                    className="vault-row"
                    onClick={() => showVaultStrategyDetail(vault.address)}
                  >
                    <div className="col vault-name-col" data-label="Vault">
                      <div className="vault-name-container">
                        <h3 className="vault-name">{vault.name}</h3>
                        {vault.isCreator && (
                          <span className="creator-badge">{t('creator')}</span>
                        )}
                      </div>
                    </div>
                    <div className="col vault-leader-col" data-label="Leader">
                      <div className="vault-leader">
                        <span className="leader-token-name">
                          {String(vault.owner || '').slice(0, 6)}...{String(vault.owner || '').slice(-4)}
                        </span>
                      </div>
                    </div>

                    <div className="col vault-tokens-col" data-label="Assets">
                      <div className="vault-tokens">
                        <TooltipLabel content={getTokenName(vault.quoteAsset, vault.quoteTicker)}>
                          <div className="quote-token">
                            {getTokenIcon(vault.quoteAsset) && (
                              <img
                                src={getTokenIcon(vault.quoteAsset)}
                                className="vault-token-icon"
                              />
                            )}
                          </div>
                        </TooltipLabel>
                        <TooltipLabel content={getTokenName(vault.baseAsset, vault.baseTicker)}>
                          <div className="base-token">
                            {getTokenIcon(vault.baseAsset) && (
                              <img
                                src={getTokenIcon(vault.baseAsset)}
                                className="vault-token-icon"
                              />
                            )}
                          </div>
                        </TooltipLabel>
                      </div>
                    </div>

                    <div className="col vault-apy-col" data-label="TVL">
                      <span className="apy-value">
                        {formatUSDDisplay(calculateTVL(vault))}
                      </span>
                    </div>

                    <div className="col vault-deposits-col" data-label="Deposit Cap">
                      <span className="deposits-value" title="deposits revert once total shares reach 20x the owner's stake">
                        {(() => {
                          const cap = effectiveCapUsd(vault, calculateTVL(vault));
                          if (cap != null) return `≈ ${formatUSDDisplay(cap)}`;
                          return BigInt(vault.maxShares) === 0n
                            ? t('none')
                            : `${formatDisplayValue(BigInt(vault.maxShares), 0)} shares`;
                        })()}
                      </span>
                    </div>

                    <div className="col vault-your-deposits-col" data-label="Your Position">
                      <span className="deposits-value">
                        {formatUSDDisplay(calculateUserPositionValue(vault))}
                      </span>
                    </div>

                    <div className="col vault-age-col" data-label="Status">
                      <span
                        className={`age-value ${vault.closed ? 'closed' : vault.locked ? 'locked' : 'active'}`}
                      >
                        {vault.closed
                          ? 'Closed'
                          : vault.locked
                            ? 'Locked'
                            : 'Active'}
                      </span>
                    </div>

                    <div className="col vault-actions-col" data-label="Snapshot">
                      {vault.snapshot?.stats?.pctChange != null && Number.isFinite(Number(vault.snapshot?.stats?.pctChange)) && (
                        <span
                          className="snapshot-pct"
                          style={{
                            fontSize: 11,
                            marginRight: 6,
                            fontVariantNumeric: 'tabular-nums',
                            color:
                              Number(vault.snapshot.stats.pctChange) >= 0
                                ? '#aaaecf'
                                : 'rgb(235, 112, 112)',
                          }}
                        >
                          {Number(vault.snapshot.stats.pctChange) >= 0 ? '+' : ''}
                          {Number(vault.snapshot.stats.pctChange).toFixed(2)}%
                        </span>
                      )}
                      <VaultSnapshot vaultId={vault.id} snapshot={vault.snapshot} />
                    </div>
                  </div>
                ))
              ) : (
                <div className="no-vaults-message">
                  <p>{t('noVaultsFoundMatchingYourCriteria')}</p>
                </div>
              )}
            </div>
          </>
        )}

        {selectedVaultStrategy && stableSelectedVault && (
          <div className="vault-strategy-detail">
            <div className="vault-strategy-header">
              <div className="vault-strategy-breadcrumb-container">
                <div className="add-liquidity-breadcrumb">
                  <button onClick={backToList} className="breadcrumb-link">
                    {t('vaults')}
                  </button>
                  <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
                  <span className="breadcrumb-current">
                    {stableSelectedVault.name}
                  </span>
                </div>

                <div className="vault-detail-action-buttons">
                  {(() => {
                    // every one of these makes the deposit revert on chain, so
                    // the button must not offer a signature it knows will fail
                    const depositBlockReason = (() => {
                      if (stableSelectedVault.closed) return t('vaultClosed');
                      if (stableSelectedVault.locked) return t('depositsPaused');
                      try {
                        const total = BigInt(stableSelectedVault?.totalShares ?? 0);
                        const eff = BigInt(stableSelectedVault?.effectiveMaxShares ?? 0);
                        if (eff > 0n && total + 1n >= eff) return t('depositCapReached');
                        const maxS = BigInt(stableSelectedVault?.maxShares ?? 0);
                        if (maxS > 0n && total >= maxS) return t('depositCapReached');
                      } catch { }
                      return null;
                    })();
                    return (
                      <button
                        className={`vault-detail-deposit-btn ${!connected || depositBlockReason ? 'disabled' : ''}`}
                        title={depositBlockReason ?? undefined}
                        onClick={() => {
                          if (!connected) {
                            setpopup(4);
                          } else if (!depositBlockReason) {
                            setpopup(22);
                          }
                        }}
                        disabled={!connected || !!depositBlockReason}
                      >
                        {depositBlockReason ?? t('deposit')}
                      </button>
                    );
                  })()}

                  <div
                    className={`vault-withdraw-lock-wrapper ${stableSelectedVaultWithdrawLocked ? 'locked' : ''}`}
                  >
                    <button
                      className={`vault-detail-withdraw-btn ${!connected || !stableSelectedVaultUserHasShares || stableSelectedVaultWithdrawLocked ? 'disabled' : ''}`}
                      onClick={() => {
                        if (!connected) {
                          setpopup(4);
                        } else if (stableSelectedVaultWithdrawLocked) {
                          return;
                        } else if (
                          stableSelectedVaultUserHasShares
                        ) {
                          setpopup(23);
                        }
                      }}
                      disabled={
                        !connected ||
                        !stableSelectedVaultUserHasShares ||
                        stableSelectedVaultWithdrawLocked
                      }
                    >
                      {t('withdraw')}
                    </button>
                    {stableSelectedVaultWithdrawLocked && (
                      <div className="vault-withdraw-lock-countdown">
                        {t('unlocksIn')} {formatLockupCountdown(stableSelectedVaultWithdrawLockRemaining)}
                      </div>
                    )}
                  </div>

                  {address &&
                    stableSelectedVault.owner.toLowerCase() ===
                    address.toLowerCase() && (
                      <>
                        <button
                          className={`vault-management-trigger ${stableSelectedVault?.closed ? 'disabled' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (stableSelectedVault?.closed) return;
                            setShowManagementMenu(!showManagementMenu);
                          }}
                          disabled={!!stableSelectedVault?.closed}
                          title={stableSelectedVault?.closed ? 'Vault is closed' : undefined}
                        >
                          {t('vaultActions')}
                          <ChevronDown size={14} className={showManagementMenu ? 'open' : ''} />
                        </button>

                        <div className={`vault-management-menu ${showManagementMenu ? 'visible' : ''}`}>
                          <button
                            className={`vault-management-option ${stableSelectedVault?.closed ? 'disabled' : ''}`}
                            onClick={() => handleVaultManagement('disable-deposits')}
                            disabled={!!stableSelectedVault?.closed}
                          >
                            {stableSelectedVault?.locked
                              ? 'Enable Deposits (Unlock)'
                              : 'Disable Deposits (Lock)'}
                          </button>
                          <button
                            className={`vault-management-option ${stableSelectedVault?.closed ? 'disabled' : ''}`}
                            onClick={() => handleVaultManagement('decrease')}
                            disabled={!!stableSelectedVault?.closed}
                          >
                            {stableSelectedVault?.decreaseOnWithdraw
                              ? 'Disable Decrease On Withdraw'
                              : 'Enable Decrease On Withdraw'}
                          </button>
                          <div className={`vault-close-lock-wrapper ${stableSelectedVaultCloseLockedByTimer ? 'locked' : ''}`}>
                            <button
                              className={`vault-management-option vault-close-option ${!stableSelectedVaultCanClose ? 'disabled' : ''}`}
                              onClick={() => handleVaultManagement('close')}
                              disabled={!stableSelectedVaultCanClose}
                              title={stableSelectedVaultCloseDisabledReason || undefined}
                            >
                              {t('closeVault')}
                            </button>
                            {stableSelectedVaultCloseLockedByTimer && (
                              <div className="vault-close-lock-countdown">
                                {t('unlocksIn')} {formatLockupCountdown(stableSelectedVaultWithdrawLockRemaining)}
                              </div>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                </div>
              </div>

              <div className="vault-strategy-sticky-bar">
                <div className="vault-strategy-info">
                  <div className="vault-strategy-name">
                    {stableSelectedVault.name}
                  </div>
                  <div className="vault-strategy-contract">
                    <span className="contract-label">{t('vaultAddress')}</span>
                    <span className="contract-address">
                      {getAddress(stableSelectedVault.address).slice(0, 6)}...
                      {getAddress(stableSelectedVault.address).slice(-4)}
                    </span>
                    <a
                      className="copy-address-btn"
                      href={`${explorer}/address/${stableSelectedVault.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>

                <div className="vault-strategy-metrics">
                  <div className="vault-metric">
                    <span className="vault-metric-label">
                      {t('totalValueLocked')}
                    </span>
                    <span className="vault-metric-value">
                      {formatUSDDisplay(calculateTVL(stableSelectedVault))}
                    </span>
                  </div>
                  <div className="vault-metric">
                    <span className="vault-metric-label">{t('depositCap')}</span>
                    <span className="vault-metric-value" title="deposits revert once total shares reach 20x the owner's stake">
                      {(() => {
                        const cap = effectiveCapUsd(stableSelectedVault, calculateTVL(stableSelectedVault));
                        if (cap != null) return `≈ ${formatUSDDisplay(cap)}`;
                        // an owner holding nothing makes owner*20 zero, so every
                        // deposit reverts: that is closed, not uncapped
                        try {
                          if (
                            stableSelectedVault?.effectiveMaxShares != null &&
                            BigInt(stableSelectedVault.effectiveMaxShares) === 0n
                          ) {
                            return t('none') === 'None' ? 'Deposits closed' : t('none');
                          }
                        } catch { }
                        return BigInt(stableSelectedVault.maxShares) === 0n
                          ? t('none')
                          : `${formatDisplayValue(BigInt(stableSelectedVault.maxShares), 0)} shares`;
                      })()}
                    </span>
                  </div>
                  <div className="vault-metric">
                    <span
                      className="vault-metric-label"
                      title={stableSelectedVault.apyBasis === 'strategy'
                        ? t('strategyBasisHint')
                        : t('usdBasisHint')}
                    >
                      {`APY${apyWindowLabel(stableSelectedVault.apyWindowSecs) ? ` (${apyWindowLabel(stableSelectedVault.apyWindowSecs)})` : ''}`}
                    </span>
                    <span
                      className={`vault-metric-value ${stableSelectedVault.apyPct != null && Number.isFinite(Number(stableSelectedVault.apyPct)) ? (Number(stableSelectedVault.apyPct) >= 0 ? 'metric-positive' : 'metric-negative') : ''}`}
                    >
                      {stableSelectedVault.apyPct != null
                        ? apyDisplay(stableSelectedVault.apyPct)
                        : '—'}
                    </span>
                  </div>
                  <div className="vault-metric">
                    <span className="vault-metric-label">
                      {t('yourPositionValue')}
                    </span>
                    <span className="vault-metric-value">
                      {formatUSDDisplay(
                        calculateUserPositionValue(stableSelectedVault),
                      )}
                    </span>
                  </div>
                  <div className="vault-metric">
                    <span className="vault-metric-label">
                      {(() => {
                        const p = stableSelectedVault.userPnl;
                        if (p?.entryEstimated && p?.trackedSince) {
                          const d = new Date(Number(p.trackedSince) * 1000);
                          const pad = (n: number) => n.toString().padStart(2, '0');
                          return `Your PnL (since ${pad(d.getMonth() + 1)}/${pad(d.getDate())})`;
                        }
                        return 'Your PnL';
                      })()}
                    </span>
                    <span
                      className={`vault-metric-value ${vaultPnlTone(stableSelectedVault.userPnl)}`}
                    >
                      {vaultPnlText(stableSelectedVault.userPnl)}
                    </span>
                  </div>
                  <div className="vault-metric">
                    <span className="vault-metric-label">{t('status')}</span>
                    <span
                      className={`vault-metric-value ${stableSelectedVault.closed ? 'metric-negative' : stableSelectedVault.locked ? 'metric-warning' : 'metric-positive'}`}
                    >
                      {stableSelectedVault.closed
                        ? 'Closed'
                        : stableSelectedVault.locked
                          ? 'Locked'
                          : 'Active'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="vault-strategy-content">
              <div className="vault-strategy-overview">
                <div className="vault-strategy-description">
                  <div className="description-header">
                    <span className="leader-label">{t('vaultLeader')}</span>
                    <span className="leader-address">
                      {getAddress(stableSelectedVault.owner).slice(0, 6)}...
                      {getAddress(stableSelectedVault.owner).slice(-4)}
                    </span>
                  </div>
                  <span className="vault-description">{t('description')}</span>
                  <p className="description-text">{stableSelectedVault.desc}</p>
                  {Number(stableSelectedVault?.lockup ?? 0) > 0 && (
                    <>
                      <span className="vault-description">{t('lockup')}</span>
                      <p className="description-text vault-lockup-description-text">
                        {formatLockupDuration(Number(stableSelectedVault?.lockup ?? 0))}
                      </p>
                    </>
                  )}
                  {stableSelectedVaultOwnerIsViewer && (
                    <>
                      <span className="vault-description">{t('decreaseOnWithdraw')}</span>
                      <p className="description-text vault-lockup-description-text">
                        {stableSelectedVault?.decreaseOnWithdraw ? 'On' : 'Off'}
                      </p>
                    </>
                  )}
                  <div className="vault-socials">
                    {(stableSelectedVault.social1 || stableSelectedVault.social2) && (
                      <span className="vault-description">{t('socials')}</span>
                    )}
                    {stableSelectedVault.social1 && (
                      <a
                        href={stableSelectedVault.social1}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="twitter-link-description"
                      >
                        {stableSelectedVault.social1}
                      </a>
                    )}
                    {stableSelectedVault.social2 && (
                      <a
                        href={stableSelectedVault.social2}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="twitter-link-description"
                      >
                        {stableSelectedVault.social2}
                      </a>
                    )}
                  </div>
                </div>

                <div className="vault-strategy-performance">
                  <div className="performance-header">
                    <div className="chart-controls">
                      <div className="chart-type-toggle">
                        <button
                          className={`chart-type-btn ${vaultStrategyChartType === 'value' ? 'active' : ''}`}
                          onClick={() => setVaultStrategyChartType('value')}
                        >
                          {t('accountValue')}
                        </button>
                        <button
                          className={`chart-type-btn ${vaultStrategyChartType === 'pnl' ? 'active' : ''}`}
                          onClick={() => setVaultStrategyChartType('pnl')}
                        >
                          {t('pnl')}
                        </button>
                      </div>
                      <div
                        className="time-range-dropdown-container"
                        onBlur={(e) => {
                          if (
                            !e.currentTarget.contains(e.relatedTarget as Node)
                          ) {
                            setShowTimeRangeDropdown(false);
                          }
                        }}
                        tabIndex={-1}
                      >
                        <button
                          className="time-range-select-button"
                          onClick={() => setShowTimeRangeDropdown(!showTimeRangeDropdown)}
                        >
                          {vaultStrategyTimeRange === 'All' ? 'All' : vaultStrategyTimeRange}
                          <ChevronDown size={14} className={showTimeRangeDropdown ? 'open' : ''} />
                        </button>
                        <div
                          className={`time-range-dropdown-portal ${showTimeRangeDropdown ? 'visible' : ''}`}
                        >
                          <button
                            className={`time-range-option ${vaultStrategyTimeRange === '1D' ? 'active' : ''}`}
                            onClick={() => {
                              setVaultStrategyTimeRange('1D');
                              setShowTimeRangeDropdown(false);
                            }}
                          >
                            1D
                          </button>
                          <button
                            className={`time-range-option ${vaultStrategyTimeRange === '1W' ? 'active' : ''}`}
                            onClick={() => {
                              setVaultStrategyTimeRange('1W');
                              setShowTimeRangeDropdown(false);
                            }}
                          >
                            1W
                          </button>
                          <button
                            className={`time-range-option ${vaultStrategyTimeRange === '1M' ? 'active' : ''}`}
                            onClick={() => {
                              setVaultStrategyTimeRange('1M');
                              setShowTimeRangeDropdown(false);
                            }}
                          >
                            1M
                          </button>
                          <button
                            className={`time-range-option ${vaultStrategyTimeRange === 'All' ? 'active' : ''}`}
                            onClick={() => {
                              setVaultStrategyTimeRange('All');
                              setShowTimeRangeDropdown(false);
                            }}
                          >
                            {t('all')}
                          </button>
                        </div>

                      </div>
                    </div>
                  </div>

                  <div className="performance-chart">
                    {(() => {

                      if (seriesLoading) {
                        return (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e0e8fd90', fontSize: 13 }}>
                            {t('loadingChart')}
                          </div>
                        );
                      }

                      if (seriesError) {
                        return (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgb(235, 112, 112)', fontSize: 13 }}>
                            {t('failedToLoadChart')}
                          </div>
                        );
                      }

                      const hasPoints = Array.isArray(chartData) && chartData.length > 0;
                      if (!hasPoints) {
                        return (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e0e8fd90', fontSize: 13 }}>
                            {t('waitingForFirstBalanceSample')}
                          </div>
                        );
                      }

                      const vals = Array.isArray(chartData)
                        ? chartData.map((p: any) => Number(p?.value)).filter((v: number) => Number.isFinite(v))
                        : [];

                      let yMin = Number.POSITIVE_INFINITY;
                      let yMax = Number.NEGATIVE_INFINITY;
                      for (const v of vals) {
                        if (v < yMin) yMin = v;
                        if (v > yMax) yMax = v;
                      }

                      if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
                        yMin = 0;
                        yMax = 1;
                      }

                      const yScaleMin = yMin;
                      const yScaleMax = yMax;
                      const pnlZeroOffset = yMin >= 0
                        ? 100
                        : yMax <= 0
                          ? 0
                          : (yMax / (yMax - yMin)) * 100;
                      const pnlBlendOffset = pnlZeroOffset > 0 && pnlZeroOffset < 100 ? 2 : 0;

                      if (yMin === yMax) {
                        const pad = Math.max(1, Math.abs(yMax) * 0.001);
                        yMin -= pad;
                        yMax += pad;
                      } else {
                        const pad = (yMax - yMin) * 0.06;
                        yMin -= pad;
                        yMax += pad;
                      }

                      if (vaultStrategyChartType === 'pnl') {
                        yMin = Math.min(yMin, 0);
                        yMax = Math.max(yMax, 0);
                      }

                      // without a floor the axis zooms into fractions of a percent
                      // and ordinary noise is drawn as a canyon
                      const domainMid = (yMin + yMax) / 2;
                      const minSpan = Math.abs(domainMid) * 0.02;
                      if (minSpan > 0 && yMax - yMin < minSpan) {
                        yMin = domainMid - minSpan / 2;
                        yMax = domainMid + minSpan / 2;
                      }

                      const xTicks = (() => {
                        const labels = chartData.map((p: any) => p?.name).filter(Boolean);
                        const maxTicks = 7;
                        if (labels.length <= maxTicks) return labels;
                        const step = (labels.length - 1) / (maxTicks - 1);
                        const indexes = Array.from({ length: maxTicks }, (_, i) =>
                          i === maxTicks - 1 ? labels.length - 1 : Math.floor(i * step)
                        );
                        return indexes.map((index) => labels[index]);
                      })();

                      return (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={chartData}>
                            <defs>
                              <linearGradient id="vaultPerformanceGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#aaaecf" stopOpacity={0.4} />
                                <stop offset="50%" stopColor="#aaaecf" stopOpacity={0.1} />
                                <stop offset="100%" stopColor="#aaaecf" stopOpacity={0} />
                              </linearGradient>
                              <linearGradient id="vaultPnlStroke" x1="0" y1="0" x2="0" y2="1">
                                <stop offset={`${Math.max(0, pnlZeroOffset - pnlBlendOffset)}%`} stopColor="rgb(67, 254, 154)" />
                                <stop offset={`${Math.min(100, pnlZeroOffset + pnlBlendOffset)}%`} stopColor="rgb(235, 112, 112)" />
                              </linearGradient>
                              <linearGradient id="vaultPnlFill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="rgb(67, 254, 154)" stopOpacity={0.3} />
                                <stop offset={`${Math.max(0, pnlZeroOffset - pnlBlendOffset)}%`} stopColor="rgb(67, 254, 154)" stopOpacity={0.05} />
                                <stop offset={`${Math.min(100, pnlZeroOffset + pnlBlendOffset)}%`} stopColor="rgb(235, 112, 112)" stopOpacity={0.05} />
                                <stop offset="100%" stopColor="rgb(235, 112, 112)" stopOpacity={0.3} />
                              </linearGradient>
                            </defs>

                            <XAxis
                              dataKey="name"
                              ticks={xTicks}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#e0e8fd90', fontSize: 12 }}
                            />
                            <YAxis
                              domain={[yMin, yMax]}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#e0e8fd70', fontSize: 10 }}
                              tickFormatter={(value) => Number(value) === 0 ? '0' : VAULT_CHART_SCALE_FORMATTER.format(Number(value))}
                              ticks={vaultStrategyChartType === 'pnl'
                                ? Array.from(new Set([yScaleMin, yScaleMin / 2, 0, yScaleMax / 2, yScaleMax])).sort((a, b) => a - b)
                                : yScaleMin === yScaleMax
                                  ? [yMin, yMin + (yMax - yMin) / 3, yMin + ((yMax - yMin) * 2) / 3, yMax]
                                  : [yScaleMin, yScaleMin + (yScaleMax - yScaleMin) / 3, yScaleMin + ((yScaleMax - yScaleMin) * 2) / 3, yScaleMax]}
                              width={40}
                            />
                            {vaultStrategyChartType === 'pnl' && (
                              <ReferenceLine
                                y={0}
                                stroke="rgba(224, 232, 253, 0.14)"
                                strokeWidth={1}
                              />
                            )}
                            <Tooltip
                              cursor={{ stroke: '#2b2b2bff', strokeWidth: 1 }}
                              contentStyle={{ background: 'none', border: 'none', color: '#aaaecf', fontSize: '0.8rem', lineHeight: '.9' }}
                              formatter={(v: any) =>
                                vaultStrategyChartType === 'value'
                                  ? [`$${Number(v).toLocaleString()}`, 'Value']
                                  : [
                                      <span style={{ color: Number(v) >= 0 ? 'rgb(67, 254, 154)' : 'rgb(235, 112, 112)' }}>
                                        {Number(v) < 0 ? '-' : ''}${Math.abs(Number(v)).toLocaleString()}
                                      </span>,
                                      'PnL',
                                    ]
                              }
                              labelFormatter={(l: any) => String(l)}
                            />
                            <Area
                              type="monotoneX"
                              dataKey="value"
                              stroke={vaultStrategyChartType === 'pnl' ? 'url(#vaultPnlStroke)' : '#aaaecf'}
                              strokeWidth={2}
                              fill={vaultStrategyChartType === 'pnl' ? 'url(#vaultPnlFill)' : 'url(#vaultPerformanceGrad)'}
                              dot={false}
                              activeDot={(props: any) => (
                                <circle
                                  cx={props.cx}
                                  cy={props.cy}
                                  r={4}
                                  fill="rgb(6,6,6)"
                                  stroke={vaultStrategyChartType === 'pnl'
                                    ? Number(props.payload?.value) >= 0
                                      ? 'rgb(67, 254, 154)'
                                      : 'rgb(235, 112, 112)'
                                    : '#aaaecf'}
                                  strokeWidth={2}
                                />
                              )}
                              isAnimationActive={false}
                              connectNulls
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="vault-strategy-tabs">
                <div className="vault-strategy-tabs-container">
                  <div className="vault-strategy-types-rectangle">
                    {(
                      [
                        'Balances',
                        'Depositors',
                        'Deposit History',
                        'Withdraw History',
                      ] as const
                    ).map((tab, index) => (
                      <div
                        key={tab}
                        ref={(el) => (vaultStrategyTabsRef.current[index] = el)}
                        className={`vault-strategy-type ${activeVaultStrategyTab === tab ? 'active' : ''}`}
                        onClick={() => setActiveVaultStrategyTab(tab as any)}
                      >
                        {tab.charAt(0).toUpperCase() + tab.slice(1)}
                      </div>
                    ))}
                  </div>
                  <div
                    ref={vaultStrategyIndicatorRef}
                    className="vault-strategy-sliding-indicator"
                  />
                </div>
                <div className="vault-tab-content">
                  {activeVaultStrategyTab === 'Balances' && (
                    <div className="balances-tab">
                      <div className="vault-holdings">
                        <div className="vault-holdings-table">
                          <div className="vault-holdings-header">
                            <div className="vault-holdings-col-header">
                              {t('asset')}
                            </div>
                            <div className="vault-holdings-col-header">
                              {t('symbol')}
                            </div>
                            <div className="vault-holdings-col-header">
                              {t('vaultBalance')}
                            </div>
                            <div className="vault-holdings-col-header">
                              {t('yourBalance')}
                            </div>
                          </div>
                          <div className="vault-holdings-row">
                            <div className="vault-holding-asset">
                              {getTokenIcon(stableSelectedVault.quoteAsset) && (
                                <img
                                  src={getTokenIcon(stableSelectedVault.quoteAsset)}
                                  className="vault-holding-icon"
                                />
                              )}
                              <span>
                                {getTokenName(stableSelectedVault.quoteAsset, stableSelectedVault.quoteTicker)}
                              </span>
                            </div>
                            <div className="vault-holdings-col">
                              {getTokenTicker(stableSelectedVault.quoteAsset, stableSelectedVault.quoteTicker)}
                            </div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(
                                BigInt(stableSelectedVault.quoteBalance),
                                Number(
                                  tokendict[stableSelectedVault?.quoteAsset]
                                    ?.decimals || 18,
                                ),
                              )}
                            </div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(
                                BigInt(
                                  stableSelectedVault.totalShares
                                    ? (stableSelectedVault.quoteBalance *
                                      stableSelectedVault.userShares) /
                                    stableSelectedVault.totalShares
                                    : 0n,
                                ),
                                Number(
                                  tokendict[stableSelectedVault?.quoteAsset]
                                    ?.decimals || 18,
                                ),
                              )}
                            </div>
                          </div>
                          <div className="vault-holdings-row">
                            <div className="vault-holding-asset">
                              {getTokenIcon(stableSelectedVault.baseAsset) && (
                                <img
                                  src={getTokenIcon(stableSelectedVault.baseAsset)}
                                  className="vault-holding-icon"
                                />
                              )}
                              <span>
                                {getTokenName(stableSelectedVault.baseAsset, stableSelectedVault.baseTicker)}
                              </span>
                            </div>
                            <div className="vault-holdings-col">
                              {getTokenTicker(stableSelectedVault.baseAsset, stableSelectedVault.baseTicker)}
                            </div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(
                                BigInt(stableSelectedVault.baseBalance),
                                Number(
                                  tokendict[stableSelectedVault?.baseAsset]
                                    ?.decimals || 18,
                                ),
                              )}
                            </div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(
                                BigInt(
                                  stableSelectedVault.totalShares
                                    ? (stableSelectedVault.baseBalance *
                                      stableSelectedVault.userShares) /
                                    stableSelectedVault.totalShares
                                    : 0n,
                                ),
                                Number(
                                  tokendict[stableSelectedVault?.baseAsset]
                                    ?.decimals || 18,
                                ),
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeVaultStrategyTab === 'Depositors' && (
                    <div className="balances-tab">
                      <div className="vault-depositors">
                        {depositors.length === 0 ? (
                          <p>{t('noDepositorsYet')}</p>
                        ) : (
                          <div className="vault-depositors-table">
                            <div className="vault-depositors-header">
                              <div className="vault-depositors-col-header">
                                {t('boardAccount')}
                              </div>
                              <div className="vault-depositors-col-header">
                                {t('vaultShare')}
                              </div>
                              <div className="vault-depositors-col-header">
                                {t('deposits')}
                              </div>
                              <div className="vault-depositors-col-header">
                                {t('withdrawals')}
                              </div>
                              <div className="vault-depositors-col-header">
                                {t('lastDeposit')}
                              </div>
                              <div className="vault-depositors-col-header">
                                {t('lastWithdrawal')}
                              </div>
                            </div>
                            {depositors.map((d: any) => (
                              <div key={d.id} className="vault-depositors-row">
                                <div className="vault-depositors-col">
                                  {d.account?.id
                                    ? `${getAddress(d.account.id).slice(0, 6)}...${getAddress(d.account.id).slice(-4)}`
                                    : ''}
                                </div>
                                <div className="vault-depositors-col">
                                  {(() => {
                                    const shares = Number(d?.shares ?? 0);
                                    const total = Number(stableSelectedVault?.totalShares ?? 0);
                                    const pct = total > 0 ? (shares * 100) / total : 0;
                                    return pct.toFixed(2) + '%';
                                  })()}
                                </div>
                                <div className="vault-depositors-col">
                                  {d.depositCount}
                                </div>
                                <div className="vault-depositors-col">
                                  {d.withdrawCount}
                                </div>
                                <div className="vault-depositors-col">
                                  {(() => {
                                    const ts =
                                      d.lastDepositAt == null
                                        ? null
                                        : Number(d.lastDepositAt);
                                    if (!ts) return 'N/A';
                                    const dt = new Date(ts * 1000);
                                    const pad = (n: number) =>
                                      n.toString().padStart(2, '0');
                                    return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
                                  })()}
                                </div>

                                <div className="vault-depositors-col">
                                  {(() => {
                                    const ts =
                                      d.lastWithdrawAt == null
                                        ? null
                                        : Number(d.lastWithdrawAt);
                                    if (!ts) return 'N/A';
                                    const dt = new Date(ts * 1000);
                                    const pad = (n: number) =>
                                      n.toString().padStart(2, '0');
                                    return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
                                  })()}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeVaultStrategyTab === 'Deposit History' && (
                    <div className="balances-tab">
                      <div className="vault-dh">
                        {depositHistory.length === 0 ? (
                          <p>{t('noDepositsYet')}</p>
                        ) : (
                          <div className="vault-dh-table">
                            <div className="vault-dh-header">
                              <div className="vault-dh-col-header">{t('boardTime')}</div>
                              <div className="vault-dh-col-header">{t('boardAccount')}</div>
                              <div className="vault-dh-col-header">{t('quote')}</div>
                              <div className="vault-dh-col-header">{t('base')}</div>
                              <div className="vault-dh-col-header">{t('tx')}</div>
                            </div>
                            {depositHistory.map((e: any) => (
                              <div key={e.id} className="vault-dh-row">
                                <div className="vault-depositors-col">
                                  {(() => {
                                    const ts =
                                      e.timestamp == null
                                        ? null
                                        : Number(e.timestamp);
                                    if (!ts) return 'N/A';
                                    const dt = new Date(ts * 1000);
                                    const pad = (n: number) =>
                                      n.toString().padStart(2, '0');
                                    return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
                                  })()}
                                </div>
                                <div className="vault-dh-col">
                                  {e.account?.id
                                    ? `${getAddress(e.account.id).slice(0, 6)}...${getAddress(e.account.id).slice(-4)}`
                                    : ''}
                                </div>
                                <div className="vault-dh-col">
                                  {formatDisplayValue(
                                    e.amountQuote, stableSelectedVault.quoteDecimals
                                  )}{' '}
                                  {stableSelectedVault.quoteTicker}
                                </div>
                                <div className="vault-dh-col">
                                  {formatDisplayValue(
                                    e.amountBase, stableSelectedVault.baseDecimals
                                  )}{' '}
                                  {stableSelectedVault.baseTicker}
                                </div>
                                <div className="vault-dh-col">
                                  <a
                                    href={`${explorer}/tx/${e.txHash}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <svg
                                      className="txn-link"
                                      xmlns="http://www.w3.org/2000/svg"
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="currentColor"
                                      onMouseEnter={(e) =>
                                      (e.currentTarget.style.color =
                                        '#73758b')
                                      }
                                      onMouseLeave={(e) =>
                                      (e.currentTarget.style.color =
                                        '#b7bad8')
                                      }
                                    >
                                      <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                      <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                                    </svg>
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeVaultStrategyTab === 'Withdraw History' && (
                    <div className="balances-tab">
                      <div className="vault-dh">
                        {withdrawHistory.length === 0 ? (
                          <p>{t('noWithdrawalsYet')}</p>
                        ) : (
                          <div className="vault-dh-table">
                            <div className="vault-dh-header">
                              <div className="vault-dh-col-header">{t('boardTime')}</div>
                              <div className="vault-dh-col-header">{t('boardAccount')}</div>
                              <div className="vault-dh-col-header">{t('quote')}</div>
                              <div className="vault-dh-col-header">{t('base')}</div>
                              <div className="vault-dh-col-header">{t('tx')}</div>
                            </div>
                            {withdrawHistory.map((e: any) => (
                              <div key={e.id} className="vault-dh-row">
                                <div className="vault-depositors-col">
                                  {(() => {
                                    const ts =
                                      e.timestamp == null
                                        ? null
                                        : Number(e.timestamp);
                                    if (!ts) return 'N/A';
                                    const dt = new Date(ts * 1000);
                                    const pad = (n: number) =>
                                      n.toString().padStart(2, '0');
                                    return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
                                  })()}
                                </div>
                                <div className="vault-dh-col">
                                  {e.account?.id
                                    ? `${getAddress(e.account.id).slice(0, 6)}...${getAddress(e.account.id).slice(-4)}`
                                    : ''}
                                </div>
                                <div className="vault-dh-col">
                                  {formatDisplayValue(
                                    e.amountQuote, stableSelectedVault.quoteDecimals
                                  )}{' '}
                                  {stableSelectedVault.quoteTicker}
                                </div>
                                <div className="vault-dh-col">
                                  {formatDisplayValue(
                                    e.amountBase, stableSelectedVault.baseDecimals
                                  )}{' '}
                                  {stableSelectedVault.baseTicker}
                                </div>
                                <div className="vault-dh-col">
                                  <a
                                    href={`${explorer}/tx/${e.txHash}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <svg
                                      className="txn-link"
                                      xmlns="http://www.w3.org/2000/svg"
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="currentColor"
                                      onMouseEnter={(e) =>
                                      (e.currentTarget.style.color =
                                        '#73758b')
                                      }
                                      onMouseLeave={(e) =>
                                      (e.currentTarget.style.color =
                                        '#b7bad8')
                                      }
                                    >
                                      <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                      <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                                    </svg>
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LPVaults;
