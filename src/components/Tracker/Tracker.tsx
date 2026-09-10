import { copyText } from '../../utils/copyText';
import { parseImportedWallets } from '../../utils/parseImportedWallets';
import { buildOwnAddresses, isOwnAddress as isOwnAddressUtil } from '../../utils/ownAddresses';
import { useLanguage } from '../../contexts/LanguageContext';
import CopyButton from '../CopyButton/CopyButton';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { tokenImageUrl } from '../../utils/tokenImage';
import { createPortal } from 'react-dom';
import { Search, X, Edit2, Settings2, MessageCircle, User, UserPlus } from 'lucide-react';
import { AlertTokenRow, TweetCard, useTweetTracker, useQuickBuy } from '../TrackerWidget/tweetTracker';
import { loadDisplaySettings } from '../SpectraWidget/SpectraWidget';
import '../WalletTrackerWidget/WalletTrackerWidget.css';
import './Tracker.css'
import monadicon from '../../assets/monadlogo.svg';
import copy from '../../assets/copy.svg';
import trash from '../../assets/trash.svg';
import defaultPfp from '../../assets/leaderboard_default.png';
import closebutton from '../../assets/close_button.png';
import filtericon from '../../assets/filtercup.svg';
import settingsicon from '../../assets/settings.svg';
import filter from '../../assets/filter.svg';
import ImportWalletsPopup from './ImportWalletsPopup';
import AddWalletModal, { TrackedWallet } from './AddWalletModal';
import LiveTradesFiltersPopup from './LiveTradesFiltersPopup/LiveTradesFiltersPopup';
import TraderPortfolioPopup from '../MemeInterface/MemeTradesComponent/TraderPortfolioPopup/TraderPortfolioPopup.tsx';
import circle from '../../assets/circle_handle.png';
import lightning from '../../assets/flash.png';
import gas from '../../assets/gas.svg';
import slippage from '../../assets/slippage.svg';
import SortArrow from '../OrderCenter/SortArrow/SortArrow';
import { useNavigate } from 'react-router-dom';
import { encodeFunctionData } from 'viem';
import { CrystalRouterAbi } from '../../abis/CrystalRouterAbi.ts';
import { NadFunAbi } from '../../abis/NadFun.ts';
import { settings as appSettings } from '../../settings';
import EmojiPicker from 'emoji-picker-react';
import {
  showLoadingPopup,
  updatePopup,
  isWalletNotificationsEnabled,
  toggleWalletNotifications,
  setWalletNotificationPreferences
} from '../MemeTransactionPopup/MemeTransactionPopupManager';
import { zeroXActionsAbi } from '../../abis/zeroXActionsAbi.ts';
import { zeroXAbi } from '../../abis/zeroXAbi.ts';
import { loadBuyPresets } from '../../utils/presetManager';
import { tradeBpsFor } from '../../utils/terminalFee';
interface GqlPosition {
  tokenId: string;
  symbol: string;
  name: string;
  imageUrl: string;
  boughtTokens: number;
  soldTokens: number;
  spentNative: number;
  receivedNative: number;
  remainingTokens: number;
  remainingPct: number;
  pnlNative: number;
  lastPrice: number;
  isOrderbook?: boolean;
}
export interface FilterState {
  transactionTypes: {
    buyMore: boolean;
    firstBuy: boolean;
    sellPartial: boolean;
    sellAll: boolean;
    addLiquidity: boolean;
    removeLiquidity: boolean;
  };
  marketCap: {
    min: string;
    max: string;
  };
  transactionAmount: {
    min: string;
    max: string;
  };
  tokenAge: {
    min: string;
    max: string;
  };
}
interface TrackerProps {
  trackedWallets?: TrackedWallet[];
  onWalletsChange?: (wallets: TrackedWallet[]) => void;
  ownerAddress?: string;
  monUsdPrice?: number;
  walletTokenBalances?: { [address: string]: any };
  activechain?: string | number;
  settings?: any;
  allTrades?: any[];
  launchpadPositions?: GqlPosition[];
  tokenList?: any[];
  marketsData?: any;
  tradesByMarket?: any;
  marketsRef?: any;
  setpopup?: (popupId: number) => void;
  currentPopup?: number;
  sendUserOperationAsync?: any;
  terminalRefetch?: any;
  nonces?: any;
  subWallets?: Array<{ address: string; privateKey: string }>;
  activeWalletPrivateKey?: string;
  account?: {
    connected: boolean;
    address?: string;
    chainId?: number;
  };
  selectedWallets?: Set<string>;
  onMarketSelect?: (market: any) => void;
  setSendTokenIn?: (token: any) => void;
  positions?: any[];
  trackedWalletsRef?: any;
}

type TrackerTab = 'wallets' | 'trades' | 'socials';

function chainCfgOf(activechain?: string | number, settings?: any) {
  const cc = settings?.chainConfig;
  return (
    cc?.[activechain as any] ??
    cc?.[Number(activechain) as any] ??
    cc?.monad ??
    null
  );
}

const formatAddress = (addr: string) => {
  if (!addr) return '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
};

const formatCreatedDate = (isoString: string) => {
  const date = new Date(isoString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days >= 30) return `${Math.floor(days / 30)}mo`;
  if (days >= 7) return `${Math.floor(days / 7)}w`;
  if (days >= 1) return `${days}d`;
  if (hours >= 1) return `${hours}h`;
  if (minutes >= 1) return `${minutes}m`;
  return `${seconds}s`;
};

const formatTradeTime = (timestamp: number) => {
  if (!timestamp) return '0s';

  const now = Date.now();
  const tradeTime = timestamp > 1e12 ? timestamp : timestamp * 1000;
  const secondsAgo = Math.max(0, Math.floor((now - tradeTime) / 1000));

  if (secondsAgo < 60) return `${secondsAgo}s`;
  if (secondsAgo < 3600) return `${Math.floor(secondsAgo / 60)}m`;
  if (secondsAgo < 86400) return `${Math.floor(secondsAgo / 3600)}h`;
  return `${Math.floor(secondsAgo / 86400)}d`;
};

const Tooltip: React.FC<{
  content: string | React.ReactNode;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  offset?: number;
}> = ({ content, children, position = 'top', offset = 10 }) => {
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
        top = rect.top + scrollY - tooltipRect.height - offset - 15;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'bottom':
        top = rect.bottom + scrollY + offset;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'left':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.left + scrollX - tooltipRect.width - offset;
        break;
      case 'right':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.right + scrollX + offset;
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
  }, [position, offset]);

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
              top: `${tooltipPosition.top}px`,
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

