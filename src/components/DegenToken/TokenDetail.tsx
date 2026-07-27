import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { encodeFunctionData, createPublicClient, http } from 'viem';

import { settings } from '../../settings';
import { showLoadingPopup, updatePopup } from '../MemeTransactionPopup/MemeTransactionPopupManager';
import { CrystalRouterAbi } from '../../abis/CrystalRouterAbi';
import { NadFunAbi } from '../../abis/NadFun';
import { zeroXAbi } from '../../abis/zeroXAbi';
import { zeroXActionsAbi } from '../../abis/zeroXActionsAbi';
import { CrystalDataHelperAbi } from '../../abis/CrystalDataHelperAbi';
import NadFunRouterV2Abi from '../../abi/NadFunRouterV2.json';
import { useSharedContext } from '../../contexts/SharedContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { subscribeBackendChannel } from '../../utils/backendSocket';
import { formatSubscript } from '../../utils/numberDisplayFormat';

import MemeChart from '../MemeInterface/MemeChart/MemeChart';
import defaultPfp from '../../assets/leaderboard_default.png';
import { useWalletPopup } from '../MemeTransactionPopup/useWalletPopup';

import './TokenDetail.css';
import SlippageSettingsPopup from './SlippageSettingsPopup/SlippageSettingsPopup';

type SendUserOperation = (
  args: { uo: { target: `0x${string}`; data: `0x${string}`; value?: bigint } },
  gasLimit?: bigint,
  prioFee?: bigint,
) => Promise<unknown>;

interface TokenDetailProps {
  sendUserOperationAsync: SendUserOperation;
  signTypedDataAsync?: (typedData: any) => Promise<`0x${string}`>;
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
}

const TOTAL_SUPPLY = 1e9;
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
  '1d': 86400,
};

const formatPrice = (p: number) => {
  if (!Number.isFinite(p) || p <= 0) return '$0.00';
  if (p >= 1e12) return `$${(p / 1e12).toFixed(2)}T`;
  if (p >= 1e9) return `$${(p / 1e9).toFixed(2)}B`;
  if (p >= 1e6) return `$${(p / 1e6).toFixed(2)}M`;
  if (p >= 1e4) return `$${(p / 1e3).toFixed(2)}K`;
  if (p >= 1) return `$${p.toFixed(2)}`;
  const exponent = Math.floor(Math.log10(p));
  const decimals = Math.min(18, Math.max(2, -exponent + 3));
  const trimmed = p.toFixed(decimals).replace(/(\.\d*?[1-9])0+$/, '$1');
  return `$${formatSubscript(trimmed)}`;
};

const formatNumber = (n: number) => {
  if (!Number.isFinite(n)) return '0.00';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(2);
};

