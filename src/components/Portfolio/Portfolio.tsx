import { useLanguage } from '../../contexts/LanguageContext';
import { Eye, Search, Eye as EyeIcon, Edit2, Plus, ExternalLink } from 'lucide-react';
import VolumeTierBadge from '../VolumeTier/VolumeTierBadge';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Overlay from '../Loading/LoadingComponent';
import PortfolioGraph from './PortfolioGraph/PortfolioGraph';
import walleticon from '../../assets/wallet_icon.svg';

import OrderCenter from '../OrderCenter/OrderCenter';
// parked: renders placeholder counts and a points multiplier the engine does not pay
// import ReferralSidebar from './ReferralSidebar/ReferralSidebar';
import cheveron from '../../assets/chevron_arrow.png'
import { useSharedContext } from '../../contexts/SharedContext';
import { privateKeyToAccount } from 'viem/accounts';
import { formatCommas } from '../../utils/numberDisplayFormat';
import txErrorMessage from '../../utils/txErrorMessage';
import { settings } from '../../settings';
import { CrystalDataHelperAbi } from '../../abis/CrystalDataHelperAbi';
import './Portfolio.css';
import { TrenchesPnlChart } from './TrenchesPnlChart';

export { TrenchesPnlChart };
import copy from '../../assets/copy.svg'
import closebutton from '../../assets/close_button.png'
import monadicon from '../../assets/monadlogo.svg';
import key from '../../assets/key.svg';
import trash from '../../assets/trash.svg';
import { createPortal } from 'react-dom';
import { showLoadingPopup, updatePopup } from '../MemeTransactionPopup/MemeTransactionPopupManager';
import './Portfolio.css'
import circle from '../../assets/circle_handle.png'
import PortfolioBalance from './PortfolioBalance';
import PredictPortfolio from './PredictPortfolio';
import useSpotPortfolio from '../../hooks/useSpotPortfolio';
import normalizeTicker from '../../utils/normalizeTicker';
import { useNavigate } from 'react-router-dom';
import { readContracts } from '@wagmi/core';
import { config } from '../../wagmi.ts';
import { SellPopup } from '../MemeInterface/MemeOrderCenter/MemeOrderCenter';

