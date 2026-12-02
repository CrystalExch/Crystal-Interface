import { useLanguage } from '../../../../contexts/LanguageContext';
import { X, Edit2 } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import monadicon from '../../../../assets/monadlogo.svg';
import closebutton from '../../../../assets/close_button.png';
import { settings } from '../../../../settings';
import EmojiPicker from 'emoji-picker-react';

import {
  showLoadingPopup,
  updatePopup,
} from '../../../MemeTransactionPopup/MemeTransactionPopupManager';
import { TrenchesPnlChart } from '../../../Portfolio/TrenchesPnlChart';
import './TraderPortfolioPopup.css';
import { createPortal } from 'react-dom';
import { tokenImageUrl } from '../../../../utils/tokenImage';
import { readContracts } from '@wagmi/core';
import { config } from '../../../../wagmi.ts';
import { CrystalDataHelperAbi } from '../../../../abis/CrystalDataHelperAbi.ts';
import { subscribeBackendChannel } from '../../../../utils/backendSocket.ts';
import Overlay from '../../../Loading/LoadingComponent.tsx';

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
  realizedNative?: number;
  unrealizedNative?: number;
  lastPrice?: number;
  source?: 'crystal' | 'nadfun';
  nadfunVersion?: number;
}

interface TraderPortfolioPopupProps {
  traderAddress: string;
  onClose: () => void;
  tokenList: any[];
  marketsData: any[];
  onMarketSelect?: (shareData: any) => void;
  setSendTokenIn?: (token: any) => void;
  setpopup?: (value: number) => void;
  positions?: Position[];
  onSellPosition?: (position: Position, monAmount: string, isPercent: boolean) => void;
  monUsdPrice: number;
  trackedWallets?: any[];
  onAddTrackedWallet?: (wallet: { address: string; name: string; emoji: string }) => void;
  subWallets?: Array<{ address: string; privateKey: string }>;
  walletNames?: { [address: string]: string };
  logout?: () => void;
  handleSellClick?: any;
  address?: string;
  setOpenPortfolioWallet: React.Dispatch<React.SetStateAction<string>>;
  walletTokenBalances: { [address: string]: any };
}