const formatTradeAmount = (amount: number): string => {
  if (amount === 0) return '';
  return amount.toFixed(2).replace(/\.?0+$/, '');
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
  sendUserOperationAsync,
  signTypedDataAsync,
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
}) => {
  const { tokenAddress } = useParams<{ tokenAddress: string }>();
  const navigate = useNavigate();
  const { activechain } = useSharedContext();
  const { t } = useLanguage();

  const walletPopup = useWalletPopup();
  const [tradesSortField, setTradesSortField] = useState<'type' | 'amount' | 'tokenAmount' | 'time' | null>(null);
  const [tradesSortDirection, setTradesSortDirection] = useState<'asc' | 'desc'>('desc');
  const [activeTab, setActiveTab] = useState<'trades' | 'holders'>('trades');
  const [holderSearch, setHolderSearch] = useState('');
  const [remoteHolders, setRemoteHolders] = useState<{ rows: any[]; total: number } | null>(null);

  useEffect(() => {
    if (activeTab !== 'holders' || !tokenAddress) return;
    const term = holderSearch.trim();
    if (!term) {
      setRemoteHolders(null);
      return;
    }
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
  const [tradeType, setTradeType] = useState<'buy' | 'sell'>('buy');
  const loading = !token || !token.id;
  const [isSigning, setIsSigning] = useState(false);
  const [isChatModalOpen, setIsChatModalOpen] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<'MON' | 'TOKEN'>('MON');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [slippageTooltipVisible, setSlippageTooltipVisible] = useState(false);
  const [slippagePct, setSlippagePct] = useState(loadBoardSlippage);
  const [txSpeed, setTxSpeed] = useState<'Fast' | 'Turbo' | 'Ultra'>('Turbo');
  const [frontRunProt, setFrontRunProt] = useState(false);
  const [tipAmount, setTipAmount] = useState(loadBoardTip);
  const ethToken = settings.chainConfig[activechain]?.eth;
  const [imageError, setImageError] = useState(false);
  const [launchpadFeeKeep, setLaunchpadFeeKeep] = useState<bigint>(99000n);

  useEffect(() => {
    let cancelled = false;
    const cfg = settings.chainConfig[activechain];
    if (!cfg?.router || !cfg?.httpurl) return;
    const pc = createPublicClient({ transport: http(cfg.httpurl) });
    const load = async () => {
      try {
        const res: any = await pc.readContract({
          address: cfg.router as `0x${string}`,
          abi: CrystalRouterAbi as any,
          functionName: 'launchpadParams',
        } as any);
        const raw = Array.isArray(res) ? res[1] : undefined;
        if (raw === undefined || raw === null) return;
        const v = BigInt(raw);
        if (!cancelled && v >= 90000n && v <= 100000n) setLaunchpadFeeKeep(v);
      } catch { }
    };
    load();
    const id = setInterval(load, 300000);
    return () => { cancelled = true; clearInterval(id); };
  }, [activechain]);

  const [priceStats, setPriceStats] = useState({
    ath: 0,
    change5m: 0,
    change1h: 0,
    change6h: 0,
    vol24hUsd: 0,
  });

  const changeBaselineRef = useRef({ p5m: 0, p1h: 0, p6h: 0 });

  useEffect(() => {
    setPriceStats({ ath: 0, change5m: 0, change1h: 0, change6h: 0, vol24hUsd: 0 });
    changeBaselineRef.current = { p5m: 0, p1h: 0, p6h: 0 };
  }, [tokenAddress]);

  useEffect(() => {
    if (!tokenAddress) return;
    return subscribeBackendChannel(tokenAddress, 'stats', (s: any) => {
      const ref = (v: any) => {
        const n = Number(v ?? 0);
        return Number.isFinite(n) && n > 0 ? n : 0;
      };
      changeBaselineRef.current = {
        p5m: ref(s.price_ref_5m),
        p1h: ref(s.price_ref_1h),
        p6h: ref(s.price_ref_6h),
      };
      setPriceStats(prev => ({
        ...prev,
        change5m: Number(s.change_pct_5m ?? 0),
        change1h: Number(s.change_pct_1h ?? 0),
        change6h: Number(s.change_pct_6h ?? 0),
        vol24hUsd: Number(s.volume_usd_24h ?? 0),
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
        changeBaselineRef.current = {
          p5m: ref(s.price_ref_5m),
          p1h: ref(s.price_ref_1h),
          p6h: ref(s.price_ref_6h),
        };
        setPriceStats(prev => ({
          ...prev,
          change5m: Number(s.change_pct_5m ?? 0),
          change1h: Number(s.change_pct_1h ?? 0),
          change6h: Number(s.change_pct_6h ?? 0),
          vol24hUsd: Number(s.volume_usd_24h ?? 0),
        }));
      } catch { }
    };
    load();
    const id = setInterval(load, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [tokenAddress]);

  useEffect(() => {
    const ath = Number(token?.athMarketcap ?? 0);
    if (!Number.isFinite(ath) || ath <= 0) return;
    setPriceStats(prev => (prev.ath === ath ? prev : { ...prev, ath }));
  }, [token?.athMarketcap]);
  const routerAddress = settings.chainConfig[activechain]?.launchpadRouter as `0x${string}` | undefined;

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

  const holderPct = (h: any) => (Number(h?.tokenNet ?? 0) / 1e9) * 100;

  const devAddress = String(token?.dev || token?.creator?.id || '').toLowerCase();

  const sortedHolders = useMemo(() => {
    if (remoteHolders) {
      return remoteHolders.rows.map((h: any) => ({ ...h, percentage: (Number(h.tokenNet ?? 0) / 1e9) * 100 }));
    }
    if (!Array.isArray(holders)) return [];
    const term = holderSearch.trim().toLowerCase();
    const base = term
      ? holders.filter((h: any) => String(h?.address ?? '').toLowerCase().includes(term))
      : holders;
    return [...base]
      .map((h: any) => ({ ...h, percentage: holderPct(h) }))
      .sort((a: any, b: any) => Number(b?.balance ?? 0) - Number(a?.balance ?? 0))
      .slice(0, 50);
  }, [remoteHolders, holders, holderSearch]);

  const holdersTotal = remoteHolders?.total ?? (Array.isArray(holders) ? holders.length : 0);

  const getCurrentMONBalance = useCallback(() => {
    if (!account?.address) return 0;
    const balances = walletTokenBalances[account.address];
    if (!balances) return 0;
    if (ethToken && balances[ethToken]) {
      return Number(balances[ethToken]) / 1e18;
    }
    return 0;
  }, [account?.address, walletTokenBalances, activechain]);

  const walletTokenBalance = useMemo(() => {
    const raw = walletTokenBalances?.[account?.address]?.[token?.id ?? ''];
    return (Number(raw) || 0) / 1e18;
  }, [walletTokenBalances, account?.address, token?.id]);

  const walletMonBalance = useMemo(() => {
    return getCurrentMONBalance();
  }, [getCurrentMONBalance]);

  const handleTradesSort = (field: 'type' | 'amount' | 'tokenAmount' | 'time') => {
    if (tradesSortField === field) {
      setTradesSortDirection(prev => prev === 'desc' ? 'asc' : 'desc');
    } else {
      setTradesSortField(field);
      setTradesSortDirection('desc');
    }
  };

  const handleCurrencySwitch = () => {
    setSelectedCurrency(prev => prev === 'MON' ? 'TOKEN' : 'MON');
    setTradeAmount('');
  };

  const currentCurrency = selectedCurrency === 'MON' ? 'MON' : (token?.symbol || 'TOKEN');
  const currentBalance =
    selectedCurrency === 'MON'
      ? (tradeType === 'buy' ? walletMonBalance : walletTokenBalance * (token?.price || 0))
      : walletTokenBalance;

  const handleMaxClick = () => {
    if (tradeType === 'sell') {
      if (selectedCurrency === 'MON') setTradeAmount(formatTradeAmount(walletTokenBalance * (token?.price || 0)));
      else setTradeAmount(formatTradeAmount(walletTokenBalance));
    } else {
      if (selectedCurrency === 'MON') setTradeAmount(formatTradeAmount(getCurrentMONBalance()));
      else setTradeAmount(formatTradeAmount(walletTokenBalance));
    }
  };

  const handlePercentageClick = (percentage: number) => {
    if (tradeType === 'sell') {
      const base = (walletTokenBalance * percentage) / 100;
      setTradeAmount(formatTradeAmount(selectedCurrency === 'MON' ? base * (token?.price || 0) : base));
    } else {
      const base = selectedCurrency === 'MON' ? walletMonBalance : walletTokenBalance;
      setTradeAmount(formatTradeAmount((base * percentage) / 100));
    }
  };

  const safeSlippagePct = () => {
    const pct = Number(slippagePct);
    if (!Number.isFinite(pct) || pct < 0) return 0;
    return Math.min(pct, 100);
  };

  const slippageDownScale = () =>
    BigInt(Math.max(1, Math.round((1 / (1 + safeSlippagePct() / 100)) * 1e9)));

  const slippageUpScale = () =>
    BigInt(Math.max(1, Math.round((1 + safeSlippagePct() / 100) * 1e9)));

  const curveReserves = (): { native: bigint; tokens: bigint } | null => {
    const native = token?.reserveQuote;
    const tokens = token?.reserveBase;
    if (typeof native !== 'bigint' || typeof tokens !== 'bigint') return null;
    if (native <= 0n || tokens <= 0n) return null;
    if (token?.source !== 'crystal' || token?.status === 'graduated') return null;
    return { native, tokens };
  };

  const quoteExpectedOut = async (isBuy: boolean, amountIn: bigint): Promise<bigint> => {
    const cfg = settings.chainConfig[activechain];
    if (!cfg?.router || !cfg?.httpurl || !tokenAddress || amountIn <= 0n) return 0n;
    try {
      const pc = createPublicClient({ transport: http(cfg.httpurl) });
      const res: any = await pc.simulateContract({
        address: cfg.router as `0x${string}`,
        abi: CrystalRouterAbi as any,
        functionName: isBuy ? 'quoteBuy' : 'quoteSell',
        args: [true, tokenAddress as `0x${string}`, amountIn, 0n],
      });
      const out = Array.isArray(res?.result) ? res.result[1] : undefined;
      return typeof out === 'bigint' && out > 0n ? out : 0n;
    } catch {
      return 0n;
    }
  };

  const minTokensOutForBuy = async (nativeIn: bigint): Promise<bigint> => {
    if (nativeIn <= 0n) return 0n;
    const r = curveReserves();
    if (!r) {
      const quoted = await quoteExpectedOut(true, nativeIn);
      return quoted > 0n ? (quoted * slippageDownScale()) / 1000000000n : 0n;
    }
    const afterFee = (nativeIn * launchpadFeeKeep) / 100000n;
    const newNative = r.native + afterFee;
    if (newNative <= 0n) return 0n;
    const newTokens = ((r.native * r.tokens) + newNative - 1n) / newNative;
    if (newTokens >= r.tokens) return 0n;
    return ((r.tokens - newTokens) * slippageDownScale()) / 1000000000n;
  };

  const minNativeOutForSell = async (tokensIn: bigint): Promise<bigint> => {
    if (tokensIn <= 0n) return 0n;
    const r = curveReserves();
    if (!r) {
      const quoted = await quoteExpectedOut(false, tokensIn);
      return quoted > 0n ? (quoted * slippageDownScale()) / 1000000000n : 0n;
    }
    const newTokens = r.tokens + tokensIn;
    const newNative = ((r.native * r.tokens) + newTokens - 1n) / newTokens;
    if (newNative >= r.native) return 0n;
    const gross = r.native - newNative;
    const afterFee = (gross * launchpadFeeKeep) / 100000n;
    return (afterFee * slippageDownScale()) / 1000000000n;
  };

  const maxNativeInForExactTokens = (tokensOut: bigint, fallback: bigint): bigint => {
    const r = curveReserves();
    if (!r || tokensOut <= 0n || tokensOut >= r.tokens) return fallback;
    const newTokens = r.tokens - tokensOut;
    const newNative = ((r.native * r.tokens) + newTokens - 1n) / newTokens;
    if (newNative <= r.native) return fallback;
    const preFeeIn = newNative - r.native;
    const grossIn = (preFeeIn * 100000n + launchpadFeeKeep - 1n) / launchpadFeeKeep;
    const withSlippage = (grossIn * slippageUpScale()) / 1000000000n;
    return withSlippage > fallback ? fallback : withSlippage;
  };

  const MAX_UINT256 = 115792089237316195423570985008687907853269984665640564039457584007913129639935n;
  const isNadFun = token?.source === 'nadfun';
  const isNadFunV2 = isNadFun && Number(token?.nadfunVersion) === 2;

  const nadFunSlipBps = (pct: string) => {
    const v = Number(pct);
    const safe = Number.isFinite(v) && v >= 0 ? Math.min(v, 100) : 0;
    return BigInt(Math.max(1, Math.floor((100 - safe) * 100)));
  };

  const buildNadFunV2Buy = async (value: bigint) => {
    const cfg = settings.chainConfig[activechain];
    let expOut = 0n;
    try {
      const pc = createPublicClient({ transport: http(cfg.httpurl) });
      expOut = await pc.readContract({
        address: cfg.nadFunV2Router as `0x${string}`,
        abi: NadFunRouterV2Abi as any,
        functionName: 'getAmountOut',
        args: [token.id as `0x${string}`, value, true],
      }) as bigint;
    } catch { }
    const slipBps = nadFunSlipBps(slippagePct);
    const minOut = expOut > 0n ? (expOut * slipBps / 10000n) : 1n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    return {
      target: cfg.nadFunV2Router as `0x${string}`,
      data: encodeFunctionData({
        abi: NadFunRouterV2Abi as any,
        functionName: 'buyWithNative',
        args: [{ amountOutMin: minOut, token: token.id as `0x${string}`, to: account.address as `0x${string}`, deadline }],
      }),
      value,
    };
  };

  const buildNadFunV1Buy = (value: bigint) => {
    const cfg = settings.chainConfig[activechain];
    const contractAddress = token.migrated ? cfg.nadFunDexRouter : cfg.nadFunRouter;
    const fee = launchpadFeeKeep;
    const iva = value * fee / 100000n;
    const vNative = token.reserveQuote + iva;
    const vToken = (((token.reserveQuote * token.reserveBase) + vNative - 1n) / vNative);
    const output = (token.reserveBase - vToken) * slippageDownScale() / 1000000000n;

    const actions: any = [];
    actions.push(encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: [cfg.eth, 9900n, contractAddress, 100n, encodeFunctionData({
        abi: NadFunAbi,
        functionName: 'buy',
        args: [{
          amountOutMin: BigInt(output),
          token: token.id as `0x${string}`,
          to: account.address as `0x${string}`,
          deadline: 0n,
        }],
      })],
    }));
    actions.push(encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: [cfg.eth, 10000n, cfg.feeAddress, 0n, '0x'],
    }));
    return {
      target: cfg.zeroXSettler as `0x${string}`,
      data: encodeFunctionData({
        abi: zeroXAbi,
        functionName: 'execute',
        args: [{
          recipient: account.address as `0x${string}`,
          buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
          minAmountOut: BigInt(0n),
        }, actions, '0x0000000000000000000000000000000000000000000000000000000000000000'],
      }),
      value,
    };
  };

  const buildNadFunV2Sell = async (amountIn: bigint, onPermit?: () => void) => {
    const cfg = settings.chainConfig[activechain];
    const router = cfg.nadFunV2Router as `0x${string}`;
    const sellToken = token.id as `0x${string}`;
    const owner = account.address as `0x${string}`;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
    const slipBps = nadFunSlipBps(slippagePct);
    const erc20MinAbi = [
      { name: 'allowance', type: 'function', stateMutability: 'view', inputs: [{ name: 'o', type: 'address' }, { name: 's', type: 'address' }], outputs: [{ type: 'uint256' }] },
      { name: 'nonces', type: 'function', stateMutability: 'view', inputs: [{ name: 'o', type: 'address' }], outputs: [{ type: 'uint256' }] },
    ] as const;
    const pc = createPublicClient({ transport: http(cfg.httpurl) });

    let expOut = 0n;
    try {
      expOut = await pc.readContract({
        address: router, abi: NadFunRouterV2Abi as any, functionName: 'getAmountOut', args: [sellToken, amountIn, false],
      }) as bigint;
    } catch { }
    const amountOutMin = expOut > 0n ? (expOut * slipBps / 10000n) : 1n;

    let allowance = 0n;
    try {
      allowance = await pc.readContract({
        address: sellToken, abi: erc20MinAbi, functionName: 'allowance', args: [owner, router],
      }) as bigint;
    } catch { }

    if (allowance >= amountIn) {
      return {
        target: router,
        data: encodeFunctionData({
          abi: NadFunRouterV2Abi as any,
          functionName: 'sellToNative',
          args: [{ amountIn, amountOutMin, token: sellToken, to: owner, deadline }],
        }),
        value: 0n,
      };
    }

    if (!signTypedDataAsync) throw new Error('Token approval is required but signing is unavailable');
    onPermit?.();

    let nonce = 0n;
    try {
      nonce = await pc.readContract({
        address: sellToken, abi: erc20MinAbi, functionName: 'nonces', args: [owner],
      }) as bigint;
    } catch { }

    const signature = await signTypedDataAsync({
      domain: { name: token.name, version: '1', chainId: activechain, verifyingContract: sellToken },
      types: {
        Permit: [
          { name: 'owner', type: 'address' },
          { name: 'spender', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
      primaryType: 'Permit',
      message: { owner, spender: router, value: MAX_UINT256, nonce, deadline },
    });
    const sigHex = signature.slice(2);
    const r = (`0x${sigHex.slice(0, 64)}`) as `0x${string}`;
    const s = (`0x${sigHex.slice(64, 128)}`) as `0x${string}`;
    const v = Number(`0x${sigHex.slice(128, 130)}`);

    return {
      target: router,
      data: encodeFunctionData({
        abi: NadFunRouterV2Abi as any,
        functionName: 'sellToNativeWithPermit',
        args: [{ amountIn, amountOutMin, amountAllowance: MAX_UINT256, token: sellToken, to: owner, deadline, v, r, s }],
      }),
      value: 0n,
    };
  };

  const buildNadFunV1Sell = async (amountTokenWei: bigint, onPermit?: () => void) => {
    const cfg = settings.chainConfig[activechain];
    const actions: any = [];
    const inputAmountWei = BigInt(Math.floor(Number(amountTokenWei) * token.price * (1 - Number(slippagePct) / 100)));
    const settler = cfg.zeroXSettler as `0x${string}`;
    const sellToken = token.id as `0x${string}`;
    const sellContractAddress = cfg.nadFunRouter;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);

    if ((token?.allowances?.[account.address.toLowerCase()]?.allowance || 0n) < amountTokenWei) {
      if (!signTypedDataAsync) throw new Error('Token approval is required but signing is unavailable');
      onPermit?.();
      const nonce = token?.allowances?.[account.address.toLowerCase()]?.nonce ?? 0n;
      const signature = await signTypedDataAsync({
        domain: { name: token.name, version: '1', chainId: activechain, verifyingContract: sellToken },
        types: {
          Permit: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'nonce', type: 'uint256' },
            { name: 'deadline', type: 'uint256' },
          ],
        },
        primaryType: 'Permit',
        message: {
          owner: account.address,
          spender: cfg.zeroXAllowanceHolder,
          value: MAX_UINT256,
          nonce,
          deadline,
        },
      });
      const sigHex = signature.slice(2);
      const r = (`0x${sigHex.slice(0, 64)}`) as `0x${string}`;
      const s = (`0x${sigHex.slice(64, 128)}`) as `0x${string}`;
      const v = Number(`0x${sigHex.slice(128, 130)}`);
      actions.push(encodeFunctionData({
        abi: zeroXActionsAbi,
        functionName: 'BASIC',
        args: ['0x0000000000000000000000000000000000000000', 0n, cfg.balancegetter, 0n, encodeFunctionData({
          abi: CrystalDataHelperAbi,
          functionName: 'tryPermit',
          args: [sellToken, account.address as `0x${string}`, cfg.zeroXAllowanceHolder, MAX_UINT256, deadline, v, r, s],
        })],
      }));
    }

    actions.push(encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: ['0x0000000000000000000000000000000000000000', 0n, cfg.balancegetter, 0n, encodeFunctionData({
        abi: zeroXActionsAbi,
        functionName: 'nadFunExactInSell',
        args: [cfg.zeroXAllowanceHolder, account.address as `0x${string}`, sellContractAddress, amountTokenWei, inputAmountWei, sellToken, settler, deadline],
      })],
    }));
    actions.push(encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: [cfg.eth, 100n, cfg.feeAddress, 0n, '0x'],
    }));
    actions.push(encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: [cfg.eth, 10000n, account.address as `0x${string}`, 0n, '0x'],
    }));

    return {
      target: cfg.zeroXAllowanceHolder as `0x${string}`,
      data: encodeFunctionData({
        abi: zeroXActionsAbi,
        functionName: 'exec',
        args: [cfg.balancegetter, sellToken, MAX_UINT256, settler, encodeFunctionData({
          abi: zeroXAbi,
          functionName: 'execute',
          args: [{
            recipient: account.address as `0x${string}`,
            buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
            minAmountOut: BigInt(0n),
          }, actions, '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc'],
        })],
      }),
      value: 0n,
    };
  };

  const predictedOutput = useMemo(() => {
    const amt = parseFloat(tradeAmount);
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const r = curveReserves();

    if (tradeType === 'buy') {
      if (currentCurrency !== 'MON') {
        const tokensOut = BigInt(Math.round(amt * 1e18));
        if (r) {
          if (tokensOut >= r.tokens) return null;
          const newTokens = r.tokens - tokensOut;
          const newNative = ((r.native * r.tokens) + newTokens - 1n) / newTokens;
          if (newNative <= r.native) return null;
          const preFeeIn = newNative - r.native;
          const grossIn = (preFeeIn * 100000n + launchpadFeeKeep - 1n) / launchpadFeeKeep;
          return Number(grossIn) / 1e18;
        }
        const px = Number(token?.price ?? 0);
        return px > 0 ? amt * px : null;
      }
      const nativeIn = BigInt(Math.round(amt * 1e18));
      if (r) {
        const afterFee = (nativeIn * launchpadFeeKeep) / 100000n;
        const newNative = r.native + afterFee;
        if (newNative <= 0n) return null;
        const newTokens = ((r.native * r.tokens) + newNative - 1n) / newNative;
        if (newTokens >= r.tokens) return null;
        return Number(r.tokens - newTokens) / 1e18;
      }
      const price = Number(token?.price ?? 0);
      return price > 0 ? amt / price : null;
    }

    const tokensIn = selectedCurrency === 'MON'
      ? (Number(token?.price ?? 0) > 0 ? amt / Number(token.price) : 0)
      : amt;
    if (!Number.isFinite(tokensIn) || tokensIn <= 0) return null;
    const tokensInWei = BigInt(Math.round(tokensIn * 1e18));
    if (r) {
      const newTokens = r.tokens + tokensInWei;
      const newNative = ((r.native * r.tokens) + newTokens - 1n) / newTokens;
      if (newNative >= r.native) return null;
      const gross = r.native - newNative;
      return Number((gross * launchpadFeeKeep) / 100000n) / 1e18;
    }
    const price = Number(token?.price ?? 0);
    return price > 0 ? tokensIn * price : null;
  }, [tradeAmount, tradeType, currentCurrency, selectedCurrency, token?.reserveBase, token?.reserveQuote, token?.price, token?.source, token?.status, launchpadFeeKeep, slippagePct]);

  const isExactOutputBuy = tradeType === 'buy' && currentCurrency !== 'MON';
  const previewUnit = isExactOutputBuy ? 'MON' : (tradeType === 'buy' ? (token?.symbol || 'TOKEN') : 'MON');
  const outputPlaceholder = `- ${previewUnit}`;

  const formatPreview = (n: number) =>
    previewUnit === 'MON' ? `${n.toFixed(4)} MON` : `${formatNumber(n)} ${previewUnit}`;

  const previewBound = predictedOutput === null
    ? null
    : isExactOutputBuy
      ? predictedOutput * (1 + safeSlippagePct() / 100)
      : isNadFun
        ? predictedOutput * (1 - safeSlippagePct() / 100)
        : predictedOutput * (1 / (1 + safeSlippagePct() / 100));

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

  const handleTrade = async () => {
    if (!tradeAmount || !account.connected || !token || !sendUserOperationAsync || !routerAddress) {
      setpopup?.(4);
      return;
    }

    const targetChainId = settings.chainConfig[activechain]?.chainId || activechain;
    if (account.chainId !== targetChainId) {
      setChain();
      return;
    }

    const parsedAmount = parseFloat(tradeAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;

    const txId = `detail-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

    try {
      setIsSigning(true);

      if (tradeType === 'buy') {
        showLoadingPopup(txId, {
          title: t('boardSendingTx'),
          subtitle: `${t('boardBuying')} ${tradeAmount} ${currentCurrency} ${t('boardWorthOf')} ${token.symbol}`,
          amount: tradeAmount,
          amountUnit: currentCurrency,
        });
        let uo;
        let value;
        if (currentCurrency == 'MON') {
          value = BigInt(Math.round(parsedAmount * 1e18));

          if (isNadFunV2) {
            uo = await buildNadFunV2Buy(value);
          } else if (isNadFun) {
            uo = buildNadFunV1Buy(value);
          } else {
            uo = {
              target: routerAddress as `0x${string}`,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'buy',
                args: [true, tokenAddress as `0x${string}`, value, await minTokensOutForBuy(value)],
              }),
              value,
            };
          }
        }
        else {
          const tokenAmount = BigInt(Math.round(parsedAmount * 1e18));
          const rawMon = walletTokenBalances?.[account.address]?.[ethToken];
          const monBalance = typeof rawMon === 'bigint' ? rawMon / 2n : 0n;

          if (isNadFun) {
            let nativeIn = 0n;
            if (isNadFunV2) {
              try {
                const cfg = settings.chainConfig[activechain];
                const pc = createPublicClient({ transport: http(cfg.httpurl) });
                nativeIn = await pc.readContract({
                  address: cfg.nadFunV2Router as `0x${string}`,
                  abi: NadFunRouterV2Abi as any,
                  functionName: 'getAmountIn',
                  args: [token.id as `0x${string}`, tokenAmount, true],
                }) as bigint;
              } catch { }
            }
            if (nativeIn <= 0n && token?.price > 0) {
              nativeIn = BigInt(Math.floor(Number(tokenAmount) * token.price));
            }
            if (nativeIn <= 0n) {
              const reason = t('boardQuoteFailed');
              updatePopup(txId, { title: t('boardBuyFailed'), subtitle: reason, variant: 'error', isLoading: false });
              return;
            }
            value = (nativeIn * slippageUpScale()) / 1000000000n;
            if (value > monBalance) value = monBalance;
            uo = isNadFunV2 ? await buildNadFunV2Buy(value) : buildNadFunV1Buy(value);
          } else {
            value = maxNativeInForExactTokens(tokenAmount, monBalance)
            uo = {
              target: routerAddress as `0x${string}`,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'buy',
                args: [false, tokenAddress as `0x${string}`, value, tokenAmount],
              }),
              value,
            };
          }
        }

        updatePopup(txId, {
          title: t('boardConfirmingTx'),
          subtitle: `${t('boardBuying')} ${tradeAmount} ${currentCurrency} ${t('boardWorthOf')} ${token.symbol}`,
          variant: 'info',
        });

        await sendUserOperationAsync(
          { uo },
          0n,
          BigInt(Math.round(Math.min(Math.max(parseFloat(tipAmount) || 0, 0), 10000) * 1e9)),
        );

        updatePopup(txId, {
          title: `${t('boardBought')} ${token.symbol}`,
          subtitle: `${t('boardSpent')} ${tradeAmount} ${currentCurrency}`,
          variant: 'success',
          isLoading: false,
        });
      } else {
        const isMonInput = selectedCurrency === 'MON';
        const tokenPrice = token?.price || 0;
        const tokensToSell = isMonInput ? (tokenPrice > 0 ? parsedAmount / tokenPrice : 0) : parsedAmount;
        const rawBalance = BigInt(walletTokenBalances?.[account?.address]?.[token?.id ?? ''] ?? 0);

        if (!Number.isFinite(tokensToSell) || tokensToSell <= 0 || rawBalance <= 0n) {
          const reason = rawBalance <= 0n ? t('boardNoBalanceToSell') : t('boardEnterValidAmount');
          showLoadingPopup(txId, { title: t('boardSellFailed'), subtitle: reason });
          updatePopup(txId, { title: t('boardSellFailed'), subtitle: reason, variant: 'error', isLoading: false });
          return;
        }

        showLoadingPopup(txId, {
          title: t('boardSendingTx'),
          subtitle: isMonInput ? `${t('boardSellingFor')} ${tradeAmount} MON` : `${t('boardSelling')} ${tradeAmount} ${token.symbol}`,
          amount: tradeAmount,
          amountUnit: isMonInput ? 'MON' : token.symbol,
        });

        let amountTokenWei = BigInt(Math.round(tokensToSell * 1e18));
        if (amountTokenWei > rawBalance) amountTokenWei = rawBalance;

        updatePopup(txId, {
          title: t('boardConfirmingSell'),
          subtitle: isMonInput ? `${t('boardSellingFor')} ${tradeAmount} MON` : `${t('boardSelling')} ${tradeAmount} ${token.symbol}`,
          variant: 'info',
        });

        const notifyPermit = () => updatePopup(txId, {
          title: t('boardApproveInWallet'),
          subtitle: t('boardApproveHint'),
          variant: 'info',
        });

        const sellUo = isNadFunV2
          ? await buildNadFunV2Sell(amountTokenWei, notifyPermit)
          : isNadFun
            ? await buildNadFunV1Sell(amountTokenWei, notifyPermit)
            : {
              target: routerAddress as `0x${string}`,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'sell',
                args: [true, tokenAddress as `0x${string}`, amountTokenWei, await minNativeOutForSell(amountTokenWei)],
              }),
              value: 0n,
            };

        await sendUserOperationAsync(
          { uo: sellUo },
          0n,
          BigInt(Math.round(Math.min(Math.max(parseFloat(tipAmount) || 0, 0), 10000) * 1e9)),
        );

        updatePopup(txId, {
          title: `${t('boardSold')} ${token.symbol}`,
          subtitle: t('boardReceivedMon'),
          variant: 'success',
          isLoading: false,
        });
      }

      setTradeAmount('');
    } catch (e: any) {
      console.error(e);
      const raw = String(e?.shortMessage || e?.message || '');
      const cancelled =
        e?.code === 4001 ||
        /user rejected|user denied|rejected the request|denied transaction|action_rejected/i.test(raw);
      updatePopup(txId, {
        title: cancelled ? t('boardTxCancelled') : 'Transaction failed',
        subtitle: cancelled ? '' : (e?.shortMessage || raw.split('\n')[0] || 'Please try again.'),
        variant: cancelled ? 'info' : 'error',
        confirmed: true,
        isLoading: false,
      });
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
    return false;
  };

  useEffect(() => setSelectedCurrency(tradeType === 'buy' ? 'MON' : 'TOKEN'), [tradeType]);

  if (loading) {
    return (
      <div className="detail-loading">
        <div className="detail-loading-spinner" />
        <span>{t('boardLoadingToken')}</span>
      </div>
    );
  }

  const getSortedTrades = () => {
    if (!tradesSortField) return trades;

    return [...trades].sort((a: any, b: any) => {
      let comparison = 0;

      switch (tradesSortField) {
        case 'type':
          comparison = a.isBuy === b.isBuy ? 0 : a.isBuy ? -1 : 1;
          break;
        case 'amount':
          comparison = a.nativeAmount - b.nativeAmount;
          break;
        case 'tokenAmount':
          comparison = a.tokenAmount - b.tokenAmount;
          break;
        case 'time':
          comparison = a.timestamp - b.timestamp;
          break;
        default:
          return 0;
      }

      return tradesSortDirection === 'desc' ? -comparison : comparison;
    });
  };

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

  if (!token) {
    return (
      <div className="detail-error">
        <h2>{t('boardTokenNotFound')}</h2>
        <button onClick={() => navigate('/launchpad')} className="detail-back-button">
          {t('boardBackToBoard')}
        </button>
      </div>
    );
  }

  const bondingProgress = deriveBondingProgress(token)
    ?? Math.min(Math.max(Number(token.bondingPercentage ?? 0), 0) * 100, 100);

  return (
    <div className="detail-container">
      <div className="detail-main">
        <div onClick={() => navigate('/launchpad')} className="detail-back-button">
          ← {t('boardBack')}
        </div>

        <div className="detail-header">
          <div className="detail-token-header">
            {token.image && !imageError ? (
              <img
                src={token.image}
                className="detail-token-image"
                onError={() => setImageError(true)}
                alt={token.symbol}
              />
            ) : (
              <div
                className="detail-token-image"
                style={{
                  width: '90px',
                  height: '90px',
                  backgroundColor: 'rgb(6,6,6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: token.symbol.length <= 3 ? '3rem' : '2.5rem',
                  fontWeight: '200',
                  color: '#ffffff',
                  letterSpacing: token.symbol.length > 3 ? '-1px' : '0',
                  borderRadius: '8px',
                }}
              >
                {token.symbol.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="detail-token-info">
              <div className="detail-token-name-row">
                <h1 className="detail-token-name">{token.name}</h1>
                <span className="detail-token-age"><LiveTimeAgo timestamp={token.created} compact /></span>
              </div>
              <div className="detail-token-symbol">
                <span>{token.symbol}</span>
                <CopyableAddress address={token.id ?? tokenAddress ?? null} className="detail-token-ca" />
              </div>
              <div className="detail-token-meta">
                <CopyableAddress address={token.creator?.id ?? null} className="detail-meta-address" labelPrefix={`${t('boardCreatedBy')} `} />
              </div>
              {socialLinks.length > 0 && (
                <div className="detail-token-socials">
                  {socialLinks.map(({ kind, url }) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="detail-social-link"
                      aria-label={kind}
                    >
                      {SOCIAL_ICONS[kind]}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="detail-quick-stats">
            <div className="detail-stat">
              <div className="detail-stat-label">{t('boardMarketCap')}</div>
              <div className="detail-stat-value">{formatPrice(token.marketCap * monUsdPrice)}</div>
            </div>
            <div className="detail-stat">
              <div className="detail-stat-label">{t('boardAth')}</div>
              <div className="detail-stat-value">{formatPrice(priceStats.ath * monUsdPrice)}</div>
            </div>
          </div>
        </div>

        <div className="detail-content">
          <div className="detail-chart-section">
            <MemeChart
              token={token}
              data={chartData}
              selectedInterval={selectedInterval}
              setSelectedInterval={setSelectedInterval}
              realtimeCallbackRef={realtimeCallbackRef}
              monUsdPrice={monUsdPrice}
              tradehistory={trades}
              address={account.address}
              devAddress={devAddress}
              trackedAddresses={[account.address]}
              selectedIntervalRef={selectedIntervalRef}
            />
          </div>

          <div className="detail-info-grid">
            <div className="detail-info-section">
              <div className="detail-tabs-header" data-active={activeTab}>
                <div className="detail-tabs-header-tabs">
                  <button
                    className={`detail-tab ${activeTab === 'trades' ? 'active' : ''}`}
                    onClick={() => setActiveTab('trades')}
                  >
                    {t('boardTrades')}
                  </button>
                  <button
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
                <div className="detail-trades-section">
                  <div className="detail-trades-table">
                    <div className="detail-trades-table-header">
                      <div className="detail-trades-header-cell">{t('boardAccount')}</div>
                      <div
                        className={`detail-trades-header-cell sortable ${tradesSortField === 'type' ? 'active' : ''}`}
                        onClick={() => handleTradesSort('type')}
                      >
                        {t('boardType')}
                        {tradesSortField === 'type' && (
                          <span className={`detail-trades-sort-arrow ${tradesSortDirection}`}>
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                              <path d="M5 7L2 3H8L5 7Z" />
                            </svg>
                          </span>
                        )}
                      </div>
                      <div
                        className={`detail-trades-header-cell sortable ${tradesSortField === 'amount' ? 'active' : ''}`}
                        onClick={() => handleTradesSort('amount')}
                      >
                        {t('boardAmount')} (MON)
                        {tradesSortField === 'amount' && (
                          <span className={`detail-trades-sort-arrow ${tradesSortDirection}`}>
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                              <path d="M5 7L2 3H8L5 7Z" />
                            </svg>
                          </span>
                        )}
                      </div>
                      <div
                        className={`detail-trades-header-cell sortable ${tradesSortField === 'tokenAmount' ? 'active' : ''}`}
                        onClick={() => handleTradesSort('tokenAmount')}
                      >
                        {t('boardAmount')} ({token.symbol})
                        {tradesSortField === 'tokenAmount' && (
                          <span className={`detail-trades-sort-arrow ${tradesSortDirection}`}>
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                              <path d="M5 7L2 3H8L5 7Z" />
                            </svg>
                          </span>
                        )}
                      </div>
                      <div
                        className={`detail-trades-header-cell sortable ${tradesSortField === 'time' ? 'active' : ''}`}
                        onClick={() => handleTradesSort('time')}
                      >
                        {t('boardTime')}
                        {tradesSortField === 'time' && (
                          <span className={`detail-trades-sort-arrow ${tradesSortDirection}`}>
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                              <path d="M5 7L2 3H8L5 7Z" />
                            </svg>
                          </span>
                        )}
                      </div>
                      <div className="detail-trades-header-cell">{t('boardTxn')}</div>
                    </div>

                    <div className="detail-trades-body">
                      {getSortedTrades().length === 0 && (
                        <div className="detail-trades-empty">{t('boardNoTrades')}</div>
                      )}
                      {getSortedTrades().map((trade: any) => (
                        <div key={trade.id} className={`detail-trades-row ${trade.isBuy ? 'buy' : 'sell'}`}>
                          <div className="detail-trades-col detail-trades-account">
                            <div className="detail-trades-avatar">
                              <img src={defaultPfp} alt="Avatar" />
                            </div>
                            <span className="detail-trades-address">
                              {String(trade.caller ?? '').toLowerCase() === devAddress ? (
                                <>
                                  {String(trade.caller ?? '').slice(0, 6)}...{String(trade.caller ?? '').slice(-4)}
                                  <span className="detail-trades-dev-tag">({t('boardDev')})</span>
                                </>
                              ) : (
                                `${String(trade.caller ?? '').slice(0, 6)}...${String(trade.caller ?? '').slice(-4)}`
                              )}
                            </span>
                          </div>
                          <div className={`detail-trades-col detail-trades-type ${trade.isBuy ? 'buy' : 'sell'}`}>
                            {trade.isBuy ? 'Buy' : 'Sell'}
                          </div>
                          <div className="detail-trades-col">{Number(trade.nativeAmount ?? 0).toFixed(3)}</div>
                          <div className={`detail-trades-col ${trade.isBuy ? 'buy' : 'sell'}`}>
                            {formatNumber(trade.tokenAmount)}
                          </div>
                          <div className="detail-trades-col detail-trades-time">
                            {formatTimeAgo(trade.timestamp)}
                          </div>
                          <div className="detail-trades-col detail-trades-txn">
                            <button
                              className="detail-trades-txn-link"
                              onClick={() => { const raw = String(trade.id ?? ''); const cut = raw.indexOf('-'); const h = cut > 0 ? raw.slice(0, cut) : raw; if (h) window.open(`${explorer}/tx/${h}`, '_blank'); }}
                              aria-label={t('boardViewTx')}
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="detail-holders-section">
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
                              {formatNumber(Number(holder.balance ?? holder.tokenNet ?? 0))} {token.symbol}
                            </span>
                            <span className="detail-holder-percentage-badge">
                              {holder.percentage.toFixed(2)}%
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="detail-no-holders-main">
                        <div className="detail-no-holders-icon">👥</div>
                        <span>{holderSearch.trim() ? t('boardNoHolderMatch') : t('boardNoHolders')}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="detail-stats-bar">
        <div className="detail-stat-item">
          <div className="detail-stat-label">{t('boardVol24h')}</div>
          <div className={`detail-stat-value ${(priceStats.vol24hUsd === 0) ? 'detail-stat-neutral' : ''}`}>
            ${formatNumber(priceStats.vol24hUsd)}
          </div>
        </div>
        <div className="detail-stat-item">
          <div className="detail-stat-label">{t('boardPrice')}</div>
          <div className={`detail-stat-value ${(currentPrice === 0) ? 'detail-stat-neutral' : ''}`}>
            {formatPrice(currentPrice * monUsdPrice)}
          </div>
        </div>
        <div className="detail-stat-item">
          <div className="detail-stat-label">{t('boardPrice')} MON</div>
          <div className={`detail-stat-value ${(currentPrice === 0) ? 'detail-stat-neutral' : ''}`}>
            {formatSubscript(currentPrice.toFixed(12).replace(/(\.\d*?[1-9])0+$/, '$1'))}
          </div>
        </div>
        <div className="detail-stat-item">
          <div className="detail-stat-label">5m</div>
          <div className={`detail-stat-value ${change5m > 0 ? 'detail-stat-positive' : change5m < 0 ? 'detail-stat-negative' : 'detail-stat-neutral'}`}>
            {change5m > 0 ? '+' : ''}{change5m.toFixed(2)}%
          </div>
        </div>
        <div className="detail-stat-item">
          <div className="detail-stat-label">1h</div>
          <div className={`detail-stat-value ${change1h > 0 ? 'detail-stat-positive' : change1h < 0 ? 'detail-stat-negative' : 'detail-stat-neutral'}`}>
            {change1h > 0 ? '+' : ''}{change1h.toFixed(2)}%
          </div>
        </div>
        <div className="detail-stat-item">
          <div className="detail-stat-label">6h</div>
          <div className={`detail-stat-value ${change6h > 0 ? 'detail-stat-positive' : change6h < 0 ? 'detail-stat-negative' : 'detail-stat-neutral'}`}>
            {change6h > 0 ? '+' : ''}{change6h.toFixed(2)}%
          </div>
        </div>
      </div>

      <div className="detail-trading-panel-container">
        <div className="detail-trading-panel">
          <div className="detail-trade-header">
            <button className={`detail-trade-tab ${tradeType === 'buy' ? 'active' : ''}`} onClick={() => { setTradeType('buy'); setTradeAmount(''); }}>
              Buy
            </button>
            <button className={`detail-trade-tab ${tradeType === 'sell' ? 'active' : ''}`} onClick={() => { setTradeType('sell'); setTradeAmount(''); }}>
              Sell
            </button>
          </div>

          <div className="detail-trade-form">
            <div className="detail-trade-input-group">
              <div className="detail-balance-info">
                <button
                  className="detail-currency-switch-button"
                  onClick={handleCurrencySwitch}
                >
                  {t('boardSwitchTo')} {selectedCurrency === 'MON' ? (token?.symbol || 'TOKEN') : 'MON'}
                </button>
                <span>
                  {t('boardBalance')} {formatNumber(currentBalance)} {currentCurrency}
                </span>
              </div>
              <div className="detail-trade-input-wrapper">
                <input
                  type="decimal"
                  placeholder="0.00"
                  value={tradeAmount}
                  onChange={(e) => setTradeAmount(e.target.value)}
                  className="detail-trade-input"
                />
                <span className="detail-trade-unit">{currentCurrency}</span>
              </div>

              <div className="detail-preset-buttons">
                <div className="detail-preset-buttons-right">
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
                      <span className="detail-slippage-chip-value">{slippagePct}%</span>
                    </button>
                    {slippageTooltipVisible && (
                      <div className="wallet-popup-hover-tooltip detail-slippage-tooltip">{t('boardTradeSettings')}</div>
                    )}
                  </span>
                  {tradeType === 'buy' ? (
                    <>
                      {['1', '10', '100'].map(a => (
                        <button key={a} onClick={() => setTradeAmount(a)} className="detail-preset-button">{a} MON</button>
                      ))}
                      <button onClick={handleMaxClick} className="detail-preset-button">{t('boardMax')}</button>
                    </>
                  ) : (
                    ['25', '50', '75', '100'].map(p => (
                      <button key={p} onClick={() => handlePercentageClick(Number(p))} className="detail-preset-button">{p}%</button>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="detail-output-preview">
              <div className="detail-output-row">
                <span>{isExactOutputBuy ? t('boardYouPay') : t('boardYouReceive')}</span>
                <span className="detail-output-value">
                  {predictedOutput === null ? outputPlaceholder : formatPreview(predictedOutput)}
                </span>
              </div>
              <div className="detail-output-row detail-output-sub">
                <span>{isExactOutputBuy ? t('boardMaxPaid') : t('boardMinReceived')}</span>
                <span>
                  {previewBound === null ? outputPlaceholder : formatPreview(previewBound)}
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                if (!account.connected) {
                  walletPopup.showConnectionError();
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

        <div className="detail-trading-panel">
          <div className="detail-trade-stats">
            <div className="detail-stat-row">
              <span>{t('boardPosition')}</span>
              <span>
                {formatNumber(walletTokenBalance)} {token.symbol}
              </span>
            </div>
          </div>
        </div>

        <div className="detail-trading-panel">
          <div className="detail-bonding-section">
            <h4>{t('boardBondingProgress')}</h4>
            <div className="detail-bonding-chart">
              <div className="detail-bonding-circle">
                <svg viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" fill="none" stroke="rgb(240, 103, 103)" strokeWidth="8" />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke="rgb(67, 254, 154)"
                    strokeWidth="8"
                    strokeDasharray={`${(bondingProgress / 100) * 251} 251`}
                    strokeLinecap="butt"
                    transform="rotate(-90 50 50)"
                  />
                </svg>
                <div className="detail-bonding-circle-label">
                  <div className="detail-bonding-circle-percentage">{bondingProgress.toFixed(1)}%</div>
                  <div className="detail-bonding-circle-sublabel">
                    {token.status === 'graduated' ? t('boardGraduated') : t('boardBonded')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {isChatModalOpen && (
        <div className="detail-chat-modal-overlay" onClick={() => setIsChatModalOpen(false)}>
          <div className="detail-chat-modal" onClick={(e) => e.stopPropagation()}>
            <button className="detail-chat-modal-close" onClick={() => setIsChatModalOpen(false)}>
              ×
            </button>

            <div className="detail-chat-modal-content">
              <h3>token groupchat now available</h3>
              <p>chat with friends, share coins, and discover alpha all in one place.</p>

              <div className="detail-chat-qr-section">
                <div className="detail-chat-qr-code">
                  <div className="detail-qr-placeholder">
                    <div className="detail-qr-pattern" />
                    <div className="detail-qr-center">📱</div>
                  </div>
                </div>
                <span className="detail-chat-scan-text">scan to download</span>
              </div>

              <button className="detail-chat-learn-more">learn more</button>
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