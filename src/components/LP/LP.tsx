import { useLanguage } from '../../contexts/LanguageContext';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Search, Star } from 'lucide-react';
import { XAxis, YAxis, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { encodeFunctionData } from "viem";
import { maxUint256 as MaxUint256 } from "viem";
import { readContracts } from '@wagmi/core';
import { useSharedContext } from '../../contexts/SharedContext';
import { fetchLatestPrice } from '../../utils/getPrice.ts';
import { CrystalRouterAbi } from '../../abis/CrystalRouterAbi';
import { TokenAbi } from '../../abis/TokenAbi.ts';
import customRound from '../../utils/customRound.tsx';
import { settings } from "../../settings";
import { config } from '../../wagmi';
import SortArrow from '../OrderCenter/SortArrow/SortArrow';
import './LP.css';

import verified from '../../assets/verified.png';

interface Token {
  symbol: string;
  icon: string;
  name: string;
  address: string;
}

interface LPProps {
  setpopup: (value: number) => void;
  onSelectToken: (token: { symbol: string; icon: string }) => void;
  setOnSelectTokenCallback?: (callback: ((token: { symbol: string; icon: string }) => void) | null) => void;
  tokendict: { [address: string]: any };
  tradesByMarket: Record<string, any[]>;
  markets: Record<string, any>;
  tokenBalances: Record<string, any>;
  connected: boolean;
  account: any;
  sendUserOperationAsync: any;
  setChain: () => void;
  address: string;
  refetch?: () => void;
  showAddLiquidity: any;
  setShowAddLiquidity: any;
}

const feePctLabel = (takerFee: any): string => {
  const tf = Number(takerFee);
  if (!Number.isFinite(tf) || tf <= 0 || tf > 100000) return '—';
  return `${((100000 - tf) / 1000).toFixed(2)}%`;
};

const BACKEND_BASE_URL = settings.backend;
const LST_TICKERS = ['sMON', 'shMON', 'aprMON'];
const STABLE_TICKERS = ['USDC', 'AUSD'];
const LP_CHART_MAX_POINTS = 48;
const LP_CHART_WINDOW_SECONDS = 24 * 3600;

const sampleSeriesEvenlyByTime = <T extends { ts: number }>(
  points: T[],
  maxPoints: number = LP_CHART_MAX_POINTS,
  windowSeconds: number | null = LP_CHART_WINDOW_SECONDS,
): T[] => {
  const limit = Math.max(1, Number(maxPoints || LP_CHART_MAX_POINTS));
  const sorted = (Array.isArray(points) ? points : [])
    .filter((p) => Number.isFinite(Number(p?.ts)))
    .map((p) => ({ ...p, ts: Number(p.ts) } as T))
    .sort((a, b) => a.ts - b.ts);
  if (sorted.length <= limit) return sorted;

  const endTs = Number(sorted[sorted.length - 1]?.ts || 0);
  const firstTs = Number(sorted[0]?.ts || 0);
  const startTs = windowSeconds && windowSeconds > 0
    ? Math.max(firstTs, endTs - Number(windowSeconds))
    : firstTs;
  const windowed = sorted.filter((p) => p.ts >= startTs && p.ts <= endTs);
  if (windowed.length <= limit) return windowed;
  if (windowed.length === 0) return sorted.slice(-limit);

  const span = Math.max(0, endTs - startTs);
  if (span <= 0) return windowed.slice(-limit);

  const chosen: number[] = [];
  let nextMinIdx = 0;
  for (let i = 0; i < limit; i++) {
    const target = startTs + (span * i) / Math.max(1, limit - 1);
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let j = nextMinIdx; j < windowed.length; j++) {
      const d = Math.abs(windowed[j].ts - target);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
      if (windowed[j].ts > target && d > bestDist) break;
    }
    if (bestIdx < nextMinIdx) bestIdx = nextMinIdx;
    if (bestIdx < 0 || bestIdx >= windowed.length) break;
    chosen.push(bestIdx);
    nextMinIdx = bestIdx + 1;
    if (nextMinIdx >= windowed.length) break;
  }

  if (chosen.length === 0) return windowed.slice(-limit);
  if (chosen[chosen.length - 1] !== windowed.length - 1 && chosen.length < limit) {
    chosen.push(windowed.length - 1);
  }
  const uniq = Array.from(new Set(chosen)).sort((a, b) => a - b);
  return uniq.map((idx) => windowed[idx]).slice(0, limit);
};

