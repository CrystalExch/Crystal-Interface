import React, { useEffect, useState } from 'react';
import { settings } from '../../settings';

export const MERKL_REWARD_VAULTS: Record<string, string> = {
  '0x020f863a6212a9ed5caa73a087e62acd371b7334': '',
};

export type VaultRewards = {
  vault: string;
  asOf: number;
  rewardToken: string;
  rewardSymbol: string;
  start: number;
  end: number;
  cutoff: number;
  open: boolean;
  active: boolean;
  perDay: string;
  total: string;
  apr: string;
  tvl: string;
  eligibleShares: string;
  sharePct: string;
  earned: string;
  released: string;
  estDaily: string;
  claimUrl: string;
};

const REFRESH_MS = 60_000;
const WALLET = /^0x[0-9a-fA-F]{40}$/;

export const useVaultRewards = (vault?: string, address?: string): VaultRewards | null => {
  const v = String(vault || '').toLowerCase();
  const a = WALLET.test(String(address || '')) ? String(address) : '';
  const [data, setData] = useState<VaultRewards | null>(null);

  useEffect(() => {
    setData(null);
    if (!(v in MERKL_REWARD_VAULTS)) return;
    const url = a ? `${settings.backend}/merkl/vaults/${v}/users/${a}` : `${settings.backend}/merkl/vaults/${v}`;
    let cancelled = false;
    const load = async (force: boolean) => {
      if (!force && document.hidden) return;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && body?.vault === v) setData(body);
      } catch {}
    };
    load(true);
    const id = window.setInterval(() => load(false), REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [v, a]);

  return data;
};

const amount = (value: string, digits = 2) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

type RewardsProps = {
  rewards: VaultRewards;
  t: (key: string) => string;
};

export const VaultRewardStats: React.FC<RewardsProps & { wallet: boolean }> = ({ rewards, wallet, t }) => {
  return (
    <div className="vd-stat">
      <dt className="vd-label">{t('rewardsYourShare')}</dt>
      <dd>{wallet ? `${amount(rewards.sharePct)}%` : '—'}</dd>
    </div>
  );
};
