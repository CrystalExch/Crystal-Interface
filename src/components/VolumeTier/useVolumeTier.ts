import { useEffect, useState } from 'react';
import { settings } from '../../settings.ts';

export interface Tier {
  tier: number;
  name: string;
  minVolumeUsd: number;
  cashbackMultiplier: number;
  referralCommissionBps: number;
  referralCommissionPercent: number;
}

export interface TierResponse {
  ok: boolean;
  windowDays: number;
  volumeUsd?: number;
  tradeCount?: number;
  tier?: Tier | null;
  nextTier?: Tier | null;
  remainingUsd?: number;
  progressBps?: number;
  tiers: Tier[];
}

const TTL_MS = 60000;

interface Entry {
  data: TierResponse | null;
  ts: number;
  inflight?: Promise<void>;
}

// one cache per address so the badge and the card never fetch the same tier twice
const cache = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

const notify = (key: string) => {
  for (const fn of listeners.get(key) ?? []) fn();
};

const load = (key: string, force = false): Promise<void> => {
  const entry = cache.get(key);
  const fresh = entry && Date.now() - entry.ts < TTL_MS;
  if (!force && fresh) return Promise.resolve();
  if (entry?.inflight) return entry.inflight;

  const url = key === 'ladder' ? `${settings.backend}/tiers` : `${settings.backend}/tiers/${key}`;
  const inflight = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const body = await res.json();
      if (!body?.ok) return;
      cache.set(key, { data: body, ts: Date.now() });
      notify(key);
    } catch {
      // a failed poll keeps the last good value, the card hides itself if there is none
    } finally {
      const cur = cache.get(key);
      if (cur) cur.inflight = undefined;
    }
  })();

  cache.set(key, { data: entry?.data ?? null, ts: entry?.ts ?? 0, inflight });
  return inflight;
};

// shared tier state for one wallet, or the bare ladder when no wallet is connected
export const useVolumeTier = (address: string | undefined): TierResponse | null => {
  const key = address ? address.toLowerCase() : 'ladder';
  const [, bump] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const onChange = () => {
      if (!cancelled) bump((n) => n + 1);
    };
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)?.add(onChange);

    load(key);
    const iv = setInterval(() => load(key, true), TTL_MS);
    return () => {
      cancelled = true;
      listeners.get(key)?.delete(onChange);
      clearInterval(iv);
    };
  }, [key]);

  return cache.get(key)?.data ?? null;
};

const trim = (n: number, digits: number): string => n.toFixed(digits).replace(/\.0+$/, '');

export const compactUsd = (value: number): string => {
  const n = Number(value) || 0;
  if (n >= 1_000_000) return `$${trim(n / 1_000_000, 1)}M`;
  if (n >= 1_000) return `$${trim(n / 1_000, 1)}K`;
  return `$${n.toFixed(0)}`;
};

export const exactUsd = (value: number): string =>
  `$${(Number(value) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
