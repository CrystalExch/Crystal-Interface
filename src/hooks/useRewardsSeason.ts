import { useEffect, useState } from 'react';

import { settings } from '../settings';

const PREFIX = 'results';
const REFRESH_MS = 60000;

const FALLBACK_START = Math.floor(Date.UTC(2026, 8, 22, 14, 0, 0) / 1000);
const FALLBACK_END = Math.floor(Date.UTC(2026, 8, 30, 14, 0, 0) / 1000);

export interface KolTier {
  status: string;
  qualified: number;
}

export interface RewardsSeason {
  epoch: number;
  startTs: number;
  endTs: number;
  pool: number;
  crystals: number;
  status: string;
  statusFromWeekStart: number;
  qualifiedReferrals: number;
  isKol: boolean;
  kolLadder: KolTier[];
  loaded: boolean;
}

const EMPTY: RewardsSeason = {
  epoch: 1,
  startTs: FALLBACK_START,
  endTs: FALLBACK_END,
  pool: 1000000,
  crystals: 0,
  status: 'bronze',
  statusFromWeekStart: 0,
  qualifiedReferrals: 0,
  isKol: false,
  kolLadder: [],
  loaded: false,
};

const num = (value: any, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const toLadder = (raw: any): KolTier[] =>
  Array.isArray(raw)
    ? raw
        .map((tier: any) => ({ status: String(tier?.status || ''), qualified: Number(tier?.qualified) || 0 }))
        .filter((tier: KolTier) => tier.status && tier.qualified > 0)
    : [];

export default function useRewardsSeason(address?: string | null): RewardsSeason {
  const [season, setSeason] = useState<RewardsSeason>(EMPTY);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const addr = address ? String(address).toLowerCase() : '';
        const [statusRes, walletRes] = await Promise.all([
          fetch(`${settings.backend}/${PREFIX}/status`),
          addr ? fetch(`${settings.backend}/${PREFIX}/wallet/${addr}`) : Promise.resolve(null),
        ]);
        if (cancelled || !statusRes?.ok) return;
        const status = await statusRes.json();
        const wallet = walletRes && walletRes.ok ? await walletRes.json() : null;
        if (cancelled) return;

        setSeason({
          epoch: Math.max(1, Math.floor(num(status?.epoch, 1))),
          startTs: num(status?.currentWeekStart, FALLBACK_START),
          endTs: num(status?.currentWeekEnd, FALLBACK_END),
          pool: num(status?.pool, 1000000),
          crystals: Number(wallet?.crystals) || 0,
          status: String(wallet?.status || 'bronze'),
          statusFromWeekStart: Number(wallet?.statusFromWeekStart) || 0,
          qualifiedReferrals: Number(wallet?.qualifiedReferrals) || 0,
          isKol: Boolean(wallet?.isKol),
          kolLadder: toLadder(wallet?.kolLadder).length ? toLadder(wallet?.kolLadder) : toLadder(status?.kolLadder),
          loaded: true,
        });
      } catch (err) {
        console.error('rewards season fetch failed', err);
      }
    };

    load();
    const iv = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [address]);

  return season;
}
