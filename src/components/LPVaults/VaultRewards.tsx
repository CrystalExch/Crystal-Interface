import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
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
const PACIFIC = 'America/Los_Angeles';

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

export const hasRewardsProgram = (vault?: string): boolean =>
  Object.prototype.hasOwnProperty.call(MERKL_REWARD_VAULTS, String(vault || '').toLowerCase());

export const rewardsAprPct = (rewards: VaultRewards | null): number | null => {
  if (!rewards?.active) return null;
  const apr = Number(rewards.apr) * 100;
  return Number.isFinite(apr) && apr > 0 ? apr : null;
};

const amount = (value: string, digits = 2) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const pacificDate = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: PACIFIC });

const pacificMoment = (ts: number) =>
  `${new Date(ts * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: PACIFIC,
  })} PT`;

const timeLeft = (seconds: number) => {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
};

const VaultRewardsCard: React.FC<{
  rewards: VaultRewards;
  wallet: boolean;
  t: (key: string) => string;
}> = ({ rewards, wallet, t }) => {
  const now = Math.floor(Date.now() / 1000);
  const symbol = rewards.rewardSymbol;
  const opportunityUrl = MERKL_REWARD_VAULTS[rewards.vault] || '';
  const ended = now >= rewards.end;
  const upcoming = now < rewards.start;
  const status = ended
    ? { tone: 'is-ended', text: t('rewardsEnded') }
    : upcoming
      ? { tone: 'is-upcoming', text: t('rewardsStarts').replace('{date}', pacificDate(rewards.start)) }
      : rewards.open
        ? { tone: 'is-open', text: t('rewardsOpenThrough').replace('{date}', pacificDate(rewards.cutoff - 1)) }
        : { tone: 'is-closed', text: t('rewardsClosedToNew') };
  const mine = (value: string, suffix = ` ${symbol}`) => (wallet ? `${amount(value)}${suffix}` : '—');

  return (
    <section className="vd-box vd-rewards">
      <header className="vd-rewards-head">
        <div className="vd-rewards-title">
          <span className="vd-section-title">{t('rewardsTitle').replace('{symbol}', symbol)}</span>
          <span className={`vd-rewards-pill ${status.tone}`}>{status.text}</span>
        </div>
        <div className="vd-rewards-links">
          {opportunityUrl && (
            <a className="vd-link" href={opportunityUrl} target="_blank" rel="noopener noreferrer">
              {t('rewardsViewOnMerkl')}
              <ExternalLink size={12} />
            </a>
          )}
          {wallet && rewards.claimUrl && (
            <a
              className="vault-detail-deposit-btn vd-rewards-claim"
              href={rewards.claimUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('rewardsClaim')}
              <ExternalLink size={13} />
            </a>
          )}
        </div>
      </header>
      <dl className="vd-stats">
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsDaily')}</dt>
          <dd>
            {amount(rewards.perDay, 0)} {symbol}
          </dd>
        </div>
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsTimeLeft')}</dt>
          <dd>{ended ? '—' : timeLeft(rewards.end - Math.max(now, rewards.start))}</dd>
        </div>
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsYourShare')}</dt>
          <dd>{wallet ? `${amount(rewards.sharePct)}%` : '—'}</dd>
        </div>
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsEstDaily')}</dt>
          <dd>{mine(rewards.estDaily)}</dd>
        </div>
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsEarned')}</dt>
          <dd>{mine(rewards.earned)}</dd>
        </div>
        <div className="vd-stat">
          <dt className="vd-label">{t('rewardsSentToMerkl')}</dt>
          <dd>{mine(rewards.released)}</dd>
        </div>
      </dl>
      <p className="vd-rewards-note">
        {t('rewardsNote')
          .replace('{cutoff}', pacificMoment(rewards.cutoff))
          .replace('{perDay}', amount(rewards.perDay, 0))
          .replace('{symbol}', symbol)}
      </p>
    </section>
  );
};

export default VaultRewardsCard;
