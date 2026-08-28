import { useLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import closebutton from '../../assets/close_button.png';
import './FeeScheduleModal.css';

interface FeeScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FeeScheduleModal: React.FC<FeeScheduleModalProps> = ({ isOpen, onClose }) => {
  const { t } = useLanguage();

  if (!isOpen) return null;

  const feeTiers = [
    {
      name: 'Bronze',
      tier: 1,
      volume: '$0+',
      cashback: '1x',
      referralCommission: '10%',
    },
    {
      name: 'Silver',
      tier: 2,
      volume: '$100K+',
      cashback: '2x',
      referralCommission: '20%',
    },
    {
      name: 'Gold',
      tier: 3,
      volume: '$500K+',
      cashback: '5x',
      referralCommission: '30%',
    },
    {
      name: 'Diamond',
      tier: 4,
      volume: '$1M+',
      cashback: '10x',
      referralCommission: '40%',
    },
  ];

  return (
    <div className="fee-schedule-overlay" onClick={onClose}>
      <div className="fee-schedule-container" onClick={(e) => e.stopPropagation()}>
        <div className="fee-schedule-header">
          <h2 className="fee-schedule-title">{t('feeTier')}</h2>
          <button className="fee-schedule-close" onClick={onClose}>
            <img src={closebutton} className="close-button-icon" alt={t('close')} />
          </button>
        </div>

        <div className="fee-schedule-body">
          {/* Introduction */}
          <div className="fee-schedule-intro">
            <p className="fee-schedule-description">
              Your fee tier is based on your monthly trailing trading volume across all markets. Higher volume unlocks lower fees and higher cashbacks.
            </p>
          </div>

          {/* Main Fee Tiers List */}
          <div className="fee-schedule-section">
            <div className="fee-schedule-table-wrapper">
              {feeTiers.map((tier) => (
                <div key={tier.tier} className="fee-tier-requirement-item achieved">
                  <div className={`tier-requirement-badge tier-${tier.tier}`}>
                    {tier.name}
                  </div>
                  <div className="fee-tier-requirement-details">
                    <span className="fee-tier-requirement-volume">{tier.volume} {t('volume2')}</span>
                    <span className="fee-tier-requirement-benefits">
                      {t('cashback')} {tier.cashback} {t('referralCommission')} {tier.referralCommission}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>


          {/* Notes */}
          {/* <div className="fee-schedule-notes">
            <h4 className="fee-schedule-notes-title">Notes</h4>
            <ul className="fee-schedule-notes-list">
              <li>Trading volume is calculated as a trailing sum across all markets</li>
              <li>Cashbacks are paid out daily in WMON</li>
              <li>Fee tiers are updated in real-time based on your trading activity</li>
            </ul>
          </div> */}
        </div>
      </div>
    </div>
  );
};

export default FeeScheduleModal;
