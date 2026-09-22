import { useLanguage } from '../../../contexts/LanguageContext';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  mockDevTokens,
  mockHolders,
  mockTopTraders,
} from './MemeTraderData';

import { formatNumber } from '../../../utils/formatNumber';

import closebutton from '../../../assets/close_button.png';
import filledcup from '../../../assets/filledcup.svg';
import filtercup from '../../../assets/filtercup.svg';
import lightning from '../../../assets/flash.png';
import monadicon from '../../../assets/monadlogo.svg';
import switchicon from '../../../assets/switch.svg';
import walleticon from '../../../assets/wallet_icon.svg';
import { settings } from '../../../settings';
import filter from '../../../assets/filter.svg';
import TransactionFiltersPopup from '../MemeTradesComponent/TransactionFiltersPopup';
import TraderPortfolioPopup from '../MemeTradesComponent/TraderPortfolioPopup/TraderPortfolioPopup';
import CancelButton from '../../OrderCenter/CancelButton/CancelButton';

import { useNavigate } from 'react-router-dom';

import './MemeOrderCenter.css';
import { createPortal } from 'react-dom';
import { tokenImageUrl } from '../../../utils/tokenImage';

interface LiveHolder {
  address: string;
  balance: number;
  amountBought: number;
  amountSold: number;
  valueBought: number;
  valueSold: number;
  valueNet: number;
  tokenNet: number;
}


interface TrackedWallet {
  address: string;
  name: string;
  emoji: string;
  balance: number;
  lastActiveAt: number | null;
  id: string;
  createdAt: string;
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
  lastTradeTs: number;
  lastPrice?: number;
}

interface MemeOrderCenterProps {
  orderCenterHeight?: number;
  isVertDragging?: boolean;
  isOrderCenterVisible?: boolean;
  onHeightChange?: (height: number) => void;
  onDragStart?: (e: React.MouseEvent) => void;
  onDragEnd?: () => void;
  isWidgetOpen?: boolean;
  onToggleWidget: () => void;
  holders?: LiveHolder[];
  positions?: Position[];
  topTraders: LiveHolder[];
  devTokens?: DevToken[];
  trades?: any[];
  orders?: any[];
  router: any;
  refetch?: () => void;
  sendUserOperationAsync: any;
  setChain: () => void;
  onCancelFailed?: (error: any, order?: any) => void;
  isTradesTabVisible?: boolean;
  onToggleTradesTab?: () => void;
  trackedWalletsMap?: Map<string, any>;
  userAddressesSet?: Set<string>;
  page?: number;
  pageSize?: number;
  currentPrice?: number;
  monUsdPrice?: number;
  onSellPosition?: (position: Position, monAmount: string, isPercent: boolean) => void;
  trackedAddresses?: string[];
  onToggleTrackedAddress?: (addr: string) => void;
  token: any;
  userAddr?: string;
  subWallets?: Array<{ address: string; privateKey: string }>;
  walletTokenBalances?: { [address: string]: any };
  tokendict?: { [key: string]: any };
  nonces?: any;
  activeWalletPrivateKey?: string;
  onFilterDev?: () => void;
  onFilterYou?: (addresses?: string[]) => void;
  onFilterSet?: () => void;
  onClearTracked?: () => void;
  isLoadingTrades?: boolean;
  devAddress?: string;
  onTradesHoverChange?: (isHovered: boolean) => void;
  tokenList?: any[];
  marketsData: any;
  setSendTokenIn?: (t: any) => void;
  setpopup?: (v: number) => void;
  trackedWallets: any;
  onShareDataSelected?: (shareData: any) => void;
  sellToken: any;
  setSellToken: any;
  setOpenPortfolioWallet: React.Dispatch<React.SetStateAction<string>>;
  handleSell: (tradeAmount: string, token: any, sellInputMode: string, setTradeAmount: any, setSliderPercent: any, setIsSigning: any, sellSlippageValue: any, sellPriorityFee: any) => Promise<void>;
  sellSlippageValue: string;
  sellPriorityFee: string;
}

interface DevToken {
  id: string;
  symbol: string;
  name: string;
  imageUrl: string;
  price: number;
  marketCap: number;
  timestamp: number;
  status: boolean;
  holders: number;
  volumeNative1h: string;
}

const fmt = (v: number, d = 2): string => {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  if (d <= 0) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });

  const abs = Math.abs(v);
  if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return (v / 1e3).toFixed(2) + 'K';
  return v.toLocaleString('en-US', { maximumFractionDigits: d });
};

const timeAgo = (tsSec?: number) => {
  if (!tsSec) return '—';
  const diffMs = Date.now() - tsSec * 1000;
  if (diffMs < 0) return 'just now';
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d`;
  const week = Math.floor(day / 7);
  if (week < 5) return `${week}w`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo`;
  const yr = Math.floor(day / 365);
  return `${yr}y`;
};

const fmtAmount = (v: number, mode: 'MON' | 'USD', monPrice: number) => {
  if (mode === 'USD' && monPrice > 0) {
    return `$${fmt(v * monPrice)}`;
  }
  return `${fmt(v)}`;
};

interface TransactionFilters {
  makerAddress: string;
  minUSD: string;
  maxUSD: string;
}

interface SellPopupProps {
  showSellPopup: boolean;
  sellToken: any;
  sellAmount: string;
  sellSliderPercent: number;
  onClose: () => void;
  onSellAmountChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSellSliderChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSellConfirm: (setIsSigning: React.Dispatch<React.SetStateAction<boolean>>) => Promise<void>;
  fmt: (v: number, d?: number) => string;
  currentPrice: number;
  userAddr: string;
  subWallets: Array<{ address: string; privateKey: string }>;
  walletTokenBalances: { [address: string]: any };
  tokendict: { [key: string]: any };
}

const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  disabled?: boolean;
  className?: string;
}> = ({ content, children, position = 'top', disabled = false, className = '' }) => {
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
    if (disabled) return;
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
  }, [disabled]);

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
      className={`tooltip-container ${className}`}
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