const Tooltip: React.FC<{
  content: string | React.ReactNode;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  offset?: number;
}> = ({ content, children, position = 'top', offset = 5 }) => {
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
        top = rect.top + scrollY - tooltipRect.height - offset;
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

const TraderPortfolioPopup: React.FC<TraderPortfolioPopupProps> = ({
  traderAddress,
  onClose,
  tokenList,
  marketsData,
  onMarketSelect,
  setSendTokenIn,
  setpopup,
  positions=[],
  onSellPosition,
  monUsdPrice,
  trackedWallets,
  onAddTrackedWallet,
  subWallets = [],
  walletNames = {},
  logout,
  handleSellClick,
  address,
  setOpenPortfolioWallet,
  walletTokenBalances
}) => {
  const { t } = useLanguage();

  useEffect(() => {
    if (!traderAddress) return;

    setOpenPortfolioWallet(traderAddress);

    return () => {
      setOpenPortfolioWallet((current) =>
        current === traderAddress ? '' : current
      );
    };
  }, [traderAddress, setOpenPortfolioWallet]);

  const getWalletDisplayName = useCallback(() => {
    const tracked = trackedWallets?.find(
      (w: any) => w.address.toLowerCase() === traderAddress.toLowerCase()
    );
    if (tracked && tracked.name) {
      return { name: tracked.name, emoji: tracked.emoji || '🎯', isTracked: true };
    }

    const subWalletIndex = subWallets.findIndex(
      (w) => w.address.toLowerCase() === traderAddress.toLowerCase()
    );

    if (subWalletIndex !== -1) {
      const subWallet = subWallets[subWalletIndex];
      const name = walletNames[subWallet.address] || `Wallet ${subWalletIndex + 1}`;
      return { name, emoji: '💼', isSubWallet: true };
    }

    return null;
  }, [traderAddress, trackedWallets, subWallets, walletNames]);

  const walletInfo = getWalletDisplayName();

  useEffect(() => {
    if (trackedWallets) {
      const tracked = trackedWallets.find(
        (w: any) => w.address.toLowerCase() === traderAddress.toLowerCase()
      );
      if (tracked) {
        setWalletName(tracked.name || '');
        setSelectedEmoji(tracked.emoji || '🎯');
      } else if (walletInfo?.isSubWallet) {
        setWalletName(walletInfo.name);
        setSelectedEmoji(walletInfo.emoji);
      }
    }
  }, [traderAddress, trackedWallets, walletInfo]);
  const [traderPositions, setTraderPositions] = useState<Position[]>([]);
  const [isLoadingPositions, setIsLoadingPositions] = useState(false);
  const [walletName, setWalletName] = useState('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [selectedEmoji, setSelectedEmoji] = useState('🎯');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiPickerPosition, setEmojiPickerPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'active' | 'history' | 'top100'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const displayTraderPositions = address == traderAddress ? positions : traderPositions

  useEffect(() => {
    if (trackedWallets) {
      const tracked = trackedWallets.find(
        (w: any) => w.address.toLowerCase() === traderAddress.toLowerCase()
      );
      if (tracked) {
        setWalletName(tracked.name || '');
        setSelectedEmoji(tracked.emoji || '🎯');
      }
    }
  }, [traderAddress, trackedWallets]);

  useEffect(() => {
    if (isEditingName && nameInputRef.current) {
      nameInputRef.current.focus();
      nameInputRef.current.select();
    }
  }, [isEditingName]);

  // true once the positions fetch delivered the wallet's mon balance, so the
  // rpc fallback read does not overwrite it
  const nativeFromServerRef = useRef(false);

  // the realized pnl calendar and chart run off one daily series for this
  // wallet, the same endpoint and shape the portfolio page uses
  useEffect(() => {
    if (!traderAddress) {
      setDailyPnl({});
      setDailyPnlLoading(false);
      return;
    }
    const ac = new AbortController();
    setDailyPnlLoading(true);
    (async () => {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const res = await fetch(
          `${settings.backend}/portfolio/${traderAddress}/daily?days=365&tz=${encodeURIComponent(tz)}`,
          { signal: ac.signal }
        );
        if (!res.ok) return;
        const body = await res.json();
        const merged: Record<string, {
          realized: number; buyVolume: number; sellVolume: number;
          trades: number; buyCount: number; sellCount: number;
        }> = {};
        for (const row of body?.rows ?? []) {
          merged[row.day] = {
            realized: Number(row.realized_pnl_native ?? 0) / 1e18,
            buyVolume: Number(row.buy_volume_native ?? 0) / 1e18,
            sellVolume: Number(row.sell_volume_native ?? 0) / 1e18,
            trades: Number(row.trade_count ?? 0),
            buyCount: Number(row.buy_count ?? 0),
            sellCount: Number(row.sell_count ?? 0),
          };
        }
        setDailyPnl(merged);
      } catch {
        // an aborted or failed load leaves the previous series in place
      } finally {
        if (!ac.signal.aborted) setDailyPnlLoading(false);
      }
    })();
    return () => ac.abort();
  }, [traderAddress]);

  const navigate = useNavigate();
  const [isBlurred] = useState(false);
  const [amountMode, setAmountMode] = useState<'MON' | 'USD'>('MON');
  const [tokenImageErrors, setTokenImageErrors] = useState<Record<string, boolean>>({});
  const [showPNLCalendar, setShowPNLCalendar] = useState(false);
  const [currentCalendarDate, setCurrentCalendarDate] = useState(new Date());
  const [dailyPnl, setDailyPnl] = useState<Record<string, {
    realized: number; buyVolume: number; sellVolume: number;
    trades: number; buyCount: number; sellCount: number;
  }>>({});
  const [dailyPnlLoading, setDailyPnlLoading] = useState(false);
  const [pnl24h, setPnl24h] = useState<{ realized: number; unrealized: number } | null>(null);
  const [totalAccountValue, setTotalAccountValue] = useState<number | null>(null);
  const [traderMonBalance, setTraderMonBalance] = useState(0);
  const userPositionsWsAtRef = useRef<number>(0);
  const userPositionsRowsRef = useRef<Map<string, any>>(new Map());
  const memePositionsSnapRef = useRef<string>('');

  useEffect(() => {
    if (!traderAddress) { setPnl24h(null); return; }
    const wallets = [String(traderAddress).toLowerCase()];

    const rows = userPositionsRowsRef.current;
    rows.clear();

    const unsub = address?.toLowerCase() === traderAddress.toLowerCase() ? () => { } : subscribeBackendChannel('portfolio', 'user_positions', (msg: any) => {
      // the viewer's own wallet shares this socket, so a frame can carry both wallets'
      // rows: keep the trader's rather than judging the frame by its first row
      const trader = traderAddress.toLowerCase();
      const upserts: any[] = (Array.isArray(msg.upserts) ? msg.upserts : [])
        .filter((r: any) => String(r?.address ?? '').toLowerCase() === trader);
      const gone: string[] = (Array.isArray(msg.removed) ? msg.removed : [])
        .filter((k: any) => String(k ?? '').toLowerCase().startsWith(`${trader}:`));
      if (msg.kind === 'snapshot') rows.clear();
      else if (upserts.length === 0 && gone.length === 0) return;
      // only a row that actually moved means a trade landed. the first frame is
      // the baseline, and a reconnect re-sends rows we already hold unchanged
      const now = Math.floor(Date.now() / 1000);
      const touched: Record<string, number> = {};
      upserts.forEach((r: any) => {
        const key = `${String(r.address ?? '').toLowerCase()}:${String(r.token ?? '').toLowerCase()}`;
        const tok = String(r.token ?? '').toLowerCase();
        const prev = rows.get(key);
        // an open position's row changes on every price tick because its
        // unrealized pnl is live, so compare only what a trade can move
        const fingerprint = (x: any) => !x ? '' : [
          x.trade_count, x.balance_token, x.token_bought, x.token_sold,
          x.native_spent, x.native_received,
        ].join('|');
        rows.set(key, r);
      });

      gone.forEach((k: any) => rows.delete(String(k ?? '').toLowerCase()));
      const byToken = new Map<string, any>();
      rows.forEach((r: any) => {
        const tokenId = String(r.token ?? '').toLowerCase();
        if (!tokenId) return;
        if (!byToken.has(tokenId)) {
          byToken.set(tokenId, {
            tokenId: r.token,
            symbol: r.symbol,
            name: r.name,
            metadataCID: r.metadata_cid,
            imageUrl: r.metadata_cid || '',
            boughtTokens: 0,
            soldTokens: 0,
            spentNative: 0,
            receivedNative: 0,
            remainingTokens: 0n,
            lastPrice: 0,
            market: r.market ?? '',
            core: r.core,
            source: r.source === 1 ? 'nadfun' : 'crystal',
            nadfunVersion: r.source === 1 ? Number(r.nadfunVersion ?? 1) : 0,
            pnlNative: 0,
            realizedNative: 0,
            unrealizedNative: 0,
          });
        }
        const agg = byToken.get(tokenId);
        agg.boughtTokens += Number(r.token_bought ?? 0) / 1e18;
        agg.soldTokens += Number(r.token_sold ?? 0) / 1e18;
        agg.spentNative += Number(r.native_spent ?? 0) / 1e18;
        agg.receivedNative += Number(r.native_received ?? 0) / 1e18;
        agg.remainingTokens += BigInt(r.balance_token ?? 0);
        agg.pnlNative += Number(r.total_pnl_native ?? 0) / 1e18;
        agg.realizedNative += Number(r.realized_pnl_native ?? 0) / 1e18;
        agg.lastTradeTs = Number(r.last_trade_ts ?? 0);
        agg.unrealizedNative += Number(r.unrealized_pnl_native ?? 0) / 1e18;
        const lp = Number(r.last_price_native ?? 0);
        if (lp) agg.lastPrice = lp;
        if (r.market) agg.market = r.market;
      });

      const all = Array.from(byToken.values()).map((pos: any) => ({
        ...pos,
        remainingPct: pos.boughtTokens > 0
          ? ((Number(pos.remainingTokens ?? 0) / 1e18) / pos.boughtTokens) * 100
          : 100,
      }));
      const sorted = all.sort((a: any, b: any) => Number(b.remainingTokens - a.remainingTokens));

      userPositionsWsAtRef.current = Date.now();
      const snap = JSON.stringify(sorted.map((p) => [p.tokenId, String(p.remainingTokens), Math.round((p.pnlNative || 0) * 1e6)]));
      if (memePositionsSnapRef.current !== snap) {
        memePositionsSnapRef.current = snap;
        setTraderPositions(sorted);
      }
    }, wallets);

    let cancelled = false;
    setIsLoadingPositions(true);
    (async () => {
      try {
        const res = await fetch(`${settings.backend}/user?addresses=${traderAddress.toLowerCase()}&merged=1`);
        if (!res.ok) throw new Error('summary unavailable');
        const body = await res.json();
        const sum = body?.merged?.summary;
        if (cancelled || !sum) return;
        if (sum.native_balance != null) {
          nativeFromServerRef.current = true;
          setTraderMonBalance(Number(sum.native_balance) / 1e18);
        }
        else {
          try {
            const reads = await readContracts(config, {
              contracts: [{
                abi: CrystalDataHelperAbi,
                address: settings.chainConfig[activechain].balancegetter as `0x${string}`,
                functionName: 'batchBalanceOf',
                args: [traderAddress as `0x${string}`, [settings.chainConfig[activechain].eth as `0x${string}`]],
              }],
            }) as any[];
            const monAmount = Number(reads[0].result[0]) / 1e18;
            setTraderMonBalance(monAmount);
          } catch (err) {
            console.warn('Failed to fetch spectator balance', err);
            setTraderMonBalance(0);
          }
        }

        const positions = body?.merged?.positions.map((p: any) => {
          const boughtTokens = Number(p.token_bought ?? 0) / 1e18;
          const soldTokens = Number(p.token_sold ?? 0) / 1e18;
          const spentNative = Number(p.native_spent ?? 0) / 1e18;
          const receivedNative = Number(p.native_received ?? 0) / 1e18;
          const balance = Number(p.balance_token ?? 0) / 1e18;
          const balanceNative = Number(p.balance_native ?? 0) / 1e18;

          // prefer the server's pnl and price, computed on the indexer's cost
          // basis; the local received-minus-spent fallback marks holders as losses
          const lastPrice = Number(p.last_price_native ?? 0) || (balance > 0 ? balanceNative / balance : 0);
          const pnlNative = p.total_pnl_native != null
            ? Number(p.total_pnl_native) / 1e18
            : (receivedNative - spentNative) + balance * lastPrice;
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
            remainingTokens: BigInt(p.balance_token ?? 0),
            lastPrice,
            remainingPct,
            pnlNative,
            lastTradeTs: Number(p.last_trade_ts ?? 0),
            realizedNative: p.realized_pnl_native != null ? Number(p.realized_pnl_native) / 1e18 : undefined,
            unrealizedNative: p.unrealized_pnl_native != null ? Number(p.unrealized_pnl_native) / 1e18 : undefined,
            core: p.core,
            source: (Number(p.source) === 1 ? 'nadfun' : 'crystal') as 'crystal' | 'nadfun',
            nadfunVersion: Number(p.source) === 1 ? Number(p.nadfun_version ?? 1) : 0,
          };
        });

        const sorted = positions.sort((a: any, b: any) => (b.pnlNative ?? 0) - (a.pnlNative ?? 0));
        setTraderPositions(sorted);
        setPnl24h({
          realized: Number(sum.realized_pnl_24h_native ?? 0) / 1e18,
          unrealized: Number(sum.unrealized_pnl_24h_native ?? 0) / 1e18,
        });
      } catch {
        if (!cancelled) {
          setTraderPositions([]);
          setPnl24h(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPositions(false);
        }
      }
    })();
    return () => { cancelled = true; unsub(); };
  }, [traderAddress, address, activechain]);

  const tabFilteredPositions = activeTab === 'active'
    ? displayTraderPositions.filter(p => Number(p.remainingTokens) > 0).sort((a, b) => Number(b.remainingTokens) * (b.lastPrice || 0) - Number(a.remainingTokens) * (a.lastPrice || 0))
    : activeTab === 'history'
      ? displayTraderPositions.filter(p => Number(p.remainingTokens) == 0).sort((a, b) => Number(b?.lastTradeTs ?? 0) - Number(a?.lastTradeTs ?? 0))
      : activeTab === 'top100'
        ? displayTraderPositions
          .filter(p => Number(p.remainingTokens) == 0)
          .sort((a, b) => (b.pnlNative ?? 0) - (a.pnlNative ?? 0))
          .slice(0, 100)
        : [];

  const displayedPositions = tabFilteredPositions.filter(p => {
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();
    const matchesSymbol = p.symbol?.toLowerCase().includes(query);
    const matchesName = p.name?.toLowerCase().includes(query);
    const matchesAddress = p.tokenId.toLowerCase().includes(query);

    return matchesSymbol || matchesName || matchesAddress;
  });

  const handleNameSubmit = () => {
    if (walletName.trim() && onAddTrackedWallet) {
      onAddTrackedWallet({
        address: traderAddress,
        name: walletName.trim(),
        emoji: selectedEmoji,
      });
      setIsEditingName(false);
    }
  };

  const handleNameBlur = () => {
    if (walletName.trim()) {
      handleNameSubmit();
    } else {
      setIsEditingName(false);
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleNameSubmit();
    } else if (e.key === 'Escape') {
      setIsEditingName(false);
      if (trackedWallets) {
        const tracked = trackedWallets.find(
          (w: any) => w.address.toLowerCase() === traderAddress.toLowerCase()
        );
        if (tracked) {
          setWalletName(tracked.name || '');
        }
      }
    }
  };
  const handleEmojiSelect = (emojiData: any) => {
    setSelectedEmoji(emojiData.emoji);
    setShowEmojiPicker(false);
    setEmojiPickerPosition(null);

    if (walletName.trim() && onAddTrackedWallet) {
      onAddTrackedWallet({
        address: traderAddress,
        name: walletName.trim(),
        emoji: emojiData.emoji,
      });
    }
  };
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

  useEffect(() => {
    const positionsValue = displayTraderPositions.reduce((sum, p) => {
      return sum + (Number(p.remainingTokens) / 1e18 * (p.lastPrice || 0));
    }, 0);
    setTotalAccountValue((Number(walletTokenBalances?.[traderAddress]?.[settings.chainConfig[activechain]?.eth] ?? 0) / 1e18 + positionsValue) * monUsdPrice);
  }, [traderMonBalance, monUsdPrice, displayTraderPositions]);
  
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const totalUnrealizedPnlNative = displayTraderPositions?.reduce((sum, p) => {
    if (p.unrealizedNative != null) return sum + p.unrealizedNative;
    if (Number(p.remainingTokens) > 0 && p.boughtTokens > 0) {
      const unrealizedValue = Number(p.remainingTokens) / 1e18 * (p.lastPrice || 0);
      const spentOnRemaining = (Number(p.remainingTokens) / 1e18 / p.boughtTokens) * p.spentNative;
      return sum + (unrealizedValue - spentOnRemaining);
    }
    return sum;
  }, 0) || 0;
  const totalUnrealizedPnlUsd = totalUnrealizedPnlNative * monUsdPrice;
  const unrealizedClass = totalUnrealizedPnlNative >= 0 ? 'positive' : 'negative';
  const unrealizedSign = totalUnrealizedPnlNative >= 0 ? '+' : '-';

  const totalRealizedPnlNative = displayTraderPositions?.reduce((sum, p) => {
    if (p.realizedNative != null) return sum + p.realizedNative;
    if (Number(p.remainingTokens) == 0) return sum + (p.receivedNative - p.spentNative);
    if (p.boughtTokens > 0) {
      const soldPortion = p.soldTokens / p.boughtTokens;
      return sum + (p.receivedNative - p.spentNative * soldPortion);
    }
    return sum;
  }, 0) || 0;
  const totalRealizedPnlUsd = totalRealizedPnlNative * monUsdPrice;
  const realized24hUsd = (pnl24h?.realized ?? 0) * monUsdPrice;
  const unrealized24hUsd = (pnl24h?.unrealized ?? 0) * monUsdPrice;
  const realized24hClass = realized24hUsd >= 0 ? 'positive' : 'negative';
  const realized24hSign = realized24hUsd >= 0 ? '+' : '-';
  const unrealized24hClass = unrealized24hUsd >= 0 ? 'positive' : 'negative';
  const unrealized24hSign = unrealized24hUsd >= 0 ? '+' : '-';
  const realizedClass = totalRealizedPnlNative >= 0 ? 'positive' : 'negative';
  const realizedSign = totalRealizedPnlNative >= 0 ? '+' : '-';

  const pnlRanges = displayTraderPositions?.reduce((ranges, p) => {
    if (p.spentNative === 0) return ranges;

    const pnlPercentage = (p.pnlNative / p.spentNative) * 100;

    if (pnlPercentage > 500) {
      ranges.over500++;
    } else if (pnlPercentage >= 200) {
      ranges.range200to500++;
    } else if (pnlPercentage >= 0) {
      ranges.range0to200++;
    } else if (pnlPercentage >= -50) {
      ranges.range0toNeg50++;
    } else {
      ranges.underNeg50++;
    }

    if (pnlPercentage >= 0) {
      ranges.profitable++;
    } else {
      ranges.unprofitable++;
    }

    return ranges;
  }, {
    over500: 0,
    range200to500: 0,
    range0to200: 0,
    range0toNeg50: 0,
    underNeg50: 0,
    profitable: 0,
    unprofitable: 0
  }) || {
    over500: 0,
    range200to500: 0,
    range0to200: 0,
    range0toNeg50: 0,
    underNeg50: 0,
    profitable: 0,
    unprofitable: 0
  };

  const totalPositions = pnlRanges.profitable + pnlRanges.unprofitable;
  const profitablePercentage = totalPositions > 0 ? (pnlRanges.profitable / totalPositions) * 100 : 50;
  const unprofitablePercentage = totalPositions > 0 ? (pnlRanges.unprofitable / totalPositions) * 100 : 50;

  return (
    <div className="trader-popup-backdrop" onClick={handleBackdropClick}>
      <div className="trader-popup-container">
        <div className="trader-popup-header">
          <div className="trader-popup-title">
            <div className="trader-address-container">
              {traderAddress == address ? (<div className="rename-track-button you">Portfolio</div>) : 
              isEditingName ? (
                <div className="trader-name-input-container">
                  <span className="trader-emoji-preview">{selectedEmoji}</span>
                  <input
                    ref={nameInputRef}
                    type="text"
                    className="trader-name-input"
                    value={walletName}
                    onChange={(e) => setWalletName(e.target.value)}
                    onKeyDown={handleNameKeyDown}
                    onBlur={handleNameBlur}
                    placeholder=""
                    autoFocus
                  />
                </div>
              ) : walletName || walletInfo ? (
                <div className="trader-name-display">
                  <button
                    className="trader-emoji-button"
                    onClick={(e) => {
                      if (walletInfo?.isSubWallet) return;

                      if (!showEmojiPicker) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setEmojiPickerPosition({
                          top: rect.bottom + window.scrollY + 8,
                          left: rect.left + window.scrollX + rect.width / 2,
                        });
                      }
                      setShowEmojiPicker(!showEmojiPicker);
                    }}
                    disabled={walletInfo?.isSubWallet}
                  >
                    {walletInfo?.emoji || selectedEmoji}
                  </button>
                  <span
                    className="trader-wallet-name"
                    onClick={() => {
                      if (!walletInfo?.isSubWallet) {
                        setIsEditingName(true);
                      }
                    }}
                    style={{
                      cursor: walletInfo?.isSubWallet ? 'default' : 'pointer'
                    }}
                  >
                    {walletInfo?.name || walletName}
                  </span>
                </div>
              ) : (
                <div
                  className="rename-track-button"
                  onClick={() => setIsEditingName(true)}
                >
                  <span>{t('renameToTrack')}</span>
                  <Edit2
                    size={12}
                    className="rename-track-edit-icon"
                  />
                </div>
              )}
              <span className="trader-address"
                onClick={(e) => {
                  e.stopPropagation();
                  copyToClipboard(traderAddress, 'Wallet address copied');
                }}
                style={{ cursor: 'pointer' }}>
                {traderAddress}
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
              </span>
            </div>
          </div>
          <div className="trader-portfolio-popup-actions">
            {traderAddress == address && (
              <Tooltip content="Disconnect">
                <button
                  className="popup-disconnect-button"
                  onClick={() => {
                    logout?.()
                  }}
                >
                  <svg
                    className="disconnect-icon"
                    viewBox="0 0 24 24"
                    width="24"
                    height="24"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                    <polyline points="16 17 21 12 16 7"></polyline>
                    <line x1="21" y1="12" x2="9" y2="12"></line>
                  </svg>
                </button>
              </Tooltip>
            )}

            <button className="trader-popup-close" onClick={onClose}>
              <img src={closebutton} className="close-button-icon" alt={t('close')} />
            </button>
          </div>
        </div>

        <div className="trader-popup-content">
          <div className="trenches-top-section">
            <div className="trenches-balance-section">
              <h3 className="trenches-balance-title">{t('balance3')}</h3>
              <div>
                <div className="trenches-balance-item">
                  <div className="trenches-balance-label">{t('totalValue2')}</div>
                  <div className={`trenches-balance-value ${isBlurred ? 'blurred' : ''}`}>
                    <span className="wallet-dropdown-value">
                      ${formatNumberWithCommas(totalAccountValue || 0, 2)}
                    </span>
                  </div>
                </div>
                <div className="trenches-balance-item">
                  <div className="trenches-balance-label">{t('unrealizedPnl24h')}</div>
                  <div className={`trenches-balance-value-small ${unrealized24hClass} ${isBlurred ? 'blurred' : ''}`}>
                    {unrealized24hSign}${formatNumberWithCommas(Math.abs(unrealized24hUsd), 2)}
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
                  onClick={() => setShowPNLCalendar(true)}
                >
                  <svg fill="#cfcfdfff" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="18" height="18">
                    <path d="M 8 8 L 8 20 L 56 20 L 56 8 L 46 8 L 46 9 C 46 10.657 44.657 12 43 12 C 41.343 12 40 10.657 40 9 L 40 8 L 24 8 L 24 9 C 24 10.657 22.657 12 21 12 C 19.343 12 18 10.657 18 9 L 18 8 L 8 8 z M 8 22 L 8 56 L 56 56 L 56 24 L 52 23.832031 L 52 45 C 52 47 47 47 47 47 C 47 47 47 52 44 52 L 12 52 L 12 22.167969 L 8 22 z M 19 29 L 19 35 L 25 35 L 25 29 L 19 29 z M 29 29 L 29 35 L 35 35 L 35 29 L 29 29 z M 39 29 L 39 35 L 45 35 L 45 29 L 39 29 z M 19 39 L 19 45 L 25 45 L 25 39 L 19 39 z M 29 39 L 29 45 L 35 45 L 35 39 L 29 39 z M 39 39 L 39 45 L 45 45 L 45 39 L 39 39 z" />
                  </svg>
                </button>
              </div>
              <div className="trenches-pnl-chart">
                {dailyPnlLoading
                  ? <Overlay isVisible={true} bgcolor="rgb(6,6,6)" height={25} maxLogoHeight={100} />
                  : <TrenchesPnlChart dailyPnl={dailyPnl} monUsdPrice={monUsdPrice} />}
              </div>
            </div>

            <div className="trenches-performance-section">
              <div className="trenches-performance-header">
                <h3 className="trenches-performance-title">{t('performance')}</h3>
              </div>
              {(() => {
                const totalPositions = displayTraderPositions.length;
                const activePositionsCount = displayTraderPositions.filter(p => p.remainingTokens > 0).length;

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
                {[
                  { label: '>500%', count: pnlRanges.over500, color: 'rgb(67, 254, 154)' },
                  { label: '200% - 500%', count: pnlRanges.range200to500, color: 'rgb(67, 254, 154)' },
                  { label: '0% - 200%', count: pnlRanges.range0to200, color: 'rgb(67, 254, 154)' },
                  { label: '-50% - 0%', count: pnlRanges.range0toNeg50, color: 'rgb(247, 127, 125)' },
                  { label: '<-50%', count: pnlRanges.underNeg50, color: 'rgb(247, 127, 125)' }
                ].map((range, index) => (
                  <div key={index} className="trenches-performance-range">
                    <span className="trenches-performance-range-label">
                      <span style={{
                        display: 'inline-block',
                        width: '9px',
                        height: '9px',
                        borderRadius: '50%',
                        backgroundColor: range.color,
                        opacity: range.count > 0 ? 1 : 0.25
                      }}></span>
                      {range.label}
                    </span>
                    <span className="trenches-performance-range-count">
                      {range.count}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pnl-calendar-ratio-container">
                <div
                  className="pnl-calendar-ratio-buy"
                  style={{ flex: profitablePercentage }}
                ></div>
                <div
                  className="pnl-calendar-ratio-sell"
                  style={{ flex: unprofitablePercentage }}
                ></div>
              </div>
            </div>
          </div>

          <div className="trader-trenches-activity-section">
            <div className="trenches-activity-header">
              <div className="trenches-activity-tabs">
                <button
                  className={`trenches-activity-tab ${activeTab === 'active' ? 'active' : ''}`}
                  onClick={() => setActiveTab('active')}
                >
                  {t('activePositions')}
                </button>
                <button
                  className={`trenches-activity-tab ${activeTab === 'history' ? 'active' : ''}`}
                  onClick={() => setActiveTab('history')}
                >
                  {t('history')}
                </button>
                <button
                  className={`trenches-activity-tab ${activeTab === 'top100' ? 'active' : ''}`}
                  onClick={() => setActiveTab('top100')}
                >
                  {t('top100')}
                </button>
              </div>
              <div className="trenches-activity-filters">
                <input
                  type="text"
                  placeholder={t('searchByNameOrAddress')}
                  className="trenches-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="meme-oc-section-content" data-section="positions">
              <div className={`meme-oc-header ${activeTab === 'active' ? '' : 'meme-oc-header-5-col'}`}>
                <div className="meme-oc-header-cell">{t('token')}</div>
                <div className="meme-oc-header-cell clickable">{t('boardBought')}</div>
                <div className="meme-oc-header-cell">{t('boardSold')}</div>
                {activeTab === 'active' && <div className="meme-oc-header-cell">{t('remaining')}</div>}
                <div className="meme-oc-header-cell">PnL</div>
                <div className="meme-oc-header-cell">{t('actions')}</div>
              </div>
              <div className="meme-oc-items">
                {isLoadingPositions ? (
                  <>
                    {Array.from({ length: 5 }).map((_, index) => (
                      <div key={`skeleton-${index}`} className="meme-portfolio-oc-item trader-portfolio-skeleton-item">
                        <div className="meme-oc-cell">
                          <div className="oc-meme-wallet-info">
                            <div className="meme-portfolio-token-info">
                              <div className="meme-portfolio-token-icon-container">
                                <div className="meme-portfolio-token-icon trader-portfolio-skeleton-icon"></div>
                              </div>
                              <span className="portfolio-meme-wallet-address">
                                <span className="meme-token-symbol-portfolio trader-portfolio-skeleton-text trader-portfolio-skeleton-text-short"></span>
                                <span className="meme-token-name-portfolio trader-portfolio-skeleton-text trader-portfolio-skeleton-text-long"></span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <div className="meme-trade-info">
                            <div className="meme-ordercenter-info">
                              <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-medium"></span>
                            </div>
                            <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-short"></span>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <div className="meme-trade-info">
                            <div className="meme-ordercenter-info">
                              <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-medium"></span>
                            </div>
                            <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-short"></span>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <div className="meme-ordercenter-info">
                            <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-long"></span>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <div className="meme-ordercenter-info">
                            <span className="trader-portfolio-skeleton-text trader-portfolio-skeleton-text-long"></span>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          <div className="trader-portfolio-skeleton-button"></div>
                        </div>
                      </div>
                    ))}
                  </>
                ) : displayedPositions.length === 0 ? (
                  <div className="meme-oc-empty">
                    {searchQuery.trim()
                      ? 'No positions match your search'
                      : activeTab === 'active'
                        ? 'No active positions'
                        : activeTab === 'history'
                          ? 'No trading history'
                          : 'No positions yet'
                    }
                  </div>
                ) : (
                  displayedPositions.map((p) => {
                    const tokenShort = p.symbol || `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}`;

                    return (
                      <div key={p.tokenId} className={`meme-portfolio-oc-item ${activeTab === 'active' ? '' : 'meme-portfolio-oc-item-5-col'}`}>
                        <div className="meme-oc-cell">
                          <div className="oc-meme-wallet-info">
                            <div className="meme-portfolio-token-info">
                              <div className="meme-portfolio-token-icon-container">
                                {p.imageUrl && !tokenImageErrors[p.tokenId] ? (
                                  <img
                                    src={tokenImageUrl(p.imageUrl, 100)}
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
                                <div className={`portfolio-launchpad-indicator`}>
                                  <svg width="10" height="10" viewBox="0 0 32 32" className="header-launchpad-logo" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <defs>
                                      <linearGradient id="nadfun" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="#7C55FF" stopOpacity="1" />
                                        <stop offset="100%" stopColor="#AD5FFB" stopOpacity="1" />
                                      </linearGradient>
                                    </defs>
                                    <path fill="url(#nadfun)" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
                                  </svg>
                                </div>
                              </div>
                              <span
                                className="portfolio-meme-wallet-address portfolio-meme-clickable-token"
                                onClick={() => {
                                  navigate(`/meme/${p.tokenId}`);
                                  onClose();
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
                        {activeTab === 'active' && (
                          <div className="meme-oc-cell">
                            <div className="meme-remaining-info">
                              <div className="meme-remaining-container">
                                <span className={`meme-remaining ${isBlurred ? 'blurred' : ''}`}>
                                  <img src={monadicon} className="meme-portfolio-monad-icon" />
                                  {fmt(Number(p.remainingTokens) / 1e18 * (p.lastPrice || 0))}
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
                        )}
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
                                  : '0.0'}
                                %)
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="meme-oc-cell">
                          {traderAddress == address && activeTab === 'active' ? (
                            <button
                              className="meme-action-btn"
                              onClick={() => handleSellClick(p)}
                            >
                              {t('boardSell')}
                            </button>
                          ) : (
                          <button
                            className="share-pnl-btn"
                            disabled
                            onClick={() => {
                              const shareData = {
                                tokenAddress: p.tokenId,
                                tokenSymbol: p.symbol || 'Unknown',
                                tokenName: p.name || 'Unknown Token',
                                userAddress: traderAddress,
                                externalUserStats: {
                                  balance: p.remainingTokens,
                                  amountBought: p.boughtTokens,
                                  amountSold: p.soldTokens,
                                  valueBought: p.spentNative,
                                  valueSold: p.receivedNative,
                                  valueNet: p.pnlNative,
                                },
                                currentPrice: p.lastPrice || 0,
                              };

                              if (onMarketSelect) {
                                onMarketSelect(shareData);
                              }

                              if (setpopup) {
                                setpopup(27);
                              }
                            }}
                          >
                            <Tooltip content="Share PnL">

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
                            </Tooltip>
                          </button>
                          )}
                          {/* <button
                            className="share-pnl-btn"
                            disabled
                            onClick={() => {
                              const shareData = {
                                tokenAddress: p.tokenId,
                                tokenSymbol: p.symbol || 'Unknown',
                                tokenName: p.name || 'Unknown Token',
                                userAddress: traderAddress,
                                externalUserStats: {
                                  balance: p.remainingTokens,
                                  amountBought: p.boughtTokens,
                                  amountSold: p.soldTokens,
                                  valueBought: p.spentNative,
                                  valueSold: p.receivedNative,
                                  valueNet: p.pnlNative,
                                },
                                currentPrice: p.lastPrice || 0,
                              };

                              if (onMarketSelect) {
                                onMarketSelect(shareData);
                              }

                              if (setpopup) {
                                setpopup(27);
                              }
                            }}
                          >
                            <Tooltip content="Share PnL">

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
                            </Tooltip>
                          </button> */}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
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
                    <div className="pnl-calendar-total"></div>
                    <button className="pnl-calendar-close" onClick={() => setShowPNLCalendar(false)}>
                      <img src={closebutton} className="close-button-icon" alt={t('close')} />
                    </button>
                  </div>
                </div>
                {(() => {
                  // the summary bar covers the month on screen, so paging back
                  // reports that month rather than a lifetime figure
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
                          <Tooltip key={`day-${day}`} content={`${dayData?.trades ?? 0} trades`} offset={-20}>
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
                    let bestStreak = 0, run = 0;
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
      </div>

      {showEmojiPicker && emojiPickerPosition && (
        <div
          className="add-wallet-emoji-picker-backdrop"
          onClick={() => {
            setShowEmojiPicker(false);
            setEmojiPickerPosition(null);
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

export default TraderPortfolioPopup;
