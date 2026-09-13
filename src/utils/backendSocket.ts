import { settings } from '../settings';

type ChannelHandler = (payload: any) => void;

type Subscription = {
  token: string;
  channel: string;
  handler: ChannelHandler;
  addresses?: string[];
};

const CHANNELS = ['token', 'stats', 'trades', 'holders', 'positions', 'top_traders', 'dev_tokens', 'tokens', 'user_positions', 'balances', 'vaults', 'user_orders', 'user_trades', 'user_history', 'tracked_trades'] as const;
export type BackendChannel = typeof CHANNELS[number];

let socket: WebSocket | null = null;
let reconnectAttempts = 0;
let reconnectTimer: any = null;
let pingTimer: any = null;
let lastMessageAt = 0;
const STALE_SOCKET_MS = 70000;
const subscriptions = new Set<Subscription>();
let implemented: string[] = [];

// a half-open connection after sleep or a network blip stays OPEN client-side
// while the server is gone, so pushes silently stop; the server answers every
// ping with a pong, meaning a healthy socket is never quiet longer than the
// ping interval, and one that is gets recycled here
const recycleIfStale = () => {
  if (!socket || subscriptions.size === 0) return;
  if (Date.now() - lastMessageAt < STALE_SOCKET_MS) return;
  teardown();
  reconnectAttempts = 0;
  scheduleReconnect();
};

const socketUrl = (): string | null => {
  const base = settings.backend;
  if (!base) return null;
  return base.replace(/^http/, 'ws').replace(/\/+$/, '') + '/ws';
};

const activeTokenChannels = (): Map<string, Set<string>> => {
  const map = new Map<string, Set<string>>();
  subscriptions.forEach(sub => {
    if (!map.has(sub.token)) map.set(sub.token, new Set());
    map.get(sub.token)!.add(sub.channel);
  });
  return map;
};

const sendSubscribe = (token: string, channels: string[], addresses?: string[]) => {
  if (!socket || socket.readyState !== WebSocket.OPEN || channels.length === 0) return;
  const frame: any = { op: 'subscribe', token, channels };
  if (addresses && addresses.length > 0) frame.addresses = addresses;
  try {
    socket.send(JSON.stringify(frame));
  } catch { }
};

const addressesForToken = (token: string): string[] => {
  const out = new Set<string>();
  subscriptions.forEach(sub => {
    if (sub.token !== token) return;
    (sub.addresses ?? []).forEach(a => out.add(a));
  });
  return Array.from(out);
};

const pendingSubs = new Map<string, Set<string>>();
const pendingUnsubs = new Map<string, Set<string>>();
let flushQueued = false;

const queueControlFrame = (token: string, channel: string, kind: 'sub' | 'unsub') => {
  if (kind === 'unsub') {
    const pending = pendingSubs.get(token);
    if (pending?.delete(channel)) {
      if (pending.size === 0) pendingSubs.delete(token);
      return;
    }
    if (!pendingUnsubs.has(token)) pendingUnsubs.set(token, new Set());
    pendingUnsubs.get(token)!.add(channel);
  } else {
    const pendingU = pendingUnsubs.get(token);
    if (pendingU?.delete(channel) && pendingU.size === 0) pendingUnsubs.delete(token);
    if (!pendingSubs.has(token)) pendingSubs.set(token, new Set());
    pendingSubs.get(token)!.add(channel);
  }
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(() => {
    flushQueued = false;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      pendingSubs.clear();
      pendingUnsubs.clear();
      return;
    }
    pendingUnsubs.forEach((channels, tok) => {
      try {
        socket!.send(JSON.stringify({ op: 'unsubscribe', token: tok, channels: Array.from(channels) }));
      } catch { }
    });
    pendingUnsubs.clear();
    pendingSubs.forEach((channels, tok) => {
      sendSubscribe(tok, Array.from(channels), addressesForToken(tok));
    });
    pendingSubs.clear();
  });
};

const resubscribeAll = () => {
  activeTokenChannels().forEach((channels, token) => {
    sendSubscribe(token, Array.from(channels), addressesForToken(token));
  });
};

const teardown = () => {
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  if (socket) {
    try {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    } catch { }
    socket = null;
  }
};