const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  offset?: number;
}> = ({ content, children, position = 'top', offset = 0}) => {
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
        top = rect.top + scrollY - tooltipRect.height - 25;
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

    const Perpetuals = 10;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (position === 'top' || position === 'bottom') {
      left = Math.min(
        Math.max(left, Perpetuals + tooltipRect.width / 2),
        viewportWidth - Perpetuals - tooltipRect.width / 2,
      );
    } else {
      top = Math.min(
        Math.max(top, Perpetuals),
        viewportHeight - Perpetuals - tooltipRect.height,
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
      {shouldRender && createPortal(
        <div
          ref={tooltipRef}
          className={`tooltip tooltip-${position} ${isVisible ? 'tooltip-entering' : isLeaving ? 'tooltip-leaving' : ''}`}
          style={{
            position: 'absolute',
            top: `${tooltipPosition.top-offset}px`,
            left: `${tooltipPosition.left}px`,
            transform: `${position === 'top' || position === 'bottom'
              ? 'translateX(-50%)'
              : position === 'left' || position === 'right'
                ? 'translateY(-50%)'
                : 'none'} scale(${isVisible ? 1 : 0})`,
            opacity: isVisible ? 1 : 0,
            zIndex: 9999,
            pointerEvents: 'none',
            transition: 'opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1), transform 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
            willChange: 'transform, opacity'
          }}
        >
          <div className="tooltip-content">
            {content}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

type SortDirection = 'asc' | 'desc';

interface SortConfig {
  column: string;
  direction: SortDirection;
}

interface TokenType {
  address: string;
  symbol: string;
  decimals: bigint;
  name: string;
  ticker: string;
  image: string;
}

interface TradesByMarket {
  [key: string]: any[];
}

interface Position {
  tokenId: string;
  symbol?: string;
  name?: string;
  metadataCID?: string;
  imageUrl?: string;
  boughtTokens: number;
  soldTokens: number;
  spentNative: number;
  receivedNative: number;
  remainingTokens: number;
  remainingPct: number;
  pnlNative: number;
  realizedNative?: number;
  unrealizedNative?: number;
  lastTradeTs?: number;
  lastPrice?: number;
  source?: 'nadfun' | 'crystal' | string;
  status?: 'new' | 'graduating' | 'graduated';
  bondingPercentage?: number;
}
interface WalletDragItem {
  address: string;
  privateKey: string;
  name?: string;
  balance: number;
  index: number;
  sourceZone?: 'source' | 'destination';
}
interface PortfolioProps {
  orders: any[];
  tradehistory: any[];
  trades: TradesByMarket;
  canceledorders: any[];
  tokenList: TokenType[];
  router: any;
  address: string;
  proxyWallet: string | null;
  isBlurred: any;
  setIsBlurred: any;
  onMarketSelect: any;
  setSendTokenIn: any;
  setpopup: (value: number) => void;
  tokenBalances: any;
  totalAccountValue: number | null;
  setTotalVolume: (volume: number) => void;
  totalVolume: number;
  chartData: any[];
  portChartLoading: boolean;
  chartDays: number;
  setChartDays: (days: number) => void;
  totalClaimableFees: number;
  claimableFees: { [key: string]: number } | undefined;
  refLink: string;
  setRefLink: any;
  setShowRefModal: any;
  filter: 'all' | 'buy' | 'sell';
  setFilter: any;
  onlyThisMarket: boolean;
  setOnlyThisMarket: any;
  account: any;
  refetch: any;
  sendUserOperationAsync: any;
  setChain: any;
  marketsData: any;
  usedRefLink: string;
  setUsedRefLink: any;
  setClaimableFees: any;
  setUsedRefAddress: any;
  client: any;
  activechain: any;
  markets: any;
  tokendict: any;
  isSpectating?: boolean;
  spectatedAddress?: string;
  onStartSpectating?: (address: string) => void;
  onStopSpectating?: () => void;
  originalAddress?: string;
  onSpectatingChange?: (isSpectating: boolean, address: string | null) => void;
  subWallets: Array<{ address: string, privateKey: string }>;
  setSubWallets: (wallets: Array<{ address: string, privateKey: string }>) => void;
  walletTokenBalances: { [address: string]: any };
  walletsLoading: boolean;
  terminalRefetch: any;
  isVaultDepositSigning: boolean;
  setIsVaultDepositSigning: (signing: boolean) => void;
  handleSetChain: () => Promise<void>;
  createSubWallet?: any;
  hideSubWallet?: (address: string) => void;
  hiddenSubWalletCount?: number;
  positions?: Position[];
  onSellPosition?: any;
  scaAddress: any;
  nonces: any;
  setOneCTDepositAddress: any;
  monUsdPrice: number;
  selectedWallets: any;
  setSelectedWallets: any;
  setOneCTSigner: any;
  activeWalletPrivateKey: any;
  onPnlShare?: (data: any) => void;
  openEditOrderPopup: (order: any) => void;
  openEditOrderSizePopup: (order: any) => void;
  handleSell: (tradeAmount: string, token: any, sellInputMode: string, setTradeAmount: any, setSliderPercent: any, setIsSigning: any, sellSlippageValue: any, sellPriorityFee: any) => Promise<void>;
  sellSlippageValue: string;
  sellPriorityFee: string;
}

type PortfolioTab = 'spot' | 'Perpetuals' | 'wallets' | 'trenches' | 'predict';

const LAUNCHPAD_PRICE_TYPES = new Set(['buy', 'sell', 'token_create', 'token_graduate']);
const ORDER_ACTIVITY_TYPES = new Set(['order_place', 'order_cancel', 'order_fill', 'order_update']);

// hover state lives in its own component so crosshair moves re-render the
// chart alone instead of the whole portfolio tree

const Portfolio: React.FC<PortfolioProps> = ({
  orders,
  tradehistory,
  trades,
  canceledorders,
  tokenList,
  router,
  address,
  proxyWallet,
  isBlurred,
  setIsBlurred,
  onMarketSelect,
  setSendTokenIn,
  setpopup,
  tokenBalances,
  totalAccountValue,
  setTotalVolume,
  totalVolume,
  chartData,
  portChartLoading,
  chartDays,
  setChartDays,
  totalClaimableFees,
  claimableFees,
  refLink,
  setRefLink,
  filter,
  setFilter,
  onlyThisMarket,
  setOnlyThisMarket,
  account,
  refetch,
  sendUserOperationAsync,
  setChain,
  marketsData,
  usedRefLink,
  setUsedRefLink,
  setClaimableFees,
  setUsedRefAddress,
  client,
  activechain,
  markets,
  tokendict,
  isSpectating: propIsSpectating,
  spectatedAddress: propSpectatedAddress,
  onStartSpectating,
  onStopSpectating,
  originalAddress,
  onSpectatingChange,
  subWallets,
  setSubWallets,
  walletTokenBalances,
  walletsLoading,
  terminalRefetch,
  isVaultDepositSigning,
  setIsVaultDepositSigning,
  handleSetChain,
  createSubWallet,
  hideSubWallet,
  hiddenSubWalletCount = 0,
  positions,
  onSellPosition,
  scaAddress,
  nonces,
  setOneCTDepositAddress,
  monUsdPrice,
  selectedWallets,
  setSelectedWallets,
  setOneCTSigner,
  activeWalletPrivateKey,
  onPnlShare,
  openEditOrderPopup,
  openEditOrderSizePopup,
  handleSell,
  sellSlippageValue,
  sellPriorityFee
}) => {
  const { t } = useLanguage();

  const formatBalanceCompact = (value: number): string => {
    if (value >= 1_000_000_000) {
      return (value / 1_000_000_000).toFixed(2) + 'B';
    } else if (value >= 1_000_000) {
      return (value / 1_000_000).toFixed(2) + 'M';
    } else if (value >= 1_000) {
      return (value / 1_000).toFixed(2) + 'K';
    } else {
      return value.toFixed(2);
    }
  };

  const [hiddenTokens, setHiddenTokens] = useState<Set<string>>(() => {
    const stored = localStorage.getItem('crystal_hidden_tokens');
    if (stored) {
      try {
        return new Set(JSON.parse(stored));
      } catch {
        return new Set();
      }
    }
    return new Set();
  });
  const getWalletWithMostMon = () => {
    let maxBalance = 0;
    let topWallet = subWallets[0]?.address || null;

    subWallets.forEach(wallet => {
      const balance = getWalletBalance(wallet.address);
      if (balance > maxBalance) {
        maxBalance = balance;
        topWallet = wallet.address;
      }
    });

    return topWallet || getActiveAddress() || null;
  };
  const [showHiddenTokens, setShowHiddenTokens] = useState(false);
  const [isTrenchesWalletDropdownOpen, setIsTrenchesWalletDropdownOpen] = useState(false);
  const trenchesDropdownRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [trenchesSearchQuery, setTrenchesSearchQuery] = useState<string>('');
  const fmt = (v: number, d = 2): string => {
    if (!Number.isFinite(v)) return String(v);
    if (v === 0) return '0';
    if (d <= 0) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });

    const abs = Math.abs(v);
    const threshold = Math.pow(10, -d);
    const thresholdStr = '0.' + '0'.repeat(d - 1) + '1';

    if (abs < threshold) {
      return v > 0 ? `<${thresholdStr}` : `>-${thresholdStr}`;
    }

    if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (abs >= 1e3) return (v / 1e3).toFixed(2) + 'K';
    return v.toLocaleString('en-US', { maximumFractionDigits: d });
  };
  const formatNumberWithCommas = (num: number, decimals = 2) => {
    if (num === 0) return "0";
    if (num >= 1e9) return `${(num / 1e9).toFixed(decimals)}B`;
    if (num >= 1e6) return `${(num / 1e6).toFixed(decimals)}M`;
    if (num >= 1e3) return `${(num / 1e3).toFixed(decimals)}K`;
    if (num >= 1) return num.toLocaleString("en-US", { maximumFractionDigits: decimals });
    return num.toFixed(Math.min(decimals, 8));
  };
  const fmtAmount = (v: number, mode: 'MON' | 'USD', monPrice: number) => {
    if (mode === 'USD' && monPrice > 0) {
      return `$${fmt(v * monPrice)}`;
    }
    return `${fmt(v)}`;
  };
  const copyToClipboard = async (text: string, label = 'Address copied') => {
    const txId = `copy-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    try {
      await navigator.clipboard.writeText(text);
      if (showLoadingPopup && updatePopup) {
        showLoadingPopup(txId, {
          title: label,
          subtitle: `${text.slice(0, 6)}...${text.slice(-4)} copied to clipboard`,
        });
        setTimeout(() => {
          updatePopup(txId, {
            title: label,
            subtitle: `${text.slice(0, 6)}...${text.slice(-4)} copied to clipboard`,
            variant: 'success',
            confirmed: true,
            isLoading: false,
          });
        }, 100);
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        if (showLoadingPopup && updatePopup) {
          showLoadingPopup(txId, {
            title: label,
            subtitle: `${text.slice(0, 6)}...${text.slice(-4)} copied to clipboard`,
          });
          setTimeout(() => {
            updatePopup(txId, {
              title: label,
              subtitle: `${text.slice(0, 6)}...${text.slice(-4)} copied to clipboard`,
              variant: 'success',
              confirmed: true,
              isLoading: false,
            });
          }, 100);
        }
      } catch (fallbackErr) {
        if (showLoadingPopup && updatePopup) {
          showLoadingPopup(txId, {
            title: 'Copy Failed',
            subtitle: 'Unable to copy to clipboard',
          });
          setTimeout(() => {
            updatePopup(txId, {
              title: 'Copy Failed',
              subtitle: 'Unable to copy to clipboard',
              variant: 'error',
              confirmed: true,
              isLoading: false,
            });
          }, 100);
        }
      } finally {
        document.body.removeChild(ta);
      }
    }
  };
  const [activeTab, setActiveTab] = useState<PortfolioTab>(() => localStorage.getItem('portfolio_active_tab') as PortfolioTab || 'spot');
  const [portfolioSellToken, setPortfolioSellToken] = useState<any>(null);
  const [portfolioSellMeta, setPortfolioSellMeta] = useState<any>(null);
  const loadPortfolioSellMeta = async (tokenId: string) => {
    const id = String(tokenId || '').toLowerCase();
    if (!id) return;
    try {
      const res = await fetch(`${settings.backend}/token/${id}/meta`);
      if (!res.ok) return;
      const meta = await res.json();
      setPortfolioSellMeta({ ...meta, tokenId: id });
    } catch {
      return;
    }
  };
  const [sellAmount, setSellAmount] = useState('');
  const [sellSliderPercent, setSellSliderPercent] = useState(0);

  const handleSellSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const percent = Number(e.target.value);
    setSellSliderPercent(percent);
    setSellAmount((((typeof portfolioSellToken.remainingTokens === 'bigint' ? Number(portfolioSellToken.remainingTokens) / 1e18 : Number(portfolioSellToken.remainingTokens || 0)) * (portfolioSellToken.lastPrice || 0) * percent) / 100).toFixed(2));
  };

  const handleSellAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSellAmount(e.target.value);
    const maxAmount = (typeof portfolioSellToken.remainingTokens === 'bigint' ? Number(portfolioSellToken.remainingTokens) / 1e18 : Number(portfolioSellToken.remainingTokens || 0)) * (portfolioSellToken.lastPrice || 0);
    setSellSliderPercent(maxAmount > 0 ? Math.min(100, Math.max(0, Number(e.target.value) / maxAmount * 100)) : 0);
  };

  const handleSellConfirm = async (setIsSigning: React.Dispatch<React.SetStateAction<boolean>>) => {
    let sold = false;
    await handleSell(
      sellAmount,
      (() => {
        const meta = portfolioSellMeta && portfolioSellMeta.tokenId === String(portfolioSellToken.tokenId || '').toLowerCase()
          ? portfolioSellMeta
          : null;
        const market = meta?.market || portfolioSellToken.market || null;
        const migrated = !!meta?.migrated || !!market;
        return {
          ...portfolioSellToken,
          id: portfolioSellToken.tokenId,
          image: portfolioSellToken.imageUrl || portfolioSellToken.metadataCID,
          price: portfolioSellToken.lastPrice,
          source: portfolioSellToken.source || (Number(meta?.source) === 1 ? 'nadfun' : 'crystal'),
          nadfunVersion: meta?.nadfunVersion ?? portfolioSellToken.nadfunVersion,
          market,
          core: meta?.core ?? portfolioSellToken.core,
          migrated,
          reserveQuote: meta?.reserveQuote != null ? BigInt(String(meta.reserveQuote)) : (portfolioSellToken.reserveQuote ?? null),
          reserveBase: meta?.reserveBase != null ? BigInt(String(meta.reserveBase)) : (portfolioSellToken.reserveBase ?? null),
          status: migrated ? 'graduated' : (portfolioSellToken.status ?? 'new'),
        };
      })(),
      'mon',
      (value: React.SetStateAction<string>) => {
        sold = true;
        setSellAmount(value);
      },
      setSellSliderPercent,
      setIsSigning,
      sellSlippageValue,
      sellPriorityFee,
    );
    if (sold) setPortfolioSellToken(null);
  };
  
  const [activeSection, setActiveSection] = useState<
    'orders' | 'tradeHistory' | 'orderHistory'
  >('orders');
  // the wallet zones are drag and drop only, so the tab is desktop width only.
  // it used to stay on screen and silently bounce the click to trenches
  const [walletsTabAvailable, setWalletsTabAvailable] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 1020,
  );
  
  useEffect(() => {
    localStorage.setItem('portfolio_active_tab', activeTab)
    const handleTabOnResize = () => {
      const isMobileView = window.innerWidth <= 1020;
      setWalletsTabAvailable(!isMobileView);

      if (isMobileView && activeTab === 'wallets') {
        setActiveTab('trenches');
      }
    };

    window.addEventListener('resize', handleTabOnResize);

    handleTabOnResize();

    return () => window.removeEventListener('resize', handleTabOnResize);
  }, [activeTab]);

  useEffect(() => {
    localStorage.setItem('crystal_hidden_tokens', JSON.stringify(Array.from(hiddenTokens)));
  }, [hiddenTokens]);

  const toggleHideToken = useCallback((tokenId: string) => {
    setHiddenTokens(prev => {
      const newSet = new Set(prev);
      if (newSet.has(tokenId)) {
        newSet.delete(tokenId);
      } else {
        newSet.add(tokenId);
      }
      return newSet;
    });
  }, []);
  const [portfolioColorValue, setPortfolioColorValue] = useState('#00b894');
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    column: 'balance',
    direction: 'desc',
  });
  const [walletNames, setWalletNames] = useState<{ [address: string]: string }>(() => {
    const stored = localStorage.getItem('crystal_wallet_names');
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch (error) {
        return {};
      }
    }
    return {};
  });
  const [editingWallet, setEditingWallet] = useState<string | null>(null);
  const [editingName, setEditingName] = useState<string>('');

  const [draggedWallet, setDraggedWallet] = useState<WalletDragItem | null>(null);
  const [sourceWallets, setSourceWallets] = useState<WalletDragItem[]>([]);
  const [destinationWallets, setDestinationWallets] = useState<WalletDragItem[]>([]);
  const [dragOverZone, setDragOverZone] = useState<'source' | 'destination' | 'main' | null>(null);
  const [distributionAmount, setDistributionAmount] = useState<string>('');
  const [distributionMode, setDistributionMode] = useState<'equal' | 'proportional'>('equal');
  const [sliderPercent, setSliderPercent] = useState(0);
  const [isSliderDragging, setIsSliderDragging] = useState(false);
  const sliderRef = useRef<HTMLInputElement>(null);
  const sliderPopupRef = useRef<HTMLDivElement>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPrivateKey, setImportPrivateKey] = useState<string>('');
  const [importError, setImportError] = useState<string>('');
  const [isImporting, setIsImporting] = useState(false);
  const mainWalletsRef = useRef<HTMLDivElement>(null);
  const sourceWalletsRef = useRef<HTMLDivElement>(null);
  const destinationWalletsRef = useRef<HTMLDivElement>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportingWallet, setExportingWallet] = useState<{ address: string, privateKey: string } | null>(null);
  const [previewSelection, setPreviewSelection] = useState<Set<string>>(new Set());
  const [currentCalendarDate, setCurrentCalendarDate] = useState(new Date());
  const [tokenImageErrors, setTokenImageErrors] = useState<Record<string, boolean>>({});
  const [amountMode, setAmountMode] = useState<'MON' | 'USD'>('MON');
  const showDistributionSuccess = useCallback((amount: string, sourceCount: number, destCount: number) => {
    const txId = `distribution-${Date.now()}`;
    const formattedAmount = parseFloat(amount).toFixed(1);

    if (showLoadingPopup) {
      showLoadingPopup(txId, {
        title: 'Distribution Complete',
        subtitle: `Distributed ${formattedAmount} MON across ${destCount} wallets from ${sourceCount} sources`,
        amount: formattedAmount,
        amountUnit: 'MON'
      });
    }
    if (updatePopup) {
      updatePopup(txId, {
        title: 'Distribution Complete',
        subtitle: `Distributed ${formattedAmount} MON across ${destCount} wallets from ${sourceCount} sources`,
        variant: 'success',
        confirmed: true,
        isLoading: false
      });
    }
  }, []);

  const showDistributionOutcome = useCallback((
    sent: number,
    landed: number,
    attempted: number,
    sourceCount: number,
    destCount: number,
    reason?: string,
  ) => {
    if (landed > 0 && landed === attempted) {
      showDistributionSuccess(sent.toFixed(6), sourceCount, destCount);
      return;
    }
    const txId = `distribution-${Date.now()}`;
    const partial = landed > 0;
    const title = partial ? 'Distribution Partially Complete' : 'Distribution Failed';
    const subtitle = partial
      ? `${landed} of ${attempted} transfers landed — ${sent.toFixed(2)} MON sent across ${destCount} wallets`
      : reason || `None of the ${attempted} transfers landed, no funds moved`;
    if (showLoadingPopup) {
      showLoadingPopup(txId, { title, subtitle });
    }
    if (updatePopup) {
      updatePopup(txId, {
        title,
        subtitle,
        variant: 'error',
        confirmed: true,
        isLoading: false,
      });
    }
  }, [showDistributionSuccess]);
  const showWalletImported = useCallback((walletAddress: string) => {
    const txId = `wallet-imported-${Date.now()}`;
    if (showLoadingPopup) {
      showLoadingPopup(txId, {
        title: 'Wallet Imported',
        subtitle: `Successfully imported ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`
      });
    }
    if (updatePopup) {
      updatePopup(txId, {
        title: 'Wallet Imported',
        subtitle: `Successfully imported ${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}`,
        variant: 'success',
        confirmed: true,
        isLoading: false
      });
    }
  }, []);
  const handleResize = () => {
    setIsMobile(window.innerWidth <= 1020);
    if (window.innerHeight > 1080) {
      setOrderCenterHeight(368.3);
    } else if (window.innerHeight > 960) {
      setOrderCenterHeight(325.4);
    } else if (window.innerHeight > 840) {
      setOrderCenterHeight(282.5);
    } else if (window.innerHeight > 720) {
      setOrderCenterHeight(239.6);
    } else {
      setOrderCenterHeight(196.7);
    }
  };

  useEffect(() => {
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (trenchesDropdownRef.current && !trenchesDropdownRef.current.contains(event.target as Node)) {
        setIsTrenchesWalletDropdownOpen(false);
      }
    };

    if (isTrenchesWalletDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isTrenchesWalletDropdownOpen]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tabParam = urlParams.get('tab');

    if (tabParam) {
      const validTabs: PortfolioTab[] = ['spot', 'Perpetuals', 'wallets', 'trenches', 'predict'];
      if (validTabs.includes(tabParam as PortfolioTab)) {
        setActiveTab(tabParam as PortfolioTab);
      }
    }
  }, []);

  const { high, low, days, percentage, timeRange, setPercentage } = useSharedContext();

  const activeOrders = orders.length;
  const [orderCenterHeight, setOrderCenterHeight] = useState(() => {
    if (window.innerHeight > 1080) return 368.3;
    if (window.innerHeight > 960) return 325.4;
    if (window.innerHeight > 840) return 282.5;
    if (window.innerHeight > 720) return 239.6;
    return 196.7;
  });
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 1020);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [walletToDelete, setWalletToDelete] = useState<string>('');

  const deleteWallet = (address: string) => {
    const walletToDelete = subWallets.find(w => w.address === address);
    if (walletToDelete && walletToDelete.privateKey == activeWalletPrivateKey) {
      // subWallets[0] is often the wallet being deleted, which left the signer
      // pointing at a key no longer in the list
      const replacement = subWallets.find(w => w.address !== address);
      setOneCTSigner(replacement ? replacement.privateKey : '')
    }
    if (selectedWallets.has(address)) {
      setSelectedWallets(new Set([...selectedWallets].filter(w => w !== address)));
    }
    const updatedWallets = subWallets.filter(w => w.address !== address);
    setSubWallets(updatedWallets);
    const newWalletNames = { ...walletNames };
    delete newWalletNames[address];
    setWalletNames(newWalletNames);
    localStorage.setItem('crystal_wallet_names', JSON.stringify(newWalletNames));

    window.dispatchEvent(new CustomEvent('walletNamesUpdated', { detail: newWalletNames }));

    setShowDeleteConfirmation(false);
    setWalletToDelete('');
    closeExportModal();
  };

  const confirmDeleteWallet = (address: string) => {
    setWalletToDelete(address);
    setShowDeleteConfirmation(true);
  };
  const [searchInput, setSearchInput] = useState('');
  const [showDistributionModal, setShowDistributionModal] = useState(false);
  const [privateKeyRevealed, setPrivateKeyRevealed] = useState(false)
  const getActiveAddress = () => {
    return isSpectating ? spectatedAddress : address;
  };
  const [spectatorPositions, setSpectatorPositions] = useState<Position[]>([]);
  const [isSpectatorLoading, setIsSpectatorLoading] = useState(false);
  const [spectatorTotalValue, setSpectatorTotalValue] = useState<number>(0);
  const [internalIsSpectating, setInternalIsSpectating] = useState(false);
  const [internalSpectatedAddress, setInternalSpectatedAddress] = useState('');

  const isSpectating = propIsSpectating !== undefined ? propIsSpectating : internalIsSpectating;
  const spectatedAddress = propSpectatedAddress !== undefined ? propSpectatedAddress : internalSpectatedAddress;

  // server-side spot snapshot; null until it loads, so every consumer keeps the
  // client-computed value as its fallback
  const spotPortfolio = useSpotPortfolio(isSpectating ? spectatedAddress : address, activeTab === 'spot');
  const spotServerTotal = spotPortfolio?.summary?.totalAccountValue != null
    ? Number(spotPortfolio.summary.totalAccountValue)
    : null;
  // hold the skeleton only long enough to avoid the wallet-only flash. a slow or
  // failed /spot must never strand the page in a loading state, so fall back to
  // the client computed value once the grace window passes
  const [spotGraceOver, setSpotGraceOver] = useState(false);
  useEffect(() => {
    setSpotGraceOver(false);
    if (activeTab !== 'spot' || isSpectating) return;
    const id = setTimeout(() => setSpotGraceOver(true), 4000);
    return () => clearTimeout(id);
  }, [activeTab, isSpectating, address]);
  const spotBodyPending =
    activeTab === 'spot' && !isSpectating && spotPortfolio == null && !spotGraceOver;
  const vaultPositionValue = Number(spotPortfolio?.summary?.vaultsValue ?? 0);
  const liquidityPositionValue = Number(spotPortfolio?.summary?.liquidityValue ?? 0);
  const openOrdersByMarket = useMemo(() => {
    const rows = new Map<string, { market: string; pair: string; buyUsd: number; sellUsd: number }>();
    ((spotPortfolio?.orders ?? []) as any[]).forEach((o) => {
      const market = String(o?.market ?? '');
      if (!market) return;
      const row = rows.get(market) ?? { market, pair: o?.pair || '', buyUsd: 0, sellUsd: 0 };
      if (!row.pair && o?.pair) row.pair = o.pair;
      const value = Number(o?.valueUsd ?? 0);
      if (Number.isFinite(value)) {
        if (o?.isBuy) row.buyUsd += value;
        else row.sellUsd += value;
      }
      rows.set(market, row);
    });
    return [...rows.values()].sort((a, b) => b.buyUsd + b.sellUsd - (a.buyUsd + a.sellUsd));
  }, [spotPortfolio?.orders]);

  const openOrdersValue = Number(spotPortfolio?.summary?.ordersValue ?? 0);
  const amountInvested =
    (Number.isFinite(vaultPositionValue) ? vaultPositionValue : 0) +
    (Number.isFinite(liquidityPositionValue) ? liquidityPositionValue : 0) +
    (Number.isFinite(openOrdersValue) ? openOrdersValue : 0);
  const firstActivityTs = Number(spotPortfolio?.summary?.firstActivityTs ?? 0);
  const accountAgeDays = firstActivityTs > 0
    ? Math.floor((Date.now() / 1000 - firstActivityTs) / 86400)
    : null;
  const lpPositionValueByMarket = useMemo(() => {
    const values = new Map<string, number>();
    for (const position of spotPortfolio?.liquidity ?? []) {
      const value = position?.valueUsd != null ? Number(position.valueUsd) : null;
      if (position?.market && value != null && Number.isFinite(value)) {
        values.set(String(position.market).toLowerCase(), value);
      }
    }
    return values;
  }, [spotPortfolio?.liquidity]);
  const portfolioChartData = useMemo(() => {
    if (!chartData.length || spotServerTotal == null || !Number.isFinite(spotServerTotal)) {
      return chartData;
    }
    return [
      ...chartData.slice(0, -1),
      {
        ...chartData[chartData.length - 1],
        value: spotServerTotal,
      },
    ];
  }, [chartData, spotServerTotal]);

  useEffect(() => {
    if (!isSpectating || !spectatedAddress) {
      setSpectatorPositions([]);
      setSpectatorTotalValue(0);
      return;
    }

    let cancelled = false;
    setIsSpectatorLoading(true);

    const fetchData = async () => {
      try {
        const response = await fetch(
          `${settings.backend}/user/${spectatedAddress}`,
          {
            method: 'GET',
            headers: { 'content-type': 'application/json' },
          }
        );

        if (!response.ok) throw new Error('Failed to fetch trader positions');

        const payload = await response.json();
        const rows: any[] = payload.positions ?? [];

        if (cancelled) return;

        const parsedPositions = rows.map((p) => {
          const boughtTokens = Number(p.token_bought ?? 0) / 1e18;
          const soldTokens = Number(p.token_sold ?? 0) / 1e18;
          const spentNative = Number(p.native_spent ?? 0) / 1e18;
          const receivedNative = Number(p.native_received ?? 0) / 1e18;
          const balance = Number(p.balance_token ?? 0) / 1e18;
          const balanceNative = Number(p.balance_native ?? 0) / 1e18;

          // server pnl is on the same cost basis the indexer maintains; the old
          // received-minus-spent fallback showed every holder underwater
          const lastPrice = Number(p.last_price_native ?? 0) || (balance > 0 ? balanceNative / balance : 0);
          const pnlNative = p.total_pnl_native != null
            ? Number(p.total_pnl_native) / 1e18
            : (receivedNative - spentNative) + balance * lastPrice;
          const realizedNative = Number(p.realized_pnl_native ?? 0) / 1e18;
          const unrealizedNative = Number(p.unrealized_pnl_native ?? 0) / 1e18;
          const remainingPct = boughtTokens > 0 ? (balance / boughtTokens) * 100 : 100;

          return {
            tokenId: p.token,
            symbol: p.symbol,
            name: p.name,
            metadataCID: p.metadata_cid,
            imageUrl: p.metadata_cid || '',
            boughtTokens,
            soldTokens,
            spentNative,
            receivedNative,
            remainingTokens: balance,
            lastPrice,
            remainingPct,
            pnlNative,
            realizedNative,
            unrealizedNative,
            core: p.core,
            source: p.source === 1 ? 'nadfun' : 'crystal'
          };
        });

        const sorted = parsedPositions.sort((a, b) => (b.pnlNative ?? 0) - (a.pnlNative ?? 0));
        setSpectatorPositions(sorted);

        const positionsValue = sorted.reduce((sum, p) => {
          return sum + (p.remainingTokens * (p.lastPrice || 0));
        }, 0);

        if (payload.native_balance != null) {
          // the server read the wallet's mon balance in the same call
          const monAmount = Number(payload.native_balance) / 1e18;
          setSpectatorTotalValue((monAmount + positionsValue) * monUsdPrice);
        } else {
          return;
          try {
            const reads = await readContracts(config, {
              contracts: [{
                abi: CrystalDataHelperAbi,
                address: settings.chainConfig[activechain].balancegetter as `0x${string}`,
                functionName: 'batchBalanceOf',
                args: [spectatedAddress as `0x${string}`, [settings.chainConfig[activechain].eth as `0x${string}`]],
              }],
            }) as any[];
            const monAmount = Number(reads[0].result[0]) / 1e18;
            setSpectatorTotalValue((monAmount + positionsValue) * monUsdPrice);
          } catch (err) {
            console.warn('Failed to fetch spectator balance', err);
            setSpectatorTotalValue(positionsValue * monUsdPrice);
          }
        }

      } catch (error) {
        console.error('Failed to fetch spectator data:', error);
      } finally {
        if (!cancelled) setIsSpectatorLoading(false);
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [isSpectating, spectatedAddress, monUsdPrice, activechain]);

  const isValidAddress = (addr: string) => {
    return /^0x[a-fA-F0-9]{40}$/.test(addr);
  };

  const isValidPrivateKey = (key: string) => {
    return /^0x[a-fA-F0-9]{64}$/.test(key) || /^[a-fA-F0-9]{64}$/.test(key);
  };

  const handleSingleMainDrop = (dragData: any, targetZone: 'source' | 'destination') => {
    // the main wallet signs through the connected wallet, so this flow has no key
    // to send from. it used to land in the zone and get dropped silently later
    if (targetZone === 'source' && (dragData?.type === 'mainWallet' || !dragData?.privateKey)) {
      showDistributionOutcome(0, 0, 0, 0, 0, 'The main wallet cannot be a distribution source, use Transfer instead');
      return;
    }

    const targetArray = targetZone === 'source' ? sourceWallets : destinationWallets;
    const isAlreadyInZone = targetArray.some(w => w.address === dragData.address);

    if (isAlreadyInZone) return;

    if (targetZone === 'source') {
      setSourceWallets(prev => [...prev, { ...dragData, sourceZone: undefined }]);
    } else {
      setDestinationWallets(prev => [...prev, { ...dragData, sourceZone: undefined }]);
    }
  };

  const handleSingleZoneDrop = (dragData: any, targetZone: 'source' | 'destination' | 'main') => {

    if (targetZone === 'main') {
      if (dragData.sourceZone === 'source') {
        setSourceWallets(prev => prev.filter(w => w.address !== dragData.address));
      } else if (dragData.sourceZone === 'destination') {
        setDestinationWallets(prev => prev.filter(w => w.address !== dragData.address));
      }
    } else {
      const sourceZone = dragData.sourceZone;

      if (sourceZone === 'source') {
        setSourceWallets(prev => prev.filter(w => w.address !== dragData.address));
      } else if (sourceZone === 'destination') {
        setDestinationWallets(prev => prev.filter(w => w.address !== dragData.address));
      }

      if (targetZone === 'source') {
        setSourceWallets(prev => {
          const exists = prev.some(w => w.address === dragData.address);
          if (exists) return prev;
          return [...prev, { ...dragData, sourceZone: undefined }];
        });
      } else if (targetZone === 'destination') {
        setDestinationWallets(prev => {
          const exists = prev.some(w => w.address === dragData.address);
          if (exists) return prev;
          return [...prev, { ...dragData, sourceZone: undefined }];
        });
      }
    }
  };

  const handleUniversalDrop = (e: React.DragEvent, targetZone: 'source' | 'destination' | 'main') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverZone(null);
    setDropPreviewLine(null);

    try {
      const reorderDataStr = e.dataTransfer.getData('text/reorder');
      if (reorderDataStr) {
        try {
          const reorderData = JSON.parse(reorderDataStr);
          if (reorderData.type === 'reorder' && reorderData.container === targetZone) {
            handleReorderDrop(e, targetZone);
            return;
          }
        } catch (err) {
        }
      }

      let data = null;
      const jsonData = e.dataTransfer.getData('application/json');
      if (jsonData) {
        data = JSON.parse(jsonData);
      } else {
        const textData = e.dataTransfer.getData('text/plain');
        if (textData) {
          data = JSON.parse(textData);
        }
      }

      if (!data) {
        return;
      }

      switch (data.type) {
        case 'multi-drag':
          handleMultiDrop(e, targetZone);
          break;

        case 'reorder':
          if (data.container === targetZone) {
            handleReorderDrop(e, targetZone);
          }
          break;
        case 'single-zone-drag':
          if (data.sourceZone && data.sourceZone !== targetZone) {
            handleSingleZoneDrop(data, targetZone);
          }
          break;

        case 'single-main-drag':
          if (targetZone !== 'main') {
            handleSingleMainDrop(data, targetZone as 'source' | 'destination');
          }
          break;

        default:
          if (data.sourceZone) {
            handleSingleZoneDrop(data, targetZone);
          }
      }

    } catch (error) {
    }

    setDraggedWallet(null);
    setIsMultiDrag(false);
  };

  const handleDragOver = (e: React.DragEvent, zone: 'source' | 'destination' | 'main') => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverZone(zone);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverZone(null);
  };

  const handleDrop = (e: React.DragEvent, zone: 'source' | 'destination') => {
    e.preventDefault();
    setDragOverZone(null);

    if (!draggedWallet) return;

    const targetArray = zone === 'source' ? sourceWallets : destinationWallets;
    const isAlreadyInZone = targetArray.some(w => w.address === draggedWallet.address);

    if (isAlreadyInZone) return;

    if (zone === 'source') {
      setSourceWallets(prev => [...prev, { ...draggedWallet, sourceZone: undefined }]);
    } else {
      setDestinationWallets(prev => [...prev, { ...draggedWallet, sourceZone: undefined }]);
    }

    setDraggedWallet(null);
  };

  const handleDropBetweenZones = (e: React.DragEvent, targetZone: 'source' | 'destination') => {
    e.preventDefault();
    setDragOverZone(null);

    if (!draggedWallet) return;
    if (draggedWallet.sourceZone) {
      const sourceZone = draggedWallet.sourceZone;
      if (sourceZone === targetZone) {
        setDraggedWallet(null);
        return;
      }
      if (sourceZone === 'source') {
        setSourceWallets(prev => prev.filter(w => w.address !== draggedWallet.address));
      } else {
        setDestinationWallets(prev => prev.filter(w => w.address !== draggedWallet.address));
      }
      if (targetZone === 'source') {
        setSourceWallets(prev => {
          const exists = prev.some(w => w.address === draggedWallet.address);
          if (exists) return prev;
          return [...prev, { ...draggedWallet, sourceZone: undefined }];
        });
      } else {
        setDestinationWallets(prev => {
          const exists = prev.some(w => w.address === draggedWallet.address);
          if (exists) return prev;
          return [...prev, { ...draggedWallet, sourceZone: undefined }];
        });
      }
    }

    setDraggedWallet(null);
  };

  const clearAllZones = () => {
    setSourceWallets([]);
    setDestinationWallets([]);
  };

  const executeDistribution = async () => {
    if (sourceWallets.length === 0 || destinationWallets.length === 0 || !distributionAmount) {
      return;
    }

    const targetAmount = parseFloat(distributionAmount);
    if (targetAmount <= 0) {
      return;
    }

    try {
      setIsVaultDepositSigning(true);
      const sourceWalletCapacities = sourceWallets.map(sourceWallet => {
        const balances = walletTokenBalances[sourceWallet.address];
        let availableBalance = 0;

        if (balances) {
          const ethToken = tokenList.find(t => t.address === settings.chainConfig[activechain].eth);
          if (ethToken && balances[ethToken.address]) {
            const amount = balances[ethToken.address] - settings.chainConfig[activechain].gasamount > BigInt(0)
              ? balances[ethToken.address] - settings.chainConfig[activechain].gasamount
              : BigInt(0);

            availableBalance = Number(amount) / 10 ** Number(ethToken.decimals);
          }
        }

        return {
          wallet: sourceWallet,
          availableBalance: Math.max(0, availableBalance),
          walletData: subWallets.find(w => w.address === sourceWallet.address)
        };
      }).filter(item => item.walletData && item.availableBalance > 0);

      if (sourceWalletCapacities.length === 0) {
        showDistributionOutcome(
          0,
          0,
          0,
          sourceWallets.length,
          destinationWallets.length,
          'No source wallet has enough MON left after the gas reserve',
        );
        return;
      }

      const totalAvailable = sourceWalletCapacities.reduce((sum, item) => sum + item.availableBalance, 0);

      const actualDistributionAmount = Math.min(targetAmount, totalAvailable);

      const allTransfers = [];

      if (distributionMode === 'equal') {
        for (const sourceItem of sourceWalletCapacities) {
          const sourceContribution = (sourceItem.availableBalance / totalAvailable) * actualDistributionAmount;
          const amountPerDestination = sourceContribution / destinationWallets.length;

          for (const destWallet of destinationWallets) {
            if (amountPerDestination > 0.000001) {
              allTransfers.push({
                fromAddress: sourceItem.wallet.address,
                toAddress: destWallet.address,
                amount: amountPerDestination,
                fromPrivateKey: sourceItem.walletData!.privateKey,
                fromName: sourceItem.wallet.name,
                toName: destWallet.name,
                maxAmount: sourceItem.availableBalance
              });
            }
          }
        }
      } else {
        const totalDestValue = destinationWallets.reduce((sum, w) => sum + w.balance, 0);
        // weighting by balance is undefined when every destination is empty, which
        // is exactly the case when funding fresh wallets. dividing by a fallback of
        // 1 made every proportion zero, so the whole distribution silently sent
        // nothing; an even split is the limit case and matches the intent
        const evenShare = destinationWallets.length > 0 ? 1 / destinationWallets.length : 0;

        for (const sourceItem of sourceWalletCapacities) {
          const sourceContribution = (sourceItem.availableBalance / totalAvailable) * actualDistributionAmount;

          for (const destWallet of destinationWallets) {
            const proportion = totalDestValue > 0 ? destWallet.balance / totalDestValue : evenShare;
            const transferAmount = sourceContribution * proportion;

            if (transferAmount > 0.000001) {
              allTransfers.push({
                fromAddress: sourceItem.wallet.address,
                toAddress: destWallet.address,
                amount: transferAmount,
                fromPrivateKey: sourceItem.walletData!.privateKey,
                fromName: sourceItem.wallet.name,
                toName: destWallet.name,
                maxAmount: sourceItem.availableBalance
              });
            }
          }
        }
      }

      const walletTotals = new Map<string, number>();
      for (const transfer of allTransfers) {
        const current = walletTotals.get(transfer.fromAddress) || 0;
        walletTotals.set(transfer.fromAddress, current + transfer.amount);
      }

      let adjustmentNeeded = false;
      for (const [walletAddress, totalToSend] of walletTotals.entries()) {
        const capacity = sourceWalletCapacities.find(item => item.wallet.address === walletAddress);
        if (capacity && totalToSend > capacity.availableBalance) {
          adjustmentNeeded = true;

          const scaleFactor = capacity.availableBalance / totalToSend;
          allTransfers
            .filter(t => t.fromAddress === walletAddress)
            .forEach(t => t.amount *= scaleFactor);
        }
      }


      const walletTransfers = new Map<string, typeof allTransfers>();

      for (const transfer of allTransfers) {
        if (!walletTransfers.has(transfer.fromAddress)) {
          walletTransfers.set(transfer.fromAddress, []);
        }
        walletTransfers.get(transfer.fromAddress)!.push(transfer);
      }

      const gasLimits = new Map<string, bigint>();
      const estimateGasFor = async (from: string, to: string) => {
        const key = to.toLowerCase();
        const hit = gasLimits.get(key);
        if (hit) return hit;
        let gasLimit = 21000n;
        try {
          const res = await fetch(settings.chainConfig[activechain].httpurl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_estimateGas', params: [{ from, to, value: '0x1' }] }),
          });
          const est = (await res.json())?.result;
          if (est) {
            const padded = BigInt(est) * 2n;
            gasLimit = padded > 21000n ? padded : 21000n;
          }
        } catch { void 0; }
        gasLimits.set(key, gasLimit);
        return gasLimit;
      };

      const chainNonces = new Map<string, number>();
      const nextNonce = async (from: string) => {
        const tracked = nonces.current.get(from);
        if (tracked) {
          const n = tracked.nonce;
          tracked.nonce += 1;
          return n;
        }
        // the nonce poll runs every ~9.5s, so a distribution fired before its
        // first pass would otherwise fall through to nonce 0 and be rejected
        if (!chainNonces.has(from)) {
          let fetched = 0;
          try {
            const res = await fetch(settings.chainConfig[activechain].httpurl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                jsonrpc: '2.0', id: 1, method: 'eth_getTransactionCount', params: [from, 'pending'],
              }),
            });
            fetched = parseInt((await res.json())?.result || '0x0', 16) || 0;
          } catch { void 0; }
          chainNonces.set(from, fetched);
        }
        const n = chainNonces.get(from) as number;
        chainNonces.set(from, n + 1);
        return n;
      };

      const transferPromises = [];

      for (const [walletAddress, transfers] of walletTransfers.entries()) {

        for (const transfer of transfers) {
          const wallet = nonces.current.get(walletAddress)
          const amountInWei = BigInt(Math.round(transfer.amount * 10 ** 18));
          const useNonce = await nextNonce(walletAddress);
          const params = [{
            uo: {
              target: transfer.toAddress as `0x${string}`,
              value: amountInWei,
              data: '0x'
            }
          }, 100000n, 0n, false, transfer.fromPrivateKey, useNonce]
          wallet?.pendingtxs.push(params);
          const sentAmount = transfer.amount;
          const transferPromise = sendUserOperationAsync(...params)
            .then((res: any) => {
              if (wallet) wallet.pendingtxs = wallet.pendingtxs.filter((p: any) => p[5] != params[5])
              // a mined but reverted transfer still resolves here, so an out of gas
              // send would otherwise be counted as landed
              if (res?.receipt && res.receipt.status !== 'success') return 0;
              return sentAmount;
            }).catch(() => {
              if (wallet) wallet.pendingtxs = wallet.pendingtxs.filter((p: any) => p[5] != params[5])
              return 0
            })
          transferPromises.push(transferPromise);
        }
      }


      const results = await Promise.allSettled(transferPromises);
      const landedAmounts = results.map((r) =>
        r.status === 'fulfilled' ? Number(r.value) || 0 : 0,
      );
      const successfulTransfers = landedAmounts.filter((a) => a > 0).length;
      const actualAmountSent = landedAmounts.reduce((sum, a) => sum + a, 0);

      setTimeout(() => {
        terminalRefetch();
        refetch();
      }, 500);

      showDistributionOutcome(
        actualAmountSent,
        successfulTransfers,
        allTransfers.length,
        sourceWalletCapacities.length,
        destinationWallets.length,
      );
      if (successfulTransfers > 0) {
        clearAllZones();
        setDistributionAmount('');
      }

    } catch (error) {
      console.error('distribution failed', error);
      showDistributionOutcome(
        0,
        0,
        0,
        sourceWallets.length,
        destinationWallets.length,
        txErrorMessage(error, 'Distribution failed'),
      );
    } finally {
      setIsVaultDepositSigning(false);
    }
  };

  const calculateMaxAmount = () => {
    const totalSourceBalance = sourceWallets.reduce((total, wallet) => {
      const balances = walletTokenBalances[wallet.address];
      if (!balances) return total;

      const ethToken = tokenList.find(t => t.address === settings.chainConfig[activechain].eth);
      if (ethToken && balances[ethToken.address]) {
        const amount = balances[ethToken.address] - settings.chainConfig[activechain].gasamount > BigInt(0)
          ? balances[ethToken.address] - settings.chainConfig[activechain].gasamount
          : BigInt(0);

        const availableBalance = Number(amount) / 10 ** Number(ethToken.decimals);
        return total + availableBalance;
      }

      return total;
    }, 0);
    return totalSourceBalance;
  };

  const positionSliderPopup = useCallback((percent: number) => {
    const input = sliderRef.current;
    const popup = sliderPopupRef.current;
    if (!input || !popup) return;

    const container = input.parentElement as HTMLElement;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const inputLeft = inputRect.left - containerRect.left;

    const thumbW = 10;
    const x = inputLeft + (percent / 100) * (inputRect.width - thumbW) + thumbW / 2;

    popup.style.left = `${x}px`;
    popup.style.transform = 'translateX(-50%)';
  }, []);

  const handleSliderChange = useCallback((percent: number) => {
    setSliderPercent(percent);
    const maxAmount = calculateMaxAmount();
    const calculatedAmount = (maxAmount * percent) / 100;
    setDistributionAmount(calculatedAmount > 0 ? calculatedAmount.toFixed(6) : '');
    positionSliderPopup(percent);
  }, [positionSliderPopup, calculateMaxAmount]);

  const openExportModal = (wallet: { address: string, privateKey: string }) => {
    setExportingWallet(wallet);
    setPrivateKeyRevealed(false);
    setShowExportModal(true);
  };

  const closeExportModal = () => {
    setShowExportModal(false);
    setExportingWallet(null);
    setPrivateKeyRevealed(false);
  };

  const revealPrivateKey = () => {
    setPrivateKeyRevealed(true);
  };

  const handleImportWallet = async () => {
    setImportError('');
    setIsImporting(true);

    try {
      if (!importPrivateKey.trim()) {
        setImportError('Please enter a private key');
        return;
      }

      let formattedKey = importPrivateKey.trim();
      if (!formattedKey.startsWith('0x')) {
        formattedKey = '0x' + formattedKey;
      }

      if (!isValidPrivateKey(formattedKey)) {
        setImportError('Invalid private key format (must be 64 hex characters)');
        return;
      }

      const existingWallet = subWallets.find(w => w.privateKey.toLowerCase() === formattedKey.toLowerCase());
      if (existingWallet) {
        setImportError('This wallet is already imported');
        return;
      }

      let walletAddress: string;
      try {
        walletAddress = privateKeyToAccount(formattedKey as `0x${string}`).address;
      } catch (walletError) {
        setImportError('Invalid private key - unable to create wallet');
        return;
      }

      const existingAddress = subWallets.find(w => w.address.toLowerCase() === walletAddress.toLowerCase());
      if (existingAddress) {
        setImportError('A wallet with this address already exists');
        return;
      }

      const newWallet = {
        address: walletAddress,
        privateKey: formattedKey
      };

      const updatedWallets = [...subWallets, newWallet];
      setSubWallets(updatedWallets);
      const newWalletNames = {
        ...walletNames,
        [walletAddress]: `Wallet ${updatedWallets.length}`
      };
      setWalletNames(newWalletNames);
      localStorage.setItem('crystal_wallet_names', JSON.stringify(newWalletNames));

      window.dispatchEvent(new CustomEvent('walletNamesUpdated', { detail: newWalletNames }));

      closeImportModal();
      showWalletImported(walletAddress);
    } catch (error) {
      setImportError('Failed to import wallet. Please check your private key.');
    } finally {
      setIsImporting(false);
    }
  };

  const openImportModal = () => {
    setImportPrivateKey('');
    setImportError('');
    setShowImportModal(true);
  };

  const closeImportModal = () => {
    setShowImportModal(false);
    setImportPrivateKey('');
    setImportError('');
  };

  const startEditingWallet = (address: string) => {
    setEditingWallet(address);
    setEditingName(walletNames[address] || `Wallet ${subWallets.findIndex(w => w.address === address) + 1}`);
  };

  const saveWalletName = (address: string) => {
    const newWalletNames = { ...walletNames, [address]: editingName || `Wallet ${subWallets.findIndex(w => w.address === address) + 1}` };
    setWalletNames(newWalletNames);
    localStorage.setItem('crystal_wallet_names', JSON.stringify(newWalletNames));

    window.dispatchEvent(new CustomEvent('walletNamesUpdated', { detail: newWalletNames }));

    setEditingWallet(null);
    setEditingName('');
  };

  const getWalletName = (address: string, walletIndex?: number) => {
    if (walletNames[address]) {
      return walletNames[address];
    }
    const actualIndex = subWallets.findIndex(w => w.address === address);
    return `Wallet ${actualIndex !== -1 ? actualIndex + 1 : (walletIndex !== undefined ? walletIndex + 1 : 1)}`;
  };

  const [showPNLCalendar, setShowPNLCalendar] = useState(false);

  // per-utc-day realized pnl and flow from the backend, summed across the active
  // wallet set. keys are YYYY-MM-DD, values in MON units
  const [dailyPnl, setDailyPnl] = useState<Record<string, {
    realized: number; buyVolume: number; sellVolume: number;
    trades: number; buyCount: number; sellCount: number;
  }>>({});
  const [dailyPnlLoading, setDailyPnlLoading] = useState(false);

  const dailyPnlWallets = isSpectating && spectatedAddress
    ? [spectatedAddress]
    : (address ? [address] : []);

  const [pnl24h, setPnl24h] = useState<{ realized: number; unrealized: number } | null>(null);

  useEffect(() => {
    if (activeTab !== 'trenches') return;
    const addr = (isSpectating && spectatedAddress) ? spectatedAddress : address;
    if (!addr) { setPnl24h(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${settings.backend}/user?addresses=${addr.toLowerCase()}&merged=1&limit=1`);
        if (!res.ok) throw new Error('summary unavailable');
        const body = await res.json();
        const sum = body?.merged?.summary;
        if (cancelled || !sum) return;
        setPnl24h({
          realized: Number(sum.realized_pnl_24h_native ?? 0) / 1e18,
          unrealized: Number(sum.unrealized_pnl_24h_native ?? 0) / 1e18,
        });
      } catch {
        if (!cancelled) setPnl24h(null);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, address, isSpectating, spectatedAddress]);

  const fetchDailyPnl = useCallback(async () => {
    const wallets = dailyPnlWallets.filter(Boolean);
    if (wallets.length === 0) {
      setDailyPnl({});
      setDailyPnlLoading(false);
      return;
    }
    setDailyPnlLoading(true);
    try {
      const bodies = await Promise.all(wallets.map(async (addr) => {
        // days are bucketed in the viewer's own timezone: bucketing them in utc
        // put an evening trade on the next day's cell for anyone west of it
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const res = await fetch(`${settings.backend}/portfolio/${addr}/daily?days=365&tz=${encodeURIComponent(tz)}`);
        if (!res.ok) return null;
        return res.json();
      }));
      const merged: Record<string, {
        realized: number; buyVolume: number; sellVolume: number;
        trades: number; buyCount: number; sellCount: number;
      }> = {};
      for (const body of bodies) {
        for (const row of body?.rows ?? []) {
          const cur = merged[row.day] ?? { realized: 0, buyVolume: 0, sellVolume: 0, trades: 0, buyCount: 0, sellCount: 0 };
          cur.realized += Number(row.realized_pnl_native ?? 0) / 1e18;
          cur.buyVolume += Number(row.buy_volume_native ?? 0) / 1e18;
          cur.sellVolume += Number(row.sell_volume_native ?? 0) / 1e18;
          cur.trades += Number(row.trade_count ?? 0);
          cur.buyCount += Number(row.buy_count ?? 0);
          cur.sellCount += Number(row.sell_count ?? 0);
          merged[row.day] = cur;
        }
      }
      setDailyPnl(merged);
    } catch (error) {
      console.error('daily pnl fetch failed', error);
    } finally {
      setDailyPnlLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSpectating, spectatedAddress, scaAddress, JSON.stringify(dailyPnlWallets)]);

  useEffect(() => {
    if (activeTab === 'trenches') fetchDailyPnl();
  }, [activeTab, fetchDailyPnl]);

  // lp share positions from indexed transfers, no per-pool chain reads
  const [lpPositions, setLpPositions] = useState<any[]>([]);
  const [lpLoading, setLpLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'spot') return;
    const addr = (isSpectating ? spectatedAddress : address) || '';
    if (!addr) { setLpPositions([]); return; }
    let cancelled = false;
    setLpLoading(true);
    (async () => {
      try {
        const res = await fetch(`${settings.backend}/pools/positions/${String(addr).toLowerCase()}`);
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (!cancelled) setLpPositions(body.positions ?? []);
      } catch (error) {
        console.error('lp positions fetch failed', error);
        if (!cancelled) setLpPositions([]);
      } finally {
        if (!cancelled) setLpLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, address, isSpectating, spectatedAddress]);

  const [walletSearchQuery, setWalletSearchQuery] = useState<string>('');

  const handleMaxAmount = () => {
    const maxAmount = calculateMaxAmount();
    setDistributionAmount(maxAmount.toFixed(6));
    setSliderPercent(100);
  };

  const getWalletBalance = (address: string) => {
    const balances = walletTokenBalances[address];
    if (!balances) return 0;

    const ethToken = tokenList.find(t => t.address === settings.chainConfig[activechain].eth);
    if (ethToken && balances[ethToken.address]) {
      return Number(balances[ethToken.address]) / 10 ** Number(ethToken.decimals);
    }

    return 0;
  };

  interface SelectionRect {
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  }

  interface DragReorderState {
    draggedIndex: number;
    dragOverIndex: number;
    dragOverPosition: 'top' | 'bottom' | null;
    draggedContainer: 'main' | 'source' | 'destination' | null;
    dragOverContainer: 'main' | 'source' | 'destination' | null;
  }
  const [activeSelectionContainer, setActiveSelectionContainer] = useState<'main' | 'source' | 'destination' | null>(null);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [_dragStartPoint, setDragStartPoint] = useState<{ x: number; y: number } | null>(null);
  const [isMultiDrag, setIsMultiDrag] = useState(false);
  const [activeHistoryTab, setActiveHistoryTab] = useState<'positions' | 'history' | 'top100' | 'activity'>('positions');
  const [isActivityCombined, setIsActivityCombined] = useState(window.innerWidth <= 1320);
  const [listVisible, setListVisible] = useState<Record<string, number>>({});
  const visibleFor = (k: string) => listVisible[k] ?? 50;
  const showMoreOf = (k: string) => setListVisible((v) => ({ ...v, [k]: (v[k] ?? 50) + 50 }));

  // the activity feed is every kind of thing a wallet did, not just fills: one
  // request across the selected wallets rather than a tab per event type
  const [activityRows, setActivityRows] = useState<any[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityCursor, setActivityCursor] = useState<string | null>(null);
  const [top100Rows, setTop100Rows] = useState<any[]>([]);
  const [top100Loading, setTop100Loading] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1320px)');
    const handleChange = () => {
      setIsActivityCombined(mediaQuery.matches);
      if (!mediaQuery.matches) setActiveHistoryTab(tab => tab === 'activity' ? 'positions' : tab);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const fetchActivity = useCallback(async (loadMore: boolean = false) => {
    const wallets = dailyPnlWallets.filter(Boolean).map(a => String(a).toLowerCase());
    if (wallets.length === 0) { setActivityRows([]); setActivityCursor(null); return; }
    if (loadMore && activityCursor === null) return;
    setActivityLoading(true);
    try {
      const url = `${settings.backend}/activity/${wallets[0]}?limit=50`
        + (loadMore ? `&cursor=${encodeURIComponent(activityCursor as string)}` : '')
        + (wallets.length > 1 ? `&addresses=${wallets.join(',')}` : '');
      const res = await fetch(url);
      if (!res.ok) throw new Error(`http ${res.status}`);
      const body = await res.json();
      const items = body.items ?? [];
      if (items.some((item: any) => ORDER_ACTIVITY_TYPES.has(item.type))) {
        try {
          const orderRes = await fetch(`${settings.backend}/orderbook/history/${wallets[0]}?limit=500&before_ts=${Math.max(...items.map((item: any) => Number(item.timestamp ?? 0))) + 1}${wallets.length > 1 ? `&addresses=${wallets.join(',')}` : ''}`);
          if (orderRes.ok) {
            const orderBody = await orderRes.json();
            items.forEach((item: any) => {
              if (!ORDER_ACTIVITY_TYPES.has(item.type)) return;
              const event = (orderBody.events ?? []).find((orderEvent: any) => orderEvent.txhash === item.txhash && Number(orderEvent.log_index) === Number(item.logIndex) && String(orderEvent.price) === String(item.priceNative) && String(orderEvent.size) === String(item.amountToken));
              if (event) item.isBuy = event.is_buy;
            });
          }
        } catch { }
      }
      setActivityRows(prev => (loadMore ? [...prev, ...items] : items));
      setActivityCursor(body.next_cursor ?? null);
    } catch (error) {
      console.error('activity fetch failed', error);
      if (!loadMore) { setActivityRows([]); setActivityCursor(null); }
    } finally {
      setActivityLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(dailyPnlWallets), activityCursor]);

  useEffect(() => {
    fetchActivity(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(dailyPnlWallets)]);

  const renderActivityContent = () => (
    <div className="meme-oc-section-content" data-section="activity">
      <div className="meme-oc-header">
        <div className="meme-oc-header-cell">{t('token')}</div>
        <div className="meme-oc-header-cell">{t('action')}</div>
        <div className="meme-oc-header-cell">{t('boardAmount')}</div>
        <div className="meme-oc-header-cell activity-price">MC / Price</div>
      </div>
      <div className="portfolio-meme-oc-items">
        {activityLoading && activityRows.length === 0 ? (
          <div className="meme-oc-empty">{t('loadingActivity')}</div>
        ) : activityRows.length === 0 ? (
          <div className="meme-oc-empty">{t('noRecentActivity')}</div>
        ) : (
          activityRows.map((a: any, i: number) => {
            const isOrderActivity = ORDER_ACTIVITY_TYPES.has(a.type);
            const isTakerActivity = a.type === 'taker_buy' || a.type === 'taker_sell';
            const isBuyActivity = a.type === 'buy' || a.type === 'taker_buy' || (isOrderActivity && a.isBuy === true);
            const isSellActivity = a.type === 'sell' || a.type === 'taker_sell' || (isOrderActivity && a.isBuy === false);
            const label = isOrderActivity && typeof a.isBuy === 'boolean'
              ? `${a.type === 'order_place' ? 'Place' : a.type === 'order_cancel' ? 'Cancel' : a.type === 'order_fill' ? 'Fill' : 'Update'} ${a.isBuy ? 'Buy' : 'Sell'}`
              : a.type === 'taker_buy'
                ? 'Buy'
                : a.type === 'taker_sell'
                  ? 'Sell'
              : String(a.type || '').split('_').map((w: string) => (w === 'lp' ? 'LP' : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
            const native = Number(a.amountNative ?? 0) / 1e18;
            const hasMarketCap = LAUNCHPAD_PRICE_TYPES.has(String(a.type || ''));
            const mcapUsd = hasMarketCap
              ? Number(a.priceNative ?? 0) * 1_000_000_000 * monUsdPrice
              : 0;
            const isOnchainTx = /^0x[0-9a-fA-F]{64}$/.test(String(a.txhash || ''));
            const counterparty = String(a.subject || '');
            const activityMarket: any = Object.values(markets).find((market: any) => String(market.address || '').toLowerCase() === counterparty.toLowerCase());
            const subjectToken = tokenList.find((token) => String(token.address).toLowerCase() === counterparty.toLowerCase());
            const rawLabel = a.symbol || a.name || '';
            const tokenLabel = rawLabel
              ? normalizeTicker(rawLabel, activechain)
              : activityMarket?.baseAsset
                ? normalizeTicker(activityMarket.baseAsset, activechain)
                : subjectToken
                  ? normalizeTicker(subjectToken.symbol || subjectToken.ticker, activechain)
                  : (a.type === 'referral_use' && counterparty
                    ? `${counterparty.slice(0, 6)}...${counterparty.slice(-4)}`
                    : '-');
            const activityPosition = activePositions.find((p) => String(p.tokenId).toLowerCase() === counterparty.toLowerCase() || normalizeTicker(p.symbol || '', activechain).toLowerCase() === tokenLabel.toLowerCase());
            const listedToken = subjectToken || tokenList.find((token) => String(token.address).toLowerCase() === String(activityMarket?.baseAddress ?? counterparty).toLowerCase() || normalizeTicker(token.symbol || token.ticker || '', activechain).toLowerCase() === tokenLabel.toLowerCase());
            const tokenAddress = String(activityMarket?.baseAddress ?? activityPosition?.tokenId ?? listedToken?.address ?? counterparty);
            const tokenImageUrl = a.imageUrl || a.metadata_cid || activityPosition?.imageUrl || listedToken?.image || '';
            const amountAssetAddress = isTakerActivity ? activityMarket?.quoteAddress : isOrderActivity ? (a.isBuy ? activityMarket?.quoteAddress : activityMarket?.baseAddress) : counterparty;
            const amountTokenInfo = tokenList.find((token) => String(token.address).toLowerCase() === String(amountAssetAddress ?? '').toLowerCase());
            const amountTicker = isTakerActivity ? activityMarket?.quoteAsset : isOrderActivity ? (a.isBuy ? activityMarket?.quoteAsset : activityMarket?.baseAsset) : tokenLabel;
            const amount = isTakerActivity
              ? Number(a.amountNative ?? 0) / 10 ** Number(activityMarket?.quoteDecimals ?? 18)
              : isOrderActivity
              ? Number(a.amountToken ?? 0) / 10 ** Number(a.isBuy ? activityMarket?.quoteDecimals ?? 18 : activityMarket?.baseDecimals ?? 18)
              : a.type === 'fee_claim'
                ? (native || Number(a.amountToken ?? 0) / 10 ** Number(amountTokenInfo?.decimals ?? 18))
                : native;
            const orderQuoteAmount = isOrderActivity && activityMarket
              ? (a.isBuy ? amount : Number(a.amountToken ?? 0) * Number(a.priceNative ?? 0) / (Number(activityMarket.scaleFactor) * 10 ** Number(activityMarket.quoteDecimals)))
              : 0;
            const amountUsd = isOrderActivity
              ? activityMarket?.quoteAsset === 'USDC' ? orderQuoteAmount : 0
              : isTakerActivity
                ? activityMarket?.quoteAsset === 'USDC' ? amount : amount * monUsdPrice
              : a.type === 'fee_claim'
                ? amountTicker === 'USDC' ? amount : amount * monUsdPrice
                : native * monUsdPrice;
            const activityPrice = (isOrderActivity || isTakerActivity) && activityMarket ? Number(a.priceNative ?? 0) / Number(activityMarket.priceFactor) : 0;
            const ageSecs = Math.max(0, Math.floor(Date.now() / 1000) - Number(a.timestamp ?? 0));
            const age = ageSecs < 60 ? `${ageSecs}s`
              : ageSecs < 3600 ? `${Math.floor(ageSecs / 60)}m`
                : ageSecs < 86400 ? `${Math.floor(ageSecs / 3600)}h`
                  : `${Math.floor(ageSecs / 86400)}d`;
            return (
              <div className="meme-portfolio-oc-item" key={`${a.txhash}-${i}`}>
                <div className="meme-oc-cell">
                  {tokenLabel !== '-' ? <div className="oc-meme-wallet-info">
                    <div className="meme-portfolio-token-info">
                      {tokenImageUrl && !tokenImageErrors[tokenAddress || tokenLabel] ? (
                        <img src={tokenImageUrl} alt={tokenLabel} className="meme-portfolio-token-icon" onError={() => setTokenImageErrors((prev) => ({ ...prev, [tokenAddress || tokenLabel]: true }))} />
                      ) : (
                        <div className="meme-portfolio-token-icon activity-token-fallback">{tokenLabel.slice(0, 2).toUpperCase()}</div>
                      )}
                      <span className="portfolio-meme-wallet-address">
                        <span className="meme-token-symbol-portfolio">{tokenLabel}</span>
                      </span>
                    </div>
                  </div> : '-'}
                </div>
                <div className="meme-oc-cell activity-type">
                  {isOrderActivity && typeof a.isBuy === 'boolean' ? (
                    <div className="meme-trade-info">
                      <span className={`meme-usd-amount ${isBuyActivity ? 'buy' : 'sell'}`}>{label}</span>
                      <span className="meme-token-name-portfolio">{age}</span>
                    </div>
                  ) : (
                    <div className="meme-trade-info">
                      <span className={`meme-usd-amount ${isBuyActivity ? 'buy' : isSellActivity ? 'sell' : ''}`}>{label}</span>
                      <span className="meme-token-name-portfolio">{age}</span>
                    </div>
                  )}
                </div>
                <div className="meme-oc-cell">
                  {amount > 0 ? (
                    <div className="meme-trade-info">
                      <div className="meme-ordercenter-info">
                        <img className="meme-portfolio-monad-icon" src={(isOrderActivity || isTakerActivity || a.type === 'fee_claim') && amountTokenInfo?.image || monadicon} alt={amountTicker || 'MON'} />
                        <span className={`meme-usd-amount ${isBuyActivity ? 'buy' : isSellActivity ? 'sell' : ''}`}>{fmt(amount)}</span>
                      </div>
                      {amountUsd > 0 && <span className="meme-token-name-portfolio">{`$${fmt(amountUsd)}`.replace('$<', '<$')}</span>}
                    </div>
                  ) : '-'}
                </div>
                <div className="meme-oc-cell activity-price">
                  {activityPrice > 0 ? (
                    <span className="meme-usd-amount">{activityMarket?.quoteAsset === 'USDC' ? '$' : ''}{activityPrice.toLocaleString('en-US', { maximumFractionDigits: Math.min(20, Math.max(2, Math.floor(Math.log10(Number(activityMarket.priceFactor))))) })}</span>
                  ) : <span className="meme-usd-amount">{hasMarketCap && mcapUsd > 0 ? `$${fmt(mcapUsd)} MC` : '-'}</span>}
                </div>
                <div className="meme-oc-cell activity-explorer">
                  {isOnchainTx ? (
                    <Tooltip content="View on Explorer"><a href={`${settings.chainConfig[activechain].explorer}/tx/${a.txhash}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a></Tooltip>
                  ) : (
                    <span>-</span>
                  )}
                </div>
              </div>
            );
          })
        )}
        {activityCursor !== null && activityRows.length > 0 && (
          <button
            className="trenches-activity-tab activity-load-more"
            style={{ margin: '8px auto', display: 'block', color: 'rgb(221, 221, 224)' }}
            disabled={activityLoading}
            onClick={() => fetchActivity(true)}
          >
            {activityLoading ? 'Loading…' : 'Load more'}
          </button>
        )}
      </div>
    </div>
  );

  const fetchTop100 = useCallback(async () => {
    const wallets = dailyPnlWallets.filter(Boolean).map(a => String(a).toLowerCase());
    if (wallets.length === 0) { setTop100Rows([]); return; }
    setTop100Loading(true);
    try {
      const url = `${settings.backend}/user?addresses=${wallets.join(',')}&merged=1&limit=100&offset=0`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`http ${res.status}`);
      const body = await res.json();
      setTop100Rows((body?.merged?.positions ?? []).map((p: any) => ({
        tokenId: p.token,
        symbol: p.symbol,
        name: p.name,
        metadataCID: p.metadata_cid,
        imageUrl: p.metadata_cid || '',
        boughtTokens: Number(p.token_bought ?? 0) / 1e18,
        soldTokens: Number(p.token_sold ?? 0) / 1e18,
        spentNative: Number(p.native_spent ?? 0) / 1e18,
        receivedNative: Number(p.native_received ?? 0) / 1e18,
        remainingTokens: Number(p.balance_token ?? 0) / 1e18,
        lastPrice: Number(p.last_price_native ?? 0),
        market: p.market ?? '',
        core: p.core,
        source: p.source,
        pnlNative: Number(p.total_pnl_native ?? 0) / 1e18,
      })));
    } catch (error) {
      console.error('top 100 fetch failed', error);
      setTop100Rows([]);
    } finally {
      setTop100Loading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(dailyPnlWallets)]);

  useEffect(() => {
    if (activeHistoryTab === 'top100') fetchTop100();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHistoryTab, JSON.stringify(dailyPnlWallets)]);

  const [dragReorderState, setDragReorderState] = useState<DragReorderState>({
    draggedIndex: -1,
    dragOverIndex: -1,
    dragOverPosition: null,
    draggedContainer: null,
    dragOverContainer: null
  });
  const [dropPreviewLine, setDropPreviewLine] = useState<{ top: number; containerKey: string } | null>(null);
  const getWalletTokenCount = (address: string) => {
    const balances = walletTokenBalances[address];
    if (!balances) return 0;

    const ethAddress = settings.chainConfig[activechain]?.eth;
    let count = 0;

    for (const [tokenAddr, balance] of Object.entries(balances)) {
      if (tokenAddr !== ethAddress && balance && BigInt(balance.toString()) > 0n) {
        count++;
      }
    }

    return count;
  };
  const startSelection = (e: React.MouseEvent, containerKey: 'main' | 'source' | 'destination') => {
    if (e.button !== 0) return;

    if ((e.target as HTMLElement).closest('.draggable-wallet-item')) {
      return;
    }

    if (!e.ctrlKey && !e.metaKey) {
      setSelectedWalletsPerContainer({
        main: new Set(),
        source: new Set(),
        destination: new Set()
      });
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;

    setActiveSelectionContainer(containerKey);
    setDragStartPoint({ x: e.clientX, y: e.clientY });
    setSelectionRect({
      startX,
      startY,
      currentX: startX,
      currentY: startY
    });
  };

  const [selectedWalletsPerContainer, setSelectedWalletsPerContainer] = useState<{
    main: Set<string>;
    source: Set<string>;
    destination: Set<string>;
  }>({
    main: new Set(),
    source: new Set(),
    destination: new Set()
  });

  const updateSelection = (e: React.MouseEvent, container: HTMLElement, containerKey: 'main' | 'source' | 'destination') => {
    if (activeSelectionContainer !== containerKey || !selectionRect) return;

    const rect = container.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;

    setSelectionRect(prev => prev ? {
      ...prev,
      currentX,
      currentY
    } : null);

    const walletElements = container.querySelectorAll('.draggable-wallet-item');
    const newSelection = new Set<string>();

    walletElements.forEach((element) => {
      const walletRect = element.getBoundingClientRect();
      const elementRect = {
        left: walletRect.left - rect.left,
        top: walletRect.top - rect.top,
        right: walletRect.right - rect.left,
        bottom: walletRect.bottom - rect.top
      };

      const selectionBounds = {
        left: Math.min(selectionRect.startX, currentX),
        top: Math.min(selectionRect.startY, currentY),
        right: Math.max(selectionRect.startX, currentX),
        bottom: Math.max(selectionRect.startY, currentY)
      };

      if (elementRect.left < selectionBounds.right &&
        elementRect.right > selectionBounds.left &&
        elementRect.top < selectionBounds.bottom &&
        elementRect.bottom > selectionBounds.top) {

        const walletAddress = element.getAttribute('data-wallet-address');
        if (walletAddress) newSelection.add(walletAddress);
      }
    });

    setPreviewSelection(newSelection);
  };

  const endSelection = () => {
    if (activeSelectionContainer && previewSelection.size > 0) {
      setSelectedWalletsPerContainer(prev => {
        const combined = new Set(prev[activeSelectionContainer]);
        previewSelection.forEach(addr => combined.add(addr));
        return {
          ...prev,
          [activeSelectionContainer]: combined
        };
      });
    }

    setPreviewSelection(new Set());
    setActiveSelectionContainer(null);
    setSelectionRect(null);
    setDragStartPoint(null);
  };

  const handleMultiDragStart = (e: React.DragEvent, containerType: 'main' | 'source' | 'destination') => {
    e.stopPropagation();
    setIsMultiDrag(true);

    const walletsInContainer = getWalletsForContainer(containerType);
    const selectedWalletsData = walletsInContainer
      .filter((w) => {
        return w.address !== scaAddress && selectedWalletsPerContainer[containerType].has(w.address);
      })
      .map((w, arrayIndex) => {
        const actualIndex = containerType === 'main'
          ? subWallets.findIndex(sw => sw.address === w.address)
          : arrayIndex;

        return {
          address: w.address,
          privateKey: w.privateKey,
          name: getWalletName(w.address),
          balance: getWalletBalance(w.address),
          index: actualIndex,
        };
      });

    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/json', JSON.stringify({
      type: 'multi-drag',
      wallets: selectedWalletsData,
      sourceContainer: containerType,
      count: selectedWalletsData.length,
      timestamp: Date.now()
    }));
  };

  const handleMultiDrop = (e: React.DragEvent, targetZone: 'source' | 'destination' | 'main') => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverZone(null);
    setDropPreviewLine(null);

    try {
      const jsonData = e.dataTransfer.getData('application/json');

      if (jsonData) {
        const data = JSON.parse(jsonData);

        if (data.type === 'multi-drag' && data.wallets && data.wallets.length > 0) {
          const { sourceContainer } = data;
          let wallets = data.wallets;

          // same rule as the single drop: nothing without a key can be a source
          if (targetZone === 'source') {
            const signable = wallets.filter((w: any) => w?.type !== 'mainWallet' && !!w?.privateKey);
            if (signable.length !== wallets.length) {
              showDistributionOutcome(0, 0, 0, 0, 0, 'The main wallet cannot be a distribution source, use Transfer instead');
            }
            wallets = signable;
            if (wallets.length === 0) {
              setSelectedWalletsPerContainer({ main: new Set(), source: new Set(), destination: new Set() });
              setIsMultiDrag(false);
              return;
            }
          }

          if (sourceContainer !== targetZone) {
            if (sourceContainer === 'source') {
              setSourceWallets(prev => {
                const filtered = prev.filter(w => !wallets.some((sw: any) => sw.address === w.address));
                return filtered;
              });
            } else if (sourceContainer === 'destination') {
              setDestinationWallets(prev => {
                const filtered = prev.filter(w => !wallets.some((sw: any) => sw.address === w.address));
                return filtered;
              });
            }

            if (targetZone === 'source') {
              setSourceWallets(prev => {
                const newWallets = wallets.filter((w: any) => !prev.some(pw => pw.address === w.address));
                return [...prev, ...newWallets];
              });
            } else if (targetZone === 'destination') {
              setDestinationWallets(prev => {
                const newWallets = wallets.filter((w: any) => !prev.some(pw => pw.address === w.address));
                return [...prev, ...newWallets];
              });
            }
          }
          setSelectedWalletsPerContainer({
            main: new Set(),
            source: new Set(),
            destination: new Set()
          });
          setIsMultiDrag(false);
          return;
        } else if (data.type === 'reorder') {
          handleReorderDrop(e, targetZone as any);
          return;
        }
      }
    } catch (error) {
    }

    try {
      const textData = e.dataTransfer.getData('text/plain');
      if (textData) {
        handleDrop(e, targetZone as any);
        return;
      }
    } catch (error) {
    }
    setIsMultiDrag(false);
    if (draggedWallet?.sourceZone) {
      handleDropBetweenZones(e, targetZone as any);
    } else {
      handleDrop(e, targetZone as any);
    }
  };

  useEffect(() => {
    if (subWallets.length > 0) {
      let needsUpdate = false;
      const updatedNames = { ...walletNames };

      subWallets.forEach((wallet, index) => {
        if (!updatedNames[wallet.address]) {
          updatedNames[wallet.address] = `Wallet ${index + 1}`;
          needsUpdate = true;
        }
      });

      if (needsUpdate) {
        setWalletNames(updatedNames);
        localStorage.setItem('crystal_wallet_names', JSON.stringify(updatedNames));
        window.dispatchEvent(new CustomEvent('walletNamesUpdated', { detail: updatedNames }));
      }
    }
  }, [subWallets.length]);

  useEffect(() => {
    const handleGlobalMouseUp = () => {
      endSelection();
      setDropPreviewLine(null);
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMultiDrag(false);
        setDropPreviewLine(null);
        endSelection();
      }
    };

    document.addEventListener('mouseup', handleGlobalMouseUp);
    document.addEventListener('keydown', handleGlobalKeyDown);

    return () => {
      document.removeEventListener('mouseup', handleGlobalMouseUp);
      document.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  const handleReorderDragOver = (e: React.DragEvent, targetIndex: number, containerKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (isMultiDrag) {
      return;
    }

    const element = e.currentTarget as HTMLElement;
    const rect = element.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const isTopHalf = y < rect.height / 2;

    const containerType = containerKey.split('-')[0] as 'main' | 'source' | 'destination';

    setDragReorderState(prev => ({
      ...prev,
      dragOverIndex: targetIndex,
      dragOverPosition: isTopHalf ? 'top' : 'bottom',
      dragOverContainer: containerType
    }));

    const parentElement = element.parentElement;
    if (parentElement) {
      const parentRect = parentElement.getBoundingClientRect();
      const lineTop = isTopHalf ?
        rect.top - parentRect.top :
        rect.bottom - parentRect.top;

      setDropPreviewLine({ top: lineTop, containerKey });
    }
  };

  const handleReorderDropWithData = (reorderData: any, containerType: 'main' | 'source' | 'destination') => {
    try {
      if (reorderData.type === 'reorder' && reorderData.container === containerType) {
        const { index: draggedIndex } = reorderData;
        const { dragOverIndex, dragOverPosition } = dragReorderState;

        if (draggedIndex === dragOverIndex) {
          if (draggedIndex === dragOverIndex) {
            setDragReorderState({
              draggedIndex: -1,
              dragOverIndex: -1,
              dragOverPosition: null,
              draggedContainer: null,
              dragOverContainer: null
            });
            setDropPreviewLine(null);
            return;
          } setDropPreviewLine(null);
          return;
        }

        let targetIndex = dragOverIndex;

        if (dragOverPosition === 'bottom') {
          targetIndex++;
        }

        if (draggedIndex < targetIndex) {
          targetIndex--;
        }

        targetIndex = Math.max(0, targetIndex);

        if (containerType === 'main') {
          const reorderedWallets = [...subWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setSubWallets(reorderedWallets);
        } else if (containerType === 'source') {
          const reorderedWallets = [...sourceWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setSourceWallets(reorderedWallets);
        } else if (containerType === 'destination') {
          const reorderedWallets = [...destinationWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setDestinationWallets(reorderedWallets);
        }
      }
    } catch (error) {
    }


    setDragReorderState({
      draggedIndex: -1,
      dragOverIndex: -1,
      dragOverPosition: null,
      draggedContainer: null,
      dragOverContainer: null
    });
    setDropPreviewLine(null); setDropPreviewLine(null);
  };

  const handleReorderDrop = (e: React.DragEvent, containerType: 'main' | 'source' | 'destination') => {
    e.preventDefault();
    e.stopPropagation();

    try {
      let reorderData = e.dataTransfer.getData('text/reorder');
      if (!reorderData) {
        const jsonData = e.dataTransfer.getData('application/json');
        if (jsonData) {
          const data = JSON.parse(jsonData);
          if (data.type === 'reorder') {
            reorderData = jsonData;
          }
        }
      }

      if (!reorderData || reorderData.trim() === '') {
        return;
      }

      const data = JSON.parse(reorderData);

      if (data.type === 'reorder' && data.container === containerType) {
        const { index: draggedIndex } = data;
        const { dragOverIndex, dragOverPosition } = dragReorderState;

        if (draggedIndex === dragOverIndex) {
          setDragReorderState({
            draggedIndex: -1,
            dragOverIndex: -1,
            dragOverPosition: null,
            draggedContainer: null,
            dragOverContainer: null
          });
          setDropPreviewLine(null);
          return;
        }

        let targetIndex = dragOverIndex;

        if (dragOverPosition === 'bottom') {
          targetIndex++;
        }

        if (draggedIndex < targetIndex) {
          targetIndex--;
        }

        targetIndex = Math.max(0, targetIndex);

        if (containerType === 'main') {
          const reorderedWallets = [...subWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setSubWallets(reorderedWallets);
        } else if (containerType === 'source') {
          const reorderedWallets = [...sourceWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setSourceWallets(reorderedWallets);
        } else if (containerType === 'destination') {
          const reorderedWallets = [...destinationWallets];
          const maxIndex = reorderedWallets.length - 1;
          targetIndex = Math.min(targetIndex, maxIndex);

          const [movedWallet] = reorderedWallets.splice(draggedIndex, 1);
          reorderedWallets.splice(targetIndex, 0, movedWallet);
          setDestinationWallets(reorderedWallets);
        }
      }
    } catch (error) {
    }

    setDragReorderState({
      draggedIndex: -1,
      dragOverIndex: -1,
      dragOverPosition: null,
      draggedContainer: null,
      dragOverContainer: null
    });
    setDropPreviewLine(null);
  };

  const getWalletsForContainer = (containerType: 'main' | 'source' | 'destination') => {
    switch (containerType) {
      case 'main':
        return subWallets.filter(wallet =>
          !sourceWallets.some(w => w.address === wallet.address) &&
          !destinationWallets.some(w => w.address === wallet.address)
        );
      case 'source':
        return sourceWallets;
      case 'destination':
        return destinationWallets;
      default:
        return [];
    }
  };

  const toggleWalletSelection = useCallback(
    (address: string) => {
      if (!setSelectedWallets) return;

      const newSelected = new Set(selectedWallets);
      if (newSelected.has(address)) {
        newSelected.delete(address);
      } else {
        newSelected.add(address);
      }
      setSelectedWallets(newSelected);
    },
    [selectedWallets, setSelectedWallets],
  );

  const renderWalletItem = (wallet: any, index: number, containerType: 'main' | 'source' | 'destination', containerKey: string) => {
    const isMainWallet = wallet.address == scaAddress;
    const isSelected = selectedWalletsPerContainer[containerType].has(wallet.address);
    const isPreviewSelected = previewSelection.has(wallet.address);
    const isDragging = dragReorderState.draggedIndex === index && dragReorderState.draggedContainer === containerType;
    const isDragOver = dragReorderState.dragOverIndex === index && dragReorderState.dragOverContainer === containerType;

    return (
      <div
        key={wallet.address}
        data-wallet-address={wallet.address}
        className={`draggable-wallet-item ${isMainWallet ? 'fixed-wallet-item' : ''} ${isSelected ? 'selected' : ''} ${isPreviewSelected ? 'preview-selected' : ''} ${isDragging ? 'dragging' : ''} ${isMultiDrag && isSelected ? 'multi-drag-ghost' : ''} ${(isSelected || isPreviewSelected) ? 'handle-visible' : ''}`}
        draggable={!isMainWallet}
        onDragStart={(e) => {
          if (isMainWallet) {
            e.preventDefault();
            return;
          }
          setDropPreviewLine(null);
          setDragReorderState(prev => ({
            ...prev,
            draggedIndex: index,
            draggedContainer: containerType
          }));
          if (selectedWalletsPerContainer[containerType].size > 1 && isSelected) {
            handleMultiDragStart(e, containerType);
            return;
          }

          setSelectedWalletsPerContainer(prev => ({
            ...prev,
            [containerType]: new Set([wallet.address])
          }));

          if (containerType === 'main') {
            const dragData = {
              address: wallet.address,
              privateKey: wallet.privateKey,
              name: getWalletName(wallet.address, index),
              balance: getWalletBalance(wallet.address),
              index,
              type: 'single-main-drag'
            };
            e.dataTransfer.setData('application/json', JSON.stringify(dragData));
            e.dataTransfer.setData('text/plain', JSON.stringify(dragData));
          } else {
            const dragData = {
              ...wallet,
              sourceZone: containerType,
              type: 'single-zone-drag'
            };
            e.dataTransfer.setData('application/json', JSON.stringify(dragData));
            e.dataTransfer.setData('text/plain', JSON.stringify(dragData));
          }

          const reorderData = {
            type: 'reorder',
            index: index,
            container: containerType,
            timestamp: Date.now()
          };
          e.dataTransfer.setData('text/reorder', JSON.stringify(reorderData));

          setDragReorderState(prev => ({ ...prev, draggedIndex: index }));
        }}
        onDragEnd={() => {
          setIsMultiDrag(false);
          setDragReorderState({
            draggedIndex: -1,
            dragOverIndex: -1,
            dragOverPosition: null,
            draggedContainer: null,
            dragOverContainer: null
          });
          setDropPreviewLine(null);
          setDraggedWallet(null);
          setDragOverZone(null);
        }}
        onDragOver={(e) => {
          if (!isMultiDrag) {
            handleReorderDragOver(e, index, containerKey);
          }
        }}
        onDragLeave={(e) => {
          const relatedTarget = e.relatedTarget as Node;
          if (!e.currentTarget.contains(relatedTarget)) {
            setDropPreviewLine(null);
            setDragReorderState(prev => ({ ...prev, dragOverIndex: -1, dragOverPosition: null, draggedContainer: null }));
          }
        }}
        onDrop={(e) => {
          if (!isMultiDrag) {
            e.stopPropagation();

            const reorderDataStr = e.dataTransfer.getData('text/reorder');
            if (reorderDataStr) {
              try {
                const reorderData = JSON.parse(reorderDataStr);
                if (reorderData.type === 'reorder' && reorderData.container === containerType) {
                  handleReorderDropWithData(reorderData, containerType);
                  return;
                }
              } catch (err) {
              }
            }

            handleUniversalDrop(e, containerType);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();

          if (e.ctrlKey || e.metaKey) {
            setSelectedWalletsPerContainer(prev => {
              const newContainerSet = new Set(prev[containerType]);
              if (newContainerSet.has(wallet.address)) {
                newContainerSet.delete(wallet.address);
              } else {
                newContainerSet.add(wallet.address);
              }
              return {
                ...prev,
                [containerType]: newContainerSet
              };
            });
          } else {
            setSelectedWalletsPerContainer({
              main: containerType === 'main' ? new Set([wallet.address]) : new Set(),
              source: containerType === 'source' ? new Set([wallet.address]) : new Set(),
              destination: containerType === 'destination' ? new Set([wallet.address]) : new Set()
            });
          }
        }}
      >
        {!isMultiDrag && dropPreviewLine && dropPreviewLine.containerKey === containerKey && isDragOver && (
          <div
            className="drop-preview-line"
            style={{
              top: dragReorderState.dragOverPosition === 'top' ? -1 : '100%'
            }}
          />
        )}

        <div className="wallet-active-checkbox-container">
          <Tooltip content={selectedWallets.has(wallet.address) ? "Active Wallet" : "Select as Active Wallet"}>
            <input
              type="checkbox"
              className="wallet-active-checkbox"
              checked={selectedWallets.has(wallet.address)}
              onChange={(e) => {
                e.stopPropagation();
                toggleWalletSelection(wallet.address)
              }}
              onClick={(e) => e.stopPropagation()}
            />
          </Tooltip>
        </div>
        <Tooltip content="Drag to move wallet">
          <img
            src={circle}
            className="wallet-drag-handle-icon"
          />
        </Tooltip>
        <div className="wallet-drag-info">
          <div className="wallet-name-container">
            {editingWallet === wallet.address ? (
              <div className="wallet-name-edit-container">
                <input
                  type="text"
                  className="wallet-name-input"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') {
                      saveWalletName(wallet.address);
                    } else if (e.key === 'Escape') {
                      setEditingWallet(null);
                      setEditingName('');
                    }
                  }}
                  autoFocus
                  onBlur={() => saveWalletName(wallet.address)}
                />
              </div>
            ) : (
              <div className="wallet-name-display">
                <span
                  className={`wallet-drag-name ${selectedWallets.has(wallet.address) ? 'active' : ''}`}
                  style={{
                    color: selectedWallets.has(wallet.address) ? '#d8dcff' : '#fff'
                  }}
                >
                  {getWalletName(wallet.address, index)}
                </span>
                <Edit2
                  size={12}
                  className="wallet-name-edit-icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    startEditingWallet(wallet.address);
                  }}
                />
              </div>
            )}
          </div>
          {editingWallet != wallet.address ? (
            <div className="wallet-dropdown-address"
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(wallet.address, 'Wallet address copied');
              }}
              style={{ cursor: 'pointer' }}>
              {wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}
              <svg
                className="wallet-dropdown-address-copy-icon"
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="currentColor"
                style={{ marginLeft: '2px' }}
              >
                <path d="M4 2c-1.1 0-2 .9-2 2v14h2V4h14V2H4zm4 4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2H8zm0 2h14v14H8V8z" />
              </svg>
            </div>
          ) : null}
        </div>

        <div className="wallet-drag-values">
          {(() => {
            const gasReserve = BigInt(settings.chainConfig[activechain].gasamount ?? 0);
            const balanceWei = walletTokenBalances[wallet.address]?.[
              settings.chainConfig[activechain]?.eth
            ] || 0n;
            const hasInsufficientGas = balanceWei > 0n && balanceWei <= gasReserve;

            return (
              <Tooltip content={hasInsufficientGas ? "Insufficient balance for gas" : "MON Balance"}>
                <div className={`wallet-drag-balance ${isBlurred ? 'blurred' : ''} ${hasInsufficientGas ? 'insufficient-gas' : ''}`}>
                  <img src={monadicon} className="wallet-drag-balance-mon-icon" alt="MON" />
                  {getWalletBalance(wallet.address).toFixed(2)}
                </div>
              </Tooltip>
            );
          })()}
        </div>
        <div className="wallet-drag-tokens">
          <div className="wallet-token-count">
            <div className="wallet-token-structure-icons">
              <div className="token1"></div>
              <div className="token2"></div>
              <div className="token3"></div>
            </div>
            <span className="wallet-total-tokens">{getWalletTokenCount(wallet.address)}</span>
          </div>
        </div>
        <div className="wallet-drag-actions">
          <Tooltip content="Deposit from Main Wallet">
            <button
              className="wallet-icon-button"
              onClick={(e) => {
                e.stopPropagation();
                setOneCTDepositAddress(wallet.address);
                setpopup(25)
                setTimeout(() => {
                  refetch();
                }, 0);
              }}
            >
              <Plus size={14} className="wallet-action-icon" />
            </button>
          </Tooltip>

          <Tooltip content="Export Private Key">
            <button
              className="wallet-icon-button key-button"
              onClick={(e) => {
                e.stopPropagation();
                openExportModal(wallet);
              }}
            >
              <img src={key} className="wallet-action-icon" alt={t('exportKey')} />
            </button>
          </Tooltip>

          <Tooltip content="View on Explorer">
            <a
              href={`${settings.chainConfig[activechain].explorer}/address/${wallet.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="wallet-icon-button explorer-button"
              onClick={(e) => e.stopPropagation()}
            >
              <svg
                className="wallet-action-icon-svg"
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="white"
              >
                <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
              </svg>
            </a>
          </Tooltip>

          <Tooltip content={subWallets.length > 1 ? 'Hide Wallet' : 'Your only wallet cannot be hidden'}>
            <button
              className="wallet-icon-button hide-button"
              disabled={!hideSubWallet || subWallets.length <= 1}
              onClick={(e) => {
                e.stopPropagation();
                hideSubWallet?.(wallet.address);
              }}
            >
              <svg
                className="wallet-action-icon-svg"
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                <path d="m2 2 20 20" />
              </svg>
            </button>
          </Tooltip>

          <Tooltip content="Delete Wallet">
            <button
              className="wallet-icon-button delete-button"
              disabled={true}
              onClick={(e) => {
                e.stopPropagation();
                confirmDeleteWallet(wallet.address);
              }}
            >
              <img src={trash} className="wallet-action-icon" alt={t('deleteWallet')} />
            </button>
          </Tooltip>
        </div>
      </div>
    );
  };

  const renderWalletContainer = (
    wallets: any[],
    containerType: 'main' | 'source' | 'destination',
    containerKey: string,
    emptyMessage: string,
    containerRef: React.RefObject<HTMLDivElement>
  ) => {
    const isThisContainerSelecting = activeSelectionContainer === containerType;

    const getEmptyStateIcon = () => {
      if (containerType === 'source') {
        return (
          <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="wallets-source-icon"><path d="m18 9-6-6-6 6" /><path d="M12 3v14" /><path d="M5 21h14" /></svg>
        )
      } else if (containerType === 'destination') {
        return (
          <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="wallets-destination-icon"><path d="M12 17V3" /><path d="m6 11 6 6 6-6" /><path d="M19 21H5" /></svg>
        )
      }
      return null;
    };

    return (
      <div
        ref={containerRef}
        className={`${containerType === 'main' ? 'drag-wallets-list' : 'drop-zone-wallets'} ${isThisContainerSelecting ? 'selecting' : ''}`}
        onMouseDown={(e) => startSelection(e, containerType)}
        onMouseMove={(e) => {
          if (isThisContainerSelecting && containerRef.current) {
            updateSelection(e, containerRef.current, containerType);
          }
        }}
        onMouseUp={endSelection}
        onMouseLeave={endSelection}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOverZone(containerType);
        }}
        onDrop={(e) => handleUniversalDrop(e, containerType)}
        onDragLeave={(e) => {
          const relatedTarget = e.relatedTarget as Node;
          if (!e.currentTarget.contains(relatedTarget)) {
            setDragOverZone(null);
          }
        }}
        style={{ position: 'relative' }}
      >
        {isThisContainerSelecting && selectionRect && (
          <div
            className="selection-rectangle"
            style={{
              left: Math.min(selectionRect.startX, selectionRect.currentX),
              top: Math.min(selectionRect.startY, selectionRect.currentY),
              width: Math.abs(selectionRect.currentX - selectionRect.startX),
              height: Math.abs(selectionRect.currentY - selectionRect.startY),
            }}
          />
        )}

        {wallets.length === 0 ? (
          <div className="drop-zone-empty">
            {getEmptyStateIcon()}
            <div className="drop-zone-text">{emptyMessage}</div>
          </div>
        ) : (
          wallets.map((wallet, index) => renderWalletItem(wallet, index, containerType, containerKey))
        )}
      </div>
    );
  };

  const handleConfirmSpectating = () => {
    if (searchInput.trim() && isValidAddress(searchInput.trim())) {
      if (onStartSpectating) {
        onStartSpectating(searchInput.trim());
      } else {
        setInternalSpectatedAddress(searchInput.trim());
        setInternalIsSpectating(true);
      }

      if (onSpectatingChange) {
        onSpectatingChange(true, searchInput.trim());
      }
      refetch(searchInput.trim());
    } else {
    }
  };

  const isButtonDisabled = !isSpectating && (!searchInput.trim() || !isValidAddress(searchInput.trim()));

  const clearSpectating = () => {
    if (onStopSpectating) {
      onStopSpectating();
    } else {
      setInternalIsSpectating(false);
      setInternalSpectatedAddress('');
    }

    if (onSpectatingChange) {
      onSpectatingChange(false, null);
    }

    setSearchInput('');
    refetch(originalAddress || address);
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchInput(e.target.value);
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleConfirmSpectating();
    }
  };

  const getTimeRangeText = (timeRange: string) => {
    switch (timeRange) {
      case '24H':
        return 'day';
      case '7D':
        return 'week';
      case '14D':
        return 'two weeks';
      case '30D':
        return 'month';
      default:
        return 'week';
    }
  };

  useEffect(() => {
    const totalSelected = Object.values(selectedWalletsPerContainer).reduce((sum, set) => sum + set.size, 0);
    if (totalSelected <= 1) {
      setIsMultiDrag(false);
    }
  }, [selectedWalletsPerContainer]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedWalletsPerContainer({
          main: new Set(),
          source: new Set(),
          destination: new Set()
        });
        setIsMultiDrag(false);
        setDropPreviewLine(null);
        endSelection();
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  useEffect(() => {
    const now = Date.now() / 1000;
    const timeago = now - 24 * 60 * 60 * days;
    let volume = 0;

    tradehistory.forEach((trade) => {
      const marketKey = trade[4];
      const tradeTime = trade[6];
      const tradeSide = trade[2];
      const amount = trade[0];
      const price = trade[1];

      if (
        typeof tradeTime === 'number' &&
        tradeTime >= timeago && markets[marketKey]
      ) {
        const quotePrice = markets[marketKey].quoteAsset == 'USDC' ? 1 : trades[(markets[marketKey].quoteAsset == settings.chainConfig[activechain].wethticker ? settings.chainConfig[activechain].ethticker : markets[marketKey].quoteAsset) + 'USDC']?.[0]?.[3]
          / Number(markets[(markets[marketKey].quoteAsset == settings.chainConfig[activechain].wethticker ? settings.chainConfig[activechain].ethticker : markets[marketKey].quoteAsset) + 'USDC']?.priceFactor)
        volume += (tradeSide === 1 ? amount : price) * quotePrice / 10 ** Number(markets[marketKey].quoteDecimals);
      }
    });

    setTotalVolume(parseFloat(volume.toFixed(2)));
  }, [tradehistory, days]);

  const activePositions = isSpectating
    ? spectatorPositions
    : positions || [];

  const sumUnrealized = (rows: any[]) => rows.reduce((sum, p) =>
    sum + (p.unrealizedNative ?? ((p.pnlNative || 0) - (p.realizedNative ?? 0))), 0);

  const totalUnrealizedPnlNative = sumUnrealized(activePositions)

  const totalUnrealizedPnlUsd = totalUnrealizedPnlNative * monUsdPrice

  const unrealizedClass =
    totalUnrealizedPnlNative >= 0 ? 'positive' : 'negative'

  const unrealizedSign =
    totalUnrealizedPnlNative >= 0 ? '+' : '-'

  const [isOpeningPnl, setIsOpeningPnl] = useState(false);

  const calculatePerformanceRanges = () => {
    if (!activePositions || activePositions.length === 0) {
      return [
        { label: '>500%', count: 0, color: 'rgb(67, 254, 154, 0.25)' },
        { label: '200% - 500%', count: 0, color: 'rgb(67, 254, 154, 0.25)' },
        { label: '0% - 200%', count: 0, color: 'rgb(67, 254, 154, 0.25)' },
        { label: '-50% - 0%', count: 0, color: 'rgb(247, 127, 125, 0.25)' },
        { label: '<-50%', count: 0, color: 'rgb(247, 127, 125, 0.25)' }
      ];
    }

    const ranges = {
      above500: 0,
      range200to500: 0,
      range0to200: 0,
      range0toNeg50: 0,
      belowNeg50: 0
    };

    activePositions.forEach(p => {
      if (p.spentNative === 0) return;

      const pnlPercent = (p.pnlNative / p.spentNative) * 100;

      if (pnlPercent > 500) {
        ranges.above500++;
      } else if (pnlPercent >= 200) {
        ranges.range200to500++;
      } else if (pnlPercent >= 0) {
        ranges.range0to200++;
      } else if (pnlPercent >= -50) {
        ranges.range0toNeg50++;
      } else {
        ranges.belowNeg50++;
      }
    });

    return [
      { label: '>500%', count: ranges.above500, color: 'rgb(67, 254, 154, 0.25)' },
      { label: '200% - 500%', count: ranges.range200to500, color: 'rgb(67, 254, 154, 0.25)' },
      { label: '0% - 200%', count: ranges.range0to200, color: 'rgb(67, 254, 154, 0.25)' },
      { label: '-50% - 0%', count: ranges.range0toNeg50, color: 'rgb(247, 127, 125, 0.25)' },
      { label: '<-50%', count: ranges.belowNeg50, color: 'rgb(247, 127, 125, 0.25)' }
    ];
  };

  const totalRealizedPnlNative = activePositions.reduce((sum, p) => {
    if (p.realizedNative !== undefined) return sum + p.realizedNative;
    if (Number(p.remainingTokens ?? 0) === 0) return sum + ((p.receivedNative || 0) - (p.spentNative || 0));
    return sum;
  }, 0);

  const totalRealizedPnlUsd = totalRealizedPnlNative * monUsdPrice;
  const realized24hUsd = (pnl24h?.realized ?? 0) * monUsdPrice;
  const unrealized24hUsd = (pnl24h?.unrealized ?? 0) * monUsdPrice;
  const realized24hClass = realized24hUsd >= 0 ? 'positive' : 'negative';
  const realized24hSign = realized24hUsd >= 0 ? '+' : '-';
  const unrealized24hClass = unrealized24hUsd >= 0 ? 'positive' : 'negative';
  const unrealized24hSign = unrealized24hUsd >= 0 ? '+' : '-';
  const realizedClass = totalRealizedPnlNative >= 0 ? 'positive' : 'negative';
  const realizedSign = totalRealizedPnlNative >= 0 ? '+' : '-';
  const renderTabContent = () => {
    switch (activeTab) {
      case 'spot':
      default:
        return (
          <div className="portfolio-layout-with-referrals">
            {spotPortfolio?.supported === false && !isSpectating && false && (
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                margin: '0 0 10px 0', padding: '12px 16px', borderRadius: 6,
                background: 'rgba(35, 34, 41, 0.55)', border: '1px solid rgba(179, 184, 249, 0.08)'
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ color: '#d8dcff', fontSize: '0.9rem' }}>{t('noTradesOnCrystalYet')}</span>
                  <span style={{ color: '#e0e3f473', fontSize: '0.8rem' }}>
                    {t('makeYourFirstTradeToHaveAPortfolio')}
                  </span>
                </div>
                <button
                  className="trenches-activity-tab active"
                  style={{ padding: '6px 14px' }}
                  onClick={() => navigate('/market')}
                >
                  {t('startTrading')}
                </button>
              </div>
            )}
            <div className="port-top-section">
              <div className="portfolio-left-column">
                <div className="graph-outer-container">
                  {portChartLoading || spotBodyPending ? (
                    <div className="graph-container">
                      <Overlay isVisible={true} bgcolor={'rgb(6,6,6)'} height={15} maxLogoHeight={100} />
                    </div>
                  ) : (
                    <div className="graph-container">
                      <span className="graph-label">
                        {isSpectating ? t("spectatingPerformance") : t("performance")}
                      </span>
                      <PortfolioGraph
                        address={getActiveAddress()}
                        colorValue={portfolioColorValue}
                        setColorValue={setPortfolioColorValue}
                        isPopup={false}
                        onPercentageChange={setPercentage}
                        chartData={portfolioChartData}
                        portChartLoading={portChartLoading}
                        chartDays={chartDays}
                        setChartDays={setChartDays}
                        isBlurred={isBlurred}
                        accountAgeDays={accountAgeDays}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="account-stats-wrapper">
                <div className="controls-container">
                  <button
                    className="control-button"
                    onClick={() => setIsBlurred(!isBlurred)}
                  >
                    <div style={{ position: 'relative' }}>
                      <Eye className="control-icon" size={12} />
                      <div className={`port-eye-slash ${isBlurred ? '' : 'hidden'}`} />
                    </div>
                    {t('hideBalances')}
                  </button>

                  <button
                    className="control-button"
                    disabled={!getActiveAddress()}
                    onClick={() => {
                      window.open(
                        `${settings.chainConfig[activechain].explorer}/address/${getActiveAddress()}`,
                        '_blank',
                        'noopener,noreferrer',
                      );
                    }}
                  >
                    <svg
                      className="control-icon"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path d="M15 3h6v6" />
                      <path d="M10 14 21 3" />
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    </svg>
                  {t('viewOnExplorer')}
                </button>

                  {(window.innerWidth > 1650) && <button
                    className="control-button"
                    onClick={() => {
                      account.logout()
                    }}
                  >
                    <svg
                      className="control-icon"
                      viewBox="0 0 24 24"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path d="M8.90002 7.55999C9.21002 3.95999 11.06 2.48999 15.11 2.48999H15.24C19.71 2.48999 21.5 4.27999 21.5 8.74999V15.27C21.5 19.74 19.71 21.53 15.24 21.53H15.11C11.09 21.53 9.24002 20.08 8.91002 16.54" />
                      <path d="M2 12H14.88" />
                      <path d="M12.65 8.6499L16 11.9999L12.65 15.3499" />
                    </svg>
                    {t('disconnect')}
                  </button>}
                </div>
                <div
                  className={`account-summary-container ${percentage >= 0 ? 'positive' : 'negative'}`}
                >
                  <div className="account-header">
                    {isSpectating ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <EyeIcon size={16} style={{ color: '#ff6b6b' }} />
                        <span>{t('spectating')}</span>
                      </div>
                    ) : (
                      t("account")
                    )}
                  </div>
                  {isSpectating && (
                    <div style={{
                      fontSize: '12px',
                      color: '#888',
                      marginBottom: '8px',
                      wordBreak: 'break-all'
                    }}>
                      {spectatedAddress.slice(0, 6)}...{spectatedAddress.slice(-4)}
                    </div>
                  )}
                  <div className="total-value-container">
                    <span className={`total-value ${isBlurred ? 'blurred' : ''}`}>
                      {spotBodyPending ? (<div className="port-loading" style={{ width: 115, height: 26.88 }} />) : (`$${formatCommas((spotServerTotal ?? (typeof totalAccountValue === 'number' ? totalAccountValue : 0)).toFixed(2))}`)}
                    </span>
                    <div className="percentage-change-container">
                      <span
                        className={`percentage-value ${isBlurred ? 'blurred' : ''} ${percentage >= 0 ? 'positive' : 'negative'
                          }`}
                      >
                        {portChartLoading ? (
                          <div className="port-loading" style={{ width: 50 }} />
                        ) : (
                          `${percentage >= 0 ? '+' : ''}${formatCommas(percentage.toFixed(2))}%`
                        )}
                      </span>
                      <span className="time-range">
                        {t('past2')} {getTimeRangeText(timeRange)})
                      </span>
                    </div>
                  </div>
                </div>
                <div className="trading-stats-container">
                  <div className="trading-stats-header">
                    <span className="trading-stats-title">
                      {isSpectating ? t("spectatedTradingStats") : t("tradingStats")}
                    </span>
                  </div>
                  <div className="stats-list">
                    <div className="stat-row">
                      {t('totalVol')}
                      <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                        {portChartLoading ? (
                          <div className="port-loading" style={{ width: 80 }} />
                        ) : (
                          `$${formatCommas(getActiveAddress() ? totalVolume.toFixed(2) : '0.00')}`
                        )}
                      </span>
                    </div>
                    <div className="stat-row">
                      {t('n24hHigh')}
                      <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                        {portChartLoading ? (
                          <div className="port-loading" style={{ width: 80 }} />
                        ) : (
                          `$${formatCommas(getActiveAddress() ? high.toFixed(2) : '0.00')}`
                        )}
                      </span>
                    </div>
                    <div className="stat-row">
                      {t('n24hLow')}
                      <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                        {portChartLoading ? (
                          <div className="port-loading" style={{ width: 80 }} />
                        ) : (
                          `$${formatCommas(getActiveAddress() ? low.toFixed(2) : '0.00')}`
                        )}
                      </span>
                    </div>
                    <div className="stat-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        {t('amountUtilized')}
                        <Tooltip content={t('amountUtilizedInfo')}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#e0e3f473" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
                            <circle cx="12" cy="12" r="10" />
                            <path d="M12 16v-4" />
                            <path d="M12 8h.01" />
                          </svg>
                        </Tooltip>
                      </span>
                      <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                        {getActiveAddress() && !spotPortfolio ? (
                          <div className="port-loading" style={{ width: 80 }} />
                        ) : (
                          `$${formatCommas(amountInvested.toFixed(2))}`
                        )}
                      </span>
                    </div>
                    <div className="stat-row">
                      {t('activeOrders')}
                      <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                        {portChartLoading ? (
                          <div className="port-loading" style={{ width: 80 }} />
                        ) : (
                          `${getActiveAddress() ? activeOrders : 0}`
                        )}
                      </span>
                    </div>
                  </div>
                  {lpPositions.length > 0 && (
                    <>
                      <div className="trading-stats-header" style={{ marginTop: 14 }}>
                        <span className="trading-stats-title">{t('lpPositions')}</span>
                      </div>
                      <div className="stat-row" style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>
                        {t('pool')}
                        <span style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>{t('valueAndShare')}</span>
                      </div>
                      <div className="stats-list">
                        {lpPositions.map((p: any) => {
                          const pool = p.pool ?? {};
                          const pair = pool.baseTicker && pool.quoteTicker
                            ? `${pool.baseTicker}/${pool.quoteTicker}`
                            : `${(p.market || '').slice(0, 6)}…${(p.market || '').slice(-4)}`;
                          const livePositionValue = lpPositionValueByMarket.get(String(p.market || '').toLowerCase());
                          const indexedPositionValue = p.valueUsd != null ? Number(p.valueUsd) : null;
                          const positionValue = livePositionValue ?? (
                            indexedPositionValue != null && Number.isFinite(indexedPositionValue)
                              ? indexedPositionValue
                              : undefined
                          );
                          return (
                            <div key={p.market} className="stat-row">
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                {pair}
                                <ExternalLink
                                  size={12}
                                  style={{ cursor: 'pointer', color: '#8f95b3' }}
                                  onClick={() => navigate(`/earn/liquidity?pool=${p.market}`)}
                                />
                              </span>
                              <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                                {positionValue != null ? `$${formatNumberWithCommas(positionValue, 2)}` : '—'}
                                {' / '}
                                {p.sharePct != null ? `${Number(p.sharePct).toFixed(2)}%` : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                  {(spotPortfolio?.orders ?? []).length > 0 && (
                    <>
                      <div className="trading-stats-header" style={{ marginTop: 14 }}>
                        <span className="trading-stats-title">{t('openOrderPositions')}</span>
                      </div>
                      <div className="stat-row" style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>
                        {t('market')}
                        <span style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>{t('value')}</span>
                      </div>
                      <div className="stats-list">
                        {openOrdersByMarket.map((o) => (
                          <div key={o.market} className="stat-row">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              {o.pair || `${(o.market || '').slice(0, 6)}…${(o.market || '').slice(-4)}`}
                              <ExternalLink
                                size={12}
                                style={{ cursor: 'pointer', color: '#8f95b3' }}
                                onClick={() => navigate('/limit')}
                              />
                            </span>
                            <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                              <span className="positive">
                                ${formatNumberWithCommas(o.buyUsd, 2)}
                              </span>
                              <span className="open-order-side-split">/</span>
                              <span className="negative">
                                ${formatNumberWithCommas(o.sellUsd, 2)}
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {(spotPortfolio?.vaults ?? []).length > 0 && (
                    <>
                      <div className="trading-stats-header" style={{ marginTop: 14 }}>
                        <span className="trading-stats-title">{t('vaultPositions')}</span>
                      </div>
                      <div className="stat-row" style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>
                        {t('vault')}
                        <span style={{ fontSize: '0.75rem', color: '#e0e3f473' }}>{t('value')}</span>
                      </div>
                      <div className="stats-list">
                        {(spotPortfolio?.vaults ?? []).map((v: any) => (
                          <div key={v.vault} className="stat-row">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              {v.name || `${(v.vault || '').slice(0, 6)}…${(v.vault || '').slice(-4)}`}
                              <ExternalLink
                                size={12}
                                style={{ cursor: 'pointer', color: '#8f95b3' }}
                                onClick={() => navigate(`/earn/vaults/${v.vault}`)}
                              />
                            </span>
                            <span className={`account-stat-value ${isBlurred ? 'blurred' : ''}`}>
                              {v.valueUsd != null ? `$${formatNumberWithCommas(Number(v.valueUsd), 2)}` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="order-section">
              <OrderCenter
                orders={orders}
                tradehistory={tradehistory}
                canceledorders={canceledorders}
                router={router}
                address={getActiveAddress()}
                trades={trades}
                currentMarket={''}
                orderCenterHeight={orderCenterHeight}
                tokenList={tokenList}
                onMarketSelect={onMarketSelect}
                setSendTokenIn={setSendTokenIn}
                setpopup={setpopup}
                sortConfig={sortConfig}
                onSort={setSortConfig}
                tokenBalances={tokenBalances}
                hideMarketFilter={true}
                hideBalances={true}
                activeSection={activeSection}
                setActiveSection={setActiveSection}
                filter={filter}
                setFilter={setFilter}
                onlyThisMarket={onlyThisMarket}
                setOnlyThisMarket={setOnlyThisMarket}
                isPortfolio={true}
                refetch={refetch}
                sendUserOperationAsync={sendUserOperationAsync}
                setChain={setChain}
                isBlurred={isBlurred}
                openEditOrderPopup={openEditOrderPopup}
                openEditOrderSizePopup={openEditOrderSizePopup}
                marketsData={marketsData}
              />
              <div className="portfolio-balance-wrapper" style={{ height: orderCenterHeight }}>
                <div className="portfolio-balance-header"><span className="portfolio-balance-header-title">{t('balances')}</span></div>
                <PortfolioBalance
                  tokenList={tokenList}
                  onMarketSelect={onMarketSelect}
                  setSendTokenIn={setSendTokenIn}
                  setpopup={setpopup}
                  sortConfig={sortConfig}
                  onSort={setSortConfig}
                  tokenBalances={tokenBalances}
                  marketsData={marketsData}
                  isBlurred={isBlurred}
                  spotRows={spotPortfolio?.rows ?? null}
                />
              </div>
            </div>
          </div>
        );

      case 'wallets':
        const filteredWallets = subWallets.filter(wallet => {
          if (!walletSearchQuery.trim()) return true;

          const walletName = getWalletName(wallet.address, subWallets.indexOf(wallet)).toLowerCase();
          const searchLower = walletSearchQuery.toLowerCase();

          return walletName.includes(searchLower) ||
            wallet.address.toLowerCase().includes(searchLower);
        }).filter(wallet =>
          !sourceWallets.some(w => w.address === wallet.address) &&
          !destinationWallets.some(w => w.address === wallet.address)
        );

        return (
          <div className="wallets-drag-drop-layout">
            <div className="wallets-left-panel">
              <div className="wallets-summary">
                <div className="wallets-summary-left">
                  <div className="portfolio-wallet-search-container" >
                    <Search size={16} className="search-icon" />
                    <input
                      type="text"
                      placeholder={t('searchWalletsByName')}
                      className="portfolio-wallet-search-input"
                      value={walletSearchQuery}
                      onChange={(e) => setWalletSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
                <div className="wallets-summary-right">

                  {selectedWalletsPerContainer.main.size > 0 && (
                    <span className="drop-zone-selected"> {selectedWalletsPerContainer.main.size} {t('selected')}</span>
                  )}
                  <button
                    className="import-wallet-button"
                    disabled={subWallets.length >= 0}
                    onClick={openImportModal}
                  >
                    {t('import')}
                  </button>
                  <button
                    className="create-wallet-button"
                    disabled={subWallets.length + hiddenSubWalletCount >= 10 && hiddenSubWalletCount === 0}
                    onClick={subWallets.length >= 1 ? () => createSubWallet?.(false) : createSubWallet}
                  >
                    {subWallets.length >= 1
                      ? (hiddenSubWalletCount > 0 ? `${t('addWallet')} (${hiddenSubWalletCount} hidden)` : t('addWallet'))
                      : t('enable1ct')}
                  </button>
                </div>
              </div>
              {subWallets.length === 0 ? (
                <div className="no-wallets-container">
                  <div className="no-wallets-message">
                    <h4>{t('noSubWalletsFound')}</h4>
                    <p>{t('createSubWalletsToManageMultipleWalletsFrom')}</p>
                    <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '8px' }}>
                      <button
                        className="create-wallet-cta-button"
                        onClick={createSubWallet}
                      >
                        {t('enable1ct')}
                      </button>
                      <button
                        className="import-wallet-cta-button"
                        disabled={subWallets.length >= 0}
                        onClick={openImportModal}
                      >
                        {t('importWallet')}
                      </button>
                    </div>
                  </div>
                </div>
              ) : filteredWallets.length === 0 && walletSearchQuery.trim() ? (
                <div className="no-wallets-container">
                  <div className="no-wallets-message">
                    <h4>{t('noWalletsFound')}</h4>
                    <p>{t('tryAdjustingYourSearchTerm')}</p>
                  </div>
                </div>
              ) : (
                <div className="drag-wallets-container">
                  <div className="wallets-table-header">
                    <div className="wallet-header-checkbox"></div>
                    <div className="wallet-header-name">{t('wallet')}</div>
                    <div className="wallet-header-balance">{t('bal')}</div>
                    <div className="wallet-header-holdings">{t('holdings')}</div>
                    <div className="wallet-header-actions">{t('actions')}</div>
                  </div>

                  {renderWalletContainer(
                    subWallets.filter(wallet =>
                      !sourceWallets.some(w => w.address === wallet.address) &&
                      !destinationWallets.some(w => w.address === wallet.address)
                    ),
                    'main',
                    'main-wallets',
                    ' ',
                    mainWalletsRef
                  )}
                </div>
              )}
            </div>

            <div className="wallets-right-panel">
              <div
                className={`drop-zone source-zone ${dragOverZone === 'source' ? 'drag-over' : ''}`}
                onDragOver={(e) => handleDragOver(e, 'source')}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleUniversalDrop(e, 'source')}              >
                <div className="drop-zone-header">
                  <span className="drop-zone-title">{t('sourceWallets')}</span>
                  <span className="drop-zone-count">{sourceWallets.length}</span>
                  <div className="drop-zone-right-section">
                    {selectedWalletsPerContainer.source.size > 0 && (
                      <span className="drop-zone-selected">{selectedWalletsPerContainer.source.size} {t('selected')}</span>
                    )}
                    {sourceWallets.length > 0 && (
                      <button
                        className="clear-zone-button"
                        onClick={() => setSourceWallets([])}
                      >
                        {t('clear')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="wallets-table-header">
                  <div className="wallet-header-checkbox"></div>
                  <div className="wallet-header-name">{t('wallet')}</div>
                  <div className="wallet-header-balance">{t('bal')}</div>
                  <div className="wallet-header-holdings">{t('holdings')}</div>
                  <div className="wallet-header-actions">{t('actions')}</div>
                </div>

                {renderWalletContainer(
                  sourceWallets,
                  'source',
                  'source-wallets',
                  'Drag wallets to distribute MON',
                  sourceWalletsRef
                )}
              </div>

              <div
                className={`drop-zone destination-zone ${dragOverZone === 'destination' ? 'drag-over' : ''}`}
                onDragOver={(e) => handleDragOver(e, 'destination')}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleUniversalDrop(e, 'destination')}              >
                <div className="drop-zone-header2">
                  <div className="destination-wallets-container">
                    <span className="drop-zone-title">{t('destinationWallets')}</span>
                    <span className="drop-zone-count">{destinationWallets.length}</span>
                    {!client && (
                      <button
                        className="clear-zone-button"
                        onClick={() => {
                          if (!destinationWallets.some(w => w.address === scaAddress)) {
                            const newWalletNames = { ...walletNames, [scaAddress]: 'Main Wallet' };
                            setWalletNames(newWalletNames);
                            localStorage.setItem('crystal_wallet_names', JSON.stringify(newWalletNames));
                            window.dispatchEvent(new CustomEvent('walletNamesUpdated', { detail: newWalletNames }));
                          }
                          setDestinationWallets(prev => {
                            if (prev.some(w => w.address === scaAddress)) {
                              return prev.filter(w => w.address != scaAddress)
                            }
                            return [...prev, { address: scaAddress, balance: Number(walletTokenBalances?.[scaAddress]?.[settings.chainConfig[activechain].eth]) / 10 ** 18, privateKey: "", index: 0, sourceZone: undefined }];
                          });
                        }}
                      >
                        {!destinationWallets.some(w => w.address === scaAddress) ? 'Add Main' : 'Remove Main'}
                      </button>
                    )}
                  </div>
                  <div className="drop-zone-right-section">
                    {selectedWalletsPerContainer.destination.size > 0 && (
                      <span className="drop-zone-selected">{selectedWalletsPerContainer.destination.size} {t('selected')}</span>
                    )}
                    {destinationWallets.length > 0 && (
                      <>
                        <button
                          className="clear-zone-button"
                          onClick={() => setDestinationWallets([])}
                        >
                          {t('clear')}
                        </button>
                      </>
                    )}
                    {(sourceWallets.length > 0 && destinationWallets.length > 0) && (
                      <button
                        className="distribution-popup-button"
                        onClick={() => setShowDistributionModal(true)}
                      >
                        {t('distribute')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="wallets-table-header">
                  <div className="wallet-header-checkbox"></div>
                  <div className="wallet-header-name">{t('wallet')}</div>
                  <div className="wallet-header-balance">{t('bal')}</div>
                  <div className="wallet-header-holdings">{t('holdings')}</div>
                  <div className="wallet-header-actions">{t('actions')}</div>
                </div>

                {renderWalletContainer(
                  destinationWallets,
                  'destination',
                  'destination-wallets',
                  'Drag destination wallets here',
                  destinationWalletsRef
                )}
              </div>
            </div>

            {showDistributionModal && (
              <div className="pk-modal-backdrop" onClick={() => !isVaultDepositSigning && setShowDistributionModal(false)}>
                <div className="pk-modal-container" onClick={(e) => e.stopPropagation()}>
                  <div className="pk-modal-header">
                    <h3 className="pk-modal-title">{t('distributeMon')}</h3>
                    <button className="pk-modal-close" onClick={() => setShowDistributionModal(false)}>
                      <img src={closebutton} className="close-button-icon" />
                    </button>
                  </div>
                  <div className="pk-modal-content">
                    <div className="distribution-settings" style={{ padding: 0 }}>
                      <div className="distribution-amount-section">
                        <label className="distribution-label">{t('amountToDistributeMon')}</label>
                        <div className="distribution-amount-input-container">
                          <input
                            type="text"
                            className="distribution-amount-input"
                            value={distributionAmount}
                            onChange={(e) => {
                              const value = e.target.value;
                              if (/^\d*\.?\d{0,18}$/.test(value)) {
                                const maxAmount = calculateMaxAmount();
                                const numValue = parseFloat(value);
                                if (numValue > maxAmount) {
                                  setDistributionAmount(maxAmount.toFixed(6));
                                  setSliderPercent(100);
                                } else {
                                  setDistributionAmount(value);
                                  if (maxAmount > 0 && value) {
                                    const percent = (numValue / maxAmount) * 100;
                                    setSliderPercent(Math.min(100, Math.max(0, isNaN(percent) ? 0 : percent)));
                                  } else if (!value) {
                                    setSliderPercent(0);
                                  }
                                }
                              }
                            }}
                            placeholder={t('enterAmount2')}
                          />
                          <button
                            className="deposit-max-button"
                            onClick={handleMaxAmount}
                            disabled={sourceWallets.length === 0}
                          >
                            {t('boardMax')}
                          </button>
                        </div>
                      </div>

                      <div className="perps-balance-slider-wrapper" style={{ marginTop: '-10px' }}>
                        <div className="perps-slider-container perps-slider-mode">
                          <input
                            ref={sliderRef}
                            type="range"
                            className={`perps-balance-amount-slider ${isSliderDragging ? "dragging" : ""}`}
                            min="0"
                            max="100"
                            step="1"
                            value={sliderPercent}
                            onChange={(e) => {
                              const percent = parseInt(e.target.value);
                              handleSliderChange(percent);
                            }}
                            onMouseDown={() => {
                              setIsSliderDragging(true);
                              positionSliderPopup(sliderPercent);
                            }}
                            onMouseUp={() => setIsSliderDragging(false)}
                            style={{
                              background: `linear-gradient(to right, #aaaecf ${sliderPercent}%, rgb(21 21 27) ${sliderPercent}%)`,
                            }}
                          />
                          <div
                            ref={sliderPopupRef}
                            className={`perps-slider-percentage-popup ${isSliderDragging ? "visible" : ""}`}
                          >
                            {sliderPercent}%
                          </div>

                          <div className="perps-balance-slider-marks">
                            {[0, 25, 50, 75, 100].map((markPercent) => (
                              <span
                                key={markPercent}
                                className="perps-balance-slider-mark"
                                data-active={sliderPercent >= markPercent}
                                data-percentage={markPercent}
                                onClick={() => handleSliderChange(markPercent)}
                              >
                                {markPercent}%
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="main-wallet-balance-section">
                        <div className="main-wallet-balance-container">
                          <span className="main-wallet-balance-label">{t('availableBalance')}</span>
                          <div className="main-wallet-balance-value">
                            <img src={monadicon} className="main-wallet-balance-icon" alt="MON" />
                            <span className={`main-wallet-balance-amount ${isBlurred ? 'blurred' : ''}`}>
                              {calculateMaxAmount().toFixed(6)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="distribution-actions">
                        <button
                          className={`execute-distribution-button ${isVaultDepositSigning ? 'loading' : ''}`}
                          onClick={async () => {
                            await executeDistribution();
                            setShowDistributionModal(false);
                          }}
                          disabled={
                            sourceWallets.length === 0 ||
                            destinationWallets.length === 0 ||
                            !distributionAmount ||
                            parseFloat(distributionAmount) <= 0 ||
                            isVaultDepositSigning
                          }
                        >
                          {isVaultDepositSigning ? (
                            <div className="button-loading-spinner">
                              <svg
                                className="loading-spinner"
                                width="16"
                                height="16"
                                viewBox="0 0 50 50"
                              >
                              </svg>
                            </div>
                          ) : (
                            'Execute Distribution'
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showImportModal && (
              <div className="pk-modal-backdrop" onClick={closeImportModal}>
                <div className="pk-modal-container" onClick={(e) => e.stopPropagation()}>
                  <div className="pk-modal-header">
                    <h3 className="pk-modal-title">{t('importWallet')}</h3>
                    <button className="pk-modal-close" onClick={closeImportModal}>
                      <img src={closebutton} className="close-button-icon" />
                    </button>
                  </div>
                  <div className="pk-modal-content">
                    <div className="pk-input-section">
                      <span className="pk-label">{t('privateKey')}</span>
                      <div className="pk-input-container">
                        <input
                          type="text"
                          className="pk-input"
                          value={importPrivateKey}
                          onChange={(e) => {
                            setImportPrivateKey(e.target.value);
                            setImportError('');
                          }}
                          placeholder="0x... prefix is optional"
                          autoComplete="off"
                          spellCheck="false"
                        />
                        {importError && (
                          <div className="pk-error-message">
                            {importError}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="pk-modal-actions">
                      <button
                        className={`pk-confirm-button ${isImporting ? 'loading' : ''}`}
                        onClick={handleImportWallet}
                        disabled={!importPrivateKey.trim() || isImporting}
                      >
                        {isImporting ? 'Importing...' : 'Import Wallet'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showExportModal && exportingWallet && (
              <div className="export-private-key-modal-backdrop" onClick={closeExportModal}>
                <div className="export-private-key-modal-container" onClick={(e) => e.stopPropagation()}>
                  <div className="export-private-key-modal-header">
                    <h3 className="export-private-key-modal-title">{t('exportPrivateKey')}</h3>
                    <button className="export-private-key-modal-close" onClick={closeExportModal}>
                      <img src={closebutton} className="close-button-icon" />
                    </button>
                  </div>
                  <div className="export-private-key-modal-content">
                    <div className="export-private-key-warning">
                      <div className="export-private-key-warning-text">
                        Never share your private key with anyone. Anyone with access to your private key can control your wallet and steal your funds.
                      </div>
                    </div>

                    <div className="export-private-key-wallet-info">
                      <div className="export-private-key-info-row">
                        <span className="export-private-key-label">{t('address2')}</span>
                        <span className="export-private-key-value">{exportingWallet.address.slice(0, 6)}...{exportingWallet.address.slice(-4)}</span>
                      </div>
                      <div className="export-private-key-info-row">
                        <span className="export-private-key-label">{t('name3')}</span>
                        <span className="export-private-key-value">
                          {getWalletName(exportingWallet.address, subWallets.findIndex(w => w.address === exportingWallet.address))}
                        </span>
                      </div>
                    </div>

                    <div className="export-private-key-section">
                      <span className="export-private-key-pk-label">{t('privateKey')}</span>
                      <div className="export-private-key-container">
                        {!privateKeyRevealed ? (
                          <div
                            className="export-private-key-reveal-button"
                            onClick={revealPrivateKey}
                          >
                            <span>{t('clickToRevealPrivateKey')}</span>
                          </div>
                        ) : (
                          <>
                            <textarea
                              className="export-private-key-input"
                              value={exportingWallet.privateKey}
                              readOnly
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {showDeleteConfirmation && (
              <div className="delete-confirmation-modal-backdrop" onClick={() => setShowDeleteConfirmation(false)}>
                <div className="delete-confirmation-modal-container" onClick={(e) => e.stopPropagation()}>
                  <div className="delete-confirmation-modal-header">
                    <h3 className="delete-confirmation-modal-title">{t('deleteWallet')}</h3>
                    <button className="delete-confirmation-modal-close" onClick={() => setShowDeleteConfirmation(false)}>
                      <img src={closebutton} className="close-button-icon" />
                    </button>
                  </div>
                  <div className="delete-confirmation-modal-content">
                    <div className="delete-confirmation-warning">
                      <div className="delete-confirmation-warning-text">
                        <h4>{t('areYouSureYouWantToDeleteThis')}</h4>
                        <p>{t('thisActionCannotBeUndoneThePrivateKey')}</p>
                        {getWalletBalance(walletToDelete) > 0 && (
                          <p className="negative">
                            {`This wallet still holds ${formatNumberWithCommas(getWalletBalance(walletToDelete), 4)} MON. Move them out or export the key first.`}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="delete-confirmation-actions">
                      <button
                        className="delete-confirmation-confirm-button"
                        onClick={() => deleteWallet(walletToDelete)}
                      >
                        {t('deleteWallet')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      // case 'predict':
      //   return <PredictPortfolio address={address} proxyWallet={proxyWallet} />;
      case 'trenches':
        return (
          <div className="trenches-container">
            <div className="trenches-top-section">
              <div className="trenches-balance-section">
                <div className="trenches-balance-title-row">
                  <div className="trenches-balance-heading">
                    <h3 className="trenches-balance-title">{t('balance3')}</h3>
                  </div>
                </div>
                <div>
                  <div className="trenches-balance-item">
                    <div className="trenches-balance-label">{t('totalValue2')}</div>
                    <div className={`trenches-balance-value ${isBlurred ? 'blurred' : ''}`}>
                      <span className="wallet-dropdown-value">
                        {isSpectating ? (
                          isSpectatorLoading ? (
                            <div className="port-loading" style={{ width: 100, height: 20 }} />
                          ) : (
                            `$${formatNumberWithCommas(spectatorTotalValue, 2)}`
                          )
                        ) : (
                          `$${formatNumberWithCommas((getWalletBalance(address) + activePositions.reduce((sum, p) => sum + (typeof p.remainingTokens === 'bigint' ? Number(p.remainingTokens) / 1e18 : Number(p.remainingTokens ?? 0)) * (p.lastPrice || 0), 0)) * monUsdPrice, 2)}`
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="trenches-balance-item">
                    <div className="trenches-balance-label">{t('unrealizedPnl24h')}</div>
                    <div
                      className={`trenches-balance-value-small ${unrealized24hClass} ${isBlurred ? 'blurred' : ''}`}
                    >
                      {unrealized24hSign}${
                        formatNumberWithCommas(Math.abs(unrealized24hUsd), 2)
                      }
                    </div>
                  </div>


                  <div className="trenches-balance-item">
                    <div className="trenches-balance-label">{t('realizedPnl24h')}</div>
                    <div className={`trenches-balance-value-small ${realized24hClass} ${isBlurred ? 'blurred' : ''}`}>
                      {realized24hSign}${formatNumberWithCommas(Math.abs(realized24hUsd), 2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="trenches-pnl-section">
                <div className="trenches-pnl-header">
                  <h3 className="trenches-pnl-title">{t('realizedPnl2')}</h3>
                  <button
                    className="trenches-pnl-calendar-button"
                    onClick={() => {
                      setShowPNLCalendar(true);
                    }}
                  >
                    <svg fill="#cfcfdfff" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="18" height="18"><path d="M 8 8 L 8 20 L 56 20 L 56 8 L 46 8 L 46 9 C 46 10.657 44.657 12 43 12 C 41.343 12 40 10.657 40 9 L 40 8 L 24 8 L 24 9 C 24 10.657 22.657 12 21 12 C 19.343 12 18 10.657 18 9 L 18 8 L 8 8 z M 8 22 L 8 56 L 56 56 L 56 24 L 52 23.832031 L 52 45 C 52 47 47 47 47 47 C 47 47 47 52 44 52 L 12 52 L 12 22.167969 L 8 22 z M 19 29 L 19 35 L 25 35 L 25 29 L 19 29 z M 29 29 L 29 35 L 35 35 L 35 29 L 29 29 z M 39 29 L 39 35 L 45 35 L 45 29 L 39 29 z M 19 39 L 19 45 L 25 45 L 25 39 L 19 39 z M 29 39 L 29 45 L 35 45 L 35 39 L 29 39 z M 39 39 L 39 45 L 45 45 L 45 39 L 39 39 z" /></svg>
                  </button>
                </div>

                <div className="trenches-pnl-chart">
                  {dailyPnlLoading
                    ? <Overlay isVisible={true} bgcolor="rgb(6,6,6)" height={30} maxLogoHeight={100} />
                    : <TrenchesPnlChart dailyPnl={dailyPnl} monUsdPrice={monUsdPrice} />}
                </div>
              </div>

              <div className="trenches-performance-section">
                <div className="trenches-performance-header">
                  <h3 className="trenches-performance-title">{t('performance')}</h3>

                </div>
                {(() => {
                  const oneDayAgo = Date.now() / 1000 - 24 * 60 * 60;
                  const totalPositions = activePositions.length;
                  const activePositionsCount = activePositions.filter(p => p.remainingTokens > 0).length;

                  return (
                    <div className="trenches-performance-stats">
                      <div className="trenches-performance-stat-row">
                        <span className="trenches-performance-stat-label">{t('totalUnrealizedPnl')}</span>
                        <span className={`trenches-performance-stat-value ${unrealizedClass} ${isBlurred ? 'blurred' : ''}`}>
                          {unrealizedSign}${formatNumberWithCommas(Math.abs(totalUnrealizedPnlUsd), 2)}
                        </span>
                      </div>
                      <div className="trenches-performance-stat-row">
                        <span className="trenches-performance-stat-label">{t('totalRealizedPnl')}</span>
                        <span className={`trenches-performance-stat-value ${realizedClass} ${isBlurred ? 'blurred' : ''}`}>
                          {realizedSign}${formatNumberWithCommas(Math.abs(totalRealizedPnlUsd), 2)}
                        </span>
                      </div>
                      <div className="trenches-performance-stat-row">
                        <span className="trenches-performance-stat-label">{t('positionsOpenTotal')}</span>
                        <span className={`trenches-performance-stat-value ${isBlurred ? 'blurred' : ''}`}>
                          {activePositionsCount} / {totalPositions}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="trenches-performance-ranges">
                  {calculatePerformanceRanges().map((range, index) => (
                    <div key={index} className="trenches-performance-range">
                      <span className="trenches-performance-range-label">
                        <span style={{
                          display: 'inline-block',
                          width: '9px',
                          height: '9px',
                          borderRadius: '50%',
                          backgroundColor: range.count > 0
                            ? range.color.replace('0.25', '1')
                            : range.color.replace('0.25', '0.25')
                        }}></span>
                        {range.label}
                      </span>
                      <span className="trenches-performance-range-count">
                        {range.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="trenches-main-content">
              <div className="trenches-activity-section">
                <div className="trenches-activity-header">
                  <div className="trenches-activity-tabs">
                    {[
                      { key: 'positions', label: 'Active Positions' },
                      { key: 'history', label: 'History' },
                      { key: 'top100', label: 'Top 100' },
                      ...(isActivityCombined ? [{ key: 'activity', label: t('activity') }] : [])
                    ].map(tab => (
                      <button
                        key={tab.key}
                        className={`trenches-activity-tab ${activeHistoryTab === tab.key ? 'active' : ''}`}
                        onClick={() => setActiveHistoryTab(tab.key as 'positions' | 'history' | 'top100' | 'activity')}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="trenches-activity-filters">
                    <button
                      className={`trenches-show-hidden-button ${showHiddenTokens ? 'active' : ''}`}
                      onClick={() => setShowHiddenTokens(!showHiddenTokens)}
                    >
                      {showHiddenTokens ? (
                        <>
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                          {t('hideHidden')}
                        </>
                      ) : (
                        <>
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                          {t('showHidden')}
                        </>
                      )}
                    </button>
                    <input
                      type="text"
                      placeholder={t('searchByNameOrAddress')}
                      className="trenches-search-input"
                      value={trenchesSearchQuery}
                      onChange={(e) => setTrenchesSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
                {activeHistoryTab === 'positions' && (

                  <div className="meme-oc-section-content" data-section="positions">
                    <div className="meme-oc-header">
                      <div className="meme-oc-header-cell">{t('token')}</div>
                      <div
                        className="meme-oc-header-cell clickable"
                        style={{
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {t('boardBought')}
                      </div>
                      <div className="meme-oc-header-cell">{t('boardSold')}</div>
                      <div className="meme-oc-header-cell">{t('remaining')}</div>
                      <div className="meme-oc-header-cell">PnL</div>
                      <div className="meme-oc-header-cell">{t('actions')}</div>
                    </div>
                    <div className="portfolio-meme-oc-items">
                      {activePositions.filter(p => p.remainingTokens > 0).length === 0 ? (
                        <div className="meme-oc-empty">
                          {t('noActivePositions')}
                        </div>
                      ) : (
                        (() => {
                          const filteredPositions = [...activePositions
                            .filter(p => p.remainingTokens > 0)]
                            .filter(p => {
                              if (!trenchesSearchQuery.trim()) return true;

                              const searchLower = trenchesSearchQuery.toLowerCase();
                              const tokenName = (p.name || '').toLowerCase();
                              const tokenSymbol = (p.symbol || '').toLowerCase();
                              const tokenAddress = p.tokenId.toLowerCase();

                              return tokenName.includes(searchLower) ||
                                tokenSymbol.includes(searchLower) ||
                                tokenAddress.includes(searchLower);
                            })
                            .sort((a, b) => {
                              const worth = (p: any) =>
                                (Number(p.remainingTokens ?? 0) / 1e18) * Number(p.lastPrice ?? 0);
                              return worth(b) - worth(a);
                            });

                          if (filteredPositions.length === 0) {
                            return (
                              <div className="meme-oc-empty">
                                {t('noPositionsFoundMatching')}{trenchesSearchQuery}"
                              </div>
                            );
                          }
                          const rows = filteredPositions.slice(0, visibleFor('positions')).map((p) => {
                            const tokenShort =
                              p.symbol ||
                              (p.tokenId ? `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}` : 'Unknown');
                            const tokenImageUrl = p.imageUrl || null;
                            const isHidden = hiddenTokens.has(p.tokenId);
                            const shouldShow = showHiddenTokens || !isHidden;

                            if (!shouldShow) return null;

                            return (
                              <div
                                key={p.tokenId}
                                className={`meme-portfolio-oc-item ${isHidden ? 'hidden-token' : ''}`}
                                style={{ opacity: isHidden && showHiddenTokens ? 0.6 : 1 }}
                              >
                                <div className="meme-oc-cell">
                                  <div className="oc-meme-wallet-info">
                                    <div
                                      className="meme-portfolio-token-info"
                                      style={{ display: 'flex', alignItems: 'center' }}
                                    >
                                      <div className="meme-portfolio-token-icon-container">
                                        {tokenImageUrl && !tokenImageErrors[p.tokenId] ? (
                                          <img
                                            src={tokenImageUrl}
                                            alt={p.symbol}
                                            className="meme-portfolio-token-icon"
                                            onError={() => {
                                              setTokenImageErrors(prev => ({ ...prev, [p.tokenId]: true }));
                                            }}
                                          />
                                        ) : (
                                          <div
                                            className="meme-portfolio-token-icon"
                                            style={{
                                              backgroundColor: 'rgba(35, 34, 41, .7)',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              fontSize: (p.symbol || '').length <= 3 ? '14px' : '12px',
                                              fontWeight: '200',
                                              color: '#ffffff',
                                              borderRadius: '1px',
                                              letterSpacing: (p.symbol || '').length > 3 ? '-0.5px' : '0',
                                            }}
                                          >
                                            {(p.symbol || p.name || '?').slice(0, 2).toUpperCase()}
                                          </div>
                                        )}

                                        <div className={`portfolio-launchpad-indicator ${p.source === 'nadfun' ? 'nadfun' : ''}`}>
                                          <Tooltip content="Nad.fun">
                                            <svg width="10" height="10" viewBox="0 0 32 32" className="header-launchpad-logo" fill="none" xmlns="http://www.w3.org/2000/svg">
                                              <defs>
                                                <linearGradient id="nadfun" x1="0%" y1="0%" x2="100%" y2="0%">
                                                  <stop offset="0%" stopColor="#7C55FF" stopOpacity="1" />
                                                  <stop offset="100%" stopColor="#AD5FFB" stopOpacity="1" />
                                                </linearGradient>
                                              </defs>
                                              <path fill="url(#nadfun)" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
                                            </svg>
                                          </Tooltip>
                                        </div>
                                      </div>
                                      <span
                                        className="portfolio-meme-wallet-address portfolio-meme-clickable-token"
                                        onClick={() => {
                                          navigate(`/meme/${p.tokenId}`)
                                        }}
                                      >
                                        <span className="meme-token-symbol-portfolio">
                                          {tokenShort}
                                        </span>
                                        <span className="meme-token-name-portfolio">
                                          {p.name}
                                        </span>
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-trade-info">
                                    <div className="meme-ordercenter-info">
                                      {amountMode === 'MON' && (
                                        <img
                                          className="meme-portfolio-monad-icon"
                                          src={monadicon}
                                          alt="MONAD"
                                        />
                                      )}
                                      <span className={`meme-usd-amount buy ${isBlurred ? 'blurred' : ''}`}>
                                        {fmtAmount(
                                          p.spentNative,
                                          amountMode,
                                          monUsdPrice,
                                        )}{' '}
                                      </span>
                                    </div>
                                    <span className="meme-token-amount">
                                      {fmt(p.boughtTokens)} {p.symbol || ''}
                                    </span>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-trade-info">
                                    <div className="meme-ordercenter-info">
                                      {amountMode === 'MON' && (
                                        <img
                                          className="meme-portfolio-monad-icon"
                                          src={monadicon}
                                          alt="MONAD"
                                        />
                                      )}
                                      <span className={`meme-usd-amount sell ${isBlurred ? 'blurred' : ''}`}>
                                        {fmtAmount(
                                          p.receivedNative,
                                          amountMode,
                                          monUsdPrice,
                                        )}
                                      </span>
                                    </div>
                                    <span className="meme-token-amount">
                                      {fmt(p.soldTokens)} {p.symbol || ''}
                                    </span>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-remaining-info">
                                    <div className="meme-remaining-container">
                                      <span className={`meme-remaining ${isBlurred ? 'blurred' : ''}`}>
                                        <img
                                          src={monadicon}
                                          className="meme-portfolio-monad-icon"
                                        />
                                        {fmt((typeof p.remainingTokens === 'bigint'
                                          ? Number(p.remainingTokens) / 1e18
                                          : Number(p.remainingTokens ?? 0)) * (p.lastPrice || 0))}
                                      </span>
                                      <span className="meme-remaining-percentage">
                                        {Math.min(p.remainingPct ?? 0, 100).toFixed(2)}%
                                      </span>
                                    </div>
                                    <div className="meme-remaining-bar">
                                      <div
                                        className="meme-remaining-bar-fill"
                                        style={{
                                          width: `${Math.max(0, Math.min(100, p.remainingPct)).toFixed(0)}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-ordercenter-info">
                                    {amountMode === 'MON' && (
                                      <img
                                        className="meme-portfolio-pnl-monad-icon"
                                        src={monadicon}
                                        alt="MONAD"
                                      />
                                    )}
                                    <div className="meme-pnl-info">
                                      <span
                                        className={`meme-portfolio-pnl ${p.pnlNative >= 0 ? 'positive' : 'negative'} ${isBlurred ? 'blurred' : ''}`}
                                      >
                                        {p.pnlNative >= 0 ? '+' : '-'}
                                        {fmtAmount(
                                          Math.abs(p.pnlNative),
                                          amountMode,
                                          monUsdPrice,
                                        )}{' '}
                                        (
                                        {p.spentNative > 0
                                          ? ((p.pnlNative / p.spentNative) * 100).toFixed(1)
                                          : '0.0'}
                                        %)
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-portfolio-actions">
                                    <Tooltip content="Sell Token">
                                      <button
                                        className="meme-portfolio-action-btn"
                                        onClick={() => {
                                          setPortfolioSellToken(p);
                                          setPortfolioSellMeta(null);
                                          setSellAmount('');
                                          setSellSliderPercent(0);
                                          loadPortfolioSellMeta(p.tokenId);
                                        }}
                                      >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
                                      </button>
                                    </Tooltip>
                                    {/* <Tooltip content="Share PnL">
                                      <button
                                        className="share-pnl-btn"
                                        onClick={() => {
                                          const shareData = {
                                            tokenAddress: p.tokenId,
                                            tokenSymbol: p.symbol || 'Unknown',
                                            tokenName: p.name || 'Unknown Token',
                                            userAddress: address,
                                            externalUserStats: {
                                              balance: typeof p.remainingTokens === 'bigint' ? Number(p.remainingTokens) / 1e18 : Number(p.remainingTokens ?? 0),
                                              amountBought: p.boughtTokens,
                                              amountSold: p.soldTokens,
                                              valueBought: p.spentNative,
                                              valueSold: p.receivedNative,
                                              valueNet: p.pnlNative,
                                            },
                                            currentPrice: p.lastPrice || 0,
                                          };

                                          if (onPnlShare) {
                                            onPnlShare(shareData);
                                          }


                                          if (setpopup) {
                                            setpopup(27);
                                          }
                                        }}
                                      >
                                        <svg fill="currentColor" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="14" height="14">
                                          <path d="M 31.964844 2.0078125 A 2 2 0 0 0 30.589844 2.5898438 L 20.349609 12.820312 A 2.57 2.57 0 0 0 19.910156 13.470703 A 2 2 0 0 0 21.759766 16.240234 L 30 16.240234 L 30 39.779297 A 2 2 0 0 0 34 39.779297 L 34 16.240234 L 42.25 16.240234 A 2 2 0 0 0 43.660156 12.820312 L 33.410156 2.5898438 A 2 2 0 0 0 31.964844 2.0078125 z M 4 21.619141 A 2 2 0 0 0 2 23.619141 L 2 56 A 2 2 0 0 0 4 58 L 60 58 A 2 2 0 0 0 62 56 L 62 23.619141 A 2 2 0 0 0 60 21.619141 L 44.269531 21.619141 A 2 2 0 0 0 44.269531 25.619141 L 58 25.619141 L 58 54 L 6 54 L 6 25.619141 L 19.730469 25.619141 A 2 2 0 0 0 19.730469 21.619141 L 4 21.619141 z" />
                                        </svg>
                                      </button>
                                    </Tooltip> */}
                                    {isHidden && showHiddenTokens ? (
                                      <Tooltip content="Unhide Token">
                                        <button
                                          className="unhide-token-btn"
                                          onClick={() => toggleHideToken(p.tokenId)}
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                          </svg>
                                        </button>
                                      </Tooltip>
                                    ) : !isHidden ? (
                                      <Tooltip content="Hide Token">
                                        <button
                                          className="hide-token-btn"
                                          onClick={() => toggleHideToken(p.tokenId)}
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                          </svg>
                                        </button>
                                      </Tooltip>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          }).filter(Boolean);
                          return (<>
                            {rows}
                            {filteredPositions.length > visibleFor('positions') && (
                              <button className="trenches-activity-tab" style={{ margin: '8px auto', display: 'block', color: 'rgb(221, 221, 224)' }} onClick={() => showMoreOf('positions')}>Load more</button>
                            )}
                          </>);
                        })()

                      )}
                    </div>
                  </div>
                )}
                {activeHistoryTab === 'history' && (
                  <div className="meme-oc-section-content" data-section="history">
                    <div className="meme-oc-header">
                      <div className="meme-oc-header-cell">{t('token')}</div>
                      <div className="meme-oc-header-cell">{t('boardBought')}</div>
                      <div className="meme-oc-header-cell">{t('boardSold')}</div>
                      <div className="meme-oc-header-cell">PnL</div>
                      <div className="meme-oc-header-cell">{t('actions')}</div>
                    </div>
                    <div className="portfolio-meme-oc-items">
                      {activePositions.filter(p => p.remainingTokens == 0).length === 0 ? (
                        <div className="meme-oc-empty">
                          {t('noTradingHistory')}
                        </div>
                      ) : (
                        (() => {
                          const filteredHistory = [...activePositions
                            .filter(p => p.remainingTokens == 0)]
                            .filter(p => {
                              if (!trenchesSearchQuery.trim()) return true;

                              const searchLower = trenchesSearchQuery.toLowerCase();
                              const tokenName = (p.name || '').toLowerCase();
                              const tokenSymbol = (p.symbol || '').toLowerCase();
                              const tokenAddress = p.tokenId.toLowerCase();

                              return tokenName.includes(searchLower) ||
                                tokenSymbol.includes(searchLower) ||
                                tokenAddress.includes(searchLower);
                            })
                            .sort((a, b) => Number(b?.lastTradeTs ?? 0) - Number(a?.lastTradeTs ?? 0));

                          if (filteredHistory.length === 0) {
                            return (
                              <div className="meme-oc-empty">
                                {t('noHistoryFoundMatching')}{trenchesSearchQuery}"
                              </div>
                            );
                          }

                          const rows = filteredHistory.slice(0, visibleFor('history')).map((p) => {
                            const tokenShort =
                              p.symbol ||
                              (p.tokenId ? `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}` : 'Unknown');
                            const tokenImageUrl = p.imageUrl || null;
                            const isHidden = hiddenTokens.has(p.tokenId);
                            const shouldShow = showHiddenTokens || !isHidden;

                            if (!shouldShow) return null;

                            return (
                              <div
                                key={p.tokenId}
                                className={`meme-portfolio-oc-item ${isHidden ? 'hidden-token' : ''}`}
                                style={{ opacity: isHidden && showHiddenTokens ? 0.6 : 1 }}
                              >
                                <div className="meme-oc-cell">
                                  <div className="oc-meme-wallet-info">
                                    <div className="meme-portfolio-token-info">
                                      <div className="meme-portfolio-token-icon-container">
                                        {tokenImageUrl && !tokenImageErrors[p.tokenId] ? (
                                          <img
                                            src={tokenImageUrl}
                                            alt={p.symbol}
                                            className="meme-portfolio-token-icon"
                                            onError={() => {
                                              setTokenImageErrors(prev => ({ ...prev, [p.tokenId]: true }));
                                            }}
                                          />
                                        ) : (
                                          <div
                                            className="meme-portfolio-token-icon"
                                            style={{
                                              backgroundColor: 'rgba(35, 34, 41, .7)',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              fontSize: (p.symbol || '').length <= 3 ? '14px' : '12px',
                                              fontWeight: '200',
                                              color: '#ffffff',
                                              borderRadius: '1px',
                                              letterSpacing: (p.symbol || '').length > 3 ? '-0.5px' : '0',
                                            }}
                                          >
                                            {(p.symbol || p.name || '?').slice(0, 2).toUpperCase()}
                                          </div>
                                        )}
                                        <div className={`portfolio-launchpad-indicator ${p.source === 'nadfun' ? 'nadfun' : ''}`}>
                                          <Tooltip content="Nad.fun">
                                            <svg width="10" height="10" viewBox="0 0 32 32" className="header-launchpad-logo" fill="none" xmlns="http://www.w3.org/2000/svg">
                                              <defs>
                                                <linearGradient id="nadfun" x1="0%" y1="0%" x2="100%" y2="0%">
                                                  <stop offset="0%" stopColor="#7C55FF" stopOpacity="1" />
                                                  <stop offset="100%" stopColor="#AD5FFB" stopOpacity="1" />
                                                </linearGradient>
                                              </defs>
                                              <path fill="url(#nadfun)" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
                                            </svg>
                                          </Tooltip>
                                        </div>
                                      </div>
                                      <span
                                        className="portfolio-meme-wallet-address portfolio-meme-clickable-token"
                                        onClick={() => navigate(`/meme/${p.tokenId}`)}
                                      >
                                        <span className="meme-token-symbol-portfolio">
                                          {tokenShort}
                                        </span>
                                        <span className="meme-token-name-portfolio">
                                          {p.name}
                                        </span>
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <div className="meme-oc-cell">
                                  <div className="meme-trade-info">
                                    <div className="meme-ordercenter-info">
                                      {amountMode === 'MON' && (
                                        <img className="meme-portfolio-monad-icon" src={monadicon} alt="MONAD" />
                                      )}
                                      <span className={`meme-usd-amount buy ${isBlurred ? 'blurred' : ''}`}>
                                        {fmtAmount(p.spentNative, amountMode, monUsdPrice)}
                                      </span>
                                    </div>
                                    <span className="meme-token-amount">
                                      {fmt(p.boughtTokens)} {p.symbol || ''}
                                    </span>
                                  </div>
                                </div>
                                <div className="meme-oc-cell">
                                  <div className="meme-trade-info">
                                    <div className="meme-ordercenter-info">
                                      {amountMode === 'MON' && (
                                        <img className="meme-portfolio-monad-icon" src={monadicon} alt="MONAD" />
                                      )}
                                      <span className={`meme-usd-amount sell ${isBlurred ? 'blurred' : ''}`}>
                                        {fmtAmount(p.receivedNative, amountMode, monUsdPrice)}
                                      </span>
                                    </div>
                                    <span className="meme-token-amount">
                                      {fmt(p.soldTokens)} {p.symbol || ''}
                                    </span>
                                  </div>
                                </div>
                                <div className="meme-oc-cell">
                                  <div className="meme-ordercenter-info">
                                    {amountMode === 'MON' && (
                                      <img className="meme-portfolio-pnl-monad-icon" src={monadicon} alt="MONAD" />
                                    )}
                                    <div className="meme-pnl-info">
                                      <span className={`meme-portfolio-pnl ${p.pnlNative >= 0 ? 'positive' : 'negative'} ${isBlurred ? 'blurred' : ''}`}>
                                        {p.pnlNative >= 0 ? '+' : '-'}
                                        {fmtAmount(Math.abs(p.pnlNative), amountMode, monUsdPrice)} (
                                        {p.spentNative > 0
                                          ? ((p.pnlNative / p.spentNative) * 100).toFixed(1)
                                          : '0.0'}%)
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="meme-oc-cell">
                                  <div className="meme-portfolio-actions">
                                    <Tooltip content="Share PnL">
                                      <button
                                        className="share-pnl-btn"
                                        onClick={() => {
                                          const shareData = {
                                            tokenAddress: p.tokenId,
                                            tokenSymbol: p.symbol || 'Unknown',
                                            tokenName: p.name || 'Unknown Token',
                                            userAddress: address,
                                            externalUserStats: {
                                              balance: typeof p.remainingTokens === 'bigint' ? Number(p.remainingTokens) / 1e18 : Number(p.remainingTokens ?? 0),
                                              amountBought: p.boughtTokens,
                                              amountSold: p.soldTokens,
                                              valueBought: p.spentNative,
                                              valueSold: p.receivedNative,
                                              valueNet: p.pnlNative,
                                            },
                                            currentPrice: p.lastPrice || 0,
                                          };

                                          if (onPnlShare) {
                                            onPnlShare(shareData);
                                          }

                                          if (setpopup) {
                                            setpopup(27);
                                          }
                                        }}
                                      >
                                        <svg fill="currentColor" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="14" height="14">
                                          <path d="M 31.964844 2.0078125 A 2 2 0 0 0 30.589844 2.5898438 L 20.349609 12.820312 A 2.57 2.57 0 0 0 19.910156 13.470703 A 2 2 0 0 0 21.759766 16.240234 L 30 16.240234 L 30 39.779297 A 2 2 0 0 0 34 39.779297 L 34 16.240234 L 42.25 16.240234 A 2 2 0 0 0 43.660156 12.820312 L 33.410156 2.5898438 A 2 2 0 0 0 31.964844 2.0078125 z M 4 21.619141 A 2 2 0 0 0 2 23.619141 L 2 56 A 2 2 0 0 0 4 58 L 60 58 A 2 2 0 0 0 62 56 L 62 23.619141 A 2 2 0 0 0 60 21.619141 L 44.269531 21.619141 A 2 2 0 0 0 44.269531 25.619141 L 58 25.619141 L 58 54 L 6 54 L 6 25.619141 L 19.730469 25.619141 A 2 2 0 0 0 19.730469 21.619141 L 4 21.619141 z" />
                                        </svg>
                                      </button>
                                    </Tooltip>
                                    {isHidden && showHiddenTokens ? (
                                      <Tooltip content="Unhide Token">
                                        <button
                                          className="unhide-token-btn"
                                          onClick={() => toggleHideToken(p.tokenId)}
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                          </svg>
                                        </button>
                                      </Tooltip>
                                    ) : !isHidden ? (
                                      <Tooltip content="Hide Token">
                                        <button
                                          className="hide-token-btn"
                                          onClick={() => toggleHideToken(p.tokenId)}
                                        >
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                          </svg>
                                        </button>
                                      </Tooltip>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          }).filter(Boolean);
                          return (<>
                            {rows}
                            {filteredHistory.length > visibleFor('history') && (
                              <button className="trenches-activity-tab" style={{ margin: '8px auto', display: 'block', color: 'rgb(221, 221, 224)' }} onClick={() => showMoreOf('history')}>Load more</button>
                            )}
                          </>);
                        })()
                      )}
                    </div>
                  </div>
                )}

                {isActivityCombined && activeHistoryTab === 'activity' && renderActivityContent()}

                {activeHistoryTab === 'top100' && (
                  <div className="meme-oc-section-content" data-section="top100">
                    <div className="meme-oc-header meme-oc-header-5-col">
                      <div className="meme-oc-header-cell">{t('token')}</div>
                      <div className="meme-oc-header-cell">{t('boardBought')}</div>
                      <div className="meme-oc-header-cell">{t('boardSold')}</div>
                      <div className="meme-oc-header-cell">PnL</div>
                      <div className="meme-oc-header-cell">{t('actions')}</div>
                    </div>
                    <div className="portfolio-meme-oc-items">
                      {(() => {
                        const top100Positions = [...top100Rows]
                          .filter(p => {
                            if (!trenchesSearchQuery.trim()) return true;

                            const searchLower = trenchesSearchQuery.toLowerCase();
                            const tokenName = (p.name || '').toLowerCase();
                            const tokenSymbol = (p.symbol || '').toLowerCase();
                            const tokenAddress = p.tokenId.toLowerCase();

                            return tokenName.includes(searchLower) ||
                              tokenSymbol.includes(searchLower) ||
                              tokenAddress.includes(searchLower);
                          })
                          .sort((a, b) => (b.pnlNative ?? 0) - (a.pnlNative ?? 0))
                          .slice(0, 100);

                        if (top100Positions.length === 0) {
                          return (
                            <div className="meme-oc-empty">
                              {top100Loading
                                ? 'Loading…'
                                : trenchesSearchQuery.trim()
                                  ? `No positions found matching "${trenchesSearchQuery}"`
                                  : 'No positions yet'}
                            </div>
                          );
                        }

                        const rows = top100Positions.slice(0, visibleFor('top100')).map((p, index) => {
                          const tokenShort = p.symbol || (p.tokenId ? `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}` : 'Unknown');
                          const tokenImageUrl = p.imageUrl || null;
                          const isHidden = hiddenTokens.has(p.tokenId);
                          const shouldShow = showHiddenTokens || !isHidden;

                          if (!shouldShow) return null;

                          return (
                            <div
                              key={p.tokenId}
                              className={`meme-portfolio-oc-item meme-portfolio-oc-item-5-col ${isHidden ? 'hidden-token' : ''}`}
                              style={{ opacity: isHidden && showHiddenTokens ? 0.6 : 1 }}
                            >
                              <div className="meme-oc-cell">
                                <div className="oc-meme-wallet-info">
                                  <div className="meme-portfolio-token-info">
                                    <div className="meme-portfolio-token-icon-container">
                                      {tokenImageUrl && !tokenImageErrors[p.tokenId] ? (
                                        <img
                                          src={tokenImageUrl}
                                          alt={p.symbol}
                                          className="meme-portfolio-token-icon"
                                          onError={() => {
                                            setTokenImageErrors(prev => ({ ...prev, [p.tokenId]: true }));
                                          }}
                                        />
                                      ) : (
                                        <div
                                          className="meme-portfolio-token-icon"
                                          style={{
                                            backgroundColor: 'rgba(35, 34, 41, .7)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            fontSize: (p.symbol || '').length <= 3 ? '14px' : '12px',
                                            fontWeight: '200',
                                            color: '#ffffff',
                                            borderRadius: '1px',
                                            letterSpacing: (p.symbol || '').length > 3 ? '-0.5px' : '0',
                                          }}
                                        >
                                          {(p.symbol || p.name || '?').slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      <div className={`portfolio-launchpad-indicator ${p.source === 'nadfun' ? 'nadfun' : ''}`}>
                                        <Tooltip content="Nad.fun">
                                          <svg width="10" height="10" viewBox="0 0 32 32" className="header-launchpad-logo" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <defs>
                                              <linearGradient id="nadfun" x1="0%" y1="0%" x2="100%" y2="0%">
                                                <stop offset="0%" stopColor="#7C55FF" stopOpacity="1" />
                                                <stop offset="100%" stopColor="#AD5FFB" stopOpacity="1" />
                                              </linearGradient>
                                            </defs>
                                            <path fill="url(#nadfun)" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
                                          </svg>
                                        </Tooltip>
                                      </div>
                                    </div>
                                    <span
                                      className="portfolio-meme-wallet-address portfolio-meme-clickable-token"
                                      onClick={() => navigate(`/meme/${p.tokenId}`)}
                                    >
                                      <span className="meme-token-symbol-portfolio">
                                        {tokenShort}
                                      </span>
                                      <span className="meme-token-name-portfolio">
                                        {p.name}
                                      </span>
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="meme-oc-cell">
                                <div className="meme-trade-info">
                                  <div className="meme-ordercenter-info">
                                    {amountMode === 'MON' && (
                                      <img className="meme-portfolio-monad-icon" src={monadicon} alt="MONAD" />
                                    )}
                                    <span className={`meme-usd-amount buy ${isBlurred ? 'blurred' : ''}`}>
                                      {fmtAmount(p.spentNative, amountMode, monUsdPrice)}
                                    </span>
                                  </div>
                                  <span className="meme-token-amount">
                                    {fmt(p.boughtTokens)} {p.symbol || ''}
                                  </span>
                                </div>
                              </div>
                              <div className="meme-oc-cell">
                                <div className="meme-trade-info">
                                  <div className="meme-ordercenter-info">
                                    {amountMode === 'MON' && (
                                      <img className="meme-portfolio-monad-icon" src={monadicon} alt="MONAD" />
                                    )}
                                    <span className={`meme-usd-amount sell ${isBlurred ? 'blurred' : ''}`}>
                                      {fmtAmount(p.receivedNative, amountMode, monUsdPrice)}
                                    </span>
                                  </div>
                                  <span className="meme-token-amount">
                                    {fmt(p.soldTokens)} {p.symbol || ''}
                                  </span>
                                </div>
                              </div>
                              <div className="meme-oc-cell">
                                <div className="meme-ordercenter-info">
                                  {amountMode === 'MON' && (
                                    <img className="meme-portfolio-pnl-monad-icon" src={monadicon} alt="MONAD" />
                                  )}
                                  <div className="meme-pnl-info">
                                    <span className={`meme-portfolio-pnl ${p.pnlNative >= 0 ? 'positive' : 'negative'} ${isBlurred ? 'blurred' : ''}`}>
                                      {p.pnlNative >= 0 ? '+' : '-'}
                                      {fmtAmount(Math.abs(p.pnlNative), amountMode, monUsdPrice)} (
                                      {p.spentNative > 0
                                        ? ((p.pnlNative / p.spentNative) * 100).toFixed(1)
                                        : '0.0'}%)
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="meme-oc-cell">
                                <div className="meme-portfolio-actions">
                                  <Tooltip content="Share PnL">
                                    <button
                                      className="share-pnl-btn"
                                      onClick={() => {
                                        const shareData = {
                                          tokenAddress: p.tokenId,
                                          tokenSymbol: p.symbol || 'Unknown',
                                          tokenName: p.name || 'Unknown Token',
                                          userAddress: address,
                                          externalUserStats: {
                                            balance: typeof p.remainingTokens === 'bigint' ? Number(p.remainingTokens) / 1e18 : Number(p.remainingTokens ?? 0),
                                            amountBought: p.boughtTokens,
                                            amountSold: p.soldTokens,
                                            valueBought: p.spentNative,
                                            valueSold: p.receivedNative,
                                            valueNet: p.pnlNative,
                                          },
                                          currentPrice: p.lastPrice || 0,
                                        };

                                        if (onPnlShare) {
                                          onPnlShare(shareData);
                                        }

                                        if (setpopup) {
                                          setpopup(27);
                                        }
                                      }}
                                    >
                                      <svg fill="currentColor" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="14" height="14">
                                        <path d="M 31.964844 2.0078125 A 2 2 0 0 0 30.589844 2.5898438 L 20.349609 12.820312 A 2.57 2.57 0 0 0 19.910156 13.470703 A 2 2 0 0 0 21.759766 16.240234 L 30 16.240234 L 30 39.779297 A 2 2 0 0 0 34 39.779297 L 34 16.240234 L 42.25 16.240234 A 2 2 0 0 0 43.660156 12.820312 L 33.410156 2.5898438 A 2 2 0 0 0 31.964844 2.0078125 z M 4 21.619141 A 2 2 0 0 0 2 23.619141 L 2 56 A 2 2 0 0 0 4 58 L 60 58 A 2 2 0 0 0 62 56 L 62 23.619141 A 2 2 0 0 0 60 21.619141 L 44.269531 21.619141 A 2 2 0 0 0 44.269531 25.619141 L 58 25.619141 L 58 54 L 6 54 L 6 25.619141 L 19.730469 25.619141 A 2 2 0 0 0 19.730469 21.619141 L 4 21.619141 z" />
                                      </svg>
                                    </button>
                                  </Tooltip>
                                  {isHidden && showHiddenTokens ? (
                                    <Tooltip content="Unhide Token">
                                      <button
                                        className="unhide-token-btn"
                                        onClick={() => toggleHideToken(p.tokenId)}
                                      >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                          <circle cx="12" cy="12" r="3" />
                                        </svg>
                                      </button>
                                    </Tooltip>
                                  ) : !isHidden ? (
                                    <Tooltip content="Hide Token">
                                      <button
                                        className="hide-token-btn"
                                        onClick={() => toggleHideToken(p.tokenId)}
                                      >
                                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                          <line x1="1" y1="1" x2="23" y2="23" />
                                        </svg>
                                      </button>
                                    </Tooltip>
                                  ) : null}
                                </div>
                              </div>

                            </div>
                          );
                        }).filter(Boolean);
                          return (<>
                            {rows}
                            {top100Positions.length > visibleFor('top100') && (
                              <button className="trenches-activity-tab" style={{ margin: '8px auto', display: 'block', color: 'rgb(221, 221, 224)' }} onClick={() => showMoreOf('top100')}>Load more</button>
                            )}
                          </>);
                      })()}
                    </div>
                  </div>
                )}
              </div>
              {!isActivityCombined && (
                <div className="trenches-activity-feed">
                  <div className="trenches-activity-header">
                    <div className="trenches-activity-tabs">
                      <button className="trenches-activity-tab active">
                        {t('activity')}
                      </button>
                    </div>
                  </div>
                  {renderActivityContent()}
                </div>
              )}
            </div>

            {showPNLCalendar && (
              <div className="pnl-calendar-backdrop" onClick={() => setShowPNLCalendar(false)}>
                <div className="pnl-calendar-container" onClick={(e) => e.stopPropagation()}>
                  <div className="pnl-calendar-header">
                    <div className="pnl-calendar-title-section">
                      <h3 className="pnl-calendar-title">{t('pnlCalendar')}</h3>
                      <div className="pnl-calendar-nav">
                        <button
                          className="pnl-calendar-nav-button"
                          onClick={() => {
                            const newDate = new Date(currentCalendarDate);
                            newDate.setMonth(newDate.getMonth() - 1);
                            setCurrentCalendarDate(newDate);
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="grey" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m15 18-6-6 6-6" />
                          </svg>
                        </button>
                        <span className="pnl-calendar-month">
                          {currentCalendarDate.toLocaleDateString('en-US', {
                            month: 'short',
                            year: 'numeric'
                          })}
                        </span>
                        <button
                          className="pnl-calendar-nav-button"
                          onClick={() => {
                            const newDate = new Date(currentCalendarDate);
                            newDate.setMonth(newDate.getMonth() + 1);
                            setCurrentCalendarDate(newDate);
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="grey" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m9 18 6-6-6-6" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="pnl-calendar-controls">
                      <div className="pnl-calendar-total">
                      </div>
                      <button className="pnl-calendar-close" onClick={() => setShowPNLCalendar(false)}>
                        <img src={closebutton} className="close-button-icon" />
                      </button>
                    </div>
                  </div>
                  {(() => {
                    const prefix = `${currentCalendarDate.getFullYear()}-${String(currentCalendarDate.getMonth() + 1).padStart(2, '0')}-`;
                    let realized = 0, buyVolume = 0, sellVolume = 0, buyCount = 0, sellCount = 0;
                    for (const [day, v] of Object.entries(dailyPnl)) {
                      if (!day.startsWith(prefix)) continue;
                      realized += v.realized;
                      buyVolume += v.buyVolume;
                      sellVolume += v.sellVolume;
                      buyCount += v.buyCount;
                      sellCount += v.sellCount;
                    }
                    const totalUsd = realized * monUsdPrice;
                    const flow = buyVolume + sellVolume;
                    const buyPct = flow > 0 ? (buyVolume / flow) * 100 : 50;
                    return (
                      <div className="pnl-calendar-gradient-bar">
                        <span
                          className="pnl-calendar-total-label"
                          style={{ color: totalUsd === 0 ? undefined : totalUsd > 0 ? 'rgb(67, 254, 154)' : 'rgb(247, 127, 125)' }}
                        >
                          {`${totalUsd >= 0 ? '+' : '-'}$${formatNumberWithCommas(Math.abs(totalUsd), 2)}`}
                        </span>
                        <div className="pnl-calendar-ratio-container">
                          <div className="pnl-calendar-ratio-buy" style={{ width: `${buyPct}%` }}></div>
                          <div className="pnl-calendar-ratio-sell" style={{ width: `${100 - buyPct}%` }}></div>
                        </div>
                        <div className="pnl-calendar-gradient-labels">
                          <span><span className="pnl-buy-color">{buyCount}</span> / <span className="pnl-buy-color">${formatNumberWithCommas(buyVolume * monUsdPrice, 2)}</span></span>
                          <span><span className="pnl-sell-color">{sellCount}</span> / <span className="pnl-sell-color">${formatNumberWithCommas(sellVolume * monUsdPrice, 2)}</span></span>
                        </div>
                      </div>
                    );
                  })()}
                  <div className="pnl-calendar-content">
                    <div className="pnl-calendar-weekdays">
                      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
                        <div key={i} className="pnl-calendar-weekday">{day}</div>
                      ))}
                    </div>
                    <div className="pnl-calendar-grid">
                      {(() => {
                        const year = currentCalendarDate.getFullYear();
                        const month = currentCalendarDate.getMonth();
                        const today = new Date();
                        const todayYear = today.getFullYear();
                        const todayMonth = today.getMonth();
                        const todayDay = today.getDate();

                        const daysInMonth = new Date(year, month + 1, 0).getDate();

                        const firstDay = new Date(year, month, 1).getDay();

                        const startDay = firstDay === 0 ? 6 : firstDay - 1;

                        const days = [];

                        for (let i = 0; i < startDay; i++) {
                          days.push(
                            <div key={`empty-${i}`} className="pnl-calendar-day pnl-calendar-day-empty"></div>
                          );
                        }

                        for (let day = 1; day <= daysInMonth; day++) {
                          const isPastOrToday = (
                            year < todayYear ||
                            (year === todayYear && month < todayMonth) ||
                            (year === todayYear && month === todayMonth && day <= todayDay)
                          );

                          const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                          const dayData = dailyPnl[dateKey];
                          const realizedUsd = (dayData?.realized ?? 0) * monUsdPrice;
                          const pnlColor = !dayData || realizedUsd === 0
                            ? undefined
                            : realizedUsd > 0 ? 'rgb(67, 254, 154)' : 'rgb(247, 127, 125)';

                          days.push(
                            <Tooltip key={`day-${day}`} content={`${dayData?.trades ?? 0} trades`} offset={-30}>
                              <div className={`pnl-calendar-day ${isPastOrToday ? 'past-or-today' : ''}`}>
                                <div className="pnl-calendar-day-number">{day}</div>
                                <div className="pnl-calendar-day-pnl" style={pnlColor ? { color: pnlColor } : undefined}>
                                  {dayData
                                    ? `${realizedUsd >= 0 ? '+' : '-'}$${formatNumberWithCommas(Math.abs(realizedUsd), 2)}`
                                    : '$0'}
                                </div>
                              </div>
                            </Tooltip>
                          );
                        }

                        for (let i = days.length; i < 42; i++) {
                          days.push(
                            <div
                              key={`empty-${i}`}
                              className="pnl-calendar-day pnl-calendar-day-empty"
                            ></div>
                          );
                        }

                        return days;
                      })()}
                    </div>
                  </div>
                  <div className="pnl-calendar-footer">
                    {(() => {
                      // local date parts, matching both the grid above and the
                      // timezone the rows were bucketed in
                      const keyFor = (d: Date) =>
                        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

                      let currentStreak = 0;
                      const cursor = new Date();
                      // today with no trades yet does not break a running streak
                      if (!dailyPnl[keyFor(cursor)]) cursor.setDate(cursor.getDate() - 1);
                      while ((dailyPnl[keyFor(cursor)]?.realized ?? 0) > 0) {
                        currentStreak++;
                        cursor.setDate(cursor.getDate() - 1);
                      }

                      const year = currentCalendarDate.getFullYear();
                      const month = currentCalendarDate.getMonth();
                      const daysInMonth = new Date(year, month + 1, 0).getDate();
                      let bestStreak = 0;
                      let run = 0;
                      for (let day = 1; day <= daysInMonth; day++) {
                        const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                        if ((dailyPnl[key]?.realized ?? 0) > 0) {
                          run++;
                          bestStreak = Math.max(bestStreak, run);
                        } else {
                          run = 0;
                        }
                      }

                      return (
                        <div className="pnl-calendar-stats">
                          <span>{t('currentPositiveStreak')} <strong>{currentStreak}d</strong></span>
                          <span>{t('bestPositiveStreakIn')} {currentCalendarDate.toLocaleDateString('en-US', { month: 'short' })}: <strong>{bestStreak}d</strong></span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
    }
  };

  if (isMobile) {
    return (
      <div className="portfolio-specific-page">
        <div className="portfolio-top-row">
          <div className="portfolio-tab-selector">
            <span
              className={`portfolio-tab-title ${activeTab === 'spot' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('spot')}
            >
              {t('spot')}
            </span>
            <span
              className={`portfolio-tab-title ${activeTab === 'trenches' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('trenches')}
            >
              {t('trenches')}
            </span>
            {walletsTabAvailable && (
              <span
                className={`portfolio-tab-title ${activeTab === 'wallets' ? 'active' : 'nonactive'}`}
                onClick={() => setActiveTab('wallets')}
              >
                {t('wallets')}
              </span>
            )}
            {/* <span
              className={`portfolio-tab-title ${activeTab === 'predict' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('predict')}
            >
              Predict
            </span> */}
            {/* <span
              className="portfolio-tab-title perpetuals"
            >
              Perpetuals
            </span> */}
          </div>
          {false && (
            <div className="search-wallet-wrapper">
              <div className="portfolio-wallet-search-container">
                <Search size={16} className="search-icon" />
                <input
                  type="text"
                  placeholder={t('viewReadOnlyAddress')}
                  className="portfolio-wallet-search-input"
                  value={searchInput}
                  onChange={handleSearchInputChange}
                  onKeyPress={handleKeyPress}
                />
              </div>
            </div>
          )}
        </div>

        <div className="portfolio-content-container">
          {renderTabContent()}
        </div>
        {portfolioSellToken && <SellPopup showSellPopup sellToken={portfolioSellToken} sellAmount={sellAmount} sellSliderPercent={sellSliderPercent} onClose={() => setPortfolioSellToken(null)} onSellAmountChange={handleSellAmountChange} onSellSliderChange={handleSellSliderChange} onSellConfirm={handleSellConfirm} fmt={fmt} currentPrice={portfolioSellToken.lastPrice || 0} userAddr={address} subWallets={subWallets} walletTokenBalances={walletTokenBalances} tokendict={tokendict} />}
      </div>
    );
  } else {
    return (
      <div className="portfolio-specific-page">
        <div className="portfolio-top-row">
          <div className="portfolio-tab-selector">
            <span
              className={`portfolio-tab-title ${activeTab === 'spot' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('spot')}
            >
              {t('spot')}
            </span>
            <span
              className={`portfolio-tab-title ${activeTab === 'trenches' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('trenches')}
            >
              {t('trenches')}
            </span>
            {walletsTabAvailable && (
              <span
                className={`portfolio-tab-title ${activeTab === 'wallets' ? 'active' : 'nonactive'}`}
                onClick={() => setActiveTab('wallets')}
              >
                {t('wallets')}
              </span>
            )}
            {/* <span
              className={`portfolio-tab-title ${activeTab === 'predict' ? 'active' : 'nonactive'}`}
              onClick={() => setActiveTab('predict')}
            >
              Predict
            </span> */}
            {/* <span
              className="portfolio-tab-title perpetuals"
            >
              Perpetuals
            </span> */}
          </div>
          {false && (
            <div className="search-wallet-wrapper">
              <div className="portfolio-wallet-search-container">
                <Search size={16} className="search-icon" />
                <input
                  type="text"
                  placeholder={t('viewReadOnlyAddress')}
                  className="portfolio-wallet-search-input"
                  value={searchInput}
                  onChange={handleSearchInputChange}
                  onKeyPress={handleKeyPress}
                />
              </div>
            </div>
          )}
        </div>
        <div className="portfolio-content-container">
          {renderTabContent()}
        </div>
        {portfolioSellToken && <SellPopup showSellPopup sellToken={portfolioSellToken} sellAmount={sellAmount} sellSliderPercent={sellSliderPercent} onClose={() => setPortfolioSellToken(null)} onSellAmountChange={handleSellAmountChange} onSellSliderChange={handleSellSliderChange} onSellConfirm={handleSellConfirm} fmt={fmt} currentPrice={portfolioSellToken.lastPrice || 0} userAddr={address} subWallets={subWallets} walletTokenBalances={walletTokenBalances} tokendict={tokendict} />}
      </div>
    );

  }

};

export default Portfolio;