const LP: React.FC<LPProps> = ({
  setpopup,
  onSelectToken,
  setOnSelectTokenCallback,
  tokendict,
  tradesByMarket,
  markets,
  tokenBalances,
  connected,
  account,
  sendUserOperationAsync,
  setChain,
  address,
  refetch,
  showAddLiquidity,
  setShowAddLiquidity
}) => {
  const { t } = useLanguage();

  const [depositVaultStep, setDepositVaultStep] = useState<'idle' | 'validating' | 'approve-quote' | 'approve-base' | 'depositing' | 'success'>('idle');
  const [withdrawVaultStep, setWithdrawVaultStep] = useState<'idle' | 'validating' | 'withdrawing' | 'success'>('idle');
  const [isVaultDepositSigning, setIsVaultDepositSigning] = useState(false);
  const [isVaultWithdrawSigning, setIsVaultWithdrawSigning] = useState(false);
  const [depositVaultError, setDepositVaultError] = useState('');
  const [withdrawVaultError, setWithdrawVaultError] = useState('');
  const { activechain } = useSharedContext();
  const [withdrawPercentage, setWithdrawPercentage] = useState('');
  const [withdrawPreview, setWithdrawPreview] = useState<any>(null);

  const router = settings.chainConfig[activechain]?.router;
  const [activeTab, setActiveTab] = useState<'all' | 'deposited'>('all');
  const [hoveredVolume, setHoveredVolume] = useState<number | null>(null);
  const [hoveredTvl, setHoveredTvl] = useState<number | null>(null);
  const [selectedVault, setSelectedVault] = useState<string>('');

  // deep link: /earn/liquidity?pool=0x... preselects that pool, so the
  // portfolio's per-position links land on the right market
  useEffect(() => {
    try {
      const pool = new URLSearchParams(window.location.search).get('pool');
      if (pool && /^0x[a-fA-F0-9]{40}$/.test(pool)) {
        setSelectedVault(pool.toLowerCase());
      }
    } catch {
      // a malformed query string just lands on the plain list
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [poolSortBy, setPoolSortBy] = useState<'volume' | 'tvl' | 'apy'>('volume');
  const [poolSortDir, setPoolSortDir] = useState<'asc' | 'desc'>('desc');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedTokens, setSelectedTokens] = useState<Token[]>([]);
  const [activeFilter, setActiveFilter] = useState<'All' | 'LSTs' | 'Stables' | 'Unverified' | 'Verified'>('All');
  const [addLiquidityMarketSearch, setAddLiquidityMarketSearch] = useState('');

  const [activeVaultDetailTab, setActiveVaultDetailTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [vaultInputStrings, setVaultInputStrings] = useState<{ base: string, quote: string }>({
    base: '',
    quote: ''
  });
  const [vaultDepositAmounts, setVaultDepositAmounts] = useState<any>({
    shares: 0n,
    quote: 0n,
    base: 0n
  });
  const [vaultFirstTokenExceedsBalance, setVaultFirstTokenExceedsBalance] = useState(false);
  const [vaultSecondTokenExceedsBalance, setVaultSecondTokenExceedsBalance] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawExceedsBalance, setWithdrawExceedsBalance] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const selectedPoolDataRef = useRef<any>(undefined);
  const poolListFilterStateRef = useRef<{
    selectedTokens: Token[];
    searchQuery: string;
    activeFilter: 'All' | 'LSTs' | 'Stables' | 'Unverified' | 'Verified';
    activeTab: 'all' | 'deposited';
  } | null>(null);

  const { favorites, toggleFavorite } = useSharedContext();

  const availableTokens: Token[] = React.useMemo(() => {
    if (!tokendict || Object.keys(tokendict).length === 0) {
      return [];
    }
    return Object.entries(tokendict).map(([addr, token]: [string, any]) => ({
      symbol: token.ticker,
      icon: token.image,
      name: token.name,
      address: String(token.address || addr || '').toLowerCase(),
    }));
  }, [tokendict]);
  const availableTokensRef = useRef<Token[]>(availableTokens);
  const onSelectTokenRef = useRef(onSelectToken);
  availableTokensRef.current = availableTokens;
  onSelectTokenRef.current = onSelectToken;

  const tokenImageByLower = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [k, v] of Object.entries(tokendict || {})) {
      const img = (v as any)?.image;
      if (img) {
        m[k.toLowerCase()] = img;
        const a = (v as any)?.address;
        if (a) m[String(a).toLowerCase()] = img;
      }
    }
    return m;
  }, [tokendict]);
  const imgFor = (addr: any) => tokenImageByLower[String(addr || '').toLowerCase()];
  const isAddressLike = (value: any) => /^0x[a-f0-9]{40}$/i.test(String(value || ''));
  const tokenForAddress = (addr: any) => {
    const target = String(addr || '').toLowerCase();
    if (!target) return undefined;
    return tokendict[target] || Object.values(tokendict || {}).find((token: any) =>
      String(token?.address || '').toLowerCase() === target
    );
  };
  const balanceForAddress = (addr: any, symbol?: any): bigint => {
    const raw = String(addr || '');
    const lower = raw.toLowerCase();
    const nativeAddress = String(settings.chainConfig[activechain]?.eth || '').toLowerCase();
    const wrappedAddress = String(settings.chainConfig[activechain]?.weth || '').toLowerCase();
    const symbolToken = Object.values(tokendict || {}).find((token: any) =>
      String(token?.ticker || token?.symbol || '') === String(symbol || '')
    ) as any;
    const candidates = [
      symbolToken?.address,
      raw,
      lower,
    ].filter(Boolean);
    const isNativeOrWrapped = lower === nativeAddress || lower === wrappedAddress;
    if (lower === nativeAddress && wrappedAddress) candidates.push(wrappedAddress);
    if (lower === wrappedAddress && nativeAddress) candidates.push(nativeAddress);
    if (symbolToken?.address?.toLowerCase?.() === nativeAddress && wrappedAddress) candidates.push(wrappedAddress);
    if (symbolToken?.address?.toLowerCase?.() === wrappedAddress && nativeAddress) candidates.push(nativeAddress);

    let bestNativeWrappedBalance = 0n;
    for (const candidate of candidates) {
      const direct = tokenBalances?.[candidate];
      if (direct === undefined) continue;
      const balance = BigInt(direct);
      if (!isNativeOrWrapped) return balance;
      if (balance > bestNativeWrappedBalance) bestNativeWrappedBalance = balance;
    }

    const match = Object.entries(tokenBalances || {}).find(([key]) =>
      candidates.some((candidate) => key.toLowerCase() === String(candidate).toLowerCase())
    );
    if (!isNativeOrWrapped) return BigInt((match?.[1] as any) || 0);

    const matchedBalances = Object.entries(tokenBalances || {})
      .filter(([key]) => candidates.some((candidate) => key.toLowerCase() === String(candidate).toLowerCase()))
      .map(([, value]) => BigInt((value as any) || 0));
    return matchedBalances.reduce(
      (max, balance) => balance > max ? balance : max,
      bestNativeWrappedBalance,
    );
  };
  const symbolForPoolToken = (symbolLike: any, addressLike: any, fallback = '') => {
    const raw = String(symbolLike || '').trim();
    const token = tokenForAddress(addressLike) || (isAddressLike(raw) ? tokenForAddress(raw) : undefined);
    const symbol = String(token?.ticker || token?.symbol || '').trim();
    if (symbol) return symbol === 'WMON' ? 'MON' : symbol;
    if (raw && !isAddressLike(raw)) return raw === 'WMON' ? 'MON' : raw;
    return fallback;
  };
  const numberFromStats = (stats: any, keys: string[]) => {
    for (const key of keys) {
      const value = stats?.[key];
      if (value === undefined || value === null || value === '') continue;
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
    return 0;
  };
  const poolTokenAddress = (pool: any, side: 'base' | 'quote') => {
    const token = pool?.[side];
    const asset = pool?.[`${side}Asset`];
    return (
      (typeof token === 'string' ? token : token?.address) ||
      (isAddressLike(asset) ? asset : undefined) ||
      pool?.[`${side}Address`] ||
      ''
    );
  };
  const displayPoolTokenAddress = (addr: any, symbol: any) => {
    const raw = String(addr || '');
    const wrappedAddress = String(settings.chainConfig[activechain]?.weth || '').toLowerCase();
    const nativeAddress = settings.chainConfig[activechain]?.eth || raw;
    const nativeTicker = settings.chainConfig[activechain]?.ethticker;
    const wrappedTicker = settings.chainConfig[activechain]?.wethticker;
    const normalizedSymbol = String(symbol || '');
    if (
      raw.toLowerCase() === wrappedAddress &&
      (normalizedSymbol === nativeTicker || normalizedSymbol === wrappedTicker)
    ) {
      return nativeAddress;
    }
    return raw;
  };

  const [selectedVaultData, setSelectedVaultData] = useState<any>(undefined);
  const [poolsList, setPoolsList] = useState<any[]>([]);
  // ref mirror so the detail refresher can read the list without the 10s poll's
  // fresh array identity tearing down and rebuilding its interval
  const poolsListRef = useRef<any[]>([]);
  useEffect(() => { poolsListRef.current = Array.isArray(poolsList) ? poolsList : []; }, [poolsList]);

  // lp token balances per pool address back the My Positions tab; the wallet
  // token map only tracks tradeable tokens, never lp tokens
  const [lpBalances, setLpBalances] = useState<Record<string, bigint>>({});
  const poolAddressKey = (Array.isArray(poolsList) ? poolsList : [])
    .map((p: any) => String(p?.address || p?.poolAddress || '').toLowerCase())
    .filter((a: string) => /^0x[0-9a-f]{40}$/.test(a))
    .sort()
    .join(',');
  useEffect(() => {
    if (!account.address || !poolAddressKey) {
      setLpBalances({});
      return;
    }
    const addrs = poolAddressKey.split(',');
    let stale = false;
    (async () => {
      // the indexed positions come first: an rpc the user cannot reach used to
      // leave every pool reading 0n, which showed a real position as $0
      const indexed: Record<string, bigint> = {};
      try {
        const res = await fetch(
          `${BACKEND_BASE_URL}/pools/positions/${String(account.address).toLowerCase()}`,
        );
        if (res.ok) {
          const body = await res.json();
          for (const p of Array.isArray(body?.positions) ? body.positions : []) {
            const market = String(p?.market || '').toLowerCase();
            if (!market) continue;
            try {
              indexed[market] = BigInt(String(p?.shares ?? 0));
            } catch { }
          }
        }
      } catch (e) {
        console.error('failed to fetch lp positions', e);
      }
      if (stale) return;
      if (Object.keys(indexed).length > 0) {
        setLpBalances((prev) => ({ ...prev, ...indexed }));
      }

      try {
        const reads = (await readContracts(config, {
          contracts: addrs.map((a: string) => ({
            abi: TokenAbi as any,
            address: a as `0x${string}`,
            functionName: 'balanceOf',
            args: [account.address as `0x${string}`],
          })),
        })) as any[];
        if (stale) return;
        const next: Record<string, bigint> = {};
        addrs.forEach((a: string, i: number) => {
          next[a] =
            reads[i]?.status === 'success'
              ? (reads[i].result as bigint)
              : (indexed[a] ?? 0n);
        });
        setLpBalances(next);
      } catch (e) {
        console.error('failed to read LP balances on chain', e);
      }
    })();
    return () => { stale = true; };
  }, [account.address, poolAddressKey, activeTab]);
  const [poolsInitialized, setPoolsInitialized] = useState(false);
  const [poolStatsMap, setPoolStatsMap] = useState<Record<string, any>>({});
  const performanceSeries = useMemo(() => {
    if (!selectedVaultData) {
      return [];
    }

    try {
      const tvlHistory = selectedVaultData.tvlHistory as { timestamp: number; tvl: number }[] | undefined;
      if (Array.isArray(tvlHistory) && tvlHistory.length > 0) {
        const byTimestamp = new Map<number, number>();
        for (const point of tvlHistory) {
          const ts = Number(point?.timestamp || 0);
          const tvl = Number(point?.tvl || 0);
          if (!Number.isFinite(ts) || !Number.isFinite(tvl)) continue;
          byTimestamp.set(ts, tvl);
        }
        const sorted = Array.from(byTimestamp.entries())
          .map(([timestamp, tvl]) => ({ timestamp, tvl }))
          .map((p) => ({ timestamp: Number(p.timestamp || 0), tvl: Number(p.tvl || 0) }))
          .filter((p) => Number.isFinite(p.timestamp) && Number.isFinite(p.tvl))
          .sort((a, b) => a.timestamp - b.timestamp);

        return sampleSeriesEvenlyByTime(sorted.map(point => ({
          ts: point.timestamp,
          name: new Date(point.timestamp * 1000).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          value: point.tvl,
        })));
      }

      const history = selectedVaultData.apyHistory as { timestamp: number; apy: number }[] | undefined;

      if (!Array.isArray(history) || history.length === 0) {
        return [];
      }

      const byTimestamp = new Map<number, number>();
      for (const point of history) {
        const ts = Number(point?.timestamp || 0);
        const apy = Number(point?.apy || 0);
        if (!Number.isFinite(ts) || !Number.isFinite(apy)) continue;
        byTimestamp.set(ts, apy);
      }

      return sampleSeriesEvenlyByTime(Array.from(byTimestamp.entries())
        .map(([timestamp, apy]) => ({
          ts: timestamp,
          name: new Date(timestamp * 1000).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          value: apy * 100,
        }))
        .sort((a, b) => a.ts - b.ts));
    } catch {
      return [];
    }
  }, [selectedVaultData]);
  const performanceYDomain = useMemo(() => {
    const vals = Array.isArray(performanceSeries)
      ? performanceSeries.map((p: any) => Number(p?.value)).filter((v: number) => Number.isFinite(v))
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

    if (yMin === yMax) {
      const pad = Math.max(1, Math.abs(yMax) * 0.001);
      yMin -= pad;
      yMax += pad;
    } else {
      const pad = (yMax - yMin) * 0.06;
      yMin -= pad;
      yMax += pad;
    }

    return [yMin, yMax] as [number, number];
  }, [performanceSeries]);
  const performanceXTicks = useMemo(() => {
    const values = Array.isArray(performanceSeries)
      ? performanceSeries.map((p: any) => Number(p?.ts)).filter((v: number) => Number.isFinite(v))
      : [];
    const maxTicks = 5;
    if (values.length === 0) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) return [min];
    const step = (max - min) / (maxTicks - 1);
    return Array.from({ length: maxTicks }, (_, i) =>
      i === maxTicks - 1 ? max : min + step * i
    );
  }, [performanceSeries]);

  const hasInitializedFavorites = useRef(false);

  const [loadingVaultDetails, setLoadingVaultDetails] = useState(false);
  useEffect(() => {
    selectedPoolDataRef.current = selectedVaultData;
  }, [selectedVaultData]);

  const formatPerformanceTick = (ts: number) => {
    const d = new Date(Number(ts || 0) * 1000);
    if (!Number.isFinite(Number(ts || 0))) return '';
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${month}/${day} ${hours}:${minutes}`;
  };

  const poolTokenFilterParam = useMemo(() => {
    const nativeAddr = String(settings.chainConfig[activechain]?.eth || '').toLowerCase();
    const wrappedAddr = String(settings.chainConfig[activechain]?.weth || '').toLowerCase();
    const canonicalizePoolTokenAddr = (addr: string) => {
      const a = String(addr || '').toLowerCase();
      if (!a) return '';
      if (nativeAddr && wrappedAddr && (a === nativeAddr || a === wrappedAddr)) {
        return wrappedAddr;
      }
      return a;
    };
    const symbolToAddress = new Map(
      availableTokens.map((t) => [
        String(t.symbol || '').toLowerCase(),
        canonicalizePoolTokenAddr(String(t.address || '').toLowerCase()),
      ])
    );
    const uniq: string[] = [];
    for (const t of selectedTokens) {
      const direct = canonicalizePoolTokenAddr(String(t?.address || '').toLowerCase());
      const resolved =
        direct ||
        symbolToAddress.get(String(t?.symbol || '').toLowerCase()) ||
        '';
      if (!/^0x[a-f0-9]{40}$/.test(resolved)) continue;
      if (uniq.includes(resolved)) continue;
      uniq.push(resolved);
      if (uniq.length >= 2) break;
    }
    return uniq.join(',');
  }, [selectedTokens, availableTokens, activechain]);

  const togglePoolSort = (key: 'volume' | 'tvl' | 'apy') => {
    setPoolSortBy((prev) => {
      if (prev === key) {
        setPoolSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'));
        return prev;
      }
      setPoolSortDir('desc');
      return key;
    });
  };

  const poolSortArrowDirection = (key: 'volume' | 'tvl' | 'apy') => {
    if (poolSortBy !== key) return undefined;
    return poolSortDir === 'asc' ? 'desc' : 'asc';
  };

  const refreshSelectedPoolDetail = useMemo(() => {
    return async (opts?: { silent?: boolean }) => {
      if (!selectedVault) return;
      const silent = !!opts?.silent;
      if (!silent) setLoadingVaultDetails(true);
      try {
        const selectedKey = String(selectedVault).toLowerCase();
        const localMarketInfo = markets?.[selectedVault];
        const poolSeedRaw =
          poolsListRef.current.find((p: any) => {
            const addr = String(p?.address || p?.poolAddress || '').toLowerCase();
            const marketAddr = String(p?.market || '').toLowerCase();
            const mk =
              `${String(p?.baseTicker === 'WMON' ? 'MON' : p?.baseTicker || '')}${String(p?.quoteTicker === 'WMON' ? 'MON' : p?.quoteTicker || '')}`.toLowerCase();
            return addr === selectedKey || marketAddr === selectedKey || mk === selectedKey;
          }) || null;
        const poolSeedBaseAddress = poolTokenAddress(poolSeedRaw, 'base');
        const poolSeedQuoteAddress = poolTokenAddress(poolSeedRaw, 'quote');
        const poolSeedBaseTicker = symbolForPoolToken(poolSeedRaw?.baseTicker || poolSeedRaw?.baseAsset || poolSeedRaw?.base?.symbol, poolSeedBaseAddress, 'BASE');
        const poolSeedQuoteTicker = symbolForPoolToken(poolSeedRaw?.quoteTicker || poolSeedRaw?.quoteAsset || poolSeedRaw?.quote?.symbol, poolSeedQuoteAddress, 'QUOTE');
        const poolSeed = poolSeedRaw ? {
          ...poolSeedRaw,
          baseAddress: poolSeedBaseAddress || poolSeedRaw?.baseAddress,
          quoteAddress: poolSeedQuoteAddress || poolSeedRaw?.quoteAddress,
          baseAsset: poolSeedBaseTicker,
          quoteAsset: poolSeedQuoteTicker,
          baseTicker: poolSeedBaseTicker,
          quoteTicker: poolSeedQuoteTicker,
          marketKey: `${poolSeedBaseTicker}${poolSeedQuoteTicker}`,
        } : null;

        const poolAddressRaw = String(
          poolSeed?.address ||
          poolSeed?.poolAddress ||
          poolSeed?.market ||
          localMarketInfo?.address ||
          ''
        );
        const poolAddressLower = poolAddressRaw.toLowerCase();

        if (!poolAddressRaw) {
          if (!silent) setSelectedVaultData(undefined);
          return;
        }

        let poolStats: any = null;
        try {
          const res = await fetch(`${BACKEND_BASE_URL}/pools/${poolAddressLower}`);
          if (res.ok) {
            poolStats = await res.json();
          } else {
            console.error('failed to fetch pool stats for', poolAddressLower);
          }
        } catch (e) {
          console.error('failed to fetch pool stats for', poolAddressLower, e);
        }

        let apiPosition: any = null;
        if (account.address) {
          try {
            const res = await fetch(
              `${BACKEND_BASE_URL}/pools/positions/${String(account.address).toLowerCase()}`,
            );
            if (res.ok) {
              const body = await res.json();
              const rows = Array.isArray(body?.positions) ? body.positions : [];
              const wanted = new Set(
                [poolAddressLower, String(poolStats?.market || '').toLowerCase()].filter(Boolean),
              );
              apiPosition = rows.find((p: any) => wanted.has(String(p?.market || '').toLowerCase())) || null;
            }
          } catch (e) {
            console.error('failed to fetch lp position for', poolAddressLower, e);
          }
        }

        const contracts: any[] = [
          {
            abi: TokenAbi as any,
            address: poolAddressRaw as `0x${string}`,
            functionName: 'totalSupply',
            args: [],
          },
        ];

        const marketAddress = String(poolStats?.market || poolSeed?.market || poolAddressRaw);
        const hasRouter = /^0x[a-fA-F0-9]{40}$/.test(String(router || ''));
        if (hasRouter) {
          contracts.push({
            abi: CrystalRouterAbi as any,
            address: router as `0x${string}`,
            functionName: 'getReserves',
            args: [marketAddress as `0x${string}`],
          });
        }

        const hasAccount = Boolean(account.address);
        if (hasAccount) {
          contracts.push({
            abi: TokenAbi as any,
            address: poolAddressRaw as `0x${string}`,
            functionName: 'balanceOf',
            args: [account.address as `0x${string}`],
          });
        }

        let totalShares = 0n;
        let userShares = 0n;
        let chainTotalSharesOk = false;
        let chainUserSharesOk = false;
        let chainReserveQuote: bigint | null = null;
        let chainReserveBase: bigint | null = null;
        try {
          const readResults = (await readContracts(config, { contracts })) as any[];
          if (readResults[0]?.status === 'success') {
            totalShares = readResults[0].result as bigint;
            chainTotalSharesOk = true;
          }
          let nextIndex = 1;
          if (hasRouter) {
            const reservesResult = readResults[nextIndex];
            nextIndex += 1;
            if (reservesResult?.status === 'success' && Array.isArray(reservesResult.result)) {
              chainReserveQuote = BigInt(reservesResult.result[0]);
              chainReserveBase = BigInt(reservesResult.result[1]);
            }
          }
          if (hasAccount && readResults[nextIndex]?.status === 'success') {
            userShares = readResults[nextIndex].result as bigint;
            chainUserSharesOk = true;
          }
        } catch (e) {
          console.error('failed to read LP balances', e);
        }

        // an unreachable rpc must not read as an empty position: fall back to the
        // indexed values the api already serves before showing anyone $0
        const toBig = (v: any): bigint | null => {
          try {
            return v == null || v === '' ? null : BigInt(String(v));
          } catch {
            return null;
          }
        };
        if (!chainUserSharesOk) {
          const apiShares = toBig(apiPosition?.shares);
          if (apiShares != null) userShares = apiShares;
        }
        // the indexed total supply is reconciled against the chain every sweep,
        // but it can only ever be trusted when it is at least the holder's own
        // balance: an understated total inflates the withdraw preview and makes
        // every min-out unreachable
        if (!chainTotalSharesOk) {
          const apiTotal = toBig(poolStats?.totalShares);
          if (apiTotal != null && apiTotal > 0n && apiTotal >= userShares) {
            totalShares = apiTotal;
          }
        }

        // Backend reserves can lag or be unsynced (reserveQuote "0" with live
        // on-chain liquidity), so prefer the router's getReserves when available.
        const reserveQuote = chainReserveQuote ?? (poolStats?.reserveQuote != null ? BigInt(poolStats.reserveQuote) : 0n);
        const reserveBase = chainReserveBase ?? (poolStats?.reserveBase != null ? BigInt(poolStats.reserveBase) : 0n);

        const tvlUsd = numberFromStats(poolStats || poolSeed, ['tvlUsd', 'tvl24hUsd', 'tvl', 'liquidityUsd']);
        let userBalanceUsd = 0;
        if (tvlUsd > 0 && totalShares > 0n && userShares > 0n) {
          const frac = Number(userShares) / Number(totalShares);
          userBalanceUsd = tvlUsd * frac;
        }

        const statsBaseAddress = poolTokenAddress(poolStats, 'base');
        const statsQuoteAddress = poolTokenAddress(poolStats, 'quote');
        const baseAddress = String(localMarketInfo?.baseAddress || poolSeed?.baseAddress || statsBaseAddress || '');
        const quoteAddress = String(localMarketInfo?.quoteAddress || poolSeed?.quoteAddress || statsQuoteAddress || '');
        const baseAsset = symbolForPoolToken(
          localMarketInfo?.baseAsset || poolSeed?.baseAsset || poolStats?.baseTicker || poolStats?.baseAsset || poolStats?.base?.symbol,
          baseAddress,
          'BASE'
        );
        const quoteAsset = symbolForPoolToken(
          localMarketInfo?.quoteAsset || poolSeed?.quoteAsset || poolStats?.quoteTicker || poolStats?.quoteAsset || poolStats?.quote?.symbol,
          quoteAddress,
          'QUOTE'
        );
        const displayBaseAddress = displayPoolTokenAddress(baseAddress, baseAsset);
        const displayQuoteAddress = displayPoolTokenAddress(quoteAddress, quoteAsset);
        const apy24hPercent = poolStats?.apy24hPercent != null
          ? Number(poolStats.apy24hPercent)
          : poolStats?.apy24h != null
            ? Number(poolStats.apy24h) * 100
            : Number(poolSeed?.apy24hPercent ?? 0);
        const dailyYieldPercent = poolStats?.dailyYieldPercent != null
          ? Number(poolStats.dailyYieldPercent)
          : poolStats?.dailyYield24h != null
            ? Number(poolStats.dailyYield24h) * 100
            : Number(poolSeed?.dailyYieldPercent ?? 0);

        const vaultDict = {
          ...(localMarketInfo || {}),
          ...(poolSeed || {}),
          ...(poolStats || {}),
          address: poolAddressRaw,
          market: String(poolStats?.market || poolSeed?.market || poolAddressLower).toLowerCase(),
          poolAddress: poolAddressRaw,
          baseAddress: displayBaseAddress,
          quoteAddress: displayQuoteAddress,
          baseAsset,
          quoteAsset,
          quoteBalance: reserveQuote,
          baseBalance: reserveBase,
          userShares,
          totalShares,
          tvlUsd,
          apy24hPercent,
          dailyYieldPercent,
          userBalanceUsd,
        };

        setSelectedVaultData(vaultDict);
      } catch (e) {
        console.error(e);
        if (!silent) setSelectedVaultData(undefined);
      } finally {
        if (!silent) setLoadingVaultDetails(false);
      }
    };
  }, [selectedVault, markets, account.address]);

  useEffect(() => {
    if (!selectedVault) return;
    let cancelled = false;

    const run = async (silent = false) => {
      if (cancelled) return;
      await refreshSelectedPoolDetail({ silent });
    };

    const cur = selectedPoolDataRef.current;
    const selectedKey = String(selectedVault).toLowerCase();
    const hasCurrentData = !!cur && (
      String(cur?.marketKey || '').toLowerCase() === selectedKey ||
      String(cur?.address || '').toLowerCase() === selectedKey ||
      String(cur?.market || '').toLowerCase() === selectedKey
    );

    void run(hasCurrentData);
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void run(true);
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [selectedVault, refreshSelectedPoolDetail]);

  const showVaultDetail = (vault: any) => {
    const baseAsset = symbolForPoolToken(vault.baseAsset || vault.baseTicker, vault.baseAddress, 'BASE');
    const quoteAsset = symbolForPoolToken(vault.quoteAsset || vault.quoteTicker, vault.quoteAddress, 'QUOTE');
    const poolKey = String(
      vault.address ||
      vault.poolAddress ||
      vault.market ||
      vault.marketKey ||
      `${baseAsset}${quoteAsset}`,
    ).toLowerCase();

    setSelectedVault(poolKey);
    setSelectedVaultData({
      ...vault,
      address: vault.address || vault.poolAddress || vault.market,
      poolAddress: vault.poolAddress || vault.address || vault.market,
      market: String(vault.market || vault.address || vault.poolAddress || '').toLowerCase(),
      baseAddress: displayPoolTokenAddress(vault.baseAddress, baseAsset),
      quoteAddress: displayPoolTokenAddress(vault.quoteAddress, quoteAsset),
      baseAsset,
      quoteAsset,
    });
    setActiveVaultDetailTab('deposit');
    setVaultInputStrings({ base: '', quote: '' });
    setWithdrawAmount('');
    setWithdrawPercentage('');
    setWithdrawPreview(null);
    setVaultFirstTokenExceedsBalance(false);
    setVaultSecondTokenExceedsBalance(false);
    setWithdrawExceedsBalance(false);
  };

  const getTokenBalance = (symbol: string): bigint => {
    const entry = Object.values(tokendict).find((t: any) => t.ticker === symbol);
    return entry ? balanceForAddress((entry as any).address, symbol) : 0n;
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
  const formatUsd = (value: number): string => {
    if (!Number.isFinite(value) || value <= 0) return '$0.00';
    if (value < 0.01) return '<$0.01';
    if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
    if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
    if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
    return `$${value.toFixed(2)}`;
  };

  const calculateUSD = (
    amountRaw: string,
    symbol: string
  ): string => {
    if (!amountRaw || parseFloat(amountRaw) === 0) return '$0.00';
    const entry = Object.values(tokendict).find((t: any) => t.ticker === symbol);
    if (!entry) return '$0.00';
    const decimals = Number(entry.decimals);
    const amount = parseFloat(amountRaw) * Math.pow(10, decimals);

    const directKey = `${symbol}USDC`;
    let market = markets[directKey];
    let trades = tradesByMarket[directKey];
    if (!market || !trades) {
      const viaMON = `${symbol}MON`;
      market = markets[viaMON];
      trades = tradesByMarket[viaMON];
    }
    if (!market || !trades) return '$0.00';

    const price = fetchLatestPrice(trades, market);
    if (!price) return '$0.00';

    let usd = 0;
    if (market.quoteAsset === 'USDC') {
      usd = (amount / Math.pow(10, decimals)) * price;
    } else {
      const monKey = `MONUSDC`;
      const monMarket = markets[monKey];
      const monTrades = tradesByMarket[monKey];
      const monPrice = monTrades && fetchLatestPrice(monTrades, monMarket);
      if (!monPrice) return '$0.00';
      usd = (amount / Math.pow(10, decimals)) * price * monPrice;
    }

    if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`;
    if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
    if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
    return `$${usd.toFixed(2)}`;
  };

  let filteredVaults: any[] = [];

  if (poolsList.length > 0) {
    filteredVaults = poolsList
      .map((pool: any) => {
        const poolBaseAddress = poolTokenAddress(pool, 'base');
        const poolQuoteAddress = poolTokenAddress(pool, 'quote');
        const poolBaseTicker = symbolForPoolToken(pool.baseTicker || pool.baseAsset || pool.base?.symbol, poolBaseAddress, 'BASE');
        const poolQuoteTicker = symbolForPoolToken(pool.quoteTicker || pool.quoteAsset || pool.quote?.symbol, poolQuoteAddress, 'QUOTE');
        const marketKey =
          (poolBaseTicker === 'WMON'
            ? 'MON'
            : String(poolBaseAddress || '').toLowerCase() === String(settings.chainConfig[activechain]?.weth || '').toLowerCase()
            ? settings.chainConfig[activechain]?.eth
            : poolBaseTicker) +
          (poolQuoteTicker === 'WMON'
            ? 'MON'
            : String(poolQuoteAddress || '').toLowerCase() === String(settings.chainConfig[activechain]?.weth || '').toLowerCase()
            ? settings.chainConfig[activechain]?.eth
            : poolQuoteTicker);

        const marketInfo = markets[marketKey];
        const poolAddressRaw = String(pool.address || pool.poolAddress || pool.market || marketInfo?.address || '');
        const baseAddressRaw = String(marketInfo?.baseAddress || poolBaseAddress || pool.baseAddress || '');
        const quoteAddressRaw = String(marketInfo?.quoteAddress || poolQuoteAddress || pool.quoteAddress || '');
        const poolAddress = poolAddressRaw.toLowerCase();
        if (!poolAddress || !baseAddressRaw || !quoteAddressRaw) return null;

        return {
          ...(marketInfo || {}),
          ...pool,
          marketKey,
          poolId: pool.id ?? pool.address ?? pool.poolAddress ?? marketKey,
          address: poolAddress,
          poolAddress: poolAddressRaw || poolAddress,
          market: String(pool.market || poolAddress).toLowerCase(),
          baseAddress: displayPoolTokenAddress(baseAddressRaw, marketInfo?.baseAsset || poolBaseTicker),
          quoteAddress: displayPoolTokenAddress(quoteAddressRaw, marketInfo?.quoteAsset || poolQuoteTicker),
          baseAsset: marketInfo?.baseAsset || poolBaseTicker,
          quoteAsset: marketInfo?.quoteAsset || poolQuoteTicker,
          verified: marketInfo?.verified ?? false,
        };
      })
      .filter((m: any) => m !== null) as any[];
  } else {
    filteredVaults = [];
  }

  const nativeEthAddress = String(settings.chainConfig[activechain]?.eth || '').toLowerCase();
  const wrappedEthAddress = String(settings.chainConfig[activechain]?.weth || '').toLowerCase();
  if (filteredVaults.some((m: any) =>
    String(m.baseAddress || '').toLowerCase() === nativeEthAddress ||
    String(m.quoteAddress || '').toLowerCase() === nativeEthAddress
  )) {
    filteredVaults = filteredVaults.filter((m: any) =>
      String(m.baseAddress || '').toLowerCase() !== wrappedEthAddress &&
      String(m.quoteAddress || '').toLowerCase() !== wrappedEthAddress
    );
  }

  const marketSearch = addLiquidityMarketSearch.trim().toLowerCase();
  const addLiquidityMarketOptions = filteredVaults.filter((market: any) => {
    if (!marketSearch) return true;
    return [
      market.baseAsset,
      market.quoteAsset,
      `${market.baseAsset}/${market.quoteAsset}`,
      market.address,
      market.market,
    ].some((value) => String(value || '').toLowerCase().includes(marketSearch));
  });

  if (activeFilter === 'Unverified') {
    filteredVaults = filteredVaults.filter((m: any) => !m.verified);
  } else if (activeFilter === 'Verified') {
    filteredVaults = filteredVaults.filter((m: any) => !!m.verified);
  } else if (activeFilter === 'LSTs') {
    filteredVaults = filteredVaults.filter((m: any) =>
      (LST_TICKERS.includes(m.baseAsset) && m.quoteAsset === 'MON') ||
      (LST_TICKERS.includes(m.quoteAsset) && m.baseAsset === 'MON')
    );
  } else if (activeFilter === 'Stables') {
    filteredVaults = filteredVaults.filter((m: any) =>
      STABLE_TICKERS.includes(m.baseAsset) && STABLE_TICKERS.includes(m.quoteAsset)
    );
  }

  if (activeTab === 'deposited') {
    filteredVaults = filteredVaults.filter(
      (m: any) => (lpBalances[String(m.address || '').toLowerCase()] ?? 0n) > 0n,
    );
  }

  const handleAddLiquidityMarketSelect = (market: any) => {
    showVaultDetail(market);
    setAddLiquidityMarketSearch('');
    setShowAddLiquidity(false);
  };

  const handleAddLiquidityClose = () => {
    setAddLiquidityMarketSearch('');
    setSelectedVault('');
    setSelectedVaultData(undefined);
    setShowAddLiquidity(false);
  };

  const handleVaultDepositAmountChange = (type: 'quote' | 'base', value: string) => {
    if (/^\d*\.?\d{0,18}$/.test(value) && selectedVaultData) {
      const tokenAddress = type === 'quote' ? selectedVaultData?.quoteAddress : selectedVaultData?.baseAddress;
      const pairedTokenAddress = type === 'quote' ? selectedVaultData?.baseAddress : selectedVaultData?.quoteAddress;
      const tokenData = tokenForAddress(tokenAddress);
      const pairedTokenData = tokenForAddress(pairedTokenAddress);
      setVaultInputStrings(prev => ({
        ...prev,
        [type]: value,
      }));
      if (tokenData) {
        const tokenDecimals = Number(tokenData.decimals) || 18;
        const pairedTokenDecimals = Number(pairedTokenData?.decimals) || 18;
        const enteredAmount = parseFloat(value) || 0;
        const enteredAmountRaw = BigInt(Math.round(enteredAmount * 10 ** tokenDecimals));
        const quoteBalance = BigInt(selectedVaultData?.quoteBalance || 0);
        const baseBalance = BigInt(selectedVaultData?.baseBalance || 0);
        const totalShares = BigInt(selectedVaultData?.totalShares || 0);

        if (type === 'quote') {
          if (totalShares > 0n && quoteBalance > 0n && baseBalance > 0n) {
            const amountBase = enteredAmountRaw * baseBalance / quoteBalance
            const a = enteredAmountRaw * totalShares / quoteBalance;
            const b = amountBase * totalShares / baseBalance
            const shares = a > b ? b : a
            setVaultInputStrings({
              [type]: value,
              'base': amountBase == 0n ? '' : customRound(
                Number(amountBase) /
                10 ** pairedTokenDecimals,
                3,
              ).toString()
            })
            setVaultDepositAmounts({
              shares,
              [type]: enteredAmountRaw,
              'base': amountBase,
            });
            setVaultSecondTokenExceedsBalance(enteredAmountRaw > balanceForAddress(tokenAddress, selectedVaultData.quoteAsset));
            setVaultFirstTokenExceedsBalance(amountBase > balanceForAddress(pairedTokenAddress, selectedVaultData.baseAsset));
          }
          else {
            setVaultDepositAmounts((prev: any) => ({
              ...prev,
              [type]: enteredAmountRaw,
            }));
            setVaultSecondTokenExceedsBalance(enteredAmountRaw > balanceForAddress(tokenAddress, selectedVaultData.quoteAsset));
          }
        } else {
          if (totalShares > 0n && quoteBalance > 0n && baseBalance > 0n) {
            const amountQuote = enteredAmountRaw * quoteBalance / baseBalance
            const a = enteredAmountRaw * totalShares / baseBalance;
            const b = amountQuote * totalShares / quoteBalance
            const shares = a > b ? b : a
            setVaultInputStrings({
              [type]: value,
              'quote': amountQuote == 0n ? '' : customRound(
                Number(amountQuote) /
                10 ** pairedTokenDecimals,
                3,
              ).toString()
            })
            setVaultDepositAmounts({
              shares,
              [type]: enteredAmountRaw,
              'quote': amountQuote,
            });
            setVaultFirstTokenExceedsBalance(enteredAmountRaw > balanceForAddress(tokenAddress, selectedVaultData.baseAsset));
            setVaultSecondTokenExceedsBalance(amountQuote > balanceForAddress(pairedTokenAddress, selectedVaultData.quoteAsset));
          }
          else {
            setVaultDepositAmounts((prev: any) => ({
              ...prev,
              [type]: enteredAmountRaw,
            }));
            setVaultFirstTokenExceedsBalance(enteredAmountRaw > balanceForAddress(tokenAddress, selectedVaultData.baseAsset));
          }
        }
      }
    }
  };

  const handleVaultDepositMax = (type: 'quote' | 'base') => {
    if (!selectedVaultData) return;
    const quoteTokenData = tokenForAddress(selectedVaultData.quoteAddress);
    const baseTokenData = tokenForAddress(selectedVaultData.baseAddress);
    // quoteBalance/baseBalance only exist after the async detail refresh; fall
    // back to the backend list-row reserve strings before it lands.
    const quoteReserve = BigInt(selectedVaultData.quoteBalance ?? selectedVaultData.reserveQuote ?? 0);
    const baseReserve = BigInt(selectedVaultData.baseBalance ?? selectedVaultData.reserveBase ?? 0);
    const totalShares = BigInt(selectedVaultData.totalShares ?? 0);
    const quoteWallet = balanceForAddress(selectedVaultData.quoteAddress, selectedVaultData.quoteAsset);
    const baseWallet = balanceForAddress(selectedVaultData.baseAddress, selectedVaultData.baseAsset);

    if (quoteReserve <= 0n || baseReserve <= 0n) {
      // Empty pool: there is no ratio to match yet, so Max fills only the
      // clicked side (same as typing does) and leaves the other field free.
      const wallet = type === 'quote' ? quoteWallet : baseWallet;
      const decimals = Number((type === 'quote' ? quoteTokenData : baseTokenData)?.decimals) || 18;
      setVaultInputStrings((prev: any) => ({ ...prev, [type]: customRound(Number(wallet) / 10 ** decimals, 3).toString() }));
      setVaultDepositAmounts((prev: any) => ({ ...prev, [type]: wallet }));
      if (type === 'quote') setVaultSecondTokenExceedsBalance(false);
      else setVaultFirstTokenExceedsBalance(false);
      return;
    }

    // Deposits must match the pool ratio, so the max is capped by BOTH wallet
    // balances; all math floors in raw units so we can never exceed a balance.
    let amountQuote: bigint;
    let amountBase: bigint;
    if (type === 'quote') {
      const quoteLimitFromBase = (baseWallet * quoteReserve) / baseReserve;
      amountQuote = quoteWallet <= quoteLimitFromBase ? quoteWallet : quoteLimitFromBase;
      amountBase = (amountQuote * baseReserve) / quoteReserve;
    } else {
      const baseLimitFromQuote = (quoteWallet * baseReserve) / quoteReserve;
      amountBase = baseWallet <= baseLimitFromQuote ? baseWallet : baseLimitFromQuote;
      amountQuote = (amountBase * quoteReserve) / baseReserve;
    }

    if ((type === 'quote' ? amountQuote : amountBase) === 0n) {
      setVaultInputStrings({ quote: '0', base: '0' });
      setVaultDepositAmounts({ shares: 0n, quote: 0n, base: 0n });
      setVaultFirstTokenExceedsBalance(false);
      setVaultSecondTokenExceedsBalance(false);
      return;
    }

    const a = totalShares > 0n ? amountQuote * totalShares / quoteReserve : 0n;
    const b = totalShares > 0n ? amountBase * totalShares / baseReserve : 0n;
    const shares = a > b ? b : a;
    const quoteDecimals = Number(quoteTokenData?.decimals) || 18;
    const baseDecimals = Number(baseTokenData?.decimals) || 18;

    // Display-only rounding (same as the swap max button); the raw amounts
    // below keep full precision for the tx.
    setVaultInputStrings({
      quote: customRound(Number(amountQuote) / 10 ** quoteDecimals, 3).toString(),
      base: customRound(Number(amountBase) / 10 ** baseDecimals, 3).toString(),
    });
    setVaultDepositAmounts({ shares, quote: amountQuote, base: amountBase });
    setVaultFirstTokenExceedsBalance(false);
    setVaultSecondTokenExceedsBalance(false);
  };

  // Expected pool share after depositing: (userLP + minted) / (totalLP + minted),
  // with minted = min(depositQuote, depositBase scaled by reserves) like UniV2 mint.
  const expectedPoolSharePercent = (): string => {
    if (!selectedVaultData) return '0.00';
    const totalShares = BigInt(selectedVaultData.totalShares ?? 0);
    const userShares = BigInt(selectedVaultData.userShares ?? 0);
    const quoteReserve = BigInt(selectedVaultData.quoteBalance ?? selectedVaultData.reserveQuote ?? 0);
    const baseReserve = BigInt(selectedVaultData.baseBalance ?? selectedVaultData.reserveBase ?? 0);
    const depositQuote = BigInt(vaultDepositAmounts.quote || 0);
    const depositBase = BigInt(vaultDepositAmounts.base || 0);

    let minted = 0n;
    if (totalShares > 0n && quoteReserve > 0n && baseReserve > 0n) {
      const fromQuote = depositQuote * totalShares / quoteReserve;
      const fromBase = depositBase * totalShares / baseReserve;
      minted = fromQuote < fromBase ? fromQuote : fromBase;
    } else if (depositQuote > 0n || depositBase > 0n) {
      return '100.00';
    }

    const denominator = totalShares + minted;
    if (denominator === 0n) return '0.00';
    const pct = Number(((userShares + minted) * 1000000n) / denominator) / 10000;
    return Math.min(pct, 100).toFixed(2);
  };

  const isVaultDepositEnabled = () => {
    return vaultInputStrings.base !== '' && vaultInputStrings.quote !== '' &&
      parseFloat(vaultInputStrings.base) > 0 && parseFloat(vaultInputStrings.quote) > 0 &&
      !vaultFirstTokenExceedsBalance && !vaultSecondTokenExceedsBalance;
  };

  // Display-only: the preview is snapshotted while the position refreshes live,
  // so the subtraction can miss zero by dust in either direction; clamp
  // negatives and sub-billionth residuals to zero so the preview never renders
  // a negative / scientific-notation residual.
  // an unknown total supply means the share of the reserves is unknowable, not
  // the whole pool: dividing by a fallback of 1 printed reserves * shares
  const userSideBalance = (reserve: any, shares: any, total: any): bigint => {
    try {
      const t = BigInt(total || 0);
      if (t <= 0n) return 0n;
      return (BigInt(reserve || 0) * BigInt(shares || 0)) / t;
    } catch {
      return 0n;
    }
  };

  const remainingAfterWithdraw = (currentRaw: bigint, withdrawRaw: bigint): bigint => {
    const remaining = currentRaw - BigInt(withdrawRaw || 0n);
    if (remaining <= 0n) return 0n;
    return remaining * 1000000000n < currentRaw ? 0n : remaining;
  };

  const handleWithdrawPercentageChange = (percentage: string) => {
    let cappedPercentage = percentage;
    if (cappedPercentage !== '' && parseFloat(cappedPercentage) > 100) {
      cappedPercentage = '100';
    }
    setWithdrawPercentage(cappedPercentage);

    if (cappedPercentage === '' || !selectedVaultData) {
      if (cappedPercentage === '') {
        setWithdrawAmount('');
        setWithdrawExceedsBalance(false);
        setWithdrawPreview(null);
        return;
      }
    }

    const percentageValue = parseFloat(cappedPercentage);
    if (percentageValue > 100) {
      setWithdrawExceedsBalance(true);
      setWithdrawPreview(null);
      return;
    }

    const userLPBalance = BigInt(selectedVaultData.userShares || 0);
    const percentageBigInt = BigInt(Math.round(percentageValue * 100));
    const sharesToWithdraw = (userLPBalance * percentageBigInt) / 10000n;

    const totalShares = BigInt(selectedVaultData.totalShares || 0);
    const quoteBalance = BigInt(selectedVaultData.quoteBalance || 0);
    const baseBalance = BigInt(selectedVaultData.baseBalance || 0);

    if (totalShares > 0n) {
      const amountQuote = (quoteBalance * sharesToWithdraw) / totalShares;
      const amountBase = (baseBalance * sharesToWithdraw) / totalShares;

      setWithdrawAmount(sharesToWithdraw.toString());
      setWithdrawPreview({
        amountQuote,
        amountBase,
        shares: sharesToWithdraw
      });
      setWithdrawExceedsBalance(false);
    }
  };

  const isWithdrawEnabled = () => {
    // a preview object is not enough: when the position reads as zero it carries
    // zero shares, and the router accepts a zero withdraw as a successful no-op
    // that still costs gas
    return (
      withdrawPercentage !== '' &&
      parseFloat(withdrawPercentage) > 0 &&
      !withdrawExceedsBalance &&
      !!withdrawPreview &&
      BigInt(withdrawPreview.shares || 0) > 0n
    );
  };

  const handleVaultDeposit = async () => {
    if (!selectedVaultData || !account.connected) return;
    if (!isVaultDepositEnabled()) return;

    try {
      setIsVaultDepositSigning(true);
      setDepositVaultError('');

      // Step 1: Validating
      setDepositVaultStep('validating');

      const targetChainId = settings.chainConfig[activechain]?.chainId || activechain;
      if (account.chainId !== targetChainId) {
        await setChain();
      }
      else {
        await new Promise(resolve => setTimeout(resolve, 500));
      }

      // Input strings are display-rounded; the stored raw amounts keep full precision.
      const amountQuoteDesired = BigInt(vaultDepositAmounts.quote || 0);
      const amountBaseDesired = BigInt(vaultDepositAmounts.base || 0);

      if (selectedVaultData?.baseAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.base && parseFloat(vaultInputStrings.base) > 0) {
        setDepositVaultStep('approve-base');
        const approveFirstUo = {
          target: selectedVaultData?.baseAddress as `0x${string}`,
          data: encodeFunctionData({
            abi: [{
              inputs: [
                { name: "spender", type: "address" },
                { name: "amount", type: "uint256" }
              ],
              name: "approve",
              outputs: [{ name: "", type: "bool" }],
              stateMutability: "nonpayable",
              type: "function",
            }],
            functionName: "approve",
            args: [router as `0x${string}`, MaxUint256],
          }),
          value: 0n,
        };
        await sendUserOperationAsync({ uo: approveFirstUo });
      }

      if (selectedVaultData?.quoteAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.quote && parseFloat(vaultInputStrings.quote) > 0) {
        setDepositVaultStep('approve-quote');
        const approveSecondUo = {
          target: selectedVaultData?.quoteAddress as `0x${string}`,
          data: encodeFunctionData({
            abi: [{
              inputs: [
                { name: "spender", type: "address" },
                { name: "amount", type: "uint256" }
              ],
              name: "approve",
              outputs: [{ name: "", type: "bool" }],
              stateMutability: "nonpayable",
              type: "function",
            }],
            functionName: "approve",
            args: [router as `0x${string}`, MaxUint256],
          }),
          value: 0n,
        };
        await sendUserOperationAsync({ uo: approveSecondUo });
      }

      setDepositVaultStep('depositing');

      const nativeAddress = settings.chainConfig[activechain]?.eth?.toLowerCase();
      const ethValue =
        selectedVaultData.baseAddress?.toLowerCase() == nativeAddress
          ? amountBaseDesired
          : selectedVaultData.quoteAddress?.toLowerCase() == nativeAddress
            ? amountQuoteDesired
            : 0n;

      const depositUo = {
        target: router as `0x${string}`,
        data: encodeFunctionData({
          abi: CrystalRouterAbi,
          functionName: "addLiquidity",
          args: [
            selectedVaultData.address as `0x${string}`,
            account.address,
            amountQuoteDesired,
            amountBaseDesired,
            0n,
            0n,
          ],
        }),
        value: ethValue,
      };

      await sendUserOperationAsync({ uo: depositUo });

      setDepositVaultStep('success');
      void refreshSelectedPoolDetail({ silent: true });

      setTimeout(() => {
        setVaultInputStrings({ base: '', quote: '' });
        setVaultFirstTokenExceedsBalance(false);
        setVaultSecondTokenExceedsBalance(false);
        setDepositVaultStep('idle');
        setDepositVaultError('');
        void refreshSelectedPoolDetail({ silent: true });
        refetch?.();
      }, 2000);

    } catch (e: any) {
      console.error('Vault deposit error:', e);
      setDepositVaultError(e?.message || 'An error occurred while depositing. Please try again.');
      setDepositVaultStep('idle');
    } finally {
      setIsVaultDepositSigning(false);
    }
  };

  const handleVaultWithdraw = async () => {
    if (!selectedVaultData || !account.connected || !withdrawPreview) return;
    if (!isWithdrawEnabled()) return;

    try {
      setIsVaultWithdrawSigning(true);
      setWithdrawVaultError('');

      // Step 1: Validating
      setWithdrawVaultStep('validating');
      await new Promise(resolve => setTimeout(resolve, 500));

      const targetChainId = settings.chainConfig[activechain]?.chainId || activechain;
      if (account.chainId !== targetChainId) {
        await setChain();
      }

      const sharesToWithdraw = BigInt(withdrawPreview.shares || 0);
      if (sharesToWithdraw <= 0n) {
        setWithdrawVaultError('No position to withdraw yet, refresh and try again');
        setWithdrawVaultStep('idle');
        return;
      }
      const amountQuoteMin = (withdrawPreview.amountQuote * 95n) / 100n;
      const amountBaseMin = (withdrawPreview.amountBase * 95n) / 100n;

      // Step 2: Withdrawing
      setWithdrawVaultStep('withdrawing');

      const withdrawUo = (selectedVaultData.quoteAddress?.toLowerCase() === settings.chainConfig[activechain]?.eth?.toLowerCase() ||
        selectedVaultData.baseAddress?.toLowerCase() === settings.chainConfig[activechain]?.eth?.toLowerCase()) ? {
        target: router as `0x${string}`,
        data: encodeFunctionData({
          abi: CrystalRouterAbi,
          functionName: "removeLiquidityETH",
          args: [
            selectedVaultData.address as `0x${string}`,
            account.address,
            sharesToWithdraw,
            amountQuoteMin,
            amountBaseMin
          ],
        }),
        value: 0n,
      } : {
        target: router as `0x${string}`,
        data: encodeFunctionData({
          abi: CrystalRouterAbi,
          functionName: "removeLiquidity",
          args: [
            selectedVaultData.address as `0x${string}`,
            account.address,
            sharesToWithdraw,
            amountQuoteMin,
            amountBaseMin
          ],
        }),
        value: 0n,
      };

      await sendUserOperationAsync({ uo: withdrawUo });

      setWithdrawVaultStep('success');
      void refreshSelectedPoolDetail({ silent: true });

      setTimeout(() => {
        setWithdrawAmount('');
        setWithdrawPercentage('');
        setWithdrawPreview(null);
        setWithdrawExceedsBalance(false);
        setWithdrawVaultStep('idle');
        setWithdrawVaultError('');
        void refreshSelectedPoolDetail({ silent: true });
        refetch?.();
      }, 2000);

    } catch (e: any) {
      console.error('Vault withdrawal error:', e);
      setWithdrawVaultError(e?.message || 'An error occurred while withdrawing. Please try again.');
      setWithdrawVaultStep('idle');
    } finally {
      setIsVaultWithdrawSigning(false);
    }
  };

  const getVaultDepositButtonText = () => {
    if (vaultFirstTokenExceedsBalance || vaultSecondTokenExceedsBalance) {
      return 'Insufficient Balance';
    }
    return 'Deposit';
  };
  const getWithdrawButtonText = () => {
    if (withdrawExceedsBalance || (withdrawPercentage && parseFloat(withdrawPercentage) > 100)) {
      return 'Insufficient Balance';
    }
    return 'Withdraw';
  };

  const getFavoriteTokens = () => {
    return availableTokens.filter(token =>
      favorites.includes(token.address)
    );
  };

  const filteredTokens = searchQuery.length > 0
    ? availableTokens.filter(token => {
      const isAlreadySelected = selectedTokens.some(t => t.symbol === token.symbol);
      if (isAlreadySelected) return false;
      return token.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
        token.name.toLowerCase().includes(searchQuery.toLowerCase());
    })
    : [];

  const getRemainingTokens = () => {
    return availableTokens.filter(token =>
      !selectedTokens.some(t => t.symbol === token.symbol)
    );
  };

  const handleTokenToggle = (token: Token) => {
    setSelectedTokens(prev => {
      if (prev.length >= 2) return prev;
      if (prev.some(t => t.symbol === token.symbol)) return prev;
      return [...prev, token];
    });
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  const removeSelectedToken = (tokenSymbol: string) => {
    setSelectedTokens(prev => prev.filter(t => t.symbol !== tokenSymbol));
  };

  const handleFavoriteToggle = (token: Token, e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFavorite(token.address);
  };

  const isTokenFavorited = (token: Token) => {
    return favorites.includes(token.address);
  };

  const backToList = () => {
    setSelectedVault('');
  };

  useEffect(() => {
    if (hasInitializedFavorites.current || availableTokens.length === 0) return;
    hasInitializedFavorites.current = true;
  }, [availableTokens]);

  useEffect(() => {
    let cancelled = false;
    let listAbort: AbortController | null = null;

    const run = async () => {
      listAbort?.abort();
      const ac = new AbortController();
      listAbort = ac;
      try {
        const params = new URLSearchParams({
          page: '1',
          limit: '50',
          sort: poolSortBy,
          order: poolSortDir,
        });
        if (poolTokenFilterParam.length > 0) {
          params.set('tokens', poolTokenFilterParam);
        }
        const res = await fetch(`${BACKEND_BASE_URL}/pools/list?${params.toString()}`, { signal: ac.signal });
        if (!res.ok) {
          if (!cancelled) setPoolsInitialized(true);
          return;
        }

        const data = await res.json();
        const pools = (data && data.pools) || [];
        if (cancelled) return;

        setPoolsList(pools);

        const map: Record<string, any> = {};

        for (const p of pools as any[]) {
          const addr = (p.address || p.poolAddress || '').toLowerCase();
          const marketKey = (p.market || '').toLowerCase();
          const symbolKey = `${String(p.baseTicker || '')}${String(p.quoteTicker || '')}`.toLowerCase();

          if (addr) {
            map[addr] = p;
          }

          if (marketKey) {
            map[marketKey] = p;
          }

          if (symbolKey) {
            map[symbolKey] = p;
          }
        }

        setPoolStatsMap(map);
        setPoolsInitialized(true);
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
        console.error('failed to fetch pools list', e);
        setPoolsList(Object.values(markets).map((m: any) => ({
          address: m.address,
          poolAddress: m.address,
          base: m.baseAddress,
          quote: m.quoteAddress,
          baseTicker: m.baseAsset,
          quoteTicker: m.quoteAsset,
          market: m.address,
          id: m.marketKey
        })))
        if (!cancelled) setPoolsInitialized(true);
      }
    };

    void run();
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void run();
    }, 10000);
    return () => {
      cancelled = true;
      listAbort?.abort();
      window.clearInterval(intervalId);
    };
  }, [activechain, poolTokenFilterParam, poolSortBy, poolSortDir]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (showAddLiquidity) {
      poolListFilterStateRef.current = { selectedTokens, searchQuery, activeFilter, activeTab };
      setSelectedTokens([]);
      setSearchQuery('');
      setIsSearchOpen(false);
      setActiveFilter('All');
      setActiveTab('all');
      setAddLiquidityMarketSearch('');
      return;
    }
    const previous = poolListFilterStateRef.current;
    if (!previous) return;
    setSelectedTokens(previous.selectedTokens);
    setSearchQuery(previous.searchQuery);
    setActiveFilter(previous.activeFilter);
    setActiveTab(previous.activeTab);
    poolListFilterStateRef.current = null;
  }, [showAddLiquidity]);

  useEffect(() => {
    if (setOnSelectTokenCallback) {
      const tokenSelectCallback = (token: { symbol: string; icon: string }) => {
        try {
          const fullToken = availableTokensRef.current.find(t => t.symbol === token.symbol);
          if (fullToken) {
            onSelectTokenRef.current(fullToken);
          } else {
            const completeToken = {
              name: token.symbol,
              address: '',
              baseAsset: token.symbol,
              ...token
            };
            onSelectTokenRef.current(completeToken);
          }
        } catch (error) {
          console.error('Error in token selection:', error);
          onSelectTokenRef.current(token);
        }
      };

      setOnSelectTokenCallback(() => tokenSelectCallback);
    }

    return () => {
      if (setOnSelectTokenCallback) {
        setOnSelectTokenCallback(null);
      }
    };
  }, [setOnSelectTokenCallback]);

  if (showAddLiquidity) {
    return (
      <div className="add-liquidity-container">
        <div className="add-liquidity-content">
          <div className="add-liquidity-breadcrumb">
            <button onClick={handleAddLiquidityClose} className="breadcrumb-link">
              {t('liquidityPools')}
            </button>
            <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
            <span className="breadcrumb-current">{t('addLiquidity')}</span>
          </div>

          <div className="add-liquidity-header">
            <h1>{t('addLiquidity')}</h1>
          </div>

          <div className="add-liquidity-market-picker">
            <label className="add-liquidity-market-search">
              <Search size={16} />
              <input
                type="search"
                value={addLiquidityMarketSearch}
                onChange={(event) => setAddLiquidityMarketSearch(event.target.value)}
                placeholder={t('searchMarkets')}
                autoFocus
              />
            </label>

            <div className="add-liquidity-market-header">
              <span>{t('market')}</span>
              <span>TVL</span>
              <span>{t('n24hApyEst')}</span>
              <span />
            </div>

            <div className="add-liquidity-market-list">
              {addLiquidityMarketOptions.length > 0 ? (
                addLiquidityMarketOptions.map((market: any) => {
                  const stats =
                    poolStatsMap[String(market.address || '').toLowerCase()] ||
                    poolStatsMap[String(market.market || '').toLowerCase()] ||
                    market;
                  const tvlUsd = numberFromStats(stats, ['tvlUsd', 'tvl24hUsd', 'tvl', 'liquidityUsd']);
                  const apy = stats?.apy24hPercent != null
                    ? Number(stats.apy24hPercent)
                    : stats?.apy24h != null
                      ? Number(stats.apy24h) * 100
                      : 0;
                  const pair = `${market.baseAsset}/${market.quoteAsset}`;
                  return (
                    <button
                      type="button"
                      key={market.poolId || market.address || market.market}
                      className="add-liquidity-market-row"
                      onClick={() => handleAddLiquidityMarketSelect(market)}
                    >
                      <span className="add-liquidity-market-pair">
                        <span className="lp-token-pair-icons">
                          <img
                            src={imgFor(market.baseAddress)}
                            alt=""
                            className="lp-token-icon lp-token-icon-first"
                            onError={(event) => { (event.target as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                          <img
                            src={imgFor(market.quoteAddress)}
                            alt=""
                            className="lp-token-icon lp-token-icon-second"
                            onError={(event) => { (event.target as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                        </span>
                        <span>
                          <strong>{pair}</strong>
                          <small>{feePctLabel(market?.takerFee)}</small>
                        </span>
                      </span>
                      <span className="add-liquidity-market-metric">{formatUsd(tvlUsd)}</span>
                      <span className="add-liquidity-market-metric">
                        {`${customRound(apy, 2).toLocaleString()}%`}
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  );
                })
              ) : (
                <div className="add-liquidity-market-empty">
                  {poolsInitialized ? t('noMarkets') : t('loading')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* if (showAddLiquidity) {
    return (
      <div className="add-liquidity-container">
        <div className="add-liquidity-content">
          <div className="add-liquidity-breadcrumb">
            <button onClick={() => setShowAddLiquidity(false)} className="breadcrumb-link">Liquidity Pools</button>
            <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
            <span className="breadcrumb-current">New position</span>
          </div>

          <div className="add-liquidity-header">
            <h1>New position</h1>
            <div className="header-controls">
              <button className="reset-button" onClick={handleReset}>
                Reset
              </button>
            </div>
          </div>

          <div className="add-liquidity-main">
            <div className="steps-sidebar">
              <div
                className={`step ${currentStep === 1 ? 'active' : ''}`}
                onClick={() => setCurrentStep(1)}
                style={{ cursor: 'pointer' }}
              >
                <div className="step-number">1</div>
                <div className="step-content">
                  <h3>Step 1</h3>
                  <p>Select token pair</p>
                </div>
              </div>
              <div
                className={`step ${currentStep === 2 ? 'active' : ''}`}
                onClick={() => {
                  if (addLiquidityTokens.first && addLiquidityTokens.second) {
                    setCurrentStep(2);
                  }
                }}
                style={{
                  cursor: (addLiquidityTokens.first && addLiquidityTokens.second) ? 'pointer' : 'not-allowed',
                  opacity: (addLiquidityTokens.first && addLiquidityTokens.second) ? 1 : 0.6
                }}
              >
                <div className="step-number">2</div>
                <div className="step-content">
                  <h3>Step 2</h3>
                  <p>Enter deposit amounts</p>
                </div>
              </div>
            </div>

            <div className="add-liquidity-form">
              {currentStep === 1 ? (
                <>
                  <div className="form-section">
                    <h2>Select pair</h2>
                    <p className="section-description">
                      Choose the tokens you want to provide liquidity for. You can select tokens on all supported networks.
                    </p>

                    <div className="token-pair-selection">
                      <div className="lp-token-dropdown-wrapper">
                        <button
                          className="lp-token-dropdown"
                          onClick={() => openTokenSelection('first')}
                        >
                          {addLiquidityTokens.first ? (
                            <>
                              <div className="lp-token-icon-wrapper">
                                <img
                                  src={getTokenBySymbol(addLiquidityTokens.first).icon}
                                  alt=""
                                  className="liquidity-token-icon"
                                />
                                <span>{addLiquidityTokens.first}</span>
                              </div>
                              <ChevronDown size={16} />
                            </>
                          ) : (
                            <>
                              <span>Select a Token</span>
                              <ChevronDown size={16} />
                            </>
                          )}
                        </button>
                      </div>

                      <div className="lp-token-dropdown-wrapper">
                        <button
                          className="lp-token-dropdown"
                          onClick={() => openTokenSelection('second')}
                        >
                          {addLiquidityTokens.second ? (
                            <>
                              <div className="lp-token-icon-wrapper">
                                <img
                                  src={getTokenBySymbol(addLiquidityTokens.second).icon}
                                  alt=""
                                  className="liquidity-token-icon"
                                />
                                <span>{addLiquidityTokens.second}</span>
                              </div>
                              <ChevronDown size={16} />
                            </>
                          ) : (
                            <>
                              <span>Select a Token</span>
                              <ChevronDown size={16} />
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {duplicateTokenWarning && (
                      <div className="duplicate-token-warning">
                        <div className="duplicate-token-warning-text">
                          {duplicateTokenWarning}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    className={`continue-button ${addLiquidityTokens.first && addLiquidityTokens.second ? 'enabled' : ''}`}
                    disabled={!addLiquidityTokens.first || !addLiquidityTokens.second}
                    onClick={handleContinue}
                  >
                    Continue
                  </button>
                </>
              ) : selectedVaultData && (
                <div className="vault-deposit-form">

                  <div className="deposit-amounts-section">
                    <div className={`deposit-input-group ${vaultFirstTokenExceedsBalance ? 'lp-input-container-balance-error' : ''}`}>
                      <div className="deposit-input-wrapper">
                        <input
                          type="text"
                          placeholder="0.0"
                          className={`deposit-amount-input ${vaultFirstTokenExceedsBalance ? 'lp-input-balance-error' : ''}`}
                          value={vaultInputStrings.base}
                          onChange={(e) => handleVaultDepositAmountChange('base', e.target.value)}
                        />
                        <div className="deposit-token-badge">
                          <img src={imgFor(selectedVaultData.baseAddress)} className="deposit-token-icon" />
                          <span>{selectedVaultData.baseAsset}</span>
                        </div>
                      </div>
                      <div className="lp-deposit-balance-wrapper">
                        <div className={`lp-deposit-usd-value ${vaultFirstTokenExceedsBalance ? 'lp-usd-value-balance-error' : ''}`}>
                          {calculateUSD(vaultInputStrings.base, selectedVaultData.baseAsset)}
                        </div>
                        <div className="deposit-balance">
                          <div className="deposit-balance-value">
                            Balance: {formatDisplayValue(
                              getTokenBalance(selectedVaultData.baseAsset),
                              Number(
                                (Object.values(tokendict).find(t => t.ticker === selectedVaultData.baseAsset)?.decimals) || 18
                              )
                            )}
                          </div>
                          <button
                            className="vault-max-button"
                            onClick={() => handleVaultDepositMax('base')}
                          >
                            Max
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className={`deposit-input-group ${vaultSecondTokenExceedsBalance ? 'lp-input-container-balance-error' : ''}`}>
                      <div className="deposit-input-wrapper">
                        <input
                          type="text"
                          placeholder="0.0"
                          className={`deposit-amount-input ${vaultSecondTokenExceedsBalance ? 'lp-input-balance-error' : ''}`}
                          value={vaultInputStrings.quote}
                          onChange={(e) => handleVaultDepositAmountChange('quote', e.target.value)}
                        />
                        <div className="deposit-token-badge">
                          <img src={imgFor(selectedVaultData.quoteAddress)} className="deposit-token-icon" />
                          <span>{selectedVaultData.quoteAsset}</span>
                        </div>
                      </div>
                      <div className="lp-deposit-balance-wrapper">
                        <div className={`lp-deposit-usd-value ${vaultSecondTokenExceedsBalance ? 'lp-usd-value-balance-error' : ''}`}>
                          {calculateUSD(vaultInputStrings.quote, selectedVaultData.quoteAsset)}
                        </div>
                        <div className="deposit-balance">
                          <div className="deposit-balance-value">
                            Balance: {formatDisplayValue(
                              getTokenBalance(selectedVaultData.quoteAsset),
                              Number(
                                (Object.values(tokendict).find(t => t.ticker === selectedVaultData.quoteAsset)?.decimals) || 18
                              )
                            )}
                          </div>
                          <button
                            className="vault-max-button"
                            onClick={() => handleVaultDepositMax('quote')}
                          >
                            Max
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="deposit-summary">
                    <div className="deposit-summary-row">
                      <span>Pool Share:</span>
                      <span>~{expectedPoolSharePercent()}%</span>
                    </div>
                    <div className="deposit-summary-row">
                      <span>Total Value:</span>
                      <span>
                        {(() => {
                          const firstUSD = calculateUSD(vaultInputStrings.base, selectedVaultData.baseAsset);
                          const secondUSD = calculateUSD(vaultInputStrings.quote, selectedVaultData.quoteAsset);
                          const firstValue = parseFloat(firstUSD.replace('$', '')) || 0;
                          const secondValue = parseFloat(secondUSD.replace('$', '')) || 0;
                          const total = firstValue + secondValue;
                          return `${total.toFixed(2)}`;
                        })()}
                      </span>
                    </div>
                  </div>

                  <button
                    className={`continue-button ${isVaultDepositEnabled() ? 'enabled' : ''} ${(vaultFirstTokenExceedsBalance || vaultSecondTokenExceedsBalance) ? 'lp-button-balance-error' : ''}`}
                    disabled={!isVaultDepositEnabled()}
                    onClick={handleVaultDeposit}
                  >
                    {getVaultDepositButtonText()}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  } */

  return (
    <div className="lp-content-wrapper">
      {!selectedVault && (
        <div className="lp-filter-row">

          <div className="lp-filter-buttons">
            <div className="lp-tabs" data-active={activeTab}>
              <button
                className={`lp-tab ${activeTab === 'all' ? 'active' : ''}`}
                onClick={() => setActiveTab('all')}
              >
                {t('pools')}
              </button>
              <button
                className={`lp-tab ${activeTab === 'deposited' ? 'active' : ''}`}
                onClick={() => setActiveTab('deposited')}
              >
                {t('myPositions')}
                {
                  Object.values(lpBalances).filter((bal) => bal > 0n).length
                }
                )
              </button>
            </div>


          </div>
          <div className="lp-filter-search-container">
            <div className="lp-filters">
              {(['All', 'LSTs', 'Stables', 'Unverified', 'Verified'] as const).map((filter) => (
                <button
                  key={filter}
                  className={`lp-filter-button ${activeFilter === filter ? 'active' : ''}`}
                  onClick={() => setActiveFilter(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
            <div className="lp-search-container" ref={searchRef}>
              <div
                className="lp-search-input"
                onClick={() => setIsSearchOpen(true)}
              >
                <Search size={16} className="lp-search-icon" />

                {selectedTokens.map((token) => (
                  <div key={token.symbol} className="lp-search-selected-token">
                    <img src={token.icon} className="lp-search-selected-icon" />
                    <span>{token.symbol}</span>
                    <button
                      className="lp-search-remove-token"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSelectedToken(token.symbol);
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}

                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={selectedTokens.length === 0 ? "Search" : ""}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="lp-search-field"
                />
              </div>

              {isSearchOpen && (
                <div className="lp-search-dropdown">
                  <div className="lp-search-tokens">
                    <div className="lp-favorites-container">
                      {getFavoriteTokens().map((token) => (
                        <div
                          key={`favorite-${token.symbol}`}
                          className="lp-search-token-favorites"
                          onClick={() => handleTokenToggle(token)}
                        >
                          <img src={token.icon} alt={token.symbol} className="lp-search-token-icon-favorite" />
                          <div className="lp-token-favorites">
                            <span className="lp-search-token-symbol-favorite">{token.symbol}</span>
                          </div>
                          <button
                            className="lp-favorite-close-button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(token.address);
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="lp-trending-header">
                      <span className="lp-trending-title"> {t('defaultTokens')}</span>
                      <div className="lp-trending-line"> </div>
                    </div>
                    {searchQuery.length > 0 && (
                      <>
                        {filteredTokens.length > 0 ? (
                          filteredTokens.map((token) => (
                            <div
                              key={`search-${token.symbol}`}
                              className="lp-search-token"
                              onClick={() => handleTokenToggle(token)}
                            >
                              <Star
                                size={18}
                                className="lp-search-token-star"
                                onClick={(e) => handleFavoriteToggle(token, e)}
                                fill="none"
                                color="#e0e8fd90"
                              />
                              <img src={token.icon} alt={token.symbol} className="lp-search-token-icon" />
                              <div className="lp-token-details">
                                <span className="lp-search-token-symbol">{token.symbol}</span>
                                <span className="lp-search-token-name">{token.name}</span>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="lp-search-empty">{t('noTokens')}</div>
                        )}
                      </>
                    )}

                    {searchQuery.length === 0 && getRemainingTokens().map((token) => (
                      <div
                        key={`remaining-${token.symbol}`}
                        className="lp-search-token"
                        onClick={() => handleTokenToggle(token)}
                      >
                        <Star
                          size={18}
                          className={`lp-search-token-star ${isTokenFavorited(token) ? 'favorited' : ''}`}
                          onClick={(e) => handleFavoriteToggle(token, e)}
                          fill={isTokenFavorited(token) ? '#aaaecf' : 'none'}
                          color={isTokenFavorited(token) ? '#aaaecf' : '#e0e8fd90'}
                        />

                        <img src={token.icon} alt={token.symbol} className="lp-search-token-icon" />
                        <div className="lp-token-details">
                          <span className="lp-search-token-symbol">{token.symbol}</span>
                          <span className="lp-search-token-name">{token.name}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={`lp-rectangle ${selectedVault ? 'no-border' : ''}`}>
        {!selectedVault ? (
          <div className="lp-vaults-grid" key={selectedVault}>
            <div className="lp-vaults-list-header">
              <div className="lp-col lp-asset-col">{t('pool')}</div>
              <div
                className="lp-col lp-supply-col"
                role="button"
                tabIndex={0}
                onClick={() => togglePoolSort('tvl')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    togglePoolSort('tvl');
                  }
                }}
                title={t('sortByTvl')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  TVL
                  <SortArrow
                    sortDirection={poolSortArrowDirection('tvl')}
                    onClick={() => togglePoolSort('tvl')}
                  />
                </span>
              </div>
              <div
                className="lp-col lp-supply-apy-col"
                role="button"
                tabIndex={0}
                onClick={() => togglePoolSort('volume')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    togglePoolSort('volume');
                  }
                }}
                title={t('sortBy24hVolume')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {t('n24hVolume')}
                  <SortArrow
                    sortDirection={poolSortArrowDirection('volume')}
                    onClick={() => togglePoolSort('volume')}
                  />
                </span>
              </div>
              <div className="lp-col lp-borrowed-col">{t('n24hFees')}</div>
              <div
                className="lp-col lp-borrow-apy-col"
                role="button"
                tabIndex={0}
                onClick={() => togglePoolSort('apy')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    togglePoolSort('apy');
                  }
                }}
                title={t('sortBy24hApyEstimated')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {t('n24hApyEst')}
                  <SortArrow
                    sortDirection={poolSortArrowDirection('apy')}
                    onClick={() => togglePoolSort('apy')}
                  />
                </span>
              </div>
            </div>

            {filteredVaults.length > 0 ? (
              filteredVaults.map((vault) => {

                const stats =
                  poolStatsMap[vault.address?.toLowerCase() || ''] ||
                  poolStatsMap[String(vault.market || '').toLowerCase()] ||
                  poolStatsMap[(vault.baseAsset + vault.quoteAsset).toLowerCase()] ||
                  vault ||
                  {};

                const tvlUsd = numberFromStats(stats, ['tvlUsd', 'tvl24hUsd', 'tvl', 'liquidityUsd']);
                const vol24 = numberFromStats(stats, ['volume24hUsd', 'volumeUsd24h', 'volume24h', 'volumeUsd', 'volume']);
                const fees24 = numberFromStats(stats, ['fees24hUsd', 'feesUsd24h', 'fees24h', 'feesUsd', 'fees']);
                // same field preference as the detail page, so grid and detail
                // can't disagree about a pool's apy
                const apy24 =
                  stats && stats.apy24hPercent != null
                    ? Number(stats.apy24hPercent)
                    : stats && stats.apy24h != null
                      ? Number(stats.apy24h) * 100
                      : 0;

                  return (
                    <div
                      key={vault.poolId || (vault.address + vault.quoteAddress + vault.baseAddress)}
                      className="lp-card"
                      onClick={() => showVaultDetail(vault)}
                    >
                    <div className="lp-summary">
                      <div className="lp-col lp-asset-col" data-label="Pool">
                        <div className="lp-token-pair-icons">
                          <img
                            src={imgFor(vault.baseAddress)}
                            className="lp-token-icon lp-token-icon-first"
                            onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                          <img
                            src={imgFor(vault.quoteAddress)}
                            className="lp-token-icon lp-token-icon-second"
                            onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }}
                          />
                        </div>
                        <div className="lp-asset-info">
                          <h3 className="lp-listname">
                            {vault.baseAsset + '/' + vault.quoteAsset}
                          </h3>
                          <div className="lp-fee-amounts">
                            <span className="lp-fee-amount">{feePctLabel(vault?.takerFee)}</span>
                          </div>
                          {vault?.verified && (
                            <img
                              src={verified}
                              alt={t('verified')}
                              className="lp-verified-badge"
                            />
                          )}
                        </div>
                      </div>

                      <div className="lp-col lp-supply-col" data-label="TVL">
                        <div className="lp-supply-value lp-supply-tooltip-wrapper">
                          <span className="lp-apy-value-text">
                            {formatUsd(tvlUsd)}
                          </span>
                        </div>
                      </div>

                      <div className="lp-col lp-supply-apy-col" data-label="24h Volume">
                        <div className="lp-supply-apy-value">
                          {formatUsd(vol24)}
                        </div>
                      </div>

                      <div className="lp-col lp-borrowed-col" data-label="24h Fees">
                        <div className="lp-borrowed-value">
                          {formatUsd(fees24)}
                        </div>
                      </div>

                      <div className="lp-col lp-borrow-apy-col" data-label="24h APY (est.)">
                        <div className="lp-borrow-apy-value">
                          {`${customRound(apy24, 2).toLocaleString()}%`}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="no-vaults-message">
                <p>{t('noVaultsFoundMatchingYourCriteria')}</p>
              </div>)}
          </div>
        ) : (
          <div className="lp-detail-view">
            <div className="lp-detail-header">
              <div className="add-liquidity-breadcrumb">
                <button onClick={backToList} className="breadcrumb-link">
                  {t('liquidityPools')}
                </button>
                <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
                <span className="breadcrumb-current">{selectedVaultData?.name} {t('pool')}</span>
              </div>
            </div>
            {loadingVaultDetails ? (
              <div className="vault-detail-layout">
                <div className="vault-info-section">
                  <div className="lp-detail-summary">
                    <div className="lp-detail-top">
                      <div className="lp-detail-asset">
                        <div className="lp-detail-token-pair">
                          <div className="lp-skeleton lp-skeleton-icon lp-first-token"></div>
                          <div className="lp-skeleton lp-skeleton-icon lp-second-token"></div>
                        </div>
                        <div>
                          <div className="lp-skeleton lp-skeleton-title"></div>
                          <div className="lp-skeleton lp-skeleton-fee"></div>
                        </div>
                      </div>
                      <div className="lp-detail-stats">
                        <div className="lp-detail-stat">
                          <div className="lp-skeleton lp-skeleton-stat-label"></div>
                          <div className="lp-skeleton lp-skeleton-stat-value"></div>
                        </div>
                        <div className="lp-detail-stat">
                          <div className="lp-skeleton lp-skeleton-stat-label"></div>
                          <div className="lp-skeleton lp-skeleton-stat-value"></div>
                        </div>
                        <div className="lp-detail-stat">
                          <div className="lp-skeleton lp-skeleton-stat-label"></div>
                          <div className="lp-skeleton lp-skeleton-stat-value"></div>
                        </div>
                        <div className="lp-detail-stat">
                          <div className="lp-skeleton lp-skeleton-stat-label"></div>
                          <div className="lp-skeleton lp-skeleton-stat-value"></div>
                        </div>
                      </div>
                    </div>

                    <div className="lp-performance-chart-container">
                      <div className="lp-skeleton lp-skeleton-chart-header"></div>
                      <div className="lp-skeleton lp-skeleton-chart"></div>
                    </div>
                  </div>
                </div>

                <div className="vault-actions-section">
                  <div className="vault-tabs">
                    <div className="lp-skeleton lp-skeleton-tab"></div>
                    <div className="lp-skeleton lp-skeleton-tab"></div>
                  </div>

                  <div className="vault-deposit-form">
                    <div className="lp-skeleton lp-skeleton-form-title"></div>
                    <div className="lp-skeleton lp-skeleton-form-description"></div>

                    <div className="deposit-amounts-section">
                      <div className="deposit-input-group">
                        <div className="lp-skeleton lp-skeleton-input"></div>
                      </div>
                      <div className="deposit-input-group">
                        <div className="lp-skeleton lp-skeleton-input"></div>
                      </div>
                    </div>

                    <div className="deposit-summary">
                      <div className="deposit-summary-row">
                        <div className="lp-skeleton lp-skeleton-summary-text"></div>
                        <div className="lp-skeleton lp-skeleton-summary-value"></div>
                      </div>
                      <div className="deposit-summary-row">
                        <div className="lp-skeleton lp-skeleton-summary-text"></div>
                        <div className="lp-skeleton lp-skeleton-summary-value"></div>
                      </div>
                    </div>

                    <div className="lp-skeleton lp-skeleton-button"></div>
                  </div>
                </div>
              </div>
            ) : selectedVaultData && (
              <div className="vault-detail-layout">
                <div className="vault-info-section">
                  <div className="lp-detail-summary">
                    <div className="lp-detail-top">
                      <div className="lp-detail-asset">
                        <div className="lp-detail-token-pair">
                          <img
                            src={imgFor(selectedVaultData.baseAddress)}
                            className="lp-detail-token-icon lp-first-token"
                          />
                          <img
                            src={imgFor(selectedVaultData.quoteAddress)}
                            className="lp-detail-token-icon lp-second-token"
                          />
                        </div>
                        <div>
                          <h2 className="lp-detail-name">{selectedVaultData.baseAsset + '/' + selectedVaultData.quoteAsset}</h2>
                          <div className="lp-fee-amounts-detail">
                            <span className="lp-fee-amount">{feePctLabel(selectedVaultData?.takerFee)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="lp-detail-stats">
                        <div className="lp-detail-stat">
                          <span className="lp-stat-label">{t('apyEst')}</span>
                          <span className="lp-stat-value">
                            {`${customRound(Number(selectedVaultData.apy24hPercent ?? 0), 2).toLocaleString()}%`}
                          </span>
                        </div>
                        <div className="lp-detail-stat">
                          <span className="lp-stat-label">TVL</span>
                          <span className="lp-stat-value">
                            {`$${customRound(Number(selectedVaultData.tvlUsd ?? 0), 2).toLocaleString()}`}
                          </span>
                        </div>
                        <div className="lp-detail-stat">
                          <span className="lp-stat-label">{t('dailyYield')}</span>
                          <span className="lp-stat-value">
                            {`${customRound(Number(selectedVaultData.dailyYieldPercent ?? 0), 2).toLocaleString()}%`}
                          </span>
                        </div>
                        <div className="lp-detail-stat">
                          <span className="lp-stat-label">{t('yourBalance')}</span>
                          <span className="lp-stat-value">
                            {`$${customRound(Number(selectedVaultData.userBalanceUsd ?? 0), 2).toLocaleString()}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="lp-performance-chart-container">
                      <h4 className="lp-performance-chart-header">
                        {t('performance')}
                      </h4>
                      {performanceSeries.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={performanceSeries} margin={{ top: 5, right: 76, left: 76, bottom: 5 }}>
                            <defs>
                              <linearGradient id="performanceGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#aaaecf" stopOpacity={0.4} />
                                <stop offset="50%" stopColor="#aaaecf" stopOpacity={0.1} />
                                <stop offset="100%" stopColor="#aaaecf" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <XAxis
                              type="number"
                              dataKey="ts"
                              ticks={performanceXTicks}
                              domain={['dataMin', 'dataMax']}
                              scale="time"
                              interval={0}
                              tickFormatter={formatPerformanceTick}
                              minTickGap={0}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: '#e0e8fd90', fontSize: 12 }}
                            />
                            <YAxis hide domain={performanceYDomain} />
                            <Tooltip
                              cursor={{ stroke: '#2b2b2bff', strokeWidth: 1 }}
                              contentStyle={{ background: 'none', border: 'none', color: '#aaaecf', fontSize: '0.8rem', lineHeight: '.9' }}
                              formatter={(v: any) => [`$${Number(v).toLocaleString()}`, 'Value']}
                              labelFormatter={(l: any) => {
                                const d = new Date(Number(l || 0) * 1000);
                                if (Number.isNaN(d.getTime())) return String(l);
                                const month = String(d.getMonth() + 1).padStart(2, '0');
                                const day = String(d.getDate()).padStart(2, '0');
                                const hours = String(d.getHours()).padStart(2, '0');
                                const minutes = String(d.getMinutes()).padStart(2, '0');
                                return `${month}/${day} ${hours}:${minutes}`;
                              }}
                            />
                            <Area
                              type="monotoneX"
                              dataKey="value"
                              stroke="#aaaecf"
                              strokeWidth={2}
                              fill="url(#performanceGrad)"
                              dot={false}
                              activeDot={{ r: 4, fill: "rgb(6,6,6)", stroke: "#aaaecf", strokeWidth: 2 }}
                              isAnimationActive={false}
                              connectNulls
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e0e8fd90', fontSize: 13 }}>
                          {t('noTvlHistoryYet')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="vault-actions-section">
                  <div className="lp-vault-tabs">
                    <button
                      className={`lp-vault-tab-deposit ${activeVaultDetailTab === 'deposit' ? 'active' : ''}`}
                      onClick={() => setActiveVaultDetailTab('deposit')}
                    >
                      {t('deposit')}
                    </button>
                    <button
                      className={`lp-vault-tab-withdraw ${activeVaultDetailTab === 'withdraw' ? 'active' : ''}`}
                      onClick={() => setActiveVaultDetailTab('withdraw')}
                    >
                      {t('withdraw')}
                    </button>
                  </div>

                  {activeVaultDetailTab === 'deposit' ? (
                    <div className="vault-deposit-form">
                      {depositVaultStep === 'idle' && (
                        <>
                          <div className="deposit-amounts-section">
                            <div className={`deposit-input-group ${vaultFirstTokenExceedsBalance ? 'lp-input-container-balance-error' : ''}`}>
                              <div className="deposit-input-wrapper">
                                <input
                                  type="text"
                                  placeholder="0.0"
                                  className={`deposit-amount-input ${vaultFirstTokenExceedsBalance ? 'lp-input-balance-error' : ''}`}
                                  value={vaultInputStrings.base}
                                  onChange={(e) => handleVaultDepositAmountChange('base', e.target.value)}
                                />
                                <div className="deposit-token-badge">
                                  <img src={imgFor(selectedVaultData.baseAddress)} alt="" className="deposit-token-icon" />
                                  <span>{selectedVaultData.baseAsset}</span>
                                </div>
                              </div>
                              <div className="lp-deposit-balance-wrapper">
                                <div className={`lp-deposit-usd-value ${vaultFirstTokenExceedsBalance ? 'lp-usd-value-balance-error' : ''}`}>
                                  {calculateUSD(vaultInputStrings.base, selectedVaultData.baseAsset)}
                                </div>
                                <div className="deposit-balance">
                                  <div className="deposit-balance-value">
                                    {t('boardBalance')} {formatDisplayValue(
                                      getTokenBalance(selectedVaultData.baseAsset),
                                      Number(
                                        (Object.values(tokendict).find(t => t.ticker === selectedVaultData.baseAsset)?.decimals) || 18
                                      )
                                    )}
                                  </div>
                                  <button
                                    className="vault-max-button"
                                    onClick={() => handleVaultDepositMax('base')}
                                  >
                                    {t('boardMax')}
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className={`deposit-input-group ${vaultSecondTokenExceedsBalance ? 'lp-input-container-balance-error' : ''}`}>
                              <div className="deposit-input-wrapper">
                                <input
                                  type="text"
                                  placeholder="0.0"
                                  className={`deposit-amount-input ${vaultSecondTokenExceedsBalance ? 'lp-input-balance-error' : ''}`}
                                  value={vaultInputStrings.quote}
                                  onChange={(e) => handleVaultDepositAmountChange('quote', e.target.value)}
                                />
                                <div className="deposit-token-badge">
                                  <img src={imgFor(selectedVaultData.quoteAddress)} alt="" className="deposit-token-icon" />
                                  <span>{selectedVaultData.quoteAsset}</span>
                                </div>
                              </div>
                              <div className="lp-deposit-balance-wrapper">
                                <div className={`lp-deposit-usd-value ${vaultSecondTokenExceedsBalance ? 'lp-usd-value-balance-error' : ''}`}>
                                  {calculateUSD(vaultInputStrings.quote, selectedVaultData.quoteAsset)}
                                </div>
                                <div className="deposit-balance">
                                  <div className="deposit-balance-value">
                                    {t('boardBalance')} {formatDisplayValue(
                                      getTokenBalance(selectedVaultData.quoteAsset),
                                      Number(
                                        (Object.values(tokendict).find(t => t.ticker === selectedVaultData.quoteAsset)?.decimals) || 18
                                      )
                                    )}
                                  </div>
                                  <button
                                    className="vault-max-button"
                                    onClick={() => handleVaultDepositMax('quote')}
                                  >
                                    {t('boardMax')}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="deposit-summary">
                            <div className="deposit-summary-row">
                              <span className="deposit-summary-row-title">{t('poolShare')}</span>
                              <span>~{expectedPoolSharePercent()}%</span>
                            </div>
                            <div className="deposit-summary-row">
                              <span className="deposit-summary-row-title">{t('totalValue')}</span>
                              <span>
                                {(() => {
                                  const firstUSD = calculateUSD(vaultInputStrings.base, selectedVaultData.baseAsset);
                                  const secondUSD = calculateUSD(vaultInputStrings.quote, selectedVaultData.quoteAsset);
                                  const firstValue = parseFloat(firstUSD.replace('$', '')) || 0;
                                  const secondValue = parseFloat(secondUSD.replace('$', '')) || 0;
                                  const total = firstValue + secondValue;
                                  return `$${total.toFixed(2)}`;
                                })()}
                              </span>
                            </div>
                          </div>
                        </>
                      )}

                      {depositVaultStep !== 'idle' && (
                        <div className="create-vault-progress-container">
                          <div className="create-vault-progress-steps">
                            <div className={`create-vault-progress-step ${depositVaultStep === 'validating' ? 'active' :
                              ['approve-quote', 'approve-base', 'depositing', 'success'].includes(depositVaultStep) ? 'completed' : ''
                              }`}>
                              <div className="step-progress-indicator">
                                {['approve-quote', 'approve-base', 'depositing', 'success'].includes(depositVaultStep) ? (
                                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                    <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                ) : (
                                  <span>1</span>
                                )}
                              </div>
                              <div className="step-progress-content">
                                <div className="step-progress-title">{t('validating')}</div>
                                <div className="step-progress-description">{t('checkingBalancesAndAmounts')}</div>
                              </div>
                            </div>

                            {selectedVaultData?.baseAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.base && parseFloat(vaultInputStrings.base) > 0 && (
                              <div className={`create-vault-progress-step ${depositVaultStep === 'approve-base' ? 'active' :
                                ['approve-quote', 'depositing', 'success'].includes(depositVaultStep) ? 'completed' : ''
                                }`}>
                                <div className="step-progress-indicator">
                                  {['approve-quote', 'depositing', 'success'].includes(depositVaultStep) ? (
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                      <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                  ) : (
                                    <span>2</span>
                                  )}
                                </div>
                                <div className="step-progress-content">
                                  <div className="step-progress-title">{t('approve')} {selectedVaultData.baseAsset}</div>
                                  <div className="step-progress-description">{t('grantContractPermission')}</div>
                                </div>
                              </div>
                            )}

                            {selectedVaultData?.quoteAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.quote && parseFloat(vaultInputStrings.quote) > 0 && (
                              <div className={`create-vault-progress-step ${depositVaultStep === 'approve-quote' ? 'active' :
                                ['depositing', 'success'].includes(depositVaultStep) ? 'completed' : ''
                                }`}>
                                <div className="step-progress-indicator">
                                  {['depositing', 'success'].includes(depositVaultStep) ? (
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                      <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                  ) : (
                                    <span>
                                      {selectedVaultData.baseAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.base && parseFloat(vaultInputStrings.base) > 0 ? '3' : '2'}
                                    </span>
                                  )}
                                </div>
                                <div className="step-progress-content">
                                  <div className="step-progress-title">{t('approve')} {selectedVaultData.quoteAsset}</div>
                                  <div className="step-progress-description">{t('grantContractPermission')}</div>
                                </div>
                              </div>
                            )}

                            <div className={`create-vault-progress-step ${depositVaultStep === 'depositing' ? 'active' :
                              depositVaultStep === 'success' ? 'completed' : ''
                              }`}>
                              <div className="step-progress-indicator">
                                {depositVaultStep === 'success' ? (
                                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                    <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                ) : (
                                  <span>
                                    {(() => {
                                      let stepNum = 2;
                                      if (selectedVaultData?.baseAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.base && parseFloat(vaultInputStrings.base) > 0) stepNum++;
                                      if (selectedVaultData?.quoteAddress?.toLowerCase() !== settings.chainConfig[activechain]?.eth?.toLowerCase() && vaultInputStrings.quote && parseFloat(vaultInputStrings.quote) > 0) stepNum++;
                                      return stepNum;
                                    })()}
                                  </span>
                                )}
                              </div>
                              <div className="step-progress-content">
                                <div className="step-progress-title">{t('depositing')}</div>
                                <div className="step-progress-description">{t('addingLiquidityToPool')}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <button
                        className={`continue-button ${(depositVaultStep === 'idle' && (!isVaultDepositEnabled() || isVaultDepositSigning)) ? '' : 'enabled'} ${depositVaultStep === 'success' ? 'success' : ''} ${(vaultFirstTokenExceedsBalance || vaultSecondTokenExceedsBalance) ? 'lp-button-balance-error' : ''}`}
                        disabled={(!isVaultDepositEnabled() || isVaultDepositSigning || depositVaultStep === 'success')}
                        onClick={handleVaultDeposit}
                      >
                        {depositVaultStep === 'success' ? (
                          <div className="button-content">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                              <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            {t('depositComplete')}
                          </div>
                        ) : depositVaultStep !== 'idle' ? (
                          <div className="button-content">
                            <div className="loading-spinner" />
                          </div>
                        ) : (
                          getVaultDepositButtonText()
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="vault-withdraw-form">
                      {withdrawVaultStep === 'idle' && (
                        <>
                          <div className="withdraw-section">
                            <div className="withdraw-amount-section">
                              <div className="withdraw-percentage-input-container">
                                <div className="withdraw-percentage-display">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="0"
                                    value={withdrawPercentage}
                                    onChange={(e) => handleWithdrawPercentageChange(e.target.value.replace(/[^\d]/g, ''))}
                                    size={Math.max((withdrawPercentage || '0').length, 1)}
                                    style={{ width: `${Math.max((withdrawPercentage || '0').length, 1)}ch` }}
                                    className="withdraw-percentage-input"
                                  />
                                  <span style={{ color: `${withdrawPercentage ? '#FFF' : '#ededf571'}` }} className="withdraw-percentage-symbol">%</span>
                                </div>
                              </div>
                              <div className="percentage-buttons">
                                <button
                                  className={`percentage-btn ${withdrawPercentage === '25' ? 'active' : ''}`}
                                  onClick={() => handleWithdrawPercentageChange('25')}
                                >
                                  25%
                                </button>
                                <button
                                  className={`percentage-btn ${withdrawPercentage === '50' ? 'active' : ''}`}
                                  onClick={() => handleWithdrawPercentageChange('50')}
                                >
                                  50%
                                </button>
                                <button
                                  className={`percentage-btn ${withdrawPercentage === '75' ? 'active' : ''}`}
                                  onClick={() => handleWithdrawPercentageChange('75')}
                                >
                                  75%
                                </button>
                                <button
                                  className={`percentage-btn ${withdrawPercentage === '100' ? 'active' : ''}`}
                                  onClick={() => handleWithdrawPercentageChange('100')}
                                >
                                  {t('boardMax')}
                                </button>
                              </div>
                            </div>
                            <div className="withdraw-preview">
                              <div className="preview-title">{t('yourPosition2')}</div>
                              <div className="withdraw-token-preview">
                                <div className="withdraw-token-item">
                                  <div className="deposit-token-info">
                                    <img
                                      src={imgFor(selectedVaultData.quoteAddress)}
                                      className="withdraw-token-icon"
                                    />
                                    <span className="token-symbol">
                                      {selectedVaultData.quoteAsset}
                                    </span>
                                  </div>
                                  <span className="token-amount">
                                    <span className="deposit-token-amount-before">
                                      {formatDisplayValue(userSideBalance(selectedVaultData?.quoteBalance, selectedVaultData?.userShares, selectedVaultData?.totalShares), Number(tokenForAddress(selectedVaultData?.quoteAddress)?.decimals || 18))}
                                    </span>
                                    {withdrawPreview?.amountQuote != undefined && (
                                      <>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-arrow-right-icon lucide-arrow-right" style={{ margin: '0 4px', opacity: 0.7 }}>
                                          <path d="M5 12h14" />
                                          <path d="m12 5 7 7-7 7" />
                                        </svg>
                                        {formatDisplayValue(remainingAfterWithdraw(userSideBalance(selectedVaultData?.quoteBalance, selectedVaultData?.userShares, selectedVaultData?.totalShares), BigInt(withdrawPreview?.amountQuote || 0)), Number(tokenForAddress(selectedVaultData?.quoteAddress)?.decimals || 18))}
                                      </>
                                    )}
                                  </span>
                                </div>
                                <div className="withdraw-token-item">
                                  <div className="deposit-token-info">
                                    <img
                                      src={imgFor(selectedVaultData.baseAddress)}
                                      className="withdraw-token-icon"
                                    />
                                    <span className="token-symbol">
                                      {selectedVaultData.baseAsset}
                                    </span>
                                  </div>
                                  <span className="token-amount">
                                    <span className="deposit-token-amount-before">
                                      {formatDisplayValue(userSideBalance(selectedVaultData?.baseBalance, selectedVaultData?.userShares, selectedVaultData?.totalShares), Number(tokenForAddress(selectedVaultData?.baseAddress)?.decimals || 18))}
                                    </span>
                                    {withdrawPreview?.amountBase != undefined && (
                                      <>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-arrow-right-icon lucide-arrow-right" style={{ margin: '0 4px', opacity: 0.7 }}>
                                          <path d="M5 12h14" />
                                          <path d="m12 5 7 7-7 7" />
                                        </svg>
                                        {formatDisplayValue(remainingAfterWithdraw(userSideBalance(selectedVaultData?.baseBalance, selectedVaultData?.userShares, selectedVaultData?.totalShares), BigInt(withdrawPreview?.amountBase || 0)), Number(tokenForAddress(selectedVaultData?.baseAddress)?.decimals || 18))}
                                      </>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </>
                      )}

                      {withdrawVaultStep !== 'idle' && (
                        <div className="create-vault-progress-container">
                          <div className="create-vault-progress-steps">
                            <div className={`create-vault-progress-step ${withdrawVaultStep === 'validating' ? 'active' :
                              ['withdrawing', 'success'].includes(withdrawVaultStep) ? 'completed' : ''
                              }`}>
                              <div className="step-progress-indicator">
                                {['withdrawing', 'success'].includes(withdrawVaultStep) ? (
                                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                    <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                ) : (
                                  <span>1</span>
                                )}
                              </div>
                              <div className="step-progress-content">
                                <div className="step-progress-title">{t('validating')}</div>
                                <div className="step-progress-description">{t('checkingWithdrawalAmount')}</div>
                              </div>
                            </div>

                            <div className={`create-vault-progress-step ${withdrawVaultStep === 'withdrawing' ? 'active' :
                              withdrawVaultStep === 'success' ? 'completed' : ''
                              }`}>
                              <div className="step-progress-indicator">
                                {withdrawVaultStep === 'success' ? (
                                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                                    <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                ) : (
                                  <span>2</span>
                                )}
                              </div>
                              <div className="step-progress-content">
                                <div className="step-progress-title">{t('withdrawing')}</div>
                                <div className="step-progress-description">{t('processingWithdrawalFromPool')}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                      <button
                        className={`continue-button ${(withdrawVaultStep === 'idle' && (withdrawPercentage == '' || parseFloat(withdrawPercentage) == 0 || withdrawExceedsBalance || !withdrawPreview || isVaultWithdrawSigning)) ? '' : 'enabled'} ${withdrawVaultStep === 'success' ? 'success' : ''} ${withdrawExceedsBalance ? 'lp-button-balance-error' : ''}`}
                        disabled={(withdrawVaultStep === 'success' || withdrawPercentage == '' || parseFloat(withdrawPercentage) == 0 || withdrawExceedsBalance || !withdrawPreview || isVaultWithdrawSigning)}
                        onClick={handleVaultWithdraw}
                      >
                        {withdrawVaultStep === 'success' ? (
                          <div className="button-content">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                              <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            {t('withdrawalComplete')}
                          </div>
                        ) : withdrawVaultStep !== 'idle' ? (
                          <div className="button-content">
                            <div className="loading-spinner" />
                          </div>
                        ) : (
                          getWithdrawButtonText()
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default LP;