const scheduleReconnect = () => {
  if (reconnectTimer || subscriptions.size === 0) return;
  const base = Math.min(30000, 500 * Math.pow(2, Math.min(reconnectAttempts, 6)));
  // +/-25% jitter: without it every client reconnects on the same schedule and
  // stampedes a single replica after a restart
  const delay = Math.round(base * (0.75 + Math.random() * 0.5));
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
};

const connect = () => {
  if (socket || subscriptions.size === 0) return;
  const url = socketUrl();
  if (!url) return;

  let ws: WebSocket;
  try {
    ws = new WebSocket(url);
  } catch {
    scheduleReconnect();
    return;
  }
  socket = ws;

  ws.onopen = () => {
    reconnectAttempts = 0;
    lastMessageAt = Date.now();
    resubscribeAll();
    pingTimer = setInterval(() => {
      recycleIfStale();
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ op: 'ping' })); } catch { }
      }
    }, 25000);
  };

  ws.onmessage = (event) => {
    lastMessageAt = Date.now();
    let msg: any;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg?.op === 'welcome') {
      implemented = Array.isArray(msg.implemented) ? msg.implemented : [];
      return;
    }
    if (msg?.op) return;

    const channel = String(msg?.channel ?? '');
    const token = String(msg?.token ?? '').toLowerCase();
    if (!channel) return;

    subscriptions.forEach(sub => {
      if (sub.channel !== channel) return;
      if (token && sub.token !== token) return;
      try { sub.handler(msg); } catch { }
    });
  };

  ws.onerror = () => { };

  ws.onclose = () => {
    if (socket === ws) {
      teardown();
      scheduleReconnect();
    }
  };
};

// waking from sleep or regaining network is exactly when the socket is most
// likely half-open, so check immediately instead of waiting for the next ping
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => recycleIfStale());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) recycleIfStale();
  });
}

// null until the welcome frame lands, so a caller can tell "not yet known" from
// "known unsupported" instead of reading an optimistic false
export const isChannelImplemented = (channel: BackendChannel): boolean | null =>
  implemented.length === 0 ? null : implemented.includes(channel);

export const subscribeBackendChannel = (
  token: string | null | undefined,
  channel: BackendChannel,
  handler: ChannelHandler,
  addresses?: string[],
): (() => void) => {
  const normalized = String(token ?? '').toLowerCase();
  if (!normalized) return () => { };

  const cleanAddresses = (addresses ?? [])
    .map(a => String(a || '').toLowerCase())
    .filter(Boolean);

  // a second consumer of the same (token, channel) needs no new subscribe frame,
  // unless it brings wallet addresses the server has not been told about
  const alreadySubscribed = Array.from(subscriptions).some(
    s => s.token === normalized && s.channel === channel,
  );
  const knownAddresses = new Set(addressesForToken(normalized));
  const bringsNewAddresses = cleanAddresses.some(a => !knownAddresses.has(a));

  const sub: Subscription = { token: normalized, channel, handler, addresses: cleanAddresses };
  subscriptions.add(sub);

  if (!socket) {
    connect();
  } else if (socket.readyState === WebSocket.OPEN && (!alreadySubscribed || bringsNewAddresses)) {
    queueControlFrame(normalized, channel, 'sub');
  }

  return () => {
    subscriptions.delete(sub);
    const stillWanted = Array.from(subscriptions).some(
      s => s.token === normalized && s.channel === channel,
    );
    const open = !!socket && socket.readyState === WebSocket.OPEN;
    if (!stillWanted && open) {
      queueControlFrame(normalized, channel, 'unsub');
    }
    if (subscriptions.size === 0) {
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      teardown();
      return;
    }
    // the server holds one wallet set per socket and replaces it on every subscribe frame that
    // carries addresses, so a consumer leaving with wallets nobody else asked for has to send the
    // narrower set back, or the server keeps streaming that wallet until the socket closes
    const remaining = addressesForToken(normalized);
    const leftWithWallets = cleanAddresses.some(a => !remaining.includes(a));
    if (stillWanted && open && leftWithWallets && remaining.length > 0) {
      sendSubscribe(normalized, Array.from(activeTokenChannels().get(normalized) ?? []), remaining);
    }
  };
};
