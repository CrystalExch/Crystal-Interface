import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import type { RewardsSeason } from '../../hooks/useRewardsSeason';
import TooltipLabel from '../TooltipLabel/TooltipLabel';
import { Info } from 'lucide-react';
import bronzeBadge from '../../assets/leaderboard_third.png';
import silverBadge from '../../assets/leaderboard_second.png';
import goldBadge from '../../assets/leaderboard_first.png';
import eliteBadge from '../../assets/leaderboard_default.png';
import './SeasonCard.css';

const TIERS = [
  { key: 'bronze', img: bronzeBadge, labelKey: 'seasonTierBronze' },
  { key: 'silver', img: silverBadge, labelKey: 'seasonTierSilver' },
  { key: 'gold', img: goldBadge, labelKey: 'seasonTierGold' },
  { key: 'platinum', img: eliteBadge, labelKey: 'seasonTierPlatinum' },
  { key: 'diamond', img: eliteBadge, labelKey: 'seasonTierDiamond' },
];

const tierFor = (status: string) => TIERS.find(tier => tier.key === status) || TIERS[0];

const formatWindow = (ms: number): string => {
  const d = new Date(ms);
  const month = d.toLocaleString('en-US', { month: 'short' });
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${month} ${day}, ${hh}:${mm}`;
};

const formatZone = (ms: number): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date(ms));
    return parts.find(part => part.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
};

const formatCrystals = (value: number): string =>
  value >= 1000 || value === 0
    ? Math.round(value).toLocaleString('en-US')
    : value.toLocaleString('en-US', { maximumFractionDigits: 2 });

interface SeasonCardProps {
  season: RewardsSeason;
  connected: boolean;
  paused?: boolean;
}

const SeasonCard: React.FC<SeasonCardProps> = ({ season, connected, paused = false }) => {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [paused]);

  const start = season.startTs * 1000;
  const end = season.endTs * 1000;
  const live = !paused && now >= start && now < end;
  const ended = now >= end;

  const remaining = Math.max(0, (live ? end : start) - now);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const mins = Math.floor((remaining % 3600000) / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);

  const zone = formatZone(end);
  const tier = tierFor(season.status);
  const nextKolTier = season.isKol
    ? [...season.kolLadder]
        .sort((a, b) => a.qualified - b.qualified)
        .find(entry => season.qualifiedReferrals < entry.qualified)
    : undefined;

  return (
    <section className={`season-card ${live ? 'is-live' : ''}`}>
      <div className="season-card-glow" aria-hidden="true" />

      <div className="season-card-head">
        <div className="season-title-row">
          <h2 className="season-title">
            {t('seasonOne')} · {t('seasonWeek').replace('{week}', String(season.epoch))}
          </h2>
        </div>

        <div className="season-timing">
          <p className="season-window">
            {formatWindow(start)} <span className="season-window-dash">→</span> {formatWindow(end)}
            {zone && <span className="season-window-tz">{zone}</span>}
          </p>
          {paused ? (
            <p className="season-countdown">{t('paused')}</p>
          ) : !ended && (
            <p className="season-countdown">
              <span className="season-count-part">{days}<i>d</i></span>
              <span className="season-count-part">{hours}<i>h</i></span>
              <span className="season-count-part">{mins}<i>m</i></span>
              <span className="season-count-part">{secs}<i>s</i></span>
            </p>
          )}
        </div>
      </div>

      <div className="season-body">
        <div className="season-rewards">
          <div className="season-pool">
            <span className="season-stat-label">{t('seasonPrizePool')}</span>
            <span className="season-rewards-value">
              {Math.round(season.pool).toLocaleString('en-US')}{' '}
              <span className="season-rewards-unit">{t('seasonCrystals')}</span>
            </span>
          </div>

          <div className="season-mine">
            <div className="season-mine-stat">
              <span className="season-stat-label season-stat-label-row">
                {t('seasonCrystalTotal')}
                <TooltipLabel
                  className="season-stat-info"
                  label={<Info size={11} />}
                  tooltipText={<div className="tooltip-description">{t('seasonCrystalTotalTip')}</div>}
                />
              </span>
              <span className="season-mine-value">
                {connected ? formatCrystals(season.crystals) : '—'}
              </span>
            </div>
            <div className="season-mine-stat">
              <span className="season-stat-label">{t('seasonCurrentStatus')}</span>
              <span className="season-mine-value">
                {connected ? (
                  <span className="season-mine-status">
                    <span className={`season-mine-orb ${tier.key}`}>
                      <img src={tier.img} alt="" />
                    </span>
                    {t(tier.labelKey)}
                  </span>
                ) : (
                  '—'
                )}
              </span>
            </div>
            {nextKolTier && (
              <div className="season-mine-stat">
                <span className="season-stat-label">{t('seasonKolNext')}</span>
                <span className="season-mine-value">
                  {season.qualifiedReferrals} / {nextKolTier.qualified}
                  <i className="season-mine-note">{t(tierFor(nextKolTier.status).labelKey)}</i>
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="season-tiers">
          <span className="season-stat-label season-tiers-label">{t('seasonBadgesLabel')}</span>
          <div className="season-tier-row">
            {TIERS.map(item => (
              <div className="season-tier" key={item.key}>
                <div className={`season-tier-orb ${item.key}`}>
                  <img src={item.img} alt="" />
                </div>
                <span className="season-tier-name">{t(item.labelKey)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default SeasonCard;