const Tracker: React.FC<TrackerProps> = ({
  trackedWallets: externalWallets,
  onWalletsChange,
  ownerAddress,
  monUsdPrice = 0,
  walletTokenBalances = {},
  activechain = 'monad',
  settings,
  allTrades = [],
  launchpadPositions,
  tokenList = [],
  marketsData = {},
  tradesByMarket = {},
  marketsRef,
  setpopup = () => {},
  currentPopup = 0,
  sendUserOperationAsync,
  terminalRefetch,
  nonces,
  subWallets,
  activeWalletPrivateKey,
  account,
  selectedWallets,
  onMarketSelect,
  setSendTokenIn,
  positions = [],
  trackedWalletsRef,
}) => {
  const { t } = useLanguage();

  const [buyPresets, setBuyPresets] = useState(() => loadBuyPresets());
type TradeStatus = 'new' | 'graduating' | 'graduated';

const [activePresets, setActivePresets] = useState<Record<TradeStatus, number>>(() => ({
  new: parseInt(localStorage.getItem('tracker-preset-new') ?? '1'),
  graduating: parseInt(localStorage.getItem('tracker-preset-graduating') ?? '1'),
  graduated: parseInt(localStorage.getItem('tracker-preset-graduated') ?? '1'),
}));
const [quickAmounts, setQuickAmounts] = useState<Record<TradeStatus, string>>(() => ({
  new: localStorage.getItem('tracker-quickbuy-new') ?? '1000',
  graduating: localStorage.getItem('tracker-quickbuy-graduating') ?? '1000',
  graduated: localStorage.getItem('tracker-quickbuy-graduated') ?? '1000',
}));
const setQuickAmount = useCallback((status: TradeStatus, value: string) => {
  const clean = value.replace(/[^0-9.]/g, '');
  setQuickAmounts((prev) => ({ ...prev, [status]: clean }));
  localStorage.setItem(`tracker-quickbuy-${status}`, clean);
}, []);
const setActivePreset = useCallback((status: TradeStatus, preset: number) => {
  setActivePresets((prev) => ({ ...prev, [status]: preset }));
  localStorage.setItem(`tracker-preset-${status}`, preset.toString());
}, []);
const handleInputFocus = () => {};

useEffect(() => {
  const handleBuyPresetsUpdate = (event: CustomEvent) => {
    setBuyPresets(event.detail);
  };
  window.addEventListener('buyPresetsUpdated', handleBuyPresetsUpdate as EventListener);
  return () => {
    window.removeEventListener('buyPresetsUpdated', handleBuyPresetsUpdate as EventListener);
  };
}, []);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiPickerPosition, setEmojiPickerPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [editingEmojiWalletId, setEditingEmojiWalletId] = useState<string | null>(null);
  const [walletBalances, setWalletBalances] = useState<{ [address: string]: number | null }>({});
  const [selectedWalletAddress, setSelectedWalletAddress] = useState<string | null>(null);
  const handleEmojiSelect = (emojiData: any) => {
  if (editingEmojiWalletId) {
    setLocalWallets((prev) =>
      prev.map((w) => (w.id === editingEmojiWalletId ? { ...w, emoji: emojiData.emoji } : w))
    );
  }
  setShowEmojiPicker(false);
  setEmojiPickerPosition(null);
  setEditingEmojiWalletId(null);
};
  const getWalletNotificationPreferences = (): Record<string, boolean> => {
    try {
      const stored = localStorage.getItem('wallet_notifications_preferences');
      return stored ? JSON.parse(stored) : {};
    } catch (error) {
      console.error('Error loading wallet notification preferences:', error);
      return {};
    }
  };

  const [notificationPrefs, setNotificationPrefs] = useState<Record<string, boolean>>(() => {
    try {
      const stored = localStorage.getItem('wallet_notifications_preferences');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const crystal = '/CrystalLogo.png';
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TrackerTab>('wallets');
  const [socialsTab, setSocialsTab] = useState<'alerts' | 'feed' | 'list' | 'subs'>('alerts');
  const [handleQuery, setHandleQuery] = useState('');
  const [handleToggles, setHandleToggles] = useState<Record<string, { tweets: boolean; profile: boolean; follows: boolean }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('socials_handle_toggles') || '{}');
    } catch {
      return {};
    }
  });
  const { tweets, kolTweets, alerts, tokenByHandle, trackedUsers, myListUsers, addUser, removeUsers } = useTweetTracker(activeTab === 'socials', ownerAddress || account?.address);
  const [displaySettings] = useState(loadDisplaySettings);
  const {
    loadingTokens: alertLoadingTokens,
    handleQuickBuy: handleAlertQuickBuy,
    quickAmounts: alertQuickAmounts,
    quickAmountsSecond: alertQuickAmountsSecond,
  } = useQuickBuy({ sendUserOperationAsync, selectedWallets, subWallets, walletTokenBalances, activeWalletPrivateKey, tokenList, activechain, nonces, account, terminalRefetch, showLoadingPopup, updatePopup });
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'socials' && socialsTab === 'feed') {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [tweets, activeTab, socialsTab]);

  const toggleHandle = (user: string, key: 'tweets' | 'profile' | 'follows') => {
    setHandleToggles((prev) => {
      const cur = prev[user] || { tweets: true, profile: true, follows: true };
      const next = { ...prev, [user]: { ...cur, [key]: !cur[key] } };
      localStorage.setItem('socials_handle_toggles', JSON.stringify(next));
      return next;
    });
  };

  const queryHandle = handleQuery.trim().replace(/^@/, '');
  const queryIsNew = !!queryHandle && !trackedUsers.some((u) => u.toLowerCase() === queryHandle.toLowerCase());
  const feedTweets = kolTweets;
  const filteredHandles = myListUsers.filter((u) => u.toLowerCase().includes(queryHandle.toLowerCase()));
  // lastActiveAt on the stored wallet is only ever stamped when the wallet is
  // added, so the column was showing the age of the tracker entry. the chain
  // timestamp is the real answer
  const [chainLastActive, setChainLastActive] = useState<Record<string, number>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [localWallets, setLocalWallets] = useState<TrackedWallet[]>([]);
  const [hasInitiallyLoaded, setHasInitiallyLoaded] = useState(false);
  const [editingWallet, setEditingWallet] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [dontShowDeleteAgain, setDontShowDeleteAgain] = useState(false);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [sortBy, setSortBy] = useState<'created' | 'name' | 'balance' | 'lastActive' | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [tradeAmountCurrency, setTradeAmountCurrency] = useState<'USD' | 'MON'>('USD');
  const [showFiltersPopup, setShowFiltersPopup] = useState(false);
  const [hoveredTradeRow, setHoveredTradeRow] = useState<string | null>(null);
  const [buyingTrade, setBuyingTrade] = useState<string | null>(null);
  const [hoveredImage, setHoveredImage] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewPosition, setPreviewPosition] = useState({ top: 0, left: 0 });

  const handleImageHover = useCallback((tradeId: string) => {
    setHoveredImage(tradeId);
  }, []);

  const handleImageLeave = useCallback(() => {
    setHoveredImage(null);
    setShowPreview(false);
  }, []);

  const [masterNotificationsEnabled, setMasterNotificationsEnabled] = useState<boolean>(true);

  const handleToggleAllNotifications = useCallback(() => {
    const newValue = !masterNotificationsEnabled;
    setMasterNotificationsEnabled(newValue);

    const preferences = getWalletNotificationPreferences();
    localWallets.forEach(wallet => {
      preferences[wallet.address.toLowerCase()] = newValue;
    });

    setWalletNotificationPreferences(preferences);
    setNotificationPrefs(preferences);
  }, [masterNotificationsEnabled, localWallets]);

  const setNewWalletNotificationPreferences = useCallback((wallets: TrackedWallet[]) => {
    const preferences = getWalletNotificationPreferences();
    wallets.forEach(wallet => {
      preferences[wallet.address.toLowerCase()] = masterNotificationsEnabled;
    });

    setWalletNotificationPreferences(preferences);
    setNotificationPrefs(preferences);
  }, [masterNotificationsEnabled]);

  const updatePreviewPosition = useCallback((containerElement: HTMLElement) => {
    if (!containerElement) return;

    const rect = containerElement.getBoundingClientRect();
    const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop;

    const viewportWidth = window.innerWidth;
    const previewWidth = 220;
    const offset = 10;

    let left = rect.right + scrollX + offset;

    if (left + previewWidth > viewportWidth) {
      left = rect.left + scrollX - previewWidth - offset;
    }

    const top = rect.top + scrollY;

    setPreviewPosition({ top, left });
    setTimeout(() => setShowPreview(true), 10);
  }, []);

  const [activeFilters, setActiveFilters] = useState<FilterState>({
    transactionTypes: {
      buyMore: true,
      firstBuy: true,
      sellPartial: true,
      sellAll: true,
      addLiquidity: true,
      removeLiquidity: true,
    },
    marketCap: {
      min: '',
      max: '',
    },
    transactionAmount: {
      min: '',
      max: '',
    },
    tokenAge: {
      min: '',
      max: '',
    },
  });

  const [showImportPopup, setShowImportPopup] = useState(false);
  const [showAddWalletModal, setShowAddWalletModal] = useState(false);

  const chainCfg = chainCfgOf(activechain, settings);

const getMaxSpendableWei = useCallback(
  (addr: string): bigint => {
    const balances = walletTokenBalances[addr];
    if (!balances) return 0n;

    const ethAddress = appSettings.chainConfig[activechain]?.eth;
    if (!ethAddress || !balances[ethAddress]) return 0n;

    let raw = balances[ethAddress];
    if (raw <= 0n) return 0n;

    const gasReserve = BigInt(appSettings.chainConfig[activechain]?.gasamount ?? 0);
    const safe = raw > gasReserve ? raw - gasReserve : 0n;

    return safe;
  },
  [walletTokenBalances, activechain],
);

