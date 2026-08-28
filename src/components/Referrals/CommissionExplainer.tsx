import React from 'react';
import { useLanguage } from '../../contexts/LanguageContext';

const CommissionExplainer: React.FC = () => {
  const { t } = useLanguage();

  return (
    <div className="commission-explainer-section">
      <h2 className="commission-explainer-title">{t('commissionStructure')}</h2>
      <p className="commission-explainer-subtitle">
        {t('earnCompetitiveCommissionsOnEveryTradePlusBonus')}
      </p>
      <div className="commission-cards">
        <div className="commission-card">
          <div className="commission-card-header">
            <h3>{t('tradingFeeCommission')}</h3>
            <div className="commission-badge">{t('baseTier')}</div>
          </div>
          <div className="commission-card-body">
            <div className="commission-rate">10%+</div>
            <p className="commission-description">
              {t('earn10OrMoreOfAllTradingFees')}
            </p>
            <div className="commission-formula">
              <span className="formula-label">{t('formula')}</span>
              <code>{t('yourEarningsReferralTradingFees10')}</code>
            </div>
            <div className="commission-example">
              <span className="example-label">{t('example')}</span>
              <p>{t('ifYourReferralTrades100000With0')}</p>
            </div>
          </div>
        </div>

        <div className="commission-card highlighted">
          <div className="commission-card-header">
            <h3>{t('crystalPointsMultiplier')}</h3>
            <div className="commission-badge premium">{t('bonus')}</div>
          </div>
          <div className="commission-card-body">
            <div className="commission-rate">1.5x</div>
            <p className="commission-description">
              {t('boostYourCrystalPointsEarningsWithA1')}
            </p>
            <div className="commission-formula">
              <span className="formula-label">{t('formula')}</span>
              <code>{t('yourPointsBasePoints15')}</code>
            </div>
            <div className="commission-example">
              <span className="example-label">{t('example')}</span>
              <p>{t('ifYouNormallyEarn100PointsYouLl')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CommissionExplainer;
