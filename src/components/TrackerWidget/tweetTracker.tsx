import { useLanguage } from '../../contexts/LanguageContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { settings } from '../../settings';
import { useSignMessage } from 'wagmi';
import { ensureTrackerKey, readStoredTrackerKey } from '../../utils/trackerKey';
import { TokenCardBase, DisplaySettings } from '../SpectraWidget/SpectraWidget';
import { CrystalRouterAbi } from '../../abis/CrystalRouterAbi';
import { NadFunAbi } from '../../abis/NadFun';
import { zeroXAbi } from '../../abis/zeroXAbi';
import { zeroXActionsAbi } from '../../abis/zeroXActionsAbi';
import { encodeFunctionData } from 'viem';
import { loadBuyPresets } from '../../utils/presetManager';


export const trackApiUrl = () => `${settings.backend.replace(/\/+$/, '')}/x/track`;
export const myTrackApiUrl = (key: string) => `${settings.backend.replace(/\/+$/, '')}/x/track/${key}`;
export const trackSocketUrl = () =>
  `${settings.backend.replace(/^http/, 'ws').replace(/\/+$/, '')}/x/ws`;
const tokensApiUrl = () => `${settings.backend.replace(/\/+$/, '')}/tokens`;
const tweetsApiUrl = (handles: string[], limit = 50) =>
  `${settings.backend.replace(/\/+$/, '')}/x/tweets?usernames=${encodeURIComponent(handles.join(','))}&limit=${limit}`;

const ALERT_HANDLES_CAP = 100;
const RESERVED_X_PATHS = ['i', 'intent', 'home', 'search', 'share', 'hashtag', 'explore'];

export interface AlertToken {
  id: string;
  symbol: string;
  name: string;
  image: string;
  dev: string;
  status: 'new' | 'graduating' | 'graduated';
  source: 'crystal' | 'nadfun';
  nadfunVersion: number;
  created: number;
  price: number;
  marketCap: number;
  volume24h: number;
  holders: number;
  proTraders: number;
  change24h: number;
  devHolding: number;
  top10Holding: number;
  sniperHolding: number;
  insiderHolding: number;
  buyTransactions: number;
  sellTransactions: number;
  globalFeesPaid: number;
  graduatedTokens: number;
  launchedTokens: number;
  bondingPercentage: number;
  twitterHandle: string;
  website: string;
  telegramHandle: string;
  discordHandle: string;
}

export interface AlertItem {
  token: AlertToken;
  tweet: TweetData;
}

const twitterHandleFromUrl = (url?: string | null): string | null => {
  const m = String(url || '').match(
    /^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/(@?[A-Za-z0-9_]{1,15})(?:[/?].*)?$/
  );
  const handle = m?.[1]?.replace(/^@/, '');
  return handle && !RESERVED_X_PATHS.includes(handle.toLowerCase()) ? handle : null;
};

export interface TweetData {
  type: 'tweet' | 'retweet' | 'reply' | 'quote';
  username: string;
  tweet: {
    id: string;
    text: string;
    created_at: string;
    url: string;
    metrics: {
      reply_count: number;
      retweet_count: number;
      like_count: number;
    };
    media?: Array<{
      type: string;
      url: string;
    }>;
  };
  author: {
    name: string;
    username: string;
    avatar: string;
    verified: boolean;
    verified_type?: string | null;
  } | null;
  timestamp: string;
}