const handleTradeQuickBuy = useCallback(
  async (trade: any, quickAmount: string) => {
    const val = BigInt(Math.floor(parseFloat(quickAmount) * 1e18));
    if (val === 0n || !trade.tokenAddress) return;

    const targets: string[] = Array.from(selectedWallets || new Set());
    const txId = `quickbuy-trade-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    setBuyingTrade(trade.id);

    try {
      if (showLoadingPopup) {
        showLoadingPopup(txId, {
          title: 'Sending batch buy...',
          subtitle: `Buying ${quickAmount} MON of ${trade.tokenName || trade.token} across ${targets.length || 1} wallet${targets.length > 1 ? 's' : ''}`,
          amount: quickAmount,
          amountUnit: 'MON',
          tokenImage: trade.tokenIcon,
        });
      }

      const isNadFun = trade.launchpad === 'nadfun';
      const isGraduated = trade.status === 'graduated';
      
      // Determine correct contract address
      const contractAddress = isNadFun
        ? (isGraduated 
            ? appSettings.chainConfig[activechain].nadFunDexRouter 
            : appSettings.chainConfig[activechain].nadFunRouter)
        : appSettings.chainConfig[activechain].router;

      let remaining = val;
      const plan: { addr: string; amount: bigint }[] = [];
      const transferPromises = [];

      if (targets.length > 0) {
        // Step 1: Initial allocation - split evenly
        for (const addr of targets) {
          const maxWei = getMaxSpendableWei(addr);
          const fairShare = val / BigInt(targets.length);
          const allocation = fairShare > maxWei ? maxWei : fairShare;
          if (allocation > 0n) {
            plan.push({ addr, amount: allocation });
            remaining -= allocation;
          } else {
            plan.push({ addr, amount: 0n });
          }
        }

        // Step 2: Redistribute remaining amount to wallets with capacity
        for (const entry of plan) {
          if (remaining <= 0n) break;
          const maxWei = getMaxSpendableWei(entry.addr);
          const room = maxWei - entry.amount;
          if (room > 0n) {
            const add = remaining > room ? room : remaining;
            entry.amount += add;
            remaining -= add;
          }
        }

        // Step 3: Check if we have enough balance
        if (remaining > 0n) {
          if (updatePopup) {
            updatePopup(txId, {
              title: 'Batch buy failed',
              subtitle: 'Not enough MON balance across selected wallets',
              variant: 'error',
              isLoading: false,
            });
          }
          setBuyingTrade(null);
          return;
        }

        // Step 4: Execute transactions
        for (const { addr, amount: partWei } of plan) {
          if (partWei <= 0n) continue;

          const wally = subWallets?.find((w: any) => w.address === addr);
          const pk = wally?.privateKey ?? activeWalletPrivateKey;
          if (!pk) continue;

          let uo;

          if (isNadFun) {
            if (isGraduated) {
              // Nad.fun graduated token - use zeroX
              const minOutput = BigInt(
                Number(partWei) / trade.price * 
                (1 - Number(buyPresets[activePresets.graduated]?.slippage || 0) / 100)
              );
              
              const actions: any = [];
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  tradeBpsFor(addr),
                  contractAddress,
                  100n,
                  encodeFunctionData({
                    abi: NadFunAbi,
                    functionName: 'buy',
                    args: [{
                      amountOutMin: BigInt(minOutput === 0n ? 1n : minOutput),
                      token: trade.tokenAddress as `0x${string}`,
                      to: addr as `0x${string}`,
                      deadline: 0n,
                    }],
                  })
                ],
              }));
              
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  10000n,
                  appSettings.chainConfig[activechain].feeAddress,
                  0n,
                  '0x'
                ],
              }));

              uo = {
                target: appSettings.chainConfig[activechain].zeroXSettler as `0x${string}`,
                data: encodeFunctionData({
                  abi: zeroXAbi,
                  functionName: 'execute',
                  args: [{
                    recipient: addr as `0x${string}`,
                    buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
                    minAmountOut: BigInt(0n),
                  }, actions, '0x0000000000000000000000000000000000000000000000000000000000000000'],
                }),
                value: partWei,
              };
            } else {
              // Nad.fun bonding curve token - use zeroX
              const minOutput = BigInt(
                Number(partWei) / trade.price * 
                (1 - Number(buyPresets[activePresets.new]?.slippage || 0) / 100)
              );

              const actions: any = [];
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  tradeBpsFor(addr),
                  contractAddress,
                  100n,
                  encodeFunctionData({
                    abi: NadFunAbi,
                    functionName: 'buy',
                    args: [{
                      amountOutMin: BigInt(minOutput),
                      token: trade.tokenAddress as `0x${string}`,
                      to: addr as `0x${string}`,
                      deadline: 0n,
                    }],
                  })
                ],
              }));
              
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  10000n,
                  appSettings.chainConfig[activechain].feeAddress,
                  0n,
                  '0x'
                ],
              }));

              uo = {
                target: appSettings.chainConfig[activechain].zeroXSettler as `0x${string}`,
                data: encodeFunctionData({
                  abi: zeroXAbi,
                  functionName: 'execute',
                  args: [{
                    recipient: addr as `0x${string}`,
                    buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
                    minAmountOut: BigInt(0n),
                  }, actions, '0x0000000000000000000000000000000000000000000000000000000000000000'],
                }),
                value: partWei,
              };
            }
          } else {
            // Crystal token - use CrystalRouter
            uo = {
              target: contractAddress as `0x${string}`,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'buy',
                args: [true, trade.tokenAddress as `0x${string}`, partWei, 0n],
              }),
              value: partWei,
            };
          }

          const wallet = nonces?.current.get(addr);
          
          // Use 10-parameter format
          const params = [{ uo }, 0n, 0n, false, pk, wallet?.nonce, false, false, 1, addr];
          
          if (wallet) wallet.nonce += 1;
          wallet?.pendingtxs.push(params);

          const transferPromise = sendUserOperationAsync(...params)
            .then(() => {
              if (wallet)
                wallet.pendingtxs = wallet.pendingtxs.filter(
                  (p: any) => p[5] !== params[5],
                );
              return true;
            })
            .catch(() => {
              if (wallet)
                wallet.pendingtxs = wallet.pendingtxs.filter(
                  (p: any) => p[5] !== params[5],
                );
              return false;
            });
          transferPromises.push(transferPromise);
        }
      } else {
        // Single wallet transaction (main account)
        if (account?.address) {
          let uo;

          if (isNadFun) {
            if (isGraduated) {
              const minOutput = BigInt(
                Number(val) / trade.price * 
                (1 - Number(buyPresets[activePresets.graduated]?.slippage || 0) / 100)
              );
              
              const actions: any = [];
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  tradeBpsFor(account.address),
                  contractAddress,
                  100n,
                  encodeFunctionData({
                    abi: NadFunAbi,
                    functionName: 'buy',
                    args: [{
                      amountOutMin: BigInt(minOutput === 0n ? 1n : minOutput),
                      token: trade.tokenAddress as `0x${string}`,
                      to: account.address as `0x${string}`,
                      deadline: 0n,
                    }],
                  })
                ],
              }));
              
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  10000n,
                  appSettings.chainConfig[activechain].feeAddress,
                  0n,
                  '0x'
                ],
              }));

              uo = {
                target: appSettings.chainConfig[activechain].zeroXSettler as `0x${string}`,
                data: encodeFunctionData({
                  abi: zeroXAbi,
                  functionName: 'execute',
                  args: [{
                    recipient: account.address as `0x${string}`,
                    buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
                    minAmountOut: BigInt(0n),
                  }, actions, '0x0000000000000000000000000000000000000000000000000000000000000000'],
                }),
                value: val,
              };
            } else {
              const minOutput = BigInt(
                Number(val) / trade.price * 
                (1 - Number(buyPresets[activePresets.new]?.slippage || 0) / 100)
              );

              const actions: any = [];
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  tradeBpsFor(account.address),
                  contractAddress,
                  100n,
                  encodeFunctionData({
                    abi: NadFunAbi,
                    functionName: 'buy',
                    args: [{
                      amountOutMin: BigInt(minOutput),
                      token: trade.tokenAddress as `0x${string}`,
                      to: account.address as `0x${string}`,
                      deadline: 0n,
                    }],
                  })
                ],
              }));
              
              actions.push(encodeFunctionData({
                abi: zeroXActionsAbi,
                functionName: 'BASIC',
                args: [
                  appSettings.chainConfig[activechain].eth,
                  10000n,
                  appSettings.chainConfig[activechain].feeAddress,
                  0n,
                  '0x'
                ],
              }));

              uo = {
                target: appSettings.chainConfig[activechain].zeroXSettler as `0x${string}`,
                data: encodeFunctionData({
                  abi: zeroXAbi,
                  functionName: 'execute',
                  args: [{
                    recipient: account.address as `0x${string}`,
                    buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`,
                    minAmountOut: BigInt(0n),
                  }, actions, '0x0000000000000000000000000000000000000000000000000000000000000000'],
                }),
                value: val,
              };
            }
          } else {
            uo = {
              target: contractAddress as `0x${string}`,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'buy',
                args: [true, trade.tokenAddress as `0x${string}`, val, 0n],
              }),
              value: val,
            };
          }

          const transferPromise = sendUserOperationAsync({ uo }).then(() => true).catch(() => false);
          transferPromises.push(transferPromise);
        }
      }

      const results = await Promise.allSettled(transferPromises);
      const successfulTransfers = results.filter(
        (result) => result.status === 'fulfilled' && result.value === true,
      ).length;

      if (terminalRefetch) terminalRefetch();

      if (updatePopup) {
        updatePopup(txId, {
          title: `Bought ${quickAmount} MON Worth`,
          subtitle: `Distributed across ${successfulTransfers} wallet${successfulTransfers !== 1 ? 's' : ''}`,
          variant: 'success',
          confirmed: true,
          isLoading: false,
          tokenImage: trade.tokenIcon,
        });
      }
    } catch (e: any) {
      console.error('Quick buy failed', e);
      const msg = String(e?.message ?? '');
      if (updatePopup) {
        updatePopup(txId, {
          title: msg.toLowerCase().includes('insufficient')
            ? 'Insufficient Balance'
            : 'Buy Failed',
          subtitle: msg || 'Transaction failed',
          variant: 'error',
          confirmed: true,
          isLoading: false,
          tokenImage: trade.tokenIcon,
        });
      }
    } finally {
      setBuyingTrade(null);
    }
  },
  [
    selectedWallets,
    subWallets,
    activeWalletPrivateKey,
    getMaxSpendableWei,
    account,
    nonces,
    terminalRefetch,
    activechain,
    sendUserOperationAsync,
    buyPresets,
    activePresets,
  ],
);

  useEffect(() => {
    const fetchAllBalances = async () => {
      if (!localWallets || localWallets.length === 0) return;

      try {
        const { getBalance } = await import('@wagmi/core');
        const { config } = await import('../../wagmi');

        const balancePromises = localWallets.map(async (wallet) => {
          try {
            const balance = await getBalance(config, {
              address: wallet.address as `0x${string}`,
            });
            return {
              address: wallet.address.toLowerCase(),
              balance: Number(balance.value) / 1e18,
            };
          } catch (error) {
            // a failed rpc read is not an empty wallet: reporting 0 made every
            // tracked wallet look drained whenever the node was unreachable
            console.error(`Failed to fetch balance for ${wallet.address}:`, error);
            return {
              address: wallet.address.toLowerCase(),
              balance: null,
            };
          }
        });

        const results = await Promise.all(balancePromises);
        // keep the last good reading when a refresh fails so a single bad tick
        // does not blank every row
        setWalletBalances((prev) => {
          const next: { [address: string]: number | null } = { ...prev };
          results.forEach(({ address, balance }) => {
            if (balance !== null || next[address] === undefined) next[address] = balance;
          });
          return next;
        });
      } catch (error) {
        console.error('Failed to fetch wallet balances:', error);
      }
    };

    fetchAllBalances();
    const interval = setInterval(fetchAllBalances, 30000);

    return () => clearInterval(interval);
  }, [localWallets]);
  useEffect(() => {
    const handleNotificationUpdate = (e: Event) => {
      const customEvent = e as CustomEvent;
      setNotificationPrefs(customEvent.detail || {});
    };

    window.addEventListener('wallet-notifications-updated', handleNotificationUpdate);
    return () => window.removeEventListener('wallet-notifications-updated', handleNotificationUpdate);
  }, []);

  const [pausedTrades, setPausedTrades] = useState(false);
  const lastTradeCount = useRef(0);

  const lastActiveLabel = (w: TrackedWallet) => {
    const chain = chainLastActive[String(w.address || '').toLowerCase()];
    const ts = chain ? chain * 1000 : null;
    if (!ts) return '—';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
  };

  useEffect(() => {
    setLocalWallets(externalWallets ?? []);
    setHasInitiallyLoaded(true);
  }, [externalWallets]);

  // the wallet list is empty on the first render, so the master bell can only be
  // resolved once it arrives, otherwise it always painted as enabled
  useEffect(() => {
    const addrs = (localWallets || []).map((w) => String(w?.address || '').toLowerCase());
    if (addrs.length === 0) return;
    setMasterNotificationsEnabled(!addrs.some((a) => notificationPrefs[a] === false));
  }, [localWallets, notificationPrefs]);

  useEffect(() => {
    const addrs = [...new Set(
      (localWallets || []).map((w) => String(w?.address || '').toLowerCase()).filter(Boolean),
    )];
    if (addrs.length === 0) { setChainLastActive({}); return; }
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${appSettings.backend}/wallets/last-active?addresses=${addrs.join(',')}`);
        if (!res.ok) return;
        const body = await res.json();
        if (cancelled) return;
        const next: Record<string, number> = {};
        Object.entries(body?.lastActive ?? {}).forEach(([a, ts]) => { next[a.toLowerCase()] = Number(ts) || 0; });
        setChainLastActive(next);
      } catch { }
    };
    load();
    const id = setInterval(load, 60000);
    return () => { cancelled = true; clearInterval(id); };
  }, [(localWallets || []).map((w) => String(w?.address || '').toLowerCase()).sort().join(',')]);

  useEffect(() => {
    if (!allTrades || allTrades.length === 0) return;
    setChainLastActive((prev) => {
      let changed = false;
      const next = { ...prev };
      allTrades.forEach((t: any) => {
        const addr = String(t?.walletAddress || '').toLowerCase();
        const secs = Math.floor(Number(t?.timestamp ?? 0) / 1000);
        if (addr && secs > (next[addr] ?? 0)) { next[addr] = secs; changed = true; }
      });
      return changed ? next : prev;
    });
  }, [allTrades]);

  useEffect(() => {
    if (hasInitiallyLoaded) onWalletsChange?.(localWallets);
  }, [localWallets, onWalletsChange, hasInitiallyLoaded]);

  const handleSort = (field: 'created' | 'name' | 'balance' | 'lastActive') => {
    if (sortBy === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortDirection('desc');
    }
  };

  const getSortedWallets = (wallets: TrackedWallet[]) => {
    if (!sortBy) return wallets;

    return [...wallets].sort((a, b) => {
      let aVal: number | string, bVal: number | string;

      if (sortBy === 'balance') {
        aVal = walletBalances[String(a.address || '').toLowerCase()] || 0;
        bVal = walletBalances[String(b.address || '').toLowerCase()] || 0;
      } else if (sortBy === 'lastActive') {
        aVal = chainLastActive[String(a.address || '').toLowerCase()] || 0;
        bVal = chainLastActive[String(b.address || '').toLowerCase()] || 0;
      } else if (sortBy === 'created') {
        aVal = new Date(a.createdAt).getTime();
        bVal = new Date(b.createdAt).getTime();
      } else if (sortBy === 'name') {
        aVal = a.name.toLowerCase();
        bVal = b.name.toLowerCase();
      } else {
        return 0;
      }

      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDirection === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }

      return sortDirection === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });
  };

  const filteredWallets = getSortedWallets(
    localWallets.filter(
      (w) =>
        w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        w.address.toLowerCase().includes(searchQuery.toLowerCase())
    )
  );

  const getDeletePreference = (): boolean => {
    try {
      return localStorage.getItem('tracker_skip_delete_confirmation') === 'true';
    } catch {
      return false;
    }
  };

  const saveDeletePreference = (skip: boolean) => {
    try {
      if (skip) {
        localStorage.setItem('tracker_skip_delete_confirmation', 'true');
      } else {
        localStorage.removeItem('tracker_skip_delete_confirmation');
      }
    } catch {
    }
  };

  const confirmDeleteWallet = (id: string) => {
    const shouldSkip = getDeletePreference();

    if (shouldSkip) {
      setLocalWallets((prev) => prev.filter((w) => w.id !== id));
    } else {
      setShowDeleteConfirm(id);
    }
  };

  const handleDeleteWallet = (id: string) => {
    if (dontShowDeleteAgain) {
      saveDeletePreference(true);
    }

    setLocalWallets((prev) => prev.filter((w) => w.id !== id));
    setShowDeleteConfirm(null);
    setDontShowDeleteAgain(false);
  };

  const handleRemoveAll = () => {
    setShowDeleteAllConfirm(true);
  };

  const confirmDeleteAll = () => {
    setLocalWallets([]);
    setShowDeleteAllConfirm(false);
  };

  const startEditingWallet = (wallet: TrackedWallet) => {
    setEditingWallet(wallet.id);
    setEditingName(wallet.name);
  };

  const saveWalletName = (id: string) => {
    if (editingName.trim()) {
      setLocalWallets((prev) =>
        prev.map((w) => (w.id === id ? { ...w, name: editingName.trim() } : w))
      );
    }
    setEditingWallet(null);
    setEditingName('');
  };

  const [exportState, setExportState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const exportCopiedTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (exportCopiedTimer.current) window.clearTimeout(exportCopiedTimer.current);
  }, []);

  const handleExport = async () => {
    const exportData = localWallets.map(wallet => ({
      trackedWalletAddress: wallet.address,
      name: wallet.name,
      emoji: wallet.emoji,
      alertsOnToast: false,
      alertsOnBubble: false,
      alertsOnFeed: true,
      groups: ["Main"],
      sound: "default"
    }));

    const jsonString = JSON.stringify(exportData, null, 2);
    if (exportCopiedTimer.current) window.clearTimeout(exportCopiedTimer.current);
    setExportState((await copyText(jsonString)) ? 'copied' : 'failed');
    exportCopiedTimer.current = window.setTimeout(() => setExportState('idle'), 2000);
  };


  const handleImportWallets = (walletsText: string, addToSingleGroup: boolean) => {
    const parsed = parseImportedWallets(walletsText, localWallets) as TrackedWallet[];
    const newWallets = parsed.filter((w) => !isOwnAddress(w.address));
    if (newWallets.length === 0) return false;
    setNewWalletNotificationPreferences(newWallets);
    setLocalWallets((prev) => [...prev, ...newWallets]);
    setShowImportPopup(false);
    return true;
  };

  // tracking your own wallet just mirrors your own activity back at you, and it
  // makes every trade in the feed look like a signal from someone else
  const ownAddresses = useMemo(
    () => buildOwnAddresses({ account, ownerAddress, subWallets }),
    [account?.address, ownerAddress, subWallets],
  );
  const isOwnAddress = (addr: string) => isOwnAddressUtil(addr, ownAddresses);

  const handleAddWallet = (wallet: TrackedWallet) => {
    if (isOwnAddress(wallet.address)) return;
    setNewWalletNotificationPreferences([wallet]);
    setLocalWallets((prev) => [...prev, wallet]);
    setShowAddWalletModal(false);
  };

  const handleApplyFilters = (filters: FilterState) => {
    setActiveFilters(filters);
  };

  const getFilteredTrades = () => {
    let trades = allTrades;

    if (pausedTrades) {
      if (allTrades.length > lastTradeCount.current) {
        // this runs during render, so the old code re-appended the same slice to
        // a queue nothing ever read, growing it on every paint while paused
        trades = allTrades.slice(allTrades.length - lastTradeCount.current);
      } else {
        trades = allTrades;
      }
    }

    trades = trades.filter((trade: any) => {
      const isBuy = trade.type === 'buy';
      const isSell = trade.type === 'sell';

      // the indexer flags whether a trade opened or closed a position, so each
      // checkbox filters on its own. rows from before the flag existed leave it
      // undefined, and those stay visible rather than being silently dropped
      if (isBuy) {
        const { firstBuy, buyMore } = activeFilters.transactionTypes;
        if (!firstBuy && !buyMore) return false;
        if (trade.openedPosition === true && !firstBuy) return false;
        if (trade.openedPosition === false && !buyMore) return false;
      }
      if (isSell) {
        const { sellAll, sellPartial } = activeFilters.transactionTypes;
        if (!sellAll && !sellPartial) return false;
        if (trade.closedPosition === true && !sellAll) return false;
        if (trade.closedPosition === false && !sellPartial) return false;
      }

      // the column renders market cap in usd, so the filter has to compare in usd
      const marketCapUsd = (trade.marketCap ?? 0) * (monUsdPrice || 0);
      if (activeFilters.marketCap.min && marketCapUsd < parseFloat(activeFilters.marketCap.min)) {
        return false;
      }
      if (activeFilters.marketCap.max && marketCapUsd > parseFloat(activeFilters.marketCap.max)) {
        return false;
      }

      if (activeFilters.transactionAmount.min && trade.amount < parseFloat(activeFilters.transactionAmount.min)) {
        return false;
      }
      if (activeFilters.transactionAmount.max && trade.amount > parseFloat(activeFilters.transactionAmount.max)) {
        return false;
      }

      if (activeFilters.tokenAge.min || activeFilters.tokenAge.max) {
        const ageMins = (Date.now() - Number(trade.timestamp ?? 0)) / 60000;
        if (activeFilters.tokenAge.min && ageMins < parseFloat(activeFilters.tokenAge.min)) {
          return false;
        }
        if (activeFilters.tokenAge.max && ageMins > parseFloat(activeFilters.tokenAge.max)) {
          return false;
        }
      }

      return true;
    });

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      trades = trades.filter((trade: any) =>
        trade.walletName?.toLowerCase().includes(query) ||
        trade.token?.toLowerCase().includes(query) ||
        trade.tokenName?.toLowerCase().includes(query)
      );
    }

    return trades;
  };

  const formatAmount = (amount: number, decimals: number = 2) => {
    if (amount >= 1e9) {
      return `${(amount / 1e9).toFixed(decimals)}B`;
    }
    if (amount >= 1e6) {
      return `${(amount / 1e6).toFixed(decimals)}M`;
    }
    if (amount >= 1e3) {
      return `${(amount / 1e3).toFixed(decimals)}K`;
    }
    return amount.toFixed(decimals);
  };

  const handleTradesBodyHover = useCallback(() => {
    setPausedTrades(true);
    lastTradeCount.current = allTrades.length;
  }, [allTrades.length]);

  const handleToggleWalletNotifications = useCallback((walletAddress: string) => {
    const normalizedAddress = walletAddress.toLowerCase();
    const newValue = toggleWalletNotifications(walletAddress);
    setNotificationPrefs(prev => ({ ...prev, [normalizedAddress]: newValue }));

    const walletAddresses = localWallets.map(w => w.address.toLowerCase());
    const allEnabled = !walletAddresses.some(addr => {
      if (addr === normalizedAddress) return !newValue;
      return notificationPrefs[addr] === false;
    });
    setMasterNotificationsEnabled(allEnabled);
  }, [localWallets, notificationPrefs]);

  const handleTradesBodyLeave = useCallback(() => {
    setPausedTrades(false);
    lastTradeCount.current = allTrades.length;
  }, [allTrades.length]);

  const renderLiveTrades = () => {

    const filteredTrades = getFilteredTrades();

    const getQuickbuyAmount = () => quickAmounts.new || '1';

    return (
      <div className="wtw-live-trades">
        <div className="wtw-detail-trades-table">
          <div className="wtw-detail-trades-header">
            <div className="wtw-detail-trades-header-cell wtw-detail-trades-time">
              {pausedTrades && (
                <div className="wtw-trades-pause-icon">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M7 19h2V5H7v14zm8-14v14h2V5h-2z" />
                  </svg>
                </div>
              )}
            </div>
            <div className="wtw-detail-trades-header-cell wtw-detail-trades-account">{t('name')}</div>
            <div className="wtw-detail-trades-header-cell">{t('token')}</div>
            <div
              className="wtw-detail-trades-header-cell"
              style={{ cursor: 'pointer' }}
              onClick={() => setTradeAmountCurrency(prev => prev === 'USD' ? 'MON' : 'USD')}
            >
              {t('amount2')}{tradeAmountCurrency})
            </div>
            <div className="wtw-detail-trades-header-cell">{t('boardMarketCap')}</div>
          </div>
          <div
            className="wtw-detail-trades-body"
            onMouseEnter={handleTradesBodyHover}
            onMouseLeave={handleTradesBodyLeave}
          >
            {filteredTrades.length === 0 ? (
              <div className="wtw-empty-state">
                <div className="wtw-empty-content">
                  <h4>{t('noTradesFound')}</h4>
                </div>
              </div>
            ) : (
              filteredTrades.map((trade: any) => (
                <div
                  key={trade.id}
                  className={`wtw-detail-trades-row ${trade.type === 'buy' ? 'buy' : 'sell'}`}
                  onMouseEnter={() => setHoveredTradeRow(trade.id)}
                  onMouseLeave={() => setHoveredTradeRow(null)}
                >
                  <div className="wtw-detail-trades-col wtw-detail-trades-time">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', color: '#e3e4f0bd', fontWeight: '300' }}>
                      <span>{trade.timestamp ? formatTradeTime(trade.timestamp) : (trade.time || '0s')}</span>
                    </div>
                  </div>

                  <div className="wtw-detail-trades-col wtw-detail-trades-account">
                    <div className="wtw-detail-trades-avatar">
                      <span style={{ fontSize: '15px' }}>
                        {trade.emoji}
                      </span>
                    </div>
                    <div className={`wtw-detail-trades-address ${trade.type === 'sell' ? 'sell' : trade.type === 'buy' ? 'buy' : ''}`}>
                      {trade.walletName}
                    </div>
                  </div>

                  <div className="wtw-detail-trades-col">
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                      onClick={() => {
                        if (trade.tokenAddress) {
                          navigate(`/meme/${trade.tokenAddress}`);
                        }
                      }}
                    >
                      {trade.tokenIcon && (
                        <div
                          style={{ position: 'relative' }}
                          onMouseEnter={(e) => {
                            handleImageHover(trade.id);
                            updatePreviewPosition(e.currentTarget);
                          }}
                          onMouseLeave={handleImageLeave}
                        >
                          <img src={tokenImageUrl(trade.tokenIcon, 100)} className="wtw-asset-icon" alt={trade.tokenName || trade.token} />
                          {trade.launchpad !== 'nadfun' && (
                            <img src={crystal} className="wtw-launchpad-logo crystal" />
                          )}
                        </div>
                      )}
                      <div className="wtw-asset-details">
                        <div className="wtw-asset-ticker">{trade.token}</div>
                      </div>
                    </div>
                  </div>
                  <div
                    className="wtw-detail-trades-col"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setTradeAmountCurrency(prev => prev === 'USD' ? 'MON' : 'USD')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {tradeAmountCurrency === 'MON' && (
                        <img src={monadicon} style={{ width: '14px', height: '14px' }} alt="MON" />
                      )}
                      <span
                        className={[
                          'wtw-detail-trades-amount',
                          trade.type === 'buy' ? 'wtw-amount-buy' : 'wtw-amount-sell'
                        ].join(' ')}
                      >
                        {trade.amount === 0 || isNaN(trade.amount)
                          ? (tradeAmountCurrency === 'USD' ? '$0.00' : '0.00')
                          : (() => {
                            if (tradeAmountCurrency === 'USD') {
                              const usd = monUsdPrice ? trade.amount * monUsdPrice : trade.amount;
                              return '$' + formatAmount(usd, 2);
                            } else {
                              return formatAmount(trade.amount, 2);
                            }
                          })()}
                      </span>
                    </div>
                  </div>

                  <div className="wtw-detail-trades-col">
                    {hoveredTradeRow === trade.id ? (
                      <button
                        className={`wtw-trade-quickbuy-btn ${buyingTrade === trade.id ? 'loading' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const amount = getQuickbuyAmount();
                          handleTradeQuickBuy(trade, amount);
                        }}
                        disabled={buyingTrade === trade.id}
                      >
                        {buyingTrade === trade.id ? (
                          <div className="wtw-quickbuy-spinner" />
                        ) : (
                          <>
                            <img src={lightning} className="wtw-quickbuy-icon" alt={t('boardBuy')} />
                            {getQuickbuyAmount()}
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="wtw-market-cap-value">
                        {trade.marketCap === 0 || isNaN(trade.marketCap)
                          ? '$0.0'
                          : (() => {
                            const usd = monUsdPrice ? trade.marketCap * monUsdPrice : trade.marketCap;
                            return '$' + formatAmount(usd, 1);
                          })()}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {hoveredImage && showPreview && (() => {
          const trade = filteredTrades.find((t: any) => t.id === hoveredImage);
          if (!trade || !trade.tokenIcon) return null;

          return createPortal(
            <div
              className="wtw-image-preview show"
              style={{
                position: 'absolute',
                top: `${previewPosition.top}px`,
                left: `${previewPosition.left}px`,
                zIndex: 9999,
                pointerEvents: 'none',
              }}
            >
              <img
                src={tokenImageUrl(trade.tokenIcon, 100)}
                alt={trade.tokenName || trade.token}
                className="wtw-preview-image"
              />
            </div>,
            document.body
          );
        })()}
      </div>
    );
  };

  return (
    <div className="tracker-container" style={{
      position: 'relative',
      width: '100%',
      height: '100vh',
      maxHeight: '100vh',
      border: 'none',
      borderRadius: 0
    }}>
      <div className="tracker-filters-header">
        <div className="wtw-tabs">
          <button
            className={`wtw-tab ${activeTab === 'wallets' ? 'active' : ''}`}
            onClick={() => setActiveTab('wallets')}
          >
            {t('manager')}
          </button>
          <button
            className={`wtw-tab ${activeTab === 'trades' ? 'active' : ''}`}
            onClick={() => setActiveTab('trades')}
          >
            {t('boardTrades')}
          </button>
          <button
            className={`wtw-tab ${activeTab === 'socials' ? 'active' : ''}`}
            onClick={() => setActiveTab('socials')}
          >
            {t('socials')}
          </button>
        </div>
        {activeTab === 'wallets' && (
          <div className="wtw-master-notification-toggle">
            <Tooltip content={masterNotificationsEnabled ? "Disable all notifications" : "Enable all notifications"}>
              <div className="import-main">

                <button
                  className="wtw-master-notification-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleAllNotifications();
                  }}
                >
                  {masterNotificationsEnabled ? (
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="rgb(235, 112, 112)" stroke="rgb(235, 112, 112)" strokeWidth="1.5">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="1.5">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  )}
                </button>
              </div>
            </Tooltip>
          </div>
        )}
        <div className="wtw-widget-header-right">
          {activeTab === 'wallets' && (
            <div className="wallet-tracker-header">
              <div className="wtw-header-actions">
                <div className="wtw-search-bar">
                  <div className="import-main">
                    <div className="wtw-search">
                      <Search size={14} className="wtw-search-icon" />
                      <input
                        type="text"
                        className="wtw-search-input"
                        placeholder={t('searchByNameOrAddr')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
                <div className="import-main">
                  <button
                    className="wtw-import-button"
                    onClick={() => setShowImportPopup(true)}
                  >
                    {t('import')}
                  </button>
                </div>
                <div className="import-main">
                  <div className="wtw-export-wrapper">
                    <button className="wtw-export-button" onClick={handleExport}>
                      {t('export')}
                    </button>
                    {exportState !== 'idle' && (
                      <div className={`wtw-export-tooltip wtw-export-${exportState}`} role="status">
                        {exportState === 'copied' ? t('copiedToClipboard') : t('copyFailed')}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  className="wtw-add-button"
                  onClick={() => setShowAddWalletModal(true)}
                >
                  {t('addWallet')}
                </button>
              </div>
            </div>
          )}
          {activeTab === 'trades' && (
            <div className="wtw-header-actions">
              <Tooltip content="Live Trade Settings">
                <button className="wtw-header-button" onClick={() => setpopup?.(33)}>
                  <img className="wtw-settings-image" src={settingsicon} alt={t('settings')} />
                </button>
              </Tooltip>
              <Tooltip content="Filters">
                <button className="wtw-header-button" onClick={() => setShowFiltersPopup(true)}>
                  <img src={filtericon} className="wtw-filter-image" />
                </button>
              </Tooltip>
              <div className="explorer-quickbuy-container">
                <img
                  className="explorer-quick-buy-search-icon"
                  src={lightning}
                  alt=""
                />
                <input
                  type="text"
                  placeholder="0.0"
                  value={quickAmounts.new}
                  onChange={(e) =>
                    setQuickAmount('new', e.target.value)
                  }
                  onFocus={handleInputFocus}
                  className="explorer-quickbuy-input"
                />
                <img
                  className="quickbuy-monad-icon"
                  src={monadicon}
                />
                <div className="explorer-preset-controls">
                  <Tooltip content="Edit preset amounts">
                    <button className="explorer-preset-edit" onClick={() => setpopup(37)}>
                      <Settings2 size={13} />
                    </button>
                  </Tooltip>
                  {[1, 2, 3].map((p) => (
                    <Tooltip
                      key={p}
                      offset={35}
                      content={
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <img
                              src={slippage}
                              style={{
                                width: '14px',
                                height: '14px',
                              }}
                              alt={t('slippage2')}
                            />
                            <span>
                              {buyPresets[p]?.slippage || '0'}%
                            </span>
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <img
                              src={gas}
                              style={{
                                width: '14px',
                                height: '14px',
                              }}
                            />
                            <span>
                              {buyPresets[p]?.priority || '0'}{' '}
                            </span>
                          </div>
                        </div>
                      }
                    >
                      <button
                        className={`explorer-preset-pill ${activePresets.new === p ? 'active' : ''}`}
                        onClick={() => setActivePreset('new', p)}
                      >
                        P{p}
                      </button>
                    </Tooltip>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="trackers-mobile-row">
        <div className="wtw-header-actions">
          <div className="wtw-search-bar">
            <div className="wtw-search">
              <Search size={14} className="wtw-search-icon" />
              <input
                type="text"
                className="wtw-search-input"
                placeholder={t('searchByNameOrAddr')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
          <button
            className="wtw-import-button"
            onClick={() => setShowImportPopup(true)}
          >
            {t('import')}
          </button>
          <div className="wtw-export-wrapper">
            <button className="wtw-export-button" onClick={handleExport}>
              {t('export')}
            </button>
            {exportState !== 'idle' && (
              <div className={`wtw-export-tooltip wtw-export-${exportState}`} role="status">
                {exportState === 'copied' ? t('copiedToClipboard') : t('copyFailed')}
              </div>
            )}
          </div>
        </div>
      </div>



      <div className="wtw-content">
        {activeTab === 'wallets' && (
          <div className="tracker-wallet-manager">
            <div style={{ minWidth: '450px', display: 'flex', height: '100%', flexDirection: 'column' }}>
              <div className="tracker-wallets-header" data-wallet-count={filteredWallets.length}>
                <div
                  className={`wtw-wallet-header-cell wtw-wallet-created sortable ${sortBy === 'created' ? 'active' : ''}`}
                  onClick={() => handleSort('created')}
                >
                  {t('created')}
                  <SortArrow sortDirection={sortBy === 'created' ? sortDirection : undefined} />
                </div>
                <div
                  className={`wtw-wallet-header-cell wtw-wallet-profile sortable ${sortBy === 'name' ? 'active' : ''}`}
                  onClick={() => handleSort('name')}
                >
                  {t('name')}
                  <SortArrow sortDirection={sortBy === 'name' ? sortDirection : undefined} />
                </div>
                <div
                  className={`wtw-wallet-header-cell wtw-wallet-balance sortable ${sortBy === 'balance' ? 'active' : ''}`}
                  onClick={() => handleSort('balance')}
                >
                  {t('bal')}
                  <SortArrow sortDirection={sortBy === 'balance' ? sortDirection : undefined} />
                </div>
                <div
                  className={`wtw-wallet-header-cell wtw-wallet-last-active sortable ${sortBy === 'lastActive' ? 'active' : ''}`}
                  onClick={() => handleSort('lastActive')}
                >
                  {t('lastActive')}
                  <SortArrow sortDirection={sortBy === 'lastActive' ? sortDirection : undefined} />
                </div>
                <div
                  className="wtw-wallet-header-cell wtw-wallet-remove sortable"
                  onClick={handleRemoveAll}
                >
                  {t('removeAll')}
                </div>
              </div>

              <div className="wtw-wallets-container">
                {filteredWallets.length === 0 ? (
                  <div className="wtw-empty-state">
                    <div className="wtw-empty-content">
                      <h4>{t('noWalletsFound')}</h4>
                      <p>{t('addAWalletToStartTracking')}</p>
                    </div>
                  </div>
                ) : (
                  filteredWallets.map((wallet) => (
                    <div key={wallet.id} className="tracker-wallet-item">
                      <div className="wtw-wallet-created">
                        <span className="wtw-wallet-created-date">
                          {formatCreatedDate(wallet.createdAt)}
                        </span>
                      </div>

                      <div className="wtw-wallet-profile">
                        <button
                          className="wtw-wallet-avatar wtw-emoji-button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingEmojiWalletId(wallet.id);
                            const rect = e.currentTarget.getBoundingClientRect();
                            setEmojiPickerPosition({
                              top: rect.bottom + window.scrollY + 8,
                              left: rect.left + window.scrollX + rect.width / 2,
                            });
                            setShowEmojiPicker(true);
                          }}
                        >
                          <span className="wtw-wallet-emoji-avatar">{wallet.emoji}</span>
                        </button>
                        <div className="wtw-wallet-name-display">
                          <div className="wtw-wallet-name-container">
                            {editingWallet === wallet.id ? (
                              <input
                                type="text"
                                className="wtw-wallet-name-input"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onBlur={() => saveWalletName(wallet.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveWalletName(wallet.id);
                                  if (e.key === 'Escape') {
                                    setEditingWallet(null);
                                    setEditingName('');
                                  }
                                }}
                                autoFocus
                                onFocus={(e) => e.target.select()}
                                style={{ width: `${editingName.length * 8 + 12}px` }}
                              />
                            ) : (
                              <div className="wtw-wallet-name-display">
                                <span className="wtw-wallet-name">
                                  {wallet.name}
                                </span>
                                <Edit2
                                  size={12}
                                  className="wtw-wallet-name-edit-icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    startEditingWallet(wallet);
                                  }}
                                />
                              </div>
                            )}
                            <div className="wtw-wallet-address">
                              <span className="address">
                                {formatAddress(wallet.address)}
                              </span>
                              <CopyButton textToCopy={wallet.address} style={{stroke: '#e0e3f473'}} />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="wtw-wallet-balance">
                        <img src={monadicon} className="wtw-balance-icon" alt="MON" />
                        <span className="wtw-balance-value">
                          {walletBalances[wallet.address.toLowerCase()] == null
                            ? '—'
                            : walletBalances[wallet.address.toLowerCase()]!.toFixed(2)}
                        </span>
                      </div>
                      <div className="wtw-wallet-last-active">
                        <span className="wtw-wallet-last-active-time">
                          {lastActiveLabel(wallet)}
                        </span>
                      </div>

                      <div className="wtw-wallet-actions">
                        <Tooltip content={notificationPrefs[wallet.address.toLowerCase()] !== false ? "Disable notifications" : "Enable notifications"}>
                          <button
                            className="wtw-wallet-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWalletNotifications(wallet.address);
                            }}
                          >
                            {notificationPrefs[wallet.address.toLowerCase()] !== false ? (
                              <svg viewBox="0 0 24 24" width="16" height="16" fill="rgb(235, 112, 112)" stroke="rgb(235, 112, 112)" strokeWidth="1.5">
                                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                              </svg>
                            ) : (
                              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="1.5">
                                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                              </svg>
                            )}
                          </button>
                        </Tooltip>
                        <Tooltip content="Scan Address">
                          <button
                            className="wtw-wallet-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedWalletAddress(wallet.address);
                            }}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="wtw-action-icon">
                              <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                              <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                              <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                              <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                              <circle cx="12" cy="12" r="1" />
                              <path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0" />
                            </svg>
                          </button>
                        </Tooltip>
                        <Tooltip content="View on Explorer">
                          <a
                            href={`${chainCfg?.explorer}/address/${wallet.address}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="wtw-wallet-action-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                          >
                            <svg
                              className="wtw-action-icon-svg"
                              xmlns="http://www.w3.org/2000/svg"
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                            >
                              <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
                              <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
                            </svg>
                          </a>
                        </Tooltip>

                        <Tooltip content="Delete Wallet">
                          <button
                            className="wtw-wallet-action-btn wtw-delete-button"
                            onClick={(e) => {
                              e.stopPropagation();
                              confirmDeleteWallet(wallet.id);
                            }}
                          >
                            <img src={trash} className="wtw-action-icon" alt={t('delete')} />
                          </button>
                        </Tooltip>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'trades' && renderLiveTrades()}

        {activeTab === 'socials' && (
          <div className="socials-tab">
            <div className="socials-subtabs-row">
              <div className="wtw-tabs">
                <button
                  className={`wtw-tab socials-subtab ${socialsTab === 'alerts' ? 'active' : ''}`}
                  onClick={() => setSocialsTab('alerts')}
                >
                  {t('alerts')}
                </button>
                <button
                  className={`wtw-tab socials-subtab ${socialsTab === 'feed' ? 'active' : ''}`}
                  onClick={() => setSocialsTab('feed')}
                >
                  {t('tweets')}
                </button>
                <button
                  className={`wtw-tab socials-subtab ${socialsTab === 'list' ? 'active' : ''}`}
                  title={t('myListInfo')}
                  onClick={() => setSocialsTab('list')}
                >
                  {t('myList')}
                </button>
                <span title={t('comingSoon')} style={{ display: 'inline-flex', cursor: 'not-allowed' }}>
                  <button
                    className="wtw-tab socials-subtab"
                    disabled
                    style={{ opacity: 0.4, pointerEvents: 'none' }}
                  >
                    {t('topSubscriptions')}
                  </button>
                </span>
              </div>
              {socialsTab === 'list' && (
                <div className="socials-list-actions">
                  {queryIsNew && (
                    <button
                      className="wtw-add-button"
                      onClick={() => {
                        addUser(queryHandle);
                        setHandleQuery('');
                      }}
                    >
                      {t('track')} @{queryHandle}
                    </button>
                  )}
                  <div className="wtw-search socials-handle-search">
                    <Search size={14} className="wtw-search-icon" />
                    <input
                      type="text"
                      className="wtw-search-input"
                      placeholder={t('searchHandle')}
                      value={handleQuery}
                      onChange={(e) => setHandleQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && queryIsNew) {
                          addUser(queryHandle);
                          setHandleQuery('');
                        }
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {socialsTab === 'alerts' && (
              <div className="socials-alerts">
                {alerts.length === 0 ? (
                  <div className="socials-empty">{t('noAlertsYet')}</div>
                ) : (
                  alerts.map((alert) => (
                    <AlertTokenRow
                      key={alert.token.id}
                      token={alert.token}
                      tweet={alert.tweet}
                      displaySettings={displaySettings}
                      monUsdPrice={monUsdPrice}
                      quickbuyAmount={alertQuickAmounts[alert.token.status]}
                      quickbuyAmountSecond={alertQuickAmountsSecond[alert.token.status]}
                      loadingTokens={alertLoadingTokens}
                      handleQuickBuy={handleAlertQuickBuy}
                    />
                  ))
                )}
              </div>
            )}

            {socialsTab === 'feed' && (
              <div className="socials-feed">
                {feedTweets.length === 0 ? (
                  <div className="socials-empty">{t('noTweetsYet')}</div>
                ) : (
                  feedTweets.map((tweet, idx) => (
                    <TweetCard key={`${tweet.tweet.id}-${idx}`} tweet={tweet} />
                  ))
                )}
                <div ref={feedEndRef} />
              </div>
            )}

            {socialsTab === 'list' && (
              <div className="socials-list">
                <div className="socials-list-header">
                  <div className="socials-col-handle">{t('handle')}</div>
                  <div className="socials-col-remove">{t('remove')}</div>
                </div>
                {filteredHandles.map((user) => {
                  return (
                    <div key={user} className="socials-list-row">
                      <div className="socials-col-handle">
                        <a
                          href={`https://x.com/${user}`}
                          target="_blank"
                          rel="noreferrer"
                          className="twitter-alerts-username-link"
                          onClick={(e) => e.stopPropagation()}
                        >
                          @{user}
                        </a>
                      </div>
                      <div className="socials-col-remove">
                        <button
                          className="wtw-wallet-action-btn wtw-delete-button"
                          onClick={() => removeUsers([user])}
                        >
                          <img src={trash} className="wtw-action-icon" alt={t('delete')} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {socialsTab === 'subs' && <div className="socials-empty">{t('comingSoon')}</div>}
          </div>
        )}
      </div>

      {showDeleteAllConfirm && (
        <div className="tracker-modal-backdrop" onClick={() => setShowDeleteAllConfirm(false)}>
          <div className="tracker-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="tracker-modal-header">
              <h3 className="tracker-modal-title">{t('deleteAllWallets')}</h3>
              <button className="tracker-modal-close" onClick={() => setShowDeleteAllConfirm(false)}>
                <img src={closebutton} className="close-button-icon" />
              </button>
            </div>
            <div className="tracker-modal-content">
              <div className="tracker-delete-warning">
                <p>{t('areYouSureYouWantToRemoveAll')}</p>
                <p>{t('thisActionCannotBeUndone')}</p>
              </div>

              <div className="tracker-modal-actions">
                <button
                  className="tracker-delete-confirm-button"
                  onClick={confirmDeleteAll}
                >
                  {t('deleteAllWallets')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="tracker-modal-backdrop" onClick={() => {
          setShowDeleteConfirm(null);
          setDontShowDeleteAgain(false);
        }}>
          <div className="tracker-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="tracker-modal-header">
              <h3 className="tracker-modal-title">{t('deleteWallet')}</h3>
              <button className="tracker-modal-close" onClick={() => {
                setShowDeleteConfirm(null);
                setDontShowDeleteAgain(false);
              }}>
                <img src={closebutton} className="close-button-icon" />
              </button>
            </div>
            <div className="tracker-modal-content">
              <div className="tracker-delete-warning">
                <p>{t('areYouSureYouWantToRemoveThis')}</p>
                <p>{t('thisActionCannotBeUndone')}</p>
              </div>

              <div className="checkbox-row">
                <input
                  type="checkbox"
                  className="tracker-delete-checkbox"
                  id="dontShowDeleteAgain"
                  checked={dontShowDeleteAgain}
                  onChange={(e) => setDontShowDeleteAgain(e.target.checked)}
                />
                <label className="checkbox-label" htmlFor="dontShowDeleteAgain">
                  {t('donTShowThisConfirmationAgain')}
                </label>
              </div>

              <div className="tracker-modal-actions">
                <button
                  className="tracker-delete-confirm-button"
                  onClick={() => handleDeleteWallet(showDeleteConfirm)}
                >
                  {t('deleteWallet')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showFiltersPopup && (
        <LiveTradesFiltersPopup
          onClose={() => setShowFiltersPopup(false)}
          onApply={handleApplyFilters}
          initialFilters={activeFilters}
        />
      )}

      {showImportPopup && (
        <ImportWalletsPopup
          onClose={() => setShowImportPopup(false)}
          onImport={handleImportWallets}
        />
      )}

      {showAddWalletModal && (
        <AddWalletModal
          ownAddresses={ownAddresses}
          onClose={() => setShowAddWalletModal(false)}
          onAdd={handleAddWallet}
          existingWallets={localWallets}
        />
      )}
      {selectedWalletAddress && (
        <TraderPortfolioPopup
          traderAddress={selectedWalletAddress}
          onClose={() => setSelectedWalletAddress(null)}
          tokenList={tokenList}
          marketsData={marketsData}
          onMarketSelect={onMarketSelect}
          setSendTokenIn={setSendTokenIn}
          setpopup={setpopup}
          positions={positions}
          onSellPosition={(position, monAmount) => {
            console.log('Sell position:', position, monAmount);
          }}
          monUsdPrice={monUsdPrice}
          trackedWallets={externalWallets}
          onAddTrackedWallet={(wallet) => {
            const existing = localWallets.findIndex(
              (w) => w.address.toLowerCase() === wallet.address.toLowerCase()
            );

            if (existing >= 0) {
              setLocalWallets(prev => prev.map((w, i) =>
                i === existing ? { ...w, name: wallet.name, emoji: wallet.emoji } : w
              ));
            } else if (!isOwnAddress(wallet.address)) {
              const newWallet: TrackedWallet = {
                id: `wallet-${Date.now()}-${Math.random()}`,
                address: wallet.address,
                name: wallet.name,
                emoji: wallet.emoji,
                balance: 0,
                lastActiveAt: Date.now(),
                createdAt: new Date().toISOString(),
              };
              setNewWalletNotificationPreferences([newWallet]);
              setLocalWallets(prev => [...prev, newWallet]);
            }
          }}
        />
      )}
{showEmojiPicker && emojiPickerPosition && (
  <div
    className="add-wallet-emoji-picker-backdrop"
    onClick={() => {
      setShowEmojiPicker(false);
      setEmojiPickerPosition(null);
      setEditingEmojiWalletId(null);
    }}
  >
    <div
      className="add-wallet-emoji-picker-positioned"
      onClick={(e) => e.stopPropagation()}
      style={{
        top: `${emojiPickerPosition.top}px`,
        left: `${emojiPickerPosition.left}px`,
        transform: 'translateX(-50%)',
      }}
    >
      <EmojiPicker
        onEmojiClick={handleEmojiSelect}
        width={350}
        height={400}
        searchDisabled={false}
        skinTonesDisabled={true}
        previewConfig={{
          showPreview: false,
        }}
        style={{
          backgroundColor: '#000000',
          border: '1px solid rgba(179, 184, 249, 0.2)',
        }}
      />
    </div>
  </div>
)}
    </div>
  );
};

export default Tracker;
