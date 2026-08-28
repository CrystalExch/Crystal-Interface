import { useLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import { TrendingUp } from 'lucide-react';

interface ReferralTierProps {
  commissionBonus: number;
}

interface TierInfo {
  name: string;
  color: string;
  rate: string;
  multiplier: string;
  minCrystals: number;
  next: {
    name: string;
    needed: number;
    minCrystals: number;
  } | null;
}

const ReferralTier: React.FC<ReferralTierProps> = ({ commissionBonus }) => {
  const { t } = useLanguage();

  const getTierInfo = (crystals: number): TierInfo => {
    if (crystals >= 500) {
      return {
        name: 'Gold',
        color: '#FFD700',
        rate: '25%',
        multiplier: '2x',
        minCrystals: 500,
        next: null,
      };
    }
    if (crystals >= 200) {
      return {
        name: 'Silver',
        color: '#C0C0C0',
        rate: '20%',
        multiplier: '1.5x',
        minCrystals: 200,
        next: {
          name: 'Gold',
          needed: 500 - crystals,
          minCrystals: 500,
        },
      };
    }
    return {
      name: 'Bronze',
      color: '#CD7F32',
      rate: '15%',
      multiplier: '1.25x',
      minCrystals: 0,
      next: {
        name: 'Silver',
        needed: 200 - crystals,
        minCrystals: 200,
      },
    };
  };

  const tier = getTierInfo(commissionBonus);
  const progressPercentage = tier.next
    ? ((commissionBonus - tier.minCrystals) /
        (tier.next.minCrystals - tier.minCrystals)) *
      100
    : 100;

  return (
    <div className="tier-section">
      <div className="tier-header">
        <div className="tier-header-left">
          <h3 className="tier-title">{commissionBonus} {t('crystalsFromReferrals2')}</h3>
          <div className="tier-badge" style={{ backgroundColor: tier.color }}>
            <TrendingUp size={16} />
            <span className="tier-badge-name">{tier.name}</span>
          </div>
        </div>
        {tier.next && (
          <div className="tier-next-info">
            <span className="tier-next-label">{t('nextTier')}</span>
            <span className="tier-next-name">{tier.next.name}</span>
          </div>
        )}
      </div>

      {tier.next && (
        <div className="tier-progress">
          <div className="tier-progress-bar">
            <div
              className="tier-progress-fill"
              style={{
                width: `${progressPercentage}%`,
                backgroundColor: tier.color,
              }}
            />
          </div>
          <p className="tier-progress-text">
            {commissionBonus} / {tier.next.minCrystals}
          </p>
        </div>
      )}

      {tier.next === null && (
        <div className="tier-max-message">
          <p className="tier-max-text">
            {t('youVeReachedTheHighestTierKeepGrowing')}
          </p>
        </div>
      )}

      <div className="tier-benefits">
        <div className="tier-benefit-card">
          <span className="tier-benefit-label">{t('commissionRate')}</span>
          <span className="tier-benefit-value" style={{ color: tier.color }}>
            {tier.rate}
          </span>
          <span className="tier-benefit-description">
            {t('ofTradingFeesGeneratedByReferrals')}
          </span>
        </div>
        <div className="tier-benefit-card">
          <span className="tier-benefit-label">{t('pointsMultiplier')}</span>
          <span className="tier-benefit-value" style={{ color: tier.color }}>
            {tier.multiplier}
          </span>
          <span className="tier-benefit-description">
            {t('boostOnCrystalPointsEarned')}
          </span>
        </div>
        <div className="tier-benefit-card">
          <span className="tier-benefit-label">{t('referralBonus')}</span>
          <span className="tier-benefit-value" style={{ color: tier.color }}>
            {tier.name === 'Gold'
              ? '5%'
              : tier.name === 'Silver'
              ? '3%'
              : '2%'}
          </span>
          <span className="tier-benefit-description">
            {t('ofYourReferralsCrystalEarnings')}
          </span>
        </div>
      </div>

      <div className="tier-requirements">
        <h4 className="tier-requirements-title">{t('tierRequirements')}</h4>
        <div className="tier-requirements-list">
          <div
            className={`tier-requirement-item ${
              commissionBonus >= 0 ? 'achieved' : ''
            }`}
          >
            <div className="tier-requirement-badge bronze">{t('bronze')}</div>
            <div className="tier-requirement-details">
              <span className="tier-requirement-refs">{t('n0Crystals')}</span>
              <span className="tier-requirement-benefits">
                {t('n15Rate125xMultiplier')}
              </span>
            </div>
          </div>
          <div
            className={`tier-requirement-item ${
              commissionBonus >= 200 ? 'achieved' : ''
            }`}
          >
            <div className="tier-requirement-badge silver">{t('silver')}</div>
            <div className="tier-requirement-details">
              <span className="tier-requirement-refs">{t('n200Crystals')}</span>
              <span className="tier-requirement-benefits">
                {t('n20Rate15xMultiplier')}
              </span>
            </div>
          </div>
          <div
            className={`tier-requirement-item ${
              commissionBonus >= 500 ? 'achieved' : ''
            }`}
          >
            <div className="tier-requirement-badge gold">{t('gold')}</div>
            <div className="tier-requirement-details">
              <span className="tier-requirement-refs">{t('n500Crystals')}</span>
              <span className="tier-requirement-benefits">
                {t('n25Rate2xMultiplier')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReferralTier;