// Verification badge component matching TwitterHover
export const VerifiedBadge: React.FC<{ type?: string | null }> = ({ type }) => {
  const { t } = useLanguage();

  if (type === 'business' || type === 'Business') {
    return (
      <svg
        viewBox="0 0 22 22"
        aria-label={t('verifiedAccount')}
        role="img"
        className="twitter-hover-verified"
        style={{ fill: '#d4af37' }}
      >
        <g>
          <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
        </g>
      </svg>
    );
  }

  if (type === 'government' || type === 'Government') {
    return (
      <svg
        viewBox="0 0 22 22"
        aria-label={t('verifiedAccount')}
        role="img"
        className="twitter-hover-verified"
        style={{ fill: '#829aab' }}
      >
        <g>
          <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 22 22"
      aria-label={t('verifiedAccount')}
      role="img"
      className="twitter-hover-verified"
    >
      <g>
        <path d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z" />
      </g>
    </svg>
  );
};

// Parse text with mentions, links, and ETH addresses
export const parseTextWithMentions = (text: string, hasMedia = false) => {
  if (!text) return [];

  let processedText = text;
  if (hasMedia) {
    processedText = processedText.replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, '').trim();
  }

  const lines = processedText.split('\n');
  const mentionRegex = /@([A-Za-z0-9_]{1,15})\b/g;
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const ethRegex = /(0x[a-fA-F0-9]{40})/g;

  const processedLines = lines.map((line, lineIndex) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;

    const combinedRegex = new RegExp(
      `${mentionRegex.source}|${urlRegex.source}|${ethRegex.source}`,
      'gi'
    );

    let match: RegExpExecArray | null;
    while ((match = combinedRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.slice(lastIndex, match.index));
      }

      const token = match[0];

      if (token.startsWith('@')) {
        const username = token.slice(1);
        parts.push(
          <a
            key={`mention-${lineIndex}-${match.index}`}
            href={`https://x.com/${username}`}
            target="_blank"
            rel="noreferrer"
            className="twitter-mention"
            onClick={(e) => e.stopPropagation()}
          >
            @{username}
          </a>
        );
      } else if (/^https?:\/\//i.test(token)) {
        parts.push(
          <a
            key={`url-${lineIndex}-${match.index}`}
            href={token}
            target="_blank"
            rel="noreferrer"
            className="twitter-link-inline"
            onClick={(e) => e.stopPropagation()}
          >
            {token}
          </a>
        );
      } else if (/^0x[a-fA-F0-9]{40}$/.test(token)) {
        const truncated = `${token.slice(0, 6)}...${token.slice(-4)}`;
        parts.push(
          <a
            key={`eth-${lineIndex}-${match.index}`}
            href={`https://monadscan.com/address/${token}`}
            target="_blank"
            rel="noreferrer"
            className="twitter-eth-address"
            onClick={(e) => e.stopPropagation()}
          >
            {truncated}
          </a>
        );
      }

      lastIndex = match.index + token.length;
    }

    if (lastIndex < line.length) parts.push(line.slice(lastIndex));
    return parts.length > 0 ? parts : line;
  });

  return processedLines.reduce<React.ReactNode[]>((acc, line, index) => {
    acc.push(line);
    if (index < processedLines.length - 1) acc.push(<br key={`br-${index}`} />);
    return acc;
  }, []);
};

export const formatTimeAgo = (timestamp: string): string => {
  const now = new Date();
  const date = new Date(timestamp);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
};

export const getTimeAgoColor = (timestamp: string): string => {
  const now = new Date();
  const date = new Date(timestamp);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return '#3cdd47';
  if (seconds < 300) return '#4cd964';
  if (seconds < 3600) return '#ffcc00';
  return '#ff9500';
};

