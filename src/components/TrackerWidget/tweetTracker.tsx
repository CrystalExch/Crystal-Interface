import { useLanguage } from '../../contexts/LanguageContext';
import React, { useEffect, useRef, useState } from 'react';
import { settings } from '../../settings';
import { tokenImageUrl } from '../../utils/tokenImage';
import { useSignMessage } from 'wagmi';
import { ensureTrackerKey, readStoredTrackerKey } from '../../utils/trackerKey';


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

export const useTweetTracker = (enabled: boolean) => {
  const [tweets, setTweets] = useState<TweetData[]>([]);
  const [tokenByHandle, setTokenByHandle] = useState<Record<string, AlertToken>>({});
  const [isConnected, setIsConnected] = useState(false);
  const [myList, setMyList] = useState<string[]>([]);
  const [trackerKey, setTrackerKey] = useState<string | null>(() => readStoredTrackerKey());
  const { signMessageAsync } = useSignMessage();
  const wsRef = useRef<WebSocket | null>(null);

  const resolveKey = async (): Promise<string> => {
    const key = await ensureTrackerKey(signMessageAsync as any);
    setTrackerKey(key);
    return key;
  };

  useEffect(() => {
    if (!enabled) return;
    const key = trackerKey ?? readStoredTrackerKey();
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
  }, [enabled, trackerKey]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(tokensApiUrl());
        if (!res.ok) return;
        const data = await res.json();
        const rows = [
          ...(data?.recent_created || []),
          ...(data?.recent_approaching || []),
          ...(data?.recent_graduated || []),
        ].sort((a, b) => Number(b.migrated_at ?? b.created_ts ?? 0) - Number(a.migrated_at ?? a.created_ts ?? 0));
        const map: Record<string, AlertToken> = {};
        for (const m of rows) {
          const handle = [m.social1, m.social2, m.social3, m.social4]
            .map(twitterHandleFromUrl)
            .find(Boolean);
          if (!handle || map[handle.toLowerCase()]) continue;
          map[handle.toLowerCase()] = {
            id: m.token,
            symbol: m.symbol || '',
            name: m.name || '',
            image: m.metadata_cid || m.imageUrl || '',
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
      const key = trackerKey ?? readStoredTrackerKey();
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

  const alerts = tweets
    .filter((tw) => tokenByHandle[(tw.username || '').toLowerCase()])
    .sort((a, b) => new Date(b.tweet.created_at).getTime() - new Date(a.tweet.created_at).getTime());
  const mine = new Set(myList.map((u) => u.toLowerCase()));
  const kolTweets = tweets.filter(
    (tw) => mine.has((tw.username || '').toLowerCase()) && !tokenByHandle[(tw.username || '').toLowerCase()]
  );
  const myListUsers = myList;

  return { tweets, kolTweets, alerts, tokenByHandle, trackedUsers: myList, myListUsers, isConnected, addUser, removeUsers };
};

export const TweetCard: React.FC<{ tweet: TweetData; token?: AlertToken }> = ({ tweet, token }) => {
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
        <div className="twitter-top-right-section">
          {token && (
            <div className="tweet-token-badge">
              {token.image && <img src={tokenImageUrl(token.image, 50)} alt="" />}
              <span>{token.symbol}</span>
            </div>
          )}
        </div>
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