export const SellPopup: React.FC<SellPopupProps> = ({
  showSellPopup,
  sellToken,
  sellAmount,
  sellSliderPercent,
  onClose,
  onSellAmountChange,
  onSellSliderChange,
  onSellConfirm,
  currentPrice,
  userAddr,
  subWallets,
  walletTokenBalances,
  tokendict,
}) => {
  const { t } = useLanguage();

  const [sliderDragging, setSliderDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const sliderRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const setPopupRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (el) {
        if (popupRef.current !== el) {
          (popupRef as React.MutableRefObject<HTMLDivElement | null>).current =
            el;
        }
        if (sliderRef.current) {
          requestAnimationFrame(() => positionPopup(sellSliderPercent));
        }
      }
    },
    [sellSliderPercent],
  );

  const setSliderRef = useCallback(
    (el: HTMLInputElement | null) => {
      (sliderRef as React.MutableRefObject<HTMLInputElement | null>).current =
        el;
      if (el && popupRef.current)
        requestAnimationFrame(() => positionPopup(sellSliderPercent));
    },
    [sellSliderPercent],
  );

  const positionPopup = (percent: number) => {
    const input = sliderRef.current;
    const popup = popupRef.current;
    if (!input || !popup) return;

    const container = input.parentElement as HTMLElement;
    const containerRect = container.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const inputLeft = inputRect.left - containerRect.left;

    const thumbW = 10;
    const x =
      inputLeft + (percent / 100) * (inputRect.width - thumbW) + thumbW / 2;

    popup.style.left = `${x}px`;
    popup.style.transform = 'translateX(-50%)';
  };

  const handleSliderChangeLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = Number(e.target.value);
    positionPopup(value);
    onSellSliderChange(e);
  };

  const handleMarkClick = (markPercent: number) => {
    positionPopup(markPercent);
    onSellSliderChange({
      target: { value: String(markPercent) },
    } as React.ChangeEvent<HTMLInputElement>);
  };

  return (
    <div className="alerts-popup-overlay" onClick={onClose}>
      <div className="alerts-popup" onClick={(e) => e.stopPropagation()}>
        <div className="alerts-popup-header">
          <h3 className="alerts-popup-title">
            {t('boardSell')} {sellToken.name} {t('coin')}
          </h3>
          <button className="alerts-close-button" onClick={onClose}>
            <img src={closebutton} className="explorer-close-button" />
          </button>
        </div>

        <div className="sell-popup-content">
          <div className="alerts-section">
            <div className="meme-amount-header">
              <div className="meme-amount-header-left">
                <span className="meme-amount-label">{t('boardAmount')}</span>
              </div>
              <div className="meme-balance-right">
                <div className="meme-balance-display">
                  <img src={walleticon} className="meme-wallet-icon" />
                  {(() => {
                    const totalTokenBalance = Number(sellToken.remainingTokens) / 1e18;
                    return (
                      totalTokenBalance *
                      (sellToken.lastPrice || currentPrice)
                    ).toFixed(2);
                  })()}{' '}
                  MON
                </div>
                <button className="meme-balance-max-sell" onClick={() => handleMarkClick(100)}>
                  MAX
                </button>
              </div>
            </div>

            <div className="meme-trade-input-wrapper">
              <input
                type="number"
                value={sellAmount || '0'}
                onChange={onSellAmountChange}
                className="meme-trade-input"
              />
              <div className="meme-oc-trade-currency">
                <img className="meme-currency-monad-icon" src={monadicon} />
              </div>
            </div>
            <div className="meme-balance-slider-wrapper">
              <div className="meme-slider-container meme-slider-mode">
                <input
                  ref={setSliderRef}
                  type="range"
                  className={`meme-balance-amount-slider ${sliderDragging ? 'dragging' : ''}`}
                  min="0"
                  max="100"
                  step="1"
                  value={sellSliderPercent}
                  onChange={handleSliderChangeLocal}
                  onMouseDown={() => {
                    setSliderDragging(true);
                    positionPopup(sellSliderPercent);
                  }}
                  onMouseUp={() => setSliderDragging(false)}
                  style={{
                    background: `linear-gradient(to right, rgb(235, 112, 112) ${sellSliderPercent}%, rgb(21 21 27) ${sellSliderPercent}%)`,
                  }}
                />

                <div
                  ref={setPopupRef}
                  className={`meme-slider-percentage-popup ${sliderDragging ? 'visible' : ''}`}
                >
                  {sellSliderPercent}%
                </div>

                <div className="oc-meme-balance-slider-marks">
                  {[0, 25, 50, 75, 100].map((markPercent) => (
                    <span
                      key={markPercent}
                      className="oc-meme-balance-slider-mark sell"
                      data-active={sellSliderPercent >= markPercent}
                      data-percentage={markPercent}
                      onClick={() => handleMarkClick(markPercent)}
                    >
                      {markPercent}%
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <button
            className="meme-trade-action-button sell"
            onClick={async () => {
              setIsLoading(true);
              try {
                await onSellConfirm(setIsLoading);
              } catch (error) {
                console.error('Sell transaction failed:', error);
              } finally {
                setIsLoading(false);
              }
            }}
            disabled={
              !sellAmount ||
              parseFloat(sellAmount) <= 0 ||
              isLoading
            }
          >
            {isLoading ? (
              <div className="meme-button-spinner"></div>
            ) : (
              `Sell $${sellToken.symbol}`
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

const MemeOrderCenter: React.FC<MemeOrderCenterProps> = ({
  orderCenterHeight = 300,
  isVertDragging = false,
  isOrderCenterVisible = true,
  onHeightChange,
  onDragStart,
  onDragEnd,
  isWidgetOpen = false,
  onToggleWidget,
  holders: liveHolders = [],
  positions = [],
  topTraders = [],
  devTokens = [],
  trades = [],
  orders = [],
  router,
  refetch,
  sendUserOperationAsync,
  setChain,
  onCancelFailed,
  isTradesTabVisible = false,
  onToggleTradesTab,
  monUsdPrice = 0,
  trackedWalletsMap = new Map(),
  userAddressesSet = new Set(),
  page = 0,
  pageSize = 100,
  currentPrice = 0,
  onSellPosition,
  trackedAddresses = [],
  onToggleTrackedAddress,
  token,
  userAddr = '',
  subWallets = [],
  walletTokenBalances = {},
  tokendict = {},
  nonces,
  activeWalletPrivateKey,
  onFilterDev,
  onFilterYou,
  onFilterSet,
  onClearTracked,
  isLoadingTrades = false,
  devAddress = '',
  onTradesHoverChange,
  tokenList = [],
  marketsData,
  setSendTokenIn,
  setpopup,
  trackedWallets,
  onShareDataSelected,
  sellToken,
  setSellToken,
  setOpenPortfolioWallet,
  handleSell,
  sellSlippageValue,
  sellPriorityFee
}) => {
  const { t } = useLanguage();

  const [showFiltersPopup, setShowFiltersPopup] = useState(false);
  const [popupAddr, setPopupAddr] = useState<string | null>(null);
  const [selectedShareData, setSelectedShareData] = useState<any>(null);

  const handleApplyFilters = (filters: TransactionFilters) => {
    setTransactionFilters(filters);
  };

  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState<
    'positions' | 'orders' | 'holders' | 'topTraders' | 'devTokens' | 'trades'
  >('positions');
  const [amountMode, setAmountMode] = useState<'MON' | 'USD'>('MON');
  const [windowWidth, setWindowWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1200,
  );
  const [isDragging, setIsDragging] = useState(false);
  const [_dragStartY, setDragStartY] = useState(0);
  const [_dragStartHeight, setDragStartHeight] = useState(0);
  const [showSellPopup, setShowSellPopup] = useState(false);
  const [orderSellMeta, setOrderSellMeta] = useState<any>(null);
  const fetchOrderSellMeta = async (tokenId: string) => {
    const id = String(tokenId || '').toLowerCase();
    if (!id) return null;
    try {
      const res = await fetch(`${settings.backend}/token/${id}/meta`);
      if (!res.ok) return null;
      const meta = { ...(await res.json()), tokenId: id };
      setOrderSellMeta(meta);
      return meta;
    } catch {
      return null;
    }
  };
  const [sellAmount, setSellAmount] = useState('');
  const [sellSliderPercent, setSellSliderPercent] = useState(0);
  const [showTokenBalance, setShowTokenBalance] = useState(false);
  const [tokenImageErrors, setTokenImageErrors] = useState<Record<string, boolean>>({});
  const [isTradesHovered, setIsTradesHovered] = useState(false);
  const [displayTrades, setDisplayTrades] = useState<any[]>([]);
  const [displayLoading, setDisplayLoading] = useState(isLoadingTrades);
  const tradesBacklogRef = useRef<any[]>([]);
  const lastProcessedTradesRef = useRef<any[]>([]);

  const norm = (s?: string) => (s || '').toLowerCase();
  const trackedSet = new Set((trackedAddresses || []).map(norm));
  const youSet = userAddressesSet;
  const dev = norm(devAddress);

  let devActive = false;
  let youActive = false;
  let trackedActive = false;

  if (trackedSet.size === 0) {
  } else if (trackedSet.size === 1) {
    const [only] = Array.from(trackedSet);
    if (userAddressesSet.has(only)) {
      youActive = true;
    } else if (only === dev) {
      devActive = true;
    } else {
      trackedActive = true;
    }
  } else {
    const allYou = Array.from(trackedSet).every((addr) => userAddressesSet.has(addr));
    if (allYou) {
      youActive = true;
    } else {
      trackedActive = true;
    }
  }

  useEffect(() => {
    const newTrades = trades.slice(0, 100);

    if (isTradesHovered && !isLoadingTrades && displayTrades.length > 0) {
      const previousTrades = lastProcessedTradesRef.current;
      const reallyNewTrades = newTrades.filter(
        (newTrade) =>
          !previousTrades.some((oldTrade) => oldTrade.id === newTrade.id),
      );

      if (reallyNewTrades.length > 0) {
        tradesBacklogRef.current = [
          ...reallyNewTrades,
          ...tradesBacklogRef.current,
        ].slice(0, 50);
      }
    } else {
      if (tradesBacklogRef.current.length > 0) {
        const combined = [...tradesBacklogRef.current, ...newTrades];
        const uniqueTrades = combined
          .filter(
            (trade, index, arr) =>
              arr.findIndex((t) => t.id === trade.id) === index,
          )
          .slice(0, 40);

        setDisplayTrades(uniqueTrades);
        tradesBacklogRef.current = [];
      } else {
        setDisplayTrades(newTrades);
      }
      lastProcessedTradesRef.current = newTrades;
    }
    setDisplayLoading(isLoadingTrades);
  }, [trades, isTradesHovered, isLoadingTrades]);

  const handleFilterClick = (filterType: 'dev' | 'you' | 'tracked') => {
    switch (filterType) {
      case 'dev':
        if (devActive) {
          onClearTracked?.();
        } else {
          onFilterDev?.();
        }
        break;
      case 'you':
        if (youActive) {
          onClearTracked?.();
        } else {
          const allYouAddresses = Array.from(youSet);
          onFilterYou?.(allYouAddresses);
        }
        break;

      case 'tracked':
        if (trackedActive) {
          onClearTracked?.();
        } else {
          onFilterSet?.();
        }
        break;
    }
  };

  useEffect(() => {
    if (isTradesTabVisible && activeSection !== 'trades') {
      setActiveSection('trades');
    }
    if (!isTradesTabVisible && activeSection === 'trades') {
      setActiveSection('positions');
    }
  }, [isTradesTabVisible]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerHeight > 1080) {
        onHeightChange?.(368.3);
      } else if (window.innerHeight > 960) {
        onHeightChange?.(325.4);
      } else if (window.innerHeight > 840) {
        onHeightChange?.(282.5);
      } else if (window.innerHeight > 720) {
        onHeightChange?.(239.6);
      } else {
        onHeightChange?.(196.7);
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [onHeightChange]);

  const indicatorRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<(HTMLDivElement | null)[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const holderRows = liveHolders.length
    ? liveHolders.map((h, i) => ({
      rank: page * pageSize + i + 1,
      wallet: h.address,
      balance: h.balance,
      bought: h.amountBought,
      sold: h.amountSold,
      valueBought: h.valueBought,
      valueSold: h.valueSold,
      pnl: h.valueNet,
      remainingPct:
        h.tokenNet === 0
          ? 100
          : Math.min((h.balance / Math.max(h.amountBought, 1e-9)) * 100, 100),
      tags: [],
    }))
    : mockHolders.slice(0, 20).map((h, i) => ({
      rank: i + 1,
      wallet: h.wallet,
      balance: h.balance,
      bought: Math.random() * 10,
      sold: Math.random() * 8,
      valueBought: Math.random() * 1000,
      valueSold: Math.random() * 800,
      pnl: (Math.random() - 0.5) * 20,
      remainingPct: h.percentage,
      tags: h.tags,
    }));

  const sortedPositions = useMemo(
    () => [...(positions?.length ? positions : [])]
      .sort((a, b) => Number(b.remainingTokens) * (b.lastPrice || 0) - Number(a.remainingTokens) * (a.lastPrice || 0))
      .filter((p: any) => p.remainingTokens > 0n),
    [positions],
  );

  const devTokensToShow: DevToken[] = useMemo(() => {
    const src =
      devTokens && devTokens.length > 0
        ? devTokens
        : mockDevTokens.map((mt) => ({
          id: mt.id,
          symbol: mt.symbol,
          name: mt.name,
          imageUrl: mt.imageUrl,
          price: mt.price,
          marketCap: mt.marketCap,
          timestamp: mt.timestamp,
          status: mt.migrated,
          holders: mt.holders,
          volumeNative1h: '0',
        }));

    const seen = new Set<string>();
    const uniq: DevToken[] = [];
    for (const t of src) {
      const k = (t.id || '').toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        uniq.push(t);
      }
    }
    return uniq;
  }, [devTokens]);

  const topTraderRows = useMemo(() => {
    const rows: LiveHolder[] =
      topTraders && topTraders.length
        ? topTraders
        : mockTopTraders.map((t) => ({
          address: t.wallet,
          balance: t.balance,
          amountBought: Math.random() * 10,
          amountSold: Math.random() * 8,
          valueBought: Math.random() * 1000,
          valueSold: Math.random() * 800,
          valueNet: (Math.random() - 0.5) * 20,
          tokenNet: t.percentage,
        }));

    const score = (x: LiveHolder) => x.valueNet + currentPrice * x.balance;

    return [...rows]
      .sort(
        (a, b) =>
          score(b) - score(a) ||
          b.balance - a.balance ||
          a.address.localeCompare(b.address),
      )
      .slice(0, 100);
  }, [topTraders, currentPrice]);

  const sortedHolderRows = useMemo(
    () => [...holderRows].sort((a: any, b: any) => (b.balance ?? 0) - (a.balance ?? 0)),
    [holderRows],
  );

  const sortedTopTraderRows = useMemo(
    () => [...topTraderRows].sort((a: any, b: any) => (b.valueNet ?? 0) - (a.valueNet ?? 0)),
    [topTraderRows],
  );

  const liveOrders = useMemo(() => orders.flatMap((order: any) => {
    const market = marketsData.find((item: any) => item.marketKey === order[4]);
    if (!market || String(market.baseAddress).toLowerCase() !== String(token.id).toLowerCase()) return [];
    const originalAmount = Number(order[2] ?? 0) / 10 ** Number(market.baseDecimals);
    const filledAmount = Number(order[7] ?? 0) / 10 ** Number(market.baseDecimals);
    const amount = originalAmount - filledAmount;
    if (amount <= 0) return [];
    return [{
      id: `${order[4]}-${order[1]}-${order[0]}`,
      source: order,
      market,
      tokenId: token.id,
      token: market.baseAsset,
      image: token.image,
      type: order[3] === 1 ? 'Buy' : 'Sell',
      amount,
      filledAmount,
      filledPercent: originalAmount > 0 ? filledAmount / originalAmount * 100 : 0,
      filledValue: filledAmount * Number(order[0]) / Number(market.priceFactor),
      value: amount * Number(order[0]) / Number(market.priceFactor),
      distance: (Number(token.marketCap) || currentPrice * 1_000_000_000) > 0
        ? ((Number(order[0]) / Number(market.priceFactor) * 1_000_000_000) / (Number(token.marketCap) || currentPrice * 1_000_000_000) - 1) * 100
        : 0,
      targetMC: Number(order[0]) / Number(market.priceFactor) * 1_000_000_000,
    }];
  }), [currentPrice, marketsData, orders, token.id, token.image, token.marketCap]);

  const availableTabs = [
    ...(isTradesTabVisible ? [{ key: 'trades', label: t('trades') }] : []),
    { key: 'positions', label: `${t('positions')} (${positions.filter(p => p.remainingTokens > 0n).length})` },
    { key: 'orders', label: `${t('orders')} (${liveOrders.length})` },
    { key: 'holders', label: `${t('holders')} (${token.holders})` },
    { key: 'topTraders', label: `${t('topTraders')} (${topTraderRows.length})` },
    { key: 'devTokens', label: `${t('devTokens')} (${devTokensToShow.length})` },
  ];

  useEffect(() => {
    if (isDragging && !isVertDragging) {
      setIsDragging(false);
    }
  }, [isVertDragging, isDragging]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      onDragStart?.(e);
    },
    [onDragStart],
  );

  const handleTabChange = (
    section: 'positions' | 'orders' | 'holders' | 'topTraders' | 'devTokens' | 'trades',
  ) => {
    setActiveSection(section);
    const element = document.getElementsByClassName('meme-oc-content')[0];
    if (element) {
      element.scrollTop = 0;
    }
  };

  const updateIndicatorPosition = (mobile: boolean, section: string) => {
    if (mobile || !indicatorRef.current || !tabsRef.current) {
      if (indicatorRef.current) {
        indicatorRef.current.style.width = '0px';
        indicatorRef.current.style.left = '0px';
      }
      return;
    }

    const activeTabIndex = availableTabs.findIndex(
      (tab) => tab.key === section,
    );
    if (activeTabIndex !== -1) {
      const activeTab = tabsRef.current[activeTabIndex];
      if (activeTab && activeTab.parentElement) {
        const indicator = indicatorRef.current;
        indicator.style.width = `${activeTab.offsetWidth}px`;
        indicator.style.left = `${activeTab.offsetLeft}px`;
      }
    }
  };

  const [transactionFilters, setTransactionFilters] =
    useState<TransactionFilters>({
      makerAddress: '',
      minUSD: '',
      maxUSD: '',
    });

  const hasActiveFilters =
    transactionFilters.makerAddress.trim() !== '' ||
    transactionFilters.minUSD.trim() !== '' ||
    transactionFilters.maxUSD.trim() !== '';

  const filteredDisplayTrades = useMemo(() => {
    if (!hasActiveFilters) return displayTrades;
    return displayTrades.filter((trade) => {
      if (transactionFilters.makerAddress.trim() !== '') {
        const filterValues = transactionFilters.makerAddress
          .toLowerCase()
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        if (!filterValues.some((address) => trade.caller.toLowerCase().includes(address))) return false;
      }

      const amountUSD = Math.abs(trade.nativeAmount ?? 0) * monUsdPrice;
      if (transactionFilters.minUSD.trim() !== '') {
        const minUSD = parseFloat(transactionFilters.minUSD);
        if (!isNaN(minUSD) && amountUSD < minUSD) return false;
      }
      if (transactionFilters.maxUSD.trim() !== '') {
        const maxUSD = parseFloat(transactionFilters.maxUSD);
        if (!isNaN(maxUSD) && amountUSD > maxUSD) return false;
      }
      return true;
    });
  }, [displayTrades, transactionFilters, hasActiveFilters, monUsdPrice]);

  useEffect(() => {
    const isMobileView = window.innerWidth <= 1020;
    updateIndicatorPosition(isMobileView, activeSection);

    const handleResize = () => {
      const width = window.innerWidth;
      setWindowWidth(width);
      updateIndicatorPosition(width <= 1020, activeSection);
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    let resizeObserver: any = null;
    if (!isMobileView && indicatorRef.current && tabsRef.current.length > 0) {
      resizeObserver = new ResizeObserver(() => {
        updateIndicatorPosition(isMobileView, activeSection);
      });

      tabsRef.current.forEach((tab) => {
        if (tab) resizeObserver.observe(tab);
      });

      const container = containerRef.current;
      if (container) resizeObserver.observe(container);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [activeSection]);

  const handleSellClick = (position: Position) => {
    setSellToken(position)
    fetchOrderSellMeta(position.tokenId);
    setShowSellPopup(true);
    setSellAmount('');
    setSellSliderPercent(0);
  };

  const handleSellConfirm = async (setIsSigning: React.Dispatch<React.SetStateAction<boolean>>) => {
    if (
      sellToken &&
      sellAmount &&
      parseFloat(sellAmount) > 0 &&
      handleSell
    ) {
      try {
        const id = String(sellToken.tokenId || '').toLowerCase();
        const listed = tokenList.find((item: any) => String(item.id).toLowerCase() === id) || null;
        const meta = orderSellMeta && orderSellMeta.tokenId === id ? orderSellMeta : await fetchOrderSellMeta(id);
        const market = meta?.market || listed?.market || null;
        const migrated = !!meta?.migrated || !!market || !!listed?.migrated;
        await handleSell(
          sellAmount,
          {
            ...(listed || {}),
            ...sellToken,
            id: sellToken.tokenId,
            image: sellToken.imageUrl || sellToken.metadataCID || listed?.image,
            price: sellToken.lastPrice || listed?.price,
            source: listed?.source || (Number(meta?.source) === 1 ? 'nadfun' : 'crystal'),
            nadfunVersion: meta?.nadfunVersion ?? listed?.nadfunVersion,
            market,
            migrated,
            reserveQuote: meta?.reserveQuote != null ? BigInt(String(meta.reserveQuote)) : (listed?.reserveQuote ?? null),
            reserveBase: meta?.reserveBase != null ? BigInt(String(meta.reserveBase)) : (listed?.reserveBase ?? null),
            status: migrated ? 'graduated' : (listed?.status ?? 'new'),
          },
          'token',
          setSellAmount,
          setSellSliderPercent,
          setIsSigning,
          sellSlippageValue,
          sellPriorityFee,
        );
        setShowSellPopup(false);
        setSellToken({})
        setSellAmount('');
        setSellSliderPercent(0);
      } catch (error) {
        console.error('Sell transaction failed:', error);
      }
    }
  };

  const handleSellSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const percent = parseInt(e.target.value);
    setSellSliderPercent(percent);
    if (sellToken) {
      const totalTokenBalance = Number(sellToken.remainingTokens) / 1e18;
      const maxMonAmount =
        totalTokenBalance *
        (sellToken.lastPrice || currentPrice);
      const newAmount = (maxMonAmount * percent) / 100;
      setSellAmount(newAmount.toFixed(2));
    }
  };

  const handleSellAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSellAmount(value);
    if (sellToken) {
      const totalTokenBalance = Number(sellToken.remainingTokens) / 1e18;
      const maxMonAmount =
        totalTokenBalance *
        (sellToken.lastPrice || currentPrice);
      if (maxMonAmount > 0) {
        const percent = (parseFloat(value) / maxMonAmount) * 100;
        setSellSliderPercent(Math.min(100, Math.max(0, percent)));
      }
    }
  };

  const handleSellClose = useCallback(() => {
    setShowSellPopup(false);
    setSellToken({})
    setSellAmount('');
    setSellSliderPercent(0);
  }, []);

  const formatWalletDisplay = (address: string) => {
    const addressLower = address.toLowerCase();

    if (userAddressesSet.has(addressLower)) {
      return { text: 'YOU', emoji: undefined, isUser: true };
    }

    const trackedWallet = trackedWalletsMap.get(addressLower);
    if (trackedWallet) {
      return {
        text: trackedWallet.name,
        emoji: trackedWallet.emoji,
        isUser: false,
        isTracked: true
      };
    }

    return {
      text: `${address.slice(0, 8)}…${address.slice(-4)}`,
      emoji: undefined,
      isUser: false
    };
  };

  const renderContent = () => {

    switch (activeSection) {
      case 'positions':
        return (
          <div className="meme-oc-section-content" data-section="positions">
            <div className="meme-oc-header">
              <div className="meme-oc-header-cell">{t('token')}</div>
              <div
                className="meme-oc-header-cell"
              >
                {t('boardBought')}
              </div>
              <div className="meme-oc-header-cell">{t('boardSold')}</div>
              <div className="meme-oc-header-cell">{t('remaining')}</div>
              <div className="meme-oc-header-cell">{t('pnl')}</div>
              <div className="meme-oc-header-cell">{t('actions')}</div>
            </div>
            <div className="meme-oc-items">
              {sortedPositions
                .map((p: any, _: any) => {

                  const tokenShort =
                    p.symbol ||
                    `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}`;

                  return (
                    <div key={p.tokenId} className="meme-oc-item">
                      <div className="meme-oc-cell">
                        <div className="oc-meme-wallet-info">
                          <div
                            className="meme-token-info"
                            style={{ display: 'flex', alignItems: 'center' }}
                          >
                            {p.imageUrl && !tokenImageErrors[p.tokenId] ? (
                              <img
                                src={tokenImageUrl(p.imageUrl, 100)}
                                alt={p.symbol}
                                className="meme-token-icon"
                                onError={() => {
                                  setTokenImageErrors(prev => ({ ...prev, [p.tokenId]: true }));
                                }}
                              />
                            ) : (
                              <div
                                className="meme-token-icon"
                                style={{
                                  backgroundColor: 'rgba(35, 34, 41, .7)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: (p.symbol || '').length <= 3 ? '14px' : '12px',
                                  fontWeight: '200',
                                  color: '#ffffff',
                                  borderRadius: '3px',
                                  letterSpacing: (p.symbol || '').length > 3 ? '-0.5px' : '0',
                                }}
                              >
                                {(p.symbol || p.name || '?').slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span
                              className="oc-meme-wallet-address meme-clickable-token"
                              onClick={() => {
                                if (p.tokenId != token.id) {
                                  navigate(`/meme/${p.tokenId}`)
                                }
                              }}
                              style={{ cursor: 'pointer' }}
                            >
                              {tokenShort}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-ordercenter-info">
                            {amountMode === 'MON' && (
                              <img
                                className="meme-ordercenter-monad-icon"
                                src={monadicon}
                              />
                            )}
                            <span className="meme-usd-amount buy">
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
                                className="meme-ordercenter-monad-icon"
                                src={monadicon}
                              />
                            )}
                            <span className="meme-usd-amount sell">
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
                            <span className="meme-remaining">
                              {amountMode === 'MON' && (
                                <img src={monadicon} alt="" className="meme-oc-monad-icon" />
                              )}
                              {fmtAmount(
                                (Number(p.remainingTokens) / 1e18) * (p.lastPrice ?? currentPrice),
                                amountMode,
                                monUsdPrice
                              )}
                            </span>
                            <span className="meme-remaining-percentage">
                              {p.remainingPct.toFixed(0)}%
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
                              className="meme-ordercenter-monad-icon"
                              src={monadicon}
                              alt="MONAD"
                            />
                          )}
                          <div className="meme-pnl-info">
                            <span
                              className={`meme-pnl ${p.pnlNative >= 0 ? 'positive' : 'negative'}`}
                            >
                              {p.pnlNative >= 0 ? '+' : '-'}
                              {fmtAmount(
                                Math.abs(p.pnlNative),
                                amountMode,
                                monUsdPrice,
                              )}{' '}
                              (
                              {p.spentNative > 0
                                ? ((p.pnlNative / p.spentNative) * 100).toFixed(
                                  1,
                                )
                                : '0.0'}
                              %)
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <button
                          className="meme-action-btn"
                          onClick={() => handleSellClick(p)}
                        >
                          {t('boardSell')}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );
      case 'orders':
        return (
          <div className="meme-oc-section-content" data-section="orders">
            <div className="meme-oc-header">
              <div className="meme-oc-header-cell">{t('token')}</div>
              <div className="meme-oc-header-cell">{t('boardType')}</div>
              <div className="meme-oc-header-cell">{t('boardAmount')}</div>
              <div className="meme-oc-header-cell">{t('amountFilled')}</div>
              <div className="meme-oc-header-cell">{t('targetMc')}</div>
              <div className="meme-oc-header-cell">{t('actions')}</div>
            </div>
            <div className="meme-oc-items">
              {liveOrders.map((order) => (
                <div key={order.id} className="meme-oc-item">
                  <div className="meme-oc-cell">
                    <div className="oc-meme-wallet-info">
                      <div className="meme-token-info" style={{ display: 'flex', alignItems: 'center' }}>
                        {order.image && !tokenImageErrors[order.tokenId] ? (
                          <img
                            src={tokenImageUrl(order.image, 100)}
                            alt={order.token}
                            className="meme-token-icon"
                            onError={() => setTokenImageErrors((prev) => ({ ...prev, [order.tokenId]: true }))}
                          />
                        ) : (
                          <div
                            className="meme-token-icon"
                            style={{
                              backgroundColor: 'rgba(35, 34, 41, .7)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: order.token.length <= 3 ? '14px' : '12px',
                              fontWeight: '200',
                              color: '#ffffff',
                              borderRadius: '3px',
                              letterSpacing: order.token.length > 3 ? '-0.5px' : '0',
                            }}
                          >
                            {order.token.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="oc-meme-wallet-address">{order.token}</span>
                      </div>
                    </div>
                  </div>
                  <div className="meme-oc-cell">
                    <span
                      className={`meme-order-type ${order.type.toLowerCase()}`}
                    >
                      {order.type}
                    </span>
                  </div>
                  <div className="meme-oc-cell">
                    <div className="meme-trade-info">
                      <div className="meme-ordercenter-info">
                        {amountMode === 'MON' && <img className="meme-ordercenter-monad-icon" src={monadicon} />}
                        <span className={`meme-usd-amount ${order.type.toLowerCase()}`}>
                          {fmtAmount(order.value, amountMode, monUsdPrice)}
                        </span>
                      </div>
                      <span className="meme-token-amount">{fmt(order.amount)} {order.token}</span>
                    </div>
                  </div>
                  <div className="meme-oc-cell">
                    <div className="meme-remaining-info">
                      <div className="meme-remaining-container">
                        <span className="meme-remaining meme-ordercenter-info">
                          {amountMode === 'MON' && <img src={monadicon} alt="" className="meme-oc-monad-icon" />}
                          {fmtAmount(order.filledValue, amountMode, monUsdPrice)}
                        </span>
                        <span className="meme-remaining-percentage">{order.filledPercent.toFixed(0)}%</span>
                      </div>
                      <div className="meme-remaining-bar">
                        <div
                          className="meme-remaining-bar-fill"
                          style={{ width: `${Math.max(0, Math.min(100, order.filledPercent))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="meme-oc-cell">
                    <div className="meme-trade-info">
                      <div className="meme-ordercenter-info">
                        {amountMode === 'MON' && <img className="meme-ordercenter-monad-icon" src={monadicon} />}
                        <span className="meme-usd-amount">{fmtAmount(order.targetMC, amountMode, monUsdPrice)}</span>
                      </div>
                      <span className={`meme-pnl ${order.distance >= 0 ? 'positive' : 'negative'}`}>
                        {order.distance >= 0 ? '+' : ''}{order.distance.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="meme-oc-cell">
                    <CancelButton
                      order={order.source}
                      router={router}
                      refetch={() => refetch?.()}
                      sendUserOperationAsync={sendUserOperationAsync}
                      setChain={setChain}
                      market={order.market}
                      className="meme-action-btn"
                      onCancelFailed={onCancelFailed}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      case 'holders':
        return (
          <div className="meme-oc-section-content" data-section="holders">
            <div className="meme-oc-header">
              <div className="meme-oc-header-cell">{t('wallet')}</div>
              <div
                className="meme-oc-header-cell clickable"
                onClick={() => setShowTokenBalance((v) => !v)}
                style={{ cursor: 'pointer' }}
              >
                {showTokenBalance
                  ? `Balance (${token.symbol})`
                  : 'Balance (MON)'}
              </div>
              <div
                className="meme-oc-header-cell"
              >
                {t('boughtAvgBuy')}
              </div>
              <div className="meme-oc-header-cell">{t('soldAvgSell')}</div>
              <div className="meme-oc-header-cell">{t('pnl')}</div>
              <div className="meme-oc-header-cell">{t('remaining')}</div>
              <div className="meme-oc-header-cell">{t('filter')}</div>
            </div>
            <div className="meme-oc-items">
              {sortedHolderRows
                .map((row: any) => {

                  const walletDisplay = formatWalletDisplay(row.wallet);

                  return (
                    <div
                      key={`${row.wallet}-${token.id}`}
                      className="meme-oc-item"
                    >
                      <div className="meme-oc-cell">
                        <div className="oc-meme-wallet-info">
                          <span className="meme-wallet-index">{row.rank}</span>
                          {walletDisplay.emoji && (
                            <span style={{ marginRight: '-4px', fontSize: '14px' }}>
                              {walletDisplay.emoji}
                            </span>
                          )}
                          <span
                            className={`oc-meme-wallet-address ${walletDisplay.isUser ? 'current-user' : walletDisplay.isTracked ? 'tracked-wallet clickable' : 'clickable'}`}
                            onClick={() => !walletDisplay.isUser && setPopupAddr(row.wallet)}
                            style={{ cursor: walletDisplay.isUser ? 'default' : 'pointer' }}
                          >
                            {walletDisplay.text}
                          </span>
                          <div className="meme-wallet-tags">
                            {row.rank <= 10 && (
                              <Tooltip content="Top Holder">
                                <svg
                                  className="meme-top-holder-icon"
                                  width="14"
                                  height="14"
                                  viewBox="0 0 32 32"
                                  fill="#fff27a"
                                  xmlns="http://www.w3.org/2000/svg"
                                >
                                  <path d="M 15 4 L 15 6 L 13 6 L 13 8 L 15 8 L 15 9.1875 C 14.011719 9.554688 13.25 10.433594 13.0625 11.5 C 12.277344 11.164063 11.40625 11 10.5 11 C 6.921875 11 4 13.921875 4 17.5 C 4 19.792969 5.199219 21.8125 7 22.96875 L 7 27 L 25 27 L 25 22.96875 C 26.800781 21.8125 28 19.792969 28 17.5 C 28 13.921875 25.078125 11 21.5 11 C 20.59375 11 19.722656 11.164063 18.9375 11.5 C 18.75 10.433594 17.988281 9.554688 17 9.1875 L 17 8 L 19 8 L 19 6 L 17 6 L 17 4 Z M 16 11 C 16.5625 11 17 11.4375 17 12 C 17 12.5625 16.5625 13 16 13 C 15.4375 13 15 12.5625 15 12 C 15 11.4375 15.4375 11 16 11 Z M 10.5 13 C 12.996094 13 15 15.003906 15 17.5 L 15 22 L 10.5 22 C 8.003906 22 6 19.996094 6 17.5 C 6 15.003906 8.003906 13 10.5 13 Z M 21.5 13 C 23.996094 13 26 15.003906 26 17.5 C 26 19.996094 23.996094 22 21.5 22 L 17 22 L 17 17.5 C 17 15.003906 19.003906 13 21.5 13 Z M 9 24 L 23 24 L 23 25 L 9 25 Z" />
                                </svg>
                              </Tooltip>
                            )}
                            {row.wallet.toLowerCase() ===
                              (token.dev || '').toLowerCase() && (
                                <Tooltip content="Developer">
                                  <svg
                                    className="meme-dev-icon"
                                    width="14"
                                    height="14"
                                    viewBox="0 0 30 30"
                                    fill="#fff27a"
                                    xmlns="http://www.w3.org/2000/svg"
                                  >
                                    <path d="M 15 3 C 12.922572 3 11.153936 4.1031436 10.091797 5.7207031 A 1.0001 1.0001 0 0 0 9.7578125 6.0820312 C 9.7292571 6.1334113 9.7125605 6.1900515 9.6855469 6.2421875 C 9.296344 6.1397798 8.9219965 6 8.5 6 C 5.4744232 6 3 8.4744232 3 11.5 C 3 13.614307 4.2415721 15.393735 6 16.308594 L 6 21.832031 A 1.0001 1.0001 0 0 0 6 22.158203 L 6 26 A 1.0001 1.0001 0 0 0 7 27 L 23 27 A 1.0001 1.0001 0 0 0 24 26 L 24 22.167969 A 1.0001 1.0001 0 0 0 24 21.841797 L 24 16.396484 A 1.0001 1.0001 0 0 0 24.314453 16.119141 C 25.901001 15.162328 27 13.483121 27 11.5 C 27 8.4744232 24.525577 6 21.5 6 C 21.050286 6 20.655525 6.1608623 20.238281 6.2636719 C 19.238779 4.3510258 17.304452 3 15 3 z M 15 5 C 16.758645 5 18.218799 6.1321075 18.761719 7.703125 A 1.0001 1.0001 0 0 0 20.105469 8.2929688 C 20.537737 8.1051283 21.005156 8 21.5 8 C 23.444423 8 25 9.5555768 25 11.5 C 25 13.027915 24.025062 14.298882 22.666016 14.78125 A 1.0001 1.0001 0 0 0 22.537109 14.839844 C 22.083853 14.980889 21.600755 15.0333 21.113281 14.978516 A 1.0004637 1.0004637 0 0 0 20.888672 16.966797 C 21.262583 17.008819 21.633549 16.998485 22 16.964844 L 22 21 L 19 21 L 19 20 A 1.0001 1.0001 0 0 0 17.984375 18.986328 A 1.0001 1.0001 0 0 0 17 20 L 17 21 L 13 21 L 13 18 A 1.0001 1.0001 0 0 0 11.984375 16.986328 A 1.0001 1.0001 0 0 0 11 18 L 11 21 L 8 21 L 8 15.724609 A 1.0001 1.0001 0 0 0 7.3339844 14.78125 C 5.9749382 14.298882 5 13.027915 5 11.5 C 5 9.5555768 6.5555768 8 8.5 8 C 8.6977911 8 8.8876373 8.0283871 9.0761719 8.0605469 C 8.9619994 8.7749993 8.9739615 9.5132149 9.1289062 10.242188 A 1.0003803 1.0003803 0 1 0 11.085938 9.8261719 C 10.942494 9.151313 10.98902 8.4619936 11.1875 7.8203125 A 1.0001 1.0001 0 0 0 11.238281 7.703125 C 11.781201 6.1321075 13.241355 5 15 5 z M 8 23 L 11.832031 23 A 1.0001 1.0001 0 0 0 12.158203 23 L 17.832031 23 A 1.0001 1.0001 0 0 0 18.158203 23 L 22 23 L 22 25 L 8 25 L 8 23 z" />
                                  </svg>
                                </Tooltip>
                              )}
                            <Tooltip content="View address on explorer">
                              <svg
                                className="wallet-address-link"
                                xmlns="http://www.w3.org/2000/svg"
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="rgb(206, 208, 223)"
                                onClick={() =>
                                  window.open(
                                    `${settings.chainConfig[activechain].explorer}/address/${row.wallet}`,
                                    '_blank',
                                    'noopener noreferrer',
                                  )
                                }
                              >
                                <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                              </svg>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-ordercenter-info">
                            {showTokenBalance ? (
                              <>
                                <span className="meme-mon-balance">
                                  {fmt(row.balance, 3)}
                                </span>
                              </>
                            ) : (
                              <>
                                {amountMode === 'MON' && (
                                  <img
                                    src={monadicon}
                                    className="meme-oc-monad-icon"
                                  />
                                )}
                                <span className="meme-mon-balance">
                                  {fmtAmount(row.balance * currentPrice, amountMode, monUsdPrice)}
                                </span>
                              </>
                            )}
                          </div>
                          <span className="meme-token-amount">
                            {(row.balance / 1e9 * 100).toFixed(2) + '%'}
                          </span>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-avg-buy-info">
                            {amountMode === 'MON' && (
                              <img
                                src={monadicon}
                                className="meme-oc-monad-icon"
                                alt="MONAD"
                              />
                            )}
                            <span className="meme-usd-amount buy">
                              {fmtAmount(
                                row.valueBought,
                                amountMode,
                                monUsdPrice,
                              )}
                            </span>
                          </div>
                          <span className="meme-token-amount">
                            {fmt(row.bought)}
                          </span>
                        </div>
                        <span className="meme-avg-price buy">
                          ($
                          {formatNumber(
                            (row.valueBought * monUsdPrice * 1e9) /
                            (row.bought || 1),
                          )}
                          )
                        </span>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-avg-sell-info">
                            {amountMode === 'MON' && (
                              <img
                                src={monadicon}
                                className="meme-oc-monad-icon"
                                alt="MONAD"
                              />
                            )}
                            <span className="meme-usd-amount sell">
                              {fmtAmount(row.valueSold, amountMode, monUsdPrice)}
                            </span>
                          </div>
                          <span className="meme-token-amount">
                            {fmt(row.sold)}
                          </span>
                        </div>
                        <span className="meme-avg-price sell">
                          ($
                          {formatNumber(
                            (row.valueSold * monUsdPrice * 1e9) / (row.sold || 1),
                          )}
                          )
                        </span>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-ordercenter-info">
                          {amountMode === 'MON' && (
                            <img
                              src={monadicon}
                              className="meme-ordercenter-monad-icon"
                              alt="MONAD"
                            />
                          )}
                          <span
                            className={`meme-pnl ${row.pnl >= 0 ? 'positive' : 'negative'}`}
                          >
                            {row.pnl >= 0 ? '+' : '-'}
                            {fmtAmount(
                              Math.abs(row.pnl),
                              amountMode,
                              monUsdPrice,
                            )}
                          </span>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-remaining-info">
                          <div>
                            <span className="meme-remaining">
                              {row.remainingPct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="meme-remaining-bar">
                            <div
                              className="meme-remaining-bar-fill"
                              style={{ width: `${row.remainingPct.toFixed(0)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <button
                          className={`meme-filter-action-btn ${trackedAddresses.includes(row.wallet.toLowerCase()) ? 'active' : ''}`}
                          onClick={() => onToggleTrackedAddress?.(row.wallet)}
                        >
                          <img
                            src={
                              trackedAddresses.includes(row.wallet.toLowerCase())
                                ? filledcup
                                : filtercup
                            }
                            alt={t('filter')}
                            className="oc-filter-cup"
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );

      case 'topTraders':
        return (
          <div className="meme-oc-section-content" data-section="topTraders">
            <div className="meme-oc-header">
              <div className="meme-oc-header-cell">{t('wallet')}</div>
              <div
                className="meme-oc-header-cell clickable"
                onClick={() => setShowTokenBalance((v) => !v)}
                style={{ cursor: 'pointer' }}
              >
                {showTokenBalance
                  ? `Balance (${token.symbol})`
                  : 'Balance (MON)'}
              </div>
              <div className="meme-oc-header-cell">{t('boughtAvgBuy')}</div>
              <div className="meme-oc-header-cell">{t('soldAvgSell')}</div>
              <div className="meme-oc-header-cell">{t('pnl')}</div>
              <div className="meme-oc-header-cell">{t('remaining')}</div>
              <div className="meme-oc-header-cell">{t('filter')}</div>
            </div>

            <div className="meme-oc-items">
              {sortedTopTraderRows
                .map((row: any, index: number) => {

                  const remainingPct =
                    row.amountBought === 0
                      ? 100
                      : Math.min((row.balance / Math.max(row.amountBought, 1e-9)) * 100, 100);
                  const pnl = row.valueNet;
                  const avgBuyUSD =
                    (row.valueBought * monUsdPrice) / (row.amountBought || 1);
                  const avgSellUSD =
                    (row.valueSold * monUsdPrice) / (row.amountSold || 1);

                  const walletDisplay = formatWalletDisplay(row.address);

                  return (
                    <div key={row.address} className="meme-oc-item">
                      <div className="meme-oc-cell">
                        <div className="oc-meme-wallet-info">
                          <span className="meme-wallet-index">{index + 1}</span>
                          {walletDisplay.emoji && (
                            <span style={{ marginRight: '4px', fontSize: '14px' }}>
                              {walletDisplay.emoji}
                            </span>
                          )}
                          <span
                            className={`oc-meme-wallet-address ${walletDisplay.isUser ? 'current-user' : walletDisplay.isTracked ? 'tracked-wallet clickable' : 'clickable'}`}
                            onClick={() => !walletDisplay.isUser && setPopupAddr(row.address)}
                            style={{ cursor: walletDisplay.isUser ? 'default' : 'pointer' }}
                          >
                            {walletDisplay.text}
                          </span>
                          <div className="meme-wallet-tags">
                            {index < 10 && (
                              <Tooltip content="Top Holder">
                                <svg
                                  className="meme-top-holder-icon"
                                  width="14"
                                  height="14"
                                  viewBox="0 0 32 32"
                                  fill="#fff27a"
                                  xmlns="http://www.w3.org/2000/svg"
                                >
                                  <path d="M 15 4 L 15 6 L 13 6 L 13 8 L 15 8 L 15 9.1875 C 14.011719 9.554688 13.25 10.433594 13.0625 11.5 C 12.277344 11.164063 11.40625 11 10.5 11 C 6.921875 11 4 13.921875 4 17.5 C 4 19.792969 5.199219 21.8125 7 22.96875 L 7 27 L 25 27 L 25 22.96875 C 26.800781 21.8125 28 19.792969 28 17.5 C 28 13.921875 25.078125 11 21.5 11 C 20.59375 11 19.722656 11.164063 18.9375 11.5 C 18.75 10.433594 17.988281 9.554688 17 9.1875 L 17 8 L 19 8 L 19 6 L 17 6 L 17 4 Z M 16 11 C 16.5625 11 17 11.4375 17 12 C 17 12.5625 16.5625 13 16 13 C 15.4375 13 15 12.5625 15 12 C 15 11.4375 15.4375 11 16 11 Z M 10.5 13 C 12.996094 13 15 15.003906 15 17.5 L 15 22 L 10.5 22 C 8.003906 22 6 19.996094 6 17.5 C 6 15.003906 8.003906 13 10.5 13 Z M 21.5 13 C 23.996094 13 26 15.003906 26 17.5 C 26 19.996094 23.996094 22 21.5 22 L 17 22 L 17 17.5 C 17 15.003906 19.003906 13 21.5 13 Z M 9 24 L 23 24 L 23 25 L 9 25 Z" />
                                </svg>
                              </Tooltip>
                            )}
                            {row.address.toLowerCase() ===
                              (token.dev || '').toLowerCase() && (
                                <Tooltip content="Developer">
                                  <svg
                                    className="meme-dev-icon"
                                    width="14"
                                    height="14"
                                    viewBox="0 0 30 30"
                                    fill="#fff27a"
                                    xmlns="http://www.w3.org/2000/svg"
                                  >
                                    <path d="M 15 3 C 12.922572 3 11.153936 4.1031436 10.091797 5.7207031 A 1.0001 1.0001 0 0 0 9.7578125 6.0820312 C 9.7292571 6.1334113 9.7125605 6.1900515 9.6855469 6.2421875 C 9.296344 6.1397798 8.9219965 6 8.5 6 C 5.4744232 6 3 8.4744232 3 11.5 C 3 13.614307 4.2415721 15.393735 6 16.308594 L 6 21.832031 A 1.0001 1.0001 0 0 0 6 22.158203 L 6 26 A 1.0001 1.0001 0 0 0 7 27 L 23 27 A 1.0001 1.0001 0 0 0 24 26 L 24 22.167969 A 1.0001 1.0001 0 0 0 24 21.841797 L 24 16.396484 A 1.0001 1.0001 0 0 0 24.314453 16.119141 C 25.901001 15.162328 27 13.483121 27 11.5 C 27 8.4744232 24.525577 6 21.5 6 C 21.050286 6 20.655525 6.1608623 20.238281 6.2636719 C 19.238779 4.3510258 17.304452 3 15 3 z M 15 5 C 16.758645 5 18.218799 6.1321075 18.761719 7.703125 A 1.0001 1.0001 0 0 0 20.105469 8.2929688 C 20.537737 8.1051283 21.005156 8 21.5 8 C 23.444423 8 25 9.5555768 25 11.5 C 25 13.027915 24.025062 14.298882 22.666016 14.78125 A 1.0001 1.0001 0 0 0 22.537109 14.839844 C 22.083853 14.980889 21.600755 15.0333 21.113281 14.978516 A 1.0004637 1.0004637 0 0 0 20.888672 16.966797 C 21.262583 17.008819 21.633549 16.998485 22 16.964844 L 22 21 L 19 21 L 19 20 A 1.0001 1.0001 0 0 0 17.984375 18.986328 A 1.0001 1.0001 0 0 0 17 20 L 17 21 L 13 21 L 13 18 A 1.0001 1.0001 0 0 0 11.984375 16.986328 A 1.0001 1.0001 0 0 0 11 18 L 11 21 L 8 21 L 8 15.724609 A 1.0001 1.0001 0 0 0 7.3339844 14.78125 C 5.9749382 14.298882 5 13.027915 5 11.5 C 5 9.5555768 6.5555768 8 8.5 8 C 8.6977911 8 8.8876373 8.0283871 9.0761719 8.0605469 C 8.9619994 8.7749993 8.9739615 9.5132149 9.1289062 10.242188 A 1.0003803 1.0003803 0 1 0 11.085938 9.8261719 C 10.942494 9.151313 10.98902 8.4619936 11.1875 7.8203125 A 1.0001 1.0001 0 0 0 11.238281 7.703125 C 11.781201 6.1321075 13.241355 5 15 5 z M 8 23 L 11.832031 23 A 1.0001 1.0001 0 0 0 12.158203 23 L 17.832031 23 A 1.0001 1.0001 0 0 0 18.158203 23 L 22 23 L 22 25 L 8 25 L 8 23 z" />
                                  </svg>
                                </Tooltip>
                              )}
                            <Tooltip content="View address on explorer">

                              <svg
                                className="wallet-address-link"
                                xmlns="http://www.w3.org/2000/svg"
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="rgb(206, 208, 223)"
                                onClick={() =>
                                  window.open(
                                    `${settings.chainConfig[activechain].explorer}/address/${row.address}`,
                                    '_blank',
                                    'noopener noreferrer',
                                  )
                                }
                              >
                                <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                              </svg>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-ordercenter-info">
                            {showTokenBalance ? (
                              <>
                                <span className="meme-mon-balance">
                                  {fmt(row.balance, 3)}
                                </span>
                              </>
                            ) : (
                              <>
                                {amountMode === 'MON' && (
                                  <img
                                    src={monadicon}
                                    className="meme-oc-monad-icon"
                                  />
                                )}
                                <span className="meme-mon-balance">
                                  {fmtAmount(row.balance * currentPrice, amountMode, monUsdPrice)}
                                </span>
                              </>
                            )}
                          </div>
                          <span className="meme-token-amount">
                            {(row.balance / 1e9 * 100).toFixed(2) + '%'}
                          </span>
                        </div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-avg-buy-info">
                            {amountMode === 'MON' && (
                              <img
                                src={monadicon}
                                className="meme-oc-monad-icon"
                                alt="MONAD"
                              />
                            )}
                            <span className="meme-usd-amount buy">
                              {fmtAmount(
                                row.valueBought,
                                amountMode,
                                monUsdPrice,
                              )}
                            </span>
                          </div>
                          <span className="meme-token-amount">
                            {fmt(row.amountBought)}
                          </span>
                        </div>
                        <span className="meme-avg-price buy">
                          (${formatNumber(avgBuyUSD * 1e9)})
                        </span>
                      </div>

                      <div className="meme-oc-cell">
                        <div className="meme-trade-info">
                          <div className="meme-avg-sell-info">
                            {amountMode === 'MON' && (
                              <img
                                src={monadicon}
                                className="meme-oc-monad-icon"
                                alt="MONAD"
                              />
                            )}
                            <span className="meme-usd-amount sell">
                              {fmtAmount(
                                row.valueSold,
                                amountMode,
                                monUsdPrice,
                              )}
                            </span>
                          </div>
                          <span className="meme-token-amount">
                            {fmt(row.amountSold)}
                          </span>
                        </div>
                        <span className="meme-avg-price sell">
                          (${formatNumber(avgSellUSD * 1e9)})
                        </span>
                      </div>

                      <div className="meme-oc-cell">
                        <div className="meme-ordercenter-info">
                          {amountMode === 'MON' && (
                            <img
                              className="meme-ordercenter-monad-icon"
                              src={monadicon}
                              alt="MONAD"
                            />
                          )}
                          <span
                            className={`meme-pnl ${pnl >= 0 ? 'positive' : 'negative'}`}
                          >
                            {pnl >= 0 ? '+' : '-'}
                            {fmtAmount(Math.abs(pnl), amountMode, monUsdPrice)}
                          </span>
                        </div>
                      </div>

                      <div className="meme-oc-cell">
                        <div className="meme-remaining-info">
                          <div>
                            <span className="meme-remaining">
                              {remainingPct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="meme-remaining-bar">
                            <div
                              className="meme-remaining-bar-fill"
                              style={{
                                width: `${Math.max(0, Math.min(100, remainingPct)).toFixed(0)}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="meme-oc-cell">
                        <button
                          className={`meme-filter-action-btn ${trackedAddresses.includes(row.address.toLowerCase()) ? 'active' : ''}`}
                          onClick={() => onToggleTrackedAddress?.(row.address)}
                        >
                          <img
                            src={
                              trackedAddresses.includes(
                                row.address.toLowerCase(),
                              )
                                ? filledcup
                                : filtercup
                            }
                            alt={t('filter')}
                            className="oc-filter-cup"
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );
      case 'devTokens':
        return (
          <div className="meme-oc-section-content meme-oc-dev-tokens-layout" data-section="devTokens">
            <div className="meme-oc-dev-tokens-table">
              <div className="meme-oc-header">
                <div className="meme-oc-header-cell">{t('token')}</div>
                <div className="meme-oc-header-cell">{t('boardMarketCap')} {amountMode === 'MON' ? '(MON)' : ''}</div>
                <div className="meme-oc-header-cell">{t('migrated')}</div>
                <div className="meme-oc-header-cell">{t('n1hVolume')}</div>
                <div className="meme-oc-header-cell">{t('boardHolders')}</div>
              </div>

              <div className="meme-oc-items">
                {devTokensToShow.length === 0 ? (
                  <div className="meme-oc-empty">{t('noTokens2')}</div>
                ) : (
                  devTokensToShow.map((t) => {
                    const mc = Number(t.marketCap || 0);
                    return (
                      <div key={t.id} className="meme-oc-item">
                        <div className="meme-oc-cell">
                          <div className="oc-meme-wallet-info">
                            <div
                              className="meme-token-info"
                              style={{ display: 'flex', alignItems: 'center' }}
                            >
                              {t.imageUrl && !tokenImageErrors[t.id] ? (
                                <img
                                  src={tokenImageUrl(t.imageUrl, 100)}
                                  alt={t.symbol || t.name || t.id}
                                  className="meme-token-icon"
                                  onError={() => {
                                    setTokenImageErrors(prev => ({ ...prev, [t.id]: true }));
                                  }}
                                />
                              ) : (
                                <div
                                  className="meme-token-icon"
                                  style={{
                                    backgroundColor: 'rgba(35, 34, 41, .7)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: (t.symbol || '').length <= 3 ? '14px' : '12px',
                                    fontWeight: '200',
                                    color: '#ffffff',
                                    borderRadius: '3px',
                                    letterSpacing: (t.symbol || '').length > 3 ? '-0.5px' : '0',
                                  }}
                                >
                                  {(t.symbol || t.name || '?').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <span
                                className="oc-meme-wallet-address meme-clickable-token"
                                onClick={() => {
                                  if (t.id != token.id) {
                                    navigate(`/meme/${t.id}`)
                                  }
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                {(t.symbol || '').toUpperCase()}
                              </span>
                              <span className="oc-meme-wallet-address-span">
                                {timeAgo(t.timestamp)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="meme-oc-cell">
                          <div className="meme-ordercenter-info">
                            {amountMode === 'MON' ? <>
                              <img
                                className="meme-ordercenter-monad-icon"
                                src={monadicon}
                                alt="MONAD"
                              />
                              <span className="meme-usd-amount">
                                {mc > 0 ? fmt(mc, 2) : '—'}
                              </span>
                            </> : <>
                              <span className="meme-usd-amount">
                                {fmtAmount(
                                  mc,
                                  amountMode,
                                  monUsdPrice,
                                )}
                              </span>
                            </>}

                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          {t.status == true ? (
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="rgb(67, 254, 154)"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <path d="m9 12 2 2 4-4" />
                            </svg>
                          ) : (
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="rgb(240, 103, 103)"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <path d="m15 9-6 6" />
                              <path d="m9 9 6 6" />
                            </svg>
                          )}
                        </div>
                        <div className="meme-oc-cell">
                          <div className="meme-ordercenter-info">
                            {amountMode === 'MON' ? <>
                              <img
                                className="meme-ordercenter-monad-icon"
                                src={monadicon}
                                alt="MONAD"
                              />
                              <span className="meme-usd-amount">
                                {(Number(t.volumeNative1h ?? 0) / 1e18) > 0 ? fmt((Number(t.volumeNative1h ?? 0) / 1e18), 2) : '—'}
                              </span>
                            </> : <>
                              <span className="meme-usd-amount">
                                {fmtAmount(
                                  (Number(t.volumeNative1h ?? 0) / 1e18),
                                  amountMode,
                                  monUsdPrice,
                                )}
                              </span>
                            </>}
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <span>{t.holders}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <div className="meme-oc-dev-stats-panel">
              <div className="meme-oc-dev-stats-content">
                <div className="meme-oc-dev-stats-row">
                  <span className="meme-oc-dev-stats-label">DEV</span>
                  <span
                    className="meme-oc-dev-stats-value clickable"
                    onClick={() => token.dev && setPopupAddr(token.dev)}
                    style={{ cursor: token.dev ? 'pointer' : 'default' }}
                  >
                    {token.dev ? `${token.dev.slice(0, 6)}...${token.dev.slice(-4)}` : '—'}
                  </span>
                </div>

                <div className="meme-oc-dev-stats-row">
                  <span className="meme-oc-dev-stats-label">{t('totalPairs')}</span>
                  <span className="meme-oc-dev-stats-value">{devTokensToShow.length}</span>
                </div>

                <div className="meme-oc-dev-stats-migration">
                  <div className="meme-oc-migration-item migrated">
                    <span className="meme-oc-migration-indicator"></span>
                    <span>{t('migrated2')} {token.graduatedTokens || devTokensToShow.filter(t => t.status).length}</span>
                  </div>
                  <div className="meme-oc-migration-item non-migrated">
                    <span className="meme-oc-migration-indicator"></span>
                    <span>{t('notMigrated')} {devTokensToShow.length - (token.graduatedTokens || 0)}</span>
                  </div>
                </div>
                <div className="meme-oc-dev-stats-highlights">
                  <h4>{t('highlights')}</h4>
                  <div className="meme-oc-highlight-item">
                    <span>{t('topMcap')}</span>
                    <div className="meme-ordercenter-info">
                      {amountMode === 'MON' ? <>
                        <img
                          className="meme-ordercenter-monad-icon"
                          src={monadicon}
                          alt="MONAD"
                        />
                        <span className="meme-usd-amount">
                          {Math.max(...devTokensToShow.map(t => Number(t.marketCap || 0))) > 0 ? fmt(Math.max(...devTokensToShow.map(t => Number(t.marketCap || 0))), 2) : '—'}
                        </span>
                      </> : <>
                        <span className="meme-usd-amount">
                          {Math.max(...devTokensToShow.map(t => Number(t.marketCap || 0))) > 0 ? fmtAmount(
                            Math.max(...devTokensToShow.map(t => Number(t.marketCap || 0))),
                            amountMode,
                            monUsdPrice,
                          ) : '—'}
                        </span>
                      </>}
                    </div>
                  </div>
                  <div className="meme-oc-highlight-item">
                    <span>{t('lastTokenLaunched')}</span>
                    <span>
                      {devTokensToShow.length > 0
                        ? timeAgo(devTokensToShow[devTokensToShow.length - 1].timestamp)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="meme-oc-dev-stats-chart">
                <div className="meme-oc-chart-circle">
                  <svg viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="rgb(240, 103, 103)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="rgb(67, 254, 154)"
                      strokeWidth="8"
                      strokeDasharray={`${devTokensToShow.length > 0 ? ((token.graduatedTokens || 0) / devTokensToShow.length) * 251 : 0} 251`}
                      strokeLinecap="butt"
                      transform="rotate(-90 50 50)"
                    />
                  </svg>
                  <div className="meme-oc-chart-label">
                    <div className="meme-oc-chart-percentage">
                      {devTokensToShow.length > 0
                        ? Math.round(((token.graduatedTokens || 0) / devTokensToShow.length) * 100)
                        : 0}%
                    </div>
                    <div className="meme-oc-chart-sublabel">{t('migrated')}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      case 'trades':
        return (
          <div className="meme-oc-section-content" data-section="trades">
            <div
              className="meme-oc-header"
              onMouseEnter={(e) => {
                e.stopPropagation();
                setIsTradesHovered(false);
                onTradesHoverChange?.(false);
              }}
            >
              <div className="meme-oc-header-cell">{t('age')}</div>
              <div className="meme-oc-header-cell">{t('boardType')}</div>
              <div className="meme-oc-header-cell">MC</div>
              <div className="meme-oc-header-cell">{t('boardAmount')}</div>
              <div className="meme-oc-header-cell">{t('total')} {amountMode}</div>
              <div className="meme-oc-header-cell">
              {isTradesTabVisible && (
                <div className="meme-oc-header-controls">
                  <div className="meme-trades-filters">
                    <button
                      className={`meme-trade-filter-btn ${devActive ? 'active' : ''}`}
                      onClick={() => handleFilterClick('dev')}
                    >
                      <img
                        src={devActive ? filledcup : filtercup}
                        alt={t('filter')}
                        className="filter-cup"
                      />
                      DEV
                    </button>
                    <button
                      className={`meme-trade-filter-btn ${trackedActive ? 'active' : ''}`}
                      onClick={() => handleFilterClick('tracked')}
                    >
                      <img
                        src={trackedActive ? filledcup : filtercup}
                        alt={t('filter')}
                        className="filter-cup"
                      />
                      {t('tracked')}
                    </button>
                    <button
                      className={`meme-trade-filter-btn ${youActive ? 'active' : ''}`}
                      onClick={() => handleFilterClick('you')}
                    >
                      <img
                        src={youActive ? filledcup : filtercup}
                        alt={t('filter')}
                        className="filter-cup"
                      />
                      YOU
                    </button>
                  </div>
                  <button
                    className={`filter-icon-button ${hasActiveFilters ? 'active' : ''}`}
                    onClick={() => setShowFiltersPopup(true)}
                  >
                    <img
                      className="meme-trades-filter-icon"
                      src={filter}
                      alt={t('advancedFilters')}
                      style={{
                        filter: hasActiveFilters
                          ? 'brightness(0) saturate(100%) invert(83%) sepia(11%) saturate(527%) hue-rotate(194deg) brightness(95%) contrast(92%)'
                          : undefined,
                      }}
                    />
                    {hasActiveFilters && <span className="trades-filter-active-dot" />}
                  </button>
                </div>
              )}
                </div>
            </div>
            <div
              className="meme-oc-items"
              onMouseEnter={() => {
                setIsTradesHovered(true);
                onTradesHoverChange?.(true);
              }}
              onMouseLeave={() => {
                setIsTradesHovered(false);
                onTradesHoverChange?.(false);
              }}
            >
              {displayLoading ? (
                <>
                  {Array.from({ length: 100 }, (_, i) => (
                    <div key={i} className="meme-oc-item meme-oc-trade-item">
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                      <div className="meme-oc-cell">
                        <div className="skeleton-amount"></div>
                      </div>
                    </div>
                  ))}
                </>
              ) : filteredDisplayTrades.map((trade: any) => {
                const callerLower = trade.caller?.toLowerCase() || '';
                const isCurrentUser = userAddressesSet.has(callerLower);
                const trackedWallet = trackedWalletsMap.get(callerLower);
                const isTracked = !!trackedWallet;
                const isDev = callerLower === devAddress?.toLowerCase();
                const isTopHolder = holderRows.findIndex(h => h.wallet.toLowerCase() === callerLower) >= 0 && holderRows.findIndex(h => h.wallet.toLowerCase() === callerLower) < 10;

                const walletDisplay = isCurrentUser
                  ? 'YOU'
                  : trackedWallet
                    ? trackedWallet.name
                    : `${trade.caller?.slice(0, 8) || ''}...${trade.caller?.slice(-4) || ''}`;

                const tradeUSD = trade.nativeAmount * monUsdPrice;
                const mcUSD = trade.price * monUsdPrice * 1_000_000_000;
                const positive = trade.isBuy;

                const maxAmount = Math.max(...filteredDisplayTrades.map((t: any) => Math.abs(t.nativeAmount * monUsdPrice)));
                const barWidth = maxAmount > 0 ? (Math.abs(tradeUSD) / maxAmount) * 100 : 0;

                const timeAgoStr = (ts: number) => {
                  const now = Date.now() / 1000;
                  const diff = Math.max(0, Math.floor(now - ts));
                  if (diff < 60) return `${diff}s`;
                  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
                  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
                  return `${Math.floor(diff / 86400)}d`;
                };

                return (
                  <div key={trade.id} className="meme-oc-item meme-oc-trade-item">
                    <div className="meme-oc-cell">
                      <span className="meme-trade-time">{timeAgoStr(trade.timestamp)}</span>
                    </div>
                    <div className="meme-oc-cell">
                      <span className={`meme-order-type ${positive ? 'buy' : 'sell'}`}>
                        {positive ? 'Buy' : 'Sell'}
                      </span>
                    </div>
                    <div className="meme-oc-cell">
                      <span className="oc-meme-trade-mc">${fmt(mcUSD, 2)}</span>
                    </div>
                    <div className="meme-oc-cell">
                      <span className="oc-meme-trade-mc">{fmt(trade.tokenAmount, 2)}</span>
                    </div>
                    <div className="meme-oc-cell">
                      <div
                        className={`meme-oc-trade-volume-bar ${positive ? 'positive' : 'negative'}`}
                        style={{ width: `${barWidth}%` }}
                      />
                      <div className={`meme-trade-amount-info ${positive ? 'positive' : 'negative'}`}>
                        {amountMode === 'MON' && (
                          <img src={monadicon} className="meme-ordercenter-monad-icon" alt="MON" />
                        )}
                        <span>
                          {amountMode === 'USD'
                            ? `$${fmt(Math.abs(tradeUSD), 2)}`
                            : fmt(Math.abs(trade.nativeAmount), 3)
                          }
                        </span>
                      </div>
                    </div>
                    <div className="meme-oc-cell">
                      <div className="meme-trader-info">
                        {trackedWallet?.emoji && <span>{trackedWallet.emoji}</span>}
                        <span
                          className={`oc-meme-wallet-address ${isCurrentUser ? 'current-user' : isTracked ? 'tracked-wallet clickable' : 'clickable'}`}
                          onClick={() => !isCurrentUser && setPopupAddr(trade.caller)}
                          style={{ cursor: isCurrentUser ? 'default' : 'pointer' }}
                        >
                          {walletDisplay}
                        </span>
                        <div className="meme-wallet-tags">
                          {isTopHolder && (
                            <Tooltip content="Top Holder">
                              <svg
                                className="meme-top-holder-icon"
                                width="14"
                                height="14"
                                viewBox="0 0 32 32"
                                fill="#fff27a"
                                xmlns="http://www.w3.org/2000/svg"
                              >
                                <path d="M 15 4 L 15 6 L 13 6 L 13 8 L 15 8 L 15 9.1875 C 14.011719 9.554688 13.25 10.433594 13.0625 11.5 C 12.277344 11.164063 11.40625 11 10.5 11 C 6.921875 11 4 13.921875 4 17.5 C 4 19.792969 5.199219 21.8125 7 22.96875 L 7 27 L 25 27 L 25 22.96875 C 26.800781 21.8125 28 19.792969 28 17.5 C 28 13.921875 25.078125 11 21.5 11 C 20.59375 11 19.722656 11.164063 18.9375 11.5 C 18.75 10.433594 17.988281 9.554688 17 9.1875 L 17 8 L 19 8 L 19 6 L 17 6 L 17 4 Z M 16 11 C 16.5625 11 17 11.4375 17 12 C 17 12.5625 16.5625 13 16 13 C 15.4375 13 15 12.5625 15 12 C 15 11.4375 15.4375 11 16 11 Z M 10.5 13 C 12.996094 13 15 15.003906 15 17.5 L 15 22 L 10.5 22 C 8.003906 22 6 19.996094 6 17.5 C 6 15.003906 8.003906 13 10.5 13 Z M 21.5 13 C 23.996094 13 26 15.003906 26 17.5 C 26 19.996094 23.996094 22 21.5 22 L 17 22 L 17 17.5 C 17 15.003906 19.003906 13 21.5 13 Z M 9 24 L 23 24 L 23 25 L 9 25 Z" />
                              </svg>
                            </Tooltip>
                          )}
                          {isDev && (
                            <Tooltip content="Developer">
                              <svg
                                className="meme-dev-icon"
                                width="14"
                                height="14"
                                viewBox="0 0 30 30"
                                fill="#fff27a"
                                xmlns="http://www.w3.org/2000/svg"
                              >
                                <path d="M 15 3 C 12.922572 3 11.153936 4.1031436 10.091797 5.7207031 A 1.0001 1.0001 0 0 0 9.7578125 6.0820312 C 9.7292571 6.1334113 9.7125605 6.1900515 9.6855469 6.2421875 C 9.296344 6.1397798 8.9219965 6 8.5 6 C 5.4744232 6 3 8.4744232 3 11.5 C 3 13.614307 4.2415721 15.393735 6 16.308594 L 6 21.832031 A 1.0001 1.0001 0 0 0 6 22.158203 L 6 26 A 1.0001 1.0001 0 0 0 7 27 L 23 27 A 1.0001 1.0001 0 0 0 24 26 L 24 22.167969 A 1.0001 1.0001 0 0 0 24 21.841797 L 24 16.396484 A 1.0001 1.0001 0 0 0 24.314453 16.119141 C 25.901001 15.162328 27 13.483121 27 11.5 C 27 8.4744232 24.525577 6 21.5 6 C 21.050286 6 20.655525 6.1608623 20.238281 6.2636719 C 19.238779 4.3510258 17.304452 3 15 3 z M 15 5 C 16.758645 5 18.218799 6.1321075 18.761719 7.703125 A 1.0001 1.0001 0 0 0 20.105469 8.2929688 C 20.537737 8.1051283 21.005156 8 21.5 8 C 23.444423 8 25 9.5555768 25 11.5 C 25 13.027915 24.025062 14.298882 22.666016 14.78125 A 1.0001 1.0001 0 0 0 22.537109 14.839844 C 22.083853 14.980889 21.600755 15.0333 21.113281 14.978516 A 1.0004637 1.0004637 0 0 0 20.888672 16.966797 C 21.262583 17.008819 21.633549 16.998485 22 16.964844 L 22 21 L 19 21 L 19 20 A 1.0001 1.0001 0 0 0 17.984375 18.986328 A 1.0001 1.0001 0 0 0 17 20 L 17 21 L 13 21 L 13 18 A 1.0001 1.0001 0 0 0 11.984375 16.986328 A 1.0001 1.0001 0 0 0 11 18 L 11 21 L 8 21 L 8 15.724609 A 1.0001 1.0001 0 0 0 7.3339844 14.78125 C 5.9749382 14.298882 5 13.027915 5 11.5 C 5 9.5555768 6.5555768 8 8.5 8 C 8.6977911 8 8.8876373 8.0283871 9.0761719 8.0605469 C 8.9619994 8.7749993 8.9739615 9.5132149 9.1289062 10.242188 A 1.0003803 1.0003803 0 1 0 11.085938 9.8261719 C 10.942494 9.151313 10.98902 8.4619936 11.1875 7.8203125 A 1.0001 1.0001 0 0 0 11.238281 7.703125 C 11.781201 6.1321075 13.241355 5 15 5 z M 8 23 L 11.832031 23 A 1.0001 1.0001 0 0 0 12.158203 23 L 17.832031 23 A 1.0001 1.0001 0 0 0 18.158203 23 L 22 23 L 22 25 L 8 25 L 8 23 z" />
                              </svg>
                            </Tooltip>
                          )}
                          <Tooltip content="View trade on explorer">
                            <a
                              href={`${settings.chainConfig[activechain].explorer}/tx/${trade.id.split('-')[0]}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <svg
                                className="wallet-address-link"
                                xmlns="http://www.w3.org/2000/svg"
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="rgb(206, 208, 223)"
                              >
                                <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                                <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                              </svg>
                            </a>
                          </Tooltip>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  const noData = false;
  const noDataMessage = 'No data available';

  return (
    <div
      ref={containerRef}
      className="meme-oc-rectangle"
      style={{
        position: 'relative',
        height:
          orderCenterHeight === 0 || isOrderCenterVisible === false
            ? '0px'
            : `${orderCenterHeight}px`,
        transition: (isVertDragging || isDragging) ? 'none' : 'height 0.1s ease',
        overflow: 'hidden',
      }}
    >
      <div
        className={`meme-oc-drag-spacer ${!isOrderCenterVisible ? 'meme-oc-collapsed' : ''}`}
      >
        <div
          className="meme-oc-drag-handle"
          onMouseDown={handleMouseDown}
          style={{ cursor: isDragging ? 'row-resize' : 'row-resize' }}
        >
          <div className="meme-oc-drag-indicator">
            <div className="meme-oc-drag-dot"></div>
          </div>
        </div>
      </div>

      <div className="meme-oc-top-bar">
        <div className="meme-oc-inner">

          <div className="meme-oc-types">
            <>
              <div className="meme-oc-types-rectangle">
                {availableTabs.map(({ key, label }, index) => (
                  <div
                    key={key}
                    ref={(el) => (tabsRef.current[index] = el)}
                    className={`meme-oc-type ${activeSection === key ? 'active' : ''}`}
                    onClick={() => handleTabChange(key as typeof activeSection)}
                  >
                    {label}
                  </div>
                ))}
              </div>
              <div ref={indicatorRef} className="meme-oc-sliding-indicator" />
            </>
          </div>

          <div className="meme-oc-right-controls">
            <Tooltip content={t('enable1ctFirst')} disabled={!!activeWalletPrivateKey} className="meme-oc-quickbuy-tooltip">
              <button
                onClick={onToggleWidget}
                className={`meme-oc-quickbuy-button ${isWidgetOpen ? 'active' : ''}`}
                disabled={!activeWalletPrivateKey}
                style={!activeWalletPrivateKey ? {cursor: 'not-allowed'} : {}}
              >
                <img className="memeordercenter-lightning" src={lightning} />

                {windowWidth > 768 && (
                  <span>
                    {t('instantTrade')}
                  </span>
                )}
              </button>
            </Tooltip>

            <button
              onClick={onToggleTradesTab}
              className={`meme-oc-trades-toggle-button ${isTradesTabVisible ? 'active' : ''}`}
            >
              {isTradesTabVisible ? (

                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="panel">
                  <rect width="18" height="18" x="3" y="3" rx="2" />
                  <path d="M15 3v18" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="panel">
                  <rect width="18" height="18" x="3" y="3" rx="2" />
                  <path d="M3 15h18" />
                </svg>
              )}
              {windowWidth > 768 && <span>{isTradesTabVisible ? t('tradesPanel') : t('tradesTable')}</span>}
            </button>
            <button
              onClick={() =>
                setAmountMode((prev) => (prev === 'MON' ? 'USD' : 'MON'))
              }
              className="meme-oc-currency-toggle"
            >
              <img src={switchicon} className="meme-currency-switch-icon" />
              {amountMode}
            </button>
          </div>
        </div>
      </div>

      <div
        className="meme-oc-content"
        style={{
          overflowY: noData ? 'hidden' : 'auto',
          flex: 1,
        }}
      >
        {renderContent()}
      </div>

      {noData && (
        <div className="meme-oc-no-data-container">
          <span className="meme-oc-no-data">{noDataMessage}</span>
        </div>
      )}
      {sellToken && showSellPopup &&
        (<SellPopup
          showSellPopup={showSellPopup}
          sellToken={sellToken}
          sellAmount={sellAmount}
          sellSliderPercent={sellSliderPercent}
          onClose={handleSellClose}
          onSellAmountChange={handleSellAmountChange}
          onSellSliderChange={handleSellSliderChange}
          onSellConfirm={handleSellConfirm}
          fmt={fmt}
          currentPrice={currentPrice}
          userAddr={userAddr}
          subWallets={subWallets}
          walletTokenBalances={walletTokenBalances}
          tokendict={tokendict}
        />)
      }

      {activeSection === 'trades' && (
        <div className={`meme-oc-pause-indicator ${isTradesHovered ? 'visible' : ''}`}>
          <div className="meme-oc-pause-content">
            <div className="meme-oc-pause-icon">
              <svg
                className="meme-oc-pause-icon-svg"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M7 19h2V5H7v14zm8-14v14h2V5h-2z" />
              </svg>
            </div>
            <span className="meme-oc-pause-text">{t('paused')}</span>
          </div>
        </div>
      )}
      <TransactionFiltersPopup
        isOpen={showFiltersPopup}
        onClose={() => setShowFiltersPopup(false)}
        onApplyFilters={handleApplyFilters}
        currentFilters={transactionFilters}
      />

      {popupAddr && (
        <TraderPortfolioPopup
          traderAddress={popupAddr}
          setOpenPortfolioWallet={setOpenPortfolioWallet}
          walletTokenBalances={walletTokenBalances}
          onClose={() => setPopupAddr(null)}
          tokenList={tokenList}
          marketsData={marketsData}
          onMarketSelect={(shareData) => {
            setSelectedShareData(shareData);
            if (setpopup) {
              setpopup(27);
            }
            if (onShareDataSelected) {
              onShareDataSelected(shareData);
            }
          }}
          setSendTokenIn={setSendTokenIn}
          setpopup={setpopup}
          positions={positions}
          onSellPosition={onSellPosition}
          monUsdPrice={monUsdPrice}
          trackedWallets={trackedWallets}
          onAddTrackedWallet={(wallet) => {
            const nextWallets = [...trackedWallets];
            const existing = nextWallets.findIndex(
              (w: any) => w.address.toLowerCase() === wallet.address.toLowerCase()
            );

            if (existing >= 0) {
              nextWallets[existing] = {
                ...nextWallets[existing],
                name: wallet.name,
                emoji: wallet.emoji,
              };
            } else {
              nextWallets.push({
                id: `tracked-${Date.now()}`,
                address: wallet.address,
                name: wallet.name,
                emoji: wallet.emoji,
                balance: 0,
                lastActiveAt: Date.now(),
                createdAt: new Date().toISOString(),
              });
            }
            window.dispatchEvent(new CustomEvent('wallets-updated', { detail: { wallets: nextWallets } }));
          }}
        />
      )}
    </div>
  );
};

export default MemeOrderCenter;