export const useTweetTracker = (enabled: boolean, walletAddress?: string | null) => {
  const [tweets, setTweets] = useState<TweetData[]>([]);
  const [tokenByHandle, setTokenByHandle] = useState<Record<string, AlertToken>>({});
  const [isConnected, setIsConnected] = useState(false);
  const [myList, setMyList] = useState<string[]>([]);
  const normalizedWalletAddress = String(walletAddress || '').toLowerCase();
  const [trackerKey, setTrackerKey] = useState<string | null>(null);
  const { signMessageAsync } = useSignMessage();
  const wsRef = useRef<WebSocket | null>(null);

  const resolveKey = async (): Promise<string> => {
    const key = await ensureTrackerKey(normalizedWalletAddress, signMessageAsync as any);
    setTrackerKey(key);
    return key;
  };

  useEffect(() => {
    setTrackerKey(readStoredTrackerKey(normalizedWalletAddress));
    setMyList([]);
    const handleKeyUpdate = (event: CustomEvent<{ walletAddress?: string; key?: string }>) => {
      if (event.detail?.walletAddress?.toLowerCase() === normalizedWalletAddress) {
        setTrackerKey(event.detail.key ?? readStoredTrackerKey(normalizedWalletAddress));
      }
    };
    window.addEventListener('tracker-key-updated', handleKeyUpdate as EventListener);
    return () => window.removeEventListener('tracker-key-updated', handleKeyUpdate as EventListener);
  }, [normalizedWalletAddress]);

  useEffect(() => {
    if (!enabled) return;
    const key = trackerKey ?? readStoredTrackerKey(normalizedWalletAddress);
    if (!key) {
      setMyList([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(myTrackApiUrl(key));
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.tracked)) setMyList(data.tracked);
      } catch (error) {
        console.error('Error loading tracked users:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, trackerKey, normalizedWalletAddress]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(tokensApiUrl());
        if (!res.ok) return;
        const data = await res.json();
        const rows: Array<{ m: any; status: AlertToken['status'] }> = [
          ...(data?.recent_created || []).map((m: any) => ({ m, status: 'new' as const })),
          ...(data?.recent_approaching || []).map((m: any) => ({ m, status: 'graduating' as const })),
          ...(data?.recent_graduated || []).map((m: any) => ({ m, status: 'graduated' as const })),
        ].sort((a, b) => Number(b.m.migrated_at ?? b.m.created_ts ?? 0) - Number(a.m.migrated_at ?? a.m.created_ts ?? 0));
        const map: Record<string, AlertToken> = {};
        for (const { m, status } of rows) {
          const raw = [m.social1, m.social2, m.social3, m.social4];
          const handle = raw.map(twitterHandleFromUrl).find(Boolean);
          if (!handle || map[handle.toLowerCase()]) continue;
          const socials = raw.map((s) => (s ? (/^https?:\/\//.test(s) ? s : `https://${s}`) : s));
          const twitterUrl = socials.find((s) => s?.startsWith('https://x.com') || s?.startsWith('https://twitter.com'));
          if (twitterUrl) socials.splice(socials.indexOf(twitterUrl), 1);
          const telegramUrl = socials.find((s) => s?.startsWith('https://t.me'));
          if (telegramUrl) socials.splice(socials.indexOf(telegramUrl), 1);
          const discordUrl = socials.find((s) => s?.startsWith('https://discord.gg') || s?.startsWith('https://discord.com'));
          if (discordUrl) socials.splice(socials.indexOf(discordUrl), 1);
          map[handle.toLowerCase()] = {
            id: (m.token as string).toLowerCase(),
            symbol: m.symbol || '',
            name: m.name || '',
            image: m.metadata_cid || m.imageUrl || '',
            dev: m.creator || '',
            status,
            source: m.source === 1 ? 'nadfun' : 'crystal',
            nadfunVersion: m.source === 1 ? Number(m.nadfunVersion ?? 1) : 0,
            created: Number(m.migrated_at ?? m.created_ts ?? 0),
            price: Number(m.marketcap_native_raw ?? 0) / 1e9,
            marketCap: Number(m.marketcap_native_raw ?? 0),
            volume24h: Number(m.native_volume ?? 0) / 1e18,
            holders: Number(m.holders ?? 0),
            proTraders: Number(m.pro_traders ?? 0),
            change24h: m.change_pct_24h === undefined || m.change_pct_24h === null ? NaN : Number(m.change_pct_24h),
            devHolding: Number(m.developer_holding ?? 0) / 1e25,
            top10Holding: Number(m.top10_holding ?? 0) / 1e25,
            sniperHolding: Number(m.snipers?.holdingShare ?? 0),
            insiderHolding: Number(m.insider_holding ?? 0) / 1e25,
            buyTransactions: Number(m.tx?.buy ?? 0),
            sellTransactions: Number(m.tx?.sell ?? 0),
            globalFeesPaid: Number(m.fees_usd ?? 0),
            graduatedTokens: Number(m.developer_tokens_graduated ?? 0),
            launchedTokens: Number(m.developer_tokens_created ?? 0),
            bondingPercentage: Number(m.graduationPercentageBps ?? (Number(m.circulating_supply || 0) / (m.source === 1 ? 793100000 : 800000000))),
            twitterHandle: twitterUrl ?? '',
            website: socials.find(Boolean) ?? '',
            telegramHandle: telegramUrl ?? '',
            discordHandle: discordUrl ?? '',
          };
          if (Object.keys(map).length >= ALERT_HANDLES_CAP) break;
        }
        if (cancelled) return;
        setTokenByHandle(map);

        const listRes = await fetch(trackApiUrl());
        if (!listRes.ok) return;
        const tracked: string[] = (await listRes.json())?.tracked ?? [];
        const trackedSet = new Set(tracked.map((u) => u.toLowerCase()));
        const missing = Object.keys(map).filter((h) => !trackedSet.has(h));
        if (!missing.length || cancelled) return;
        const postRes = await fetch(trackApiUrl(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ usernames: missing }),
        });
        if (!postRes.ok) {
          console.error('Error registering token handles:', await postRes.text());
        }
      } catch (error) {
        console.error('Error loading token alert handles:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    console.log('🔌 Connecting WebSocket...');
    const ws = new WebSocket(trackSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ WebSocket connected');
      setIsConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const tweetData: TweetData = JSON.parse(event.data);
        if (!tweetData?.tweet?.id) return;
        setTweets((prev) =>
          prev.some((p) => p.tweet.id === tweetData.tweet.id) ? prev : [...prev, tweetData]
        );
      } catch (error) {
        console.error('❌ Error:', error);
      }
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      setIsConnected(false);
    };

    ws.onclose = () => {
      console.log('WebSocket disconnected');
      setIsConnected(false);
    };

    return () => {
      ws.close();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const handles = Array.from(new Set([...myList, ...Object.keys(tokenByHandle)])).filter(Boolean);
    if (!handles.length) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(tweetsApiUrl(handles.slice(0, 150)));
        if (!res.ok) return;
        const rows = await res.json();
        if (cancelled || !Array.isArray(rows)) return;
        setTweets((prev) => {
          const seen = new Set(prev.map((t) => t.tweet?.id));
          const fresh = rows.filter((t: TweetData) => t?.tweet?.id && !seen.has(t.tweet.id));
          return fresh.length ? [...prev, ...fresh] : prev;
        });
      } catch (error) {
        console.error('Error loading tweet backlog:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, myList, tokenByHandle]);

  const addUser = async (username: string) => {
    if (!username.trim()) return;
    try {
      const key = await resolveKey();
      const response = await fetch(myTrackApiUrl(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [username.trim()] }),
      });
      if (!response.ok) {
        console.error('Error adding user:', await response.text());
        return;
      }
      const data = await response.json();
      if (Array.isArray(data?.tracked)) setMyList(data.tracked);
    } catch (error) {
      console.error('Error adding user:', error);
    }
  };

  const removeUsers = async (usernames: string[]) => {
    if (!usernames.length) return;
    try {
      const key = trackerKey ?? readStoredTrackerKey(normalizedWalletAddress);
      if (!key) return;
      const response = await fetch(myTrackApiUrl(key), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames }),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data?.tracked)) setMyList(data.tracked);
    } catch (error) {
      console.error('Error removing users:', error);
    }
  };

  const latestByHandle = tweets.reduce<Record<string, TweetData>>((acc, tw) => {
    const h = (tw.username || '').toLowerCase();
    if (tokenByHandle[h] && (!acc[h] || new Date(tw.tweet.created_at) > new Date(acc[h].tweet.created_at))) acc[h] = tw;
    return acc;
  }, {});
  const alerts: AlertItem[] = Object.keys(latestByHandle)
    .map((h) => ({ token: tokenByHandle[h], tweet: latestByHandle[h] }))
    .sort((a, b) => new Date(b.tweet.tweet.created_at).getTime() - new Date(a.tweet.tweet.created_at).getTime());
  const mine = new Set(myList.map((u) => u.toLowerCase()));
  const kolTweets = tweets.filter(
    (tw) => mine.has((tw.username || '').toLowerCase()) && !tokenByHandle[(tw.username || '').toLowerCase()]
  );
  const myListUsers = myList;

  return { tweets, kolTweets, alerts, tokenByHandle, trackedUsers: myList, myListUsers, isConnected, addUser, removeUsers };
};

export interface QuickBuyDeps {
  sendUserOperationAsync?: any;
  selectedWallets?: Set<string>;
  subWallets?: Array<{ address: string; privateKey: string }>;
  walletTokenBalances?: { [address: string]: any };
  activeWalletPrivateKey?: string;
  tokenList?: any[];
  activechain?: string | number;
  nonces?: any;
  account?: { connected: boolean; address?: string; chainId?: number };
  terminalRefetch?: any;
  showLoadingPopup?: any;
  updatePopup?: any;
}

export const useQuickBuy = ({
  sendUserOperationAsync,
  selectedWallets = new Set(),
  subWallets = [],
  walletTokenBalances = {},
  activeWalletPrivateKey,
  tokenList = [],
  activechain = 0,
  nonces,
  account,
  terminalRefetch,
  showLoadingPopup,
  updatePopup,
}: QuickBuyDeps) => {
  const [loadingTokens, setLoadingTokens] = useState<Set<string>>(new Set());
  const [buyPresets, setBuyPresets] = useState(() => loadBuyPresets());
  useEffect(() => {
    const handleBuyPresetsUpdate = (event: CustomEvent) => setBuyPresets(event.detail);
    window.addEventListener('buyPresetsUpdated', handleBuyPresetsUpdate as EventListener);
    return () => window.removeEventListener('buyPresetsUpdated', handleBuyPresetsUpdate as EventListener);
  }, []);
  const [quickAmounts] = useState<Record<AlertToken['status'], string>>(() => ({
    new: localStorage.getItem('spectra-quickbuy-new') ?? '1000',
    graduating: localStorage.getItem('spectra-quickbuy-graduating') ?? '1000',
    graduated: localStorage.getItem('spectra-quickbuy-graduated') ?? '1000',
  }));
  const [quickAmountsSecond, setQuickAmountsSecond] = useState<Record<AlertToken['status'], string>>(() => ({
    new: localStorage.getItem('spectra-quickbuy-second-new') ?? '1000',
    graduating: localStorage.getItem('spectra-quickbuy-second-graduating') ?? '1000',
    graduated: localStorage.getItem('spectra-quickbuy-second-graduated') ?? '1000',
  }));
  const setQuickAmountSecond = useCallback((s: AlertToken['status'], v: string) => {
    const clean = v.replace(/[^0-9.]/g, '');
    setQuickAmountsSecond((p) => ({ ...p, [s]: clean }));
    localStorage.setItem(`spectra-quickbuy-second-${s}`, clean);
  }, []);
  const [activePresets] = useState<Record<AlertToken['status'], number>>(() => ({
    new: parseInt(localStorage.getItem('spectra-preset-new') ?? '1'),
    graduating: parseInt(localStorage.getItem('spectra-preset-graduating') ?? '1'),
    graduated: parseInt(localStorage.getItem('spectra-preset-graduated') ?? '1'),
  }));
  const [activePresetsSecond, setActivePresetsSecond] = useState<Record<AlertToken['status'], number>>(() => ({
    new: parseInt(localStorage.getItem('spectra-preset-second-new') ?? '1'),
    graduating: parseInt(localStorage.getItem('spectra-preset-second-graduating') ?? '1'),
    graduated: parseInt(localStorage.getItem('spectra-preset-second-graduated') ?? '1'),
  }));
  const setActivePresetSecond = useCallback((status: AlertToken['status'], preset: number) => {
    setActivePresetsSecond((p) => ({ ...p, [status]: preset }));
    localStorage.setItem(`spectra-preset-second-${status}`, preset.toString());
  }, []);

  const getMaxSpendableWei = useCallback(
    (addr: string): bigint => {
      const balances = walletTokenBalances[addr];
      if (!balances) return 0n;

      const ethToken = tokenList.find(
        (t) => t.address === settings.chainConfig[activechain]?.eth,
      );
      if (!ethToken || !balances[ethToken.address]) return 0n;

      let raw = balances[ethToken.address];
      if (raw <= 0n) return 0n;

      const gasReserve = BigInt(settings.chainConfig[activechain]?.gasamount ?? 0);
      const safe = raw > gasReserve ? raw - gasReserve : 0n;

      return safe;
    },
    [walletTokenBalances, tokenList, activechain],
  );

  const handleQuickBuy = useCallback(
    async (token: AlertToken, amt: string, buttonType: 'primary' | 'secondary') => {
      const val = BigInt(amt || '0') * 10n ** 18n;
      if (val === 0n) return;

      const targets: string[] = Array.from(selectedWallets);
      const txId = `spectra-quickbuy-batch-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      setLoadingTokens((prev) => new Set(prev).add(`${token.id}-${buttonType}`));

      try {
        if (showLoadingPopup) {
          showLoadingPopup(txId, {
            title: 'Sending batch buy...',
            subtitle: `Buying ${amt} MON of ${token.symbol} across ${targets.length} wallet${targets.length > 1 ? 's' : ''}`,
            amount: amt,
            amountUnit: 'MON',
            tokenImage: token.image,
          });
        }

        const isNadFun = token.source === 'nadfun';
        const isV2 = isNadFun && token.nadfunVersion === 2;
        const contractAddress = isNadFun
          ? isV2
            ? settings.chainConfig[activechain].nadFunV2Router
            : token.status == 'graduated'
              ? settings.chainConfig[activechain].nadFunDexRouter
              : settings.chainConfig[activechain].nadFunRouter
          : settings.chainConfig[activechain].router;

        const nadFunUo = (wei: bigint, recipient: string) => {
          const minOutput = BigInt(Math.floor(Number(wei) / (token.price || 1) * (1 - Number(buyPresets[buttonType == 'primary' ? (token.status == 'new' ? activePresets.new : token.status == 'graduating' ? activePresets.graduating : activePresets.graduated) : (token.status == 'new' ? activePresetsSecond.new : token.status == 'graduating' ? activePresetsSecond.graduating : activePresetsSecond.graduated)]?.slippage || 0) / 100)));
          return {
            target: settings.chainConfig[activechain].zeroXSettler as `0x${string}`,
            data: encodeFunctionData({
              abi: zeroXAbi,
              functionName: 'execute',
              args: [
                { recipient: recipient as `0x${string}`, buyToken: '0x0000000000000000000000000000000000000000' as `0x${string}`, minAmountOut: BigInt(0n) },
                [
                  encodeFunctionData({
                    abi: zeroXActionsAbi,
                    functionName: 'BASIC',
                    args: [settings.chainConfig[activechain].eth, 9900n, contractAddress as `0x${string}`, 100n, encodeFunctionData({
                      abi: NadFunAbi,
                      functionName: isV2 ? 'buyWithNative' : 'buy',
                      args: [{
                        amountOutMin: BigInt(minOutput == 0n ? 1n : minOutput),
                        token: token.id as `0x${string}`,
                        to: recipient as `0x${string}`,
                        deadline: 0n,
                      }],
                    })],
                  }),
                  encodeFunctionData({
                    abi: zeroXActionsAbi,
                    functionName: 'BASIC',
                    args: [settings.chainConfig[activechain].eth, 10000n, settings.chainConfig[activechain].feeAddress, 0n, '0x'],
                  }),
                ],
                '0x0000000000000000000000000000000000000000000000000000000000000000',
              ],
            }),
            value: wei,
          };
        };

        let remaining = val;
        const plan: { addr: string; amount: bigint }[] = [];
        const transferPromises = [];

        if (targets.length > 0) {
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

          if (remaining > 0n) {
            if (updatePopup) {
              updatePopup(txId, {
                title: 'Batch buy failed',
                subtitle: 'Not enough MON balance across selected wallets',
                variant: 'error',
                isLoading: false,
              });
            }
            setLoadingTokens((prev) => {
              const newSet = new Set(prev);
              newSet.delete(`${token.id}-${buttonType}`);
              return newSet;
            });
            return;
          }
          for (const { addr, amount: partWei } of plan) {
            if (partWei <= 0n) continue;
            const wally = subWallets.find((w) => w.address === addr);
            const pk = wally?.privateKey ?? activeWalletPrivateKey;
            if (!pk) continue;

            let uo;

            if (isNadFun) {
              uo = nadFunUo(partWei, addr);
            } else {
              uo = {
                target: contractAddress as `0x${string}`,
                data: encodeFunctionData({
                  abi: CrystalRouterAbi,
                  functionName: 'buy',
                  args: [true, token.id as `0x${string}`, partWei, BigInt(0)],
                }),
                value: partWei,
              };
            }

            const wallet = nonces.current.get(addr);
            const params = [{ uo }, 0n, 0n, false, pk, wallet?.nonce, false, false, 1, addr];
            if (wallet) wallet.nonce += 1;
            wallet?.pendingtxs.push(params);

            const transferPromise = sendUserOperationAsync(...params)
              .then(() => {
                if (wallet)
                  wallet.pendingtxs = wallet.pendingtxs.filter(
                    (p: any) => p[5] != params[5],
                  );
                return true;
              })
              .catch(() => {
                if (wallet)
                  wallet.pendingtxs = wallet.pendingtxs.filter(
                    (p: any) => p[5] != params[5],
                  );
                return false;
              });
            transferPromises.push(transferPromise);
          }
        } else {
          if (account?.address) {
            let uo;

            if (isNadFun) {
              uo = nadFunUo(val, account.address);
            } else {
              uo = {
                target: contractAddress as `0x${string}`,
                data: encodeFunctionData({
                  abi: CrystalRouterAbi,
                  functionName: 'buy',
                  args: [true, token.id as `0x${string}`, val, 0n],
                }),
                value: val,
              };
            }

            const transferPromise = sendUserOperationAsync({ uo })
              .then(() => true)
              .catch(() => false);
            transferPromises.push(transferPromise);
          }
        }

        const results = await Promise.allSettled(transferPromises);
        const successfulTransfers = results.filter(
          (result) => result.status === 'fulfilled' && result.value === true,
        ).length;

        terminalRefetch();

        if (updatePopup) {
          updatePopup(txId, {
            title: `Bought ${amt} MON Worth`,
            subtitle: `Distributed across ${successfulTransfers} wallet${successfulTransfers !== 1 ? 's' : ''}`,
            variant: 'success',
            confirmed: true,
            isLoading: false,
            tokenImage: token.image,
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
            tokenImage: token.image,
          });
        }
      } finally {
        setLoadingTokens((prev) => {
          const newSet = new Set(prev);
          newSet.delete(`${token.id}-${buttonType}`);
          return newSet;
        });
      }
    },
    [
      sendUserOperationAsync,
      selectedWallets,
      subWallets,
      activeWalletPrivateKey,
      getMaxSpendableWei,
      account,
      nonces,
      activechain,
      buyPresets,
      activePresets,
      activePresetsSecond,
    ],
  );

  return { loadingTokens, handleQuickBuy, quickAmounts, quickAmountsSecond, setQuickAmountSecond, activePresetsSecond, setActivePresetSecond };
};

const EMPTY_SET = new Set<string>();
const noop = () => {};

export const AlertTokenRow: React.FC<{
  token: AlertToken;
  tweet: TweetData;
  displaySettings: DisplaySettings;
  monUsdPrice: number;
  quickbuyAmount: string;
  quickbuyAmountSecond: string;
  loadingTokens: Set<string>;
  handleQuickBuy: (token: any, amount: string, buttonType: 'primary' | 'secondary') => void;
}> = ({ token, tweet, displaySettings, monUsdPrice, quickbuyAmount, quickbuyAmountSecond, loadingTokens, handleQuickBuy }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [hoveredImage, setHoveredImage] = useState<string | null>(null);
  const [hoveredToken, setHoveredToken] = useState<string | null>(null);

  return (
    <TokenCardBase
      token={token}
      idx={0}
      hiddenTokens={EMPTY_SET}
      blacklistedDevs={EMPTY_SET}
      loadingTokens={loadingTokens}
      quickbuyAmount={quickbuyAmount}
      quickbuyAmountSecond={quickbuyAmountSecond}
      isLoadingPrimary={loadingTokens.has(`${token.id}-primary`)}
      isLoadingSecondary={loadingTokens.has(`${token.id}-secondary`)}
      monUsdPrice={monUsdPrice}
      handleHideToken={noop}
      handleBlacklistDev={noop}
      handleQuickBuy={handleQuickBuy}
      hoveredImage={hoveredImage}
      hoveredToken={hoveredToken}
      onImageHover={setHoveredImage}
      onImageLeave={() => setHoveredImage(null)}
      onTokenHover={setHoveredToken}
      onTokenLeave={() => setHoveredToken(null)}
      displaySettings={displaySettings}
      onCopyToClipboard={(text) => navigator.clipboard.writeText(text)}
      isBlacklisted={false}
      onBlacklistToken={noop}
      onTokenClick={(tk: any) => navigate(`/meme/${tk.id}`)}
      hideActions
      alertExtra={
        <div className="alert-tweeted-row">
          <span className="alert-tweeted-time" style={{ color: getTimeAgoColor(tweet.tweet.created_at) }}>
            {formatTimeAgo(tweet.tweet.created_at)}
          </span>
          <a
            className="alert-tweeted-pill"
            href={tweet.tweet.url}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            {t('tweeted')}
          </a>
        </div>
      }
    />
  );
};

export const TweetCard: React.FC<{ tweet: TweetData }> = ({ tweet }) => {
  const hasMedia = (tweet.tweet.media?.length || 0) > 0;
  const photos = tweet.tweet.media?.filter(m => m.type === 'photo') || [];
  const videos = tweet.tweet.media?.filter(m => m.type === 'video' || m.type === 'animated_gif') || [];
  const isBusiness = tweet.author?.verified_type === 'business';

  return (
    <div className="tweet-card">
      <div className="twitter-hover-top-row">
        <div className="twitter-alerts-header">
          {tweet.author && (
            <>
              <img
                src={tweet.author.avatar}
                alt=""
                className="twitter-alerts-avatar"
                style={{ borderRadius: isBusiness ? '6px' : '50%' }}
              />
              <div className="twitter-alerts-header-text">
                <div className="verify-name">
                  <span className="twitter-alerts-name">{tweet.author.name}</span>
                </div>
                <a
                  href={`https://x.com/${tweet.author.username}`}
                  target="_blank"
                  rel="noreferrer"
                  className="twitter-alerts-username-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  @{tweet.author.username}
                </a>
                <div
                  className="twitter-alerts-time-ago"
                >
                  <span>• {formatTimeAgo(tweet.tweet.created_at)}</span>
                </div>
              </div>
            </>
          )}
        </div>
        <div className="twitter-top-right-section" />
      </div>

      <div className="twitter-alerts-text-container-new">
        <p className="twitter-alerts-text">
          {parseTextWithMentions(tweet.tweet.text, hasMedia)}
        </p>

        {photos.length > 0 && (
          <div className={`twitter-hover-photos twitter-hover-photos-${Math.min(photos.length, 4)}`}>
            {photos.map((m, i) => (
              <img
                key={i}
                src={m.url}
                alt=""
                className="twitter-hover-photo"
              />
            ))}
          </div>
        )}

        {videos.length > 0 && (
          <div className="twitter-hover-videos">
            {videos.map((m, i) => (
              <div key={i} className="twitter-hover-video-container">
                {m.type === 'animated_gif' ? (
                  <video
                    src={m.url}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="twitter-hover-video"
                  />
                ) : (
                  <video
                    src={m.url}
                    controls
                    className="twitter-hover-video"
                    preload="metadata"
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
