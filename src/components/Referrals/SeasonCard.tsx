import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import bronzeBadge from '../../assets/leaderboard_third.png';
import silverBadge from '../../assets/leaderboard_second.png';
import goldBadge from '../../assets/leaderboard_first.png';
import eliteBadge from '../../assets/leaderboard_default.png';
import './SeasonCard.css';

const SEASON_START = Date.UTC(2026, 8, 16, 7, 0, 0);
const SEASON_END = Date.UTC(2026, 8, 23, 7, 0, 0);

const TIERS = [
  { key: 'bronze', img: bronzeBadge, labelKey: 'seasonTierBronze', cutKey: 'seasonTierBronzeCut' },
  { key: 'silver', img: silverBadge, labelKey: 'seasonTierSilver', cutKey: 'seasonTierSilverCut' },
  { key: 'gold', img: goldBadge, labelKey: 'seasonTierGold', cutKey: 'seasonTierGoldCut' },
  { key: 'platinum', img: eliteBadge, labelKey: 'seasonTierPlatinum', cutKey: 'seasonTierPlatinumCut' },
  { key: 'diamond', img: eliteBadge, labelKey: 'seasonTierDiamond', cutKey: 'seasonTierDiamondCut' },
];

const formatWindow = (ms: number): string => {
  const d = new Date(ms);
  const month = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = d.getUTCDate();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${month} ${day}, ${hh}:${mm}`;
};

const SeasonCard: React.FC = () => {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const live = now >= SEASON_START && now < SEASON_END;
  const ended = now >= SEASON_END;
  const statusLabel = live ? t('seasonUnderway') : ended ? t('seasonEnded') : t('seasonUpcoming');

  const remaining = Math.max(0, (live ? SEASON_END : SEASON_START) - now);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const mins = Math.floor((remaining % 3600000) / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);

  return (
    <section className={`season-card ${live ? 'is-live' : ''}`}>
      <div className="season-card-glow" aria-hidden="true" />

      <div className="season-card-head">
        <div className="season-status">
          <span className={`season-dot ${live ? 'live' : ''}`} aria-hidden="true" />
          <span className="season-status-text">{statusLabel}</span>
        </div>
        <h2 className="season-title">{t('seasonOne')}</h2>
        <p className="season-window">
          {formatWindow(SEASON_START)} <span className="season-window-dash">→</span> {formatWindow(SEASON_END)}
          <span className="season-window-tz">{t('seasonUtc')}</span>
        </p>
      </div>

      <div className="season-meta">
        <div className="season-pool">
          <span className="season-meta-label">{t('seasonPrizePool')}</span>
          <span className="season-pool-value">
            1,000,000 <span className="season-pool-unit">{t('seasonCrystals')}</span>
          </span>
        </div>
        {!ended && (
          <div className="season-countdown">
            <span className="season-meta-label">{live ? t('seasonEndsIn') : t('seasonStartsIn')}</span>
            <span className="season-countdown-value">
              <span className="season-count-part">{days}<i>d</i></span>
              <span className="season-count-part">{hours}<i>h</i></span>
              <span className="season-count-part">{mins}<i>m</i></span>
              <span className="season-count-part">{secs}<i>s</i></span>
            </span>
          </div>
        )}
      </div>

      <div className="season-tiers">
        <span className="season-meta-label season-tiers-label">{t('seasonBadgesLabel')}</span>
        <div className="season-tier-row">
          {TIERS.map(tier => (
            <div className="season-tier" key={tier.key}>
              <div className={`season-tier-orb ${tier.key}`}>
                <img src={tier.img} alt="" />
              </div>
              <span className="season-tier-name">{t(tier.labelKey)}</span>
              <span className="season-tier-cut">{t(tier.cutKey)}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="season-footnote">{t('seasonGoodLuck')}</p>
    </section>
  );
};

export default SeasonCard;
