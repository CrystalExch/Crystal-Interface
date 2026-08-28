import { useLanguage } from '../../contexts/LanguageContext';
import React from 'react';
import { compactUsd, exactUsd, useVolumeTier } from './useVolumeTier';
import './VolumeTier.css';

interface VolumeTierProps {
  address: `0x${string}` | undefined;
}

const VolumeTier: React.FC<VolumeTierProps> = ({ address }) => {
  const { t } = useLanguage();

  const data = useVolumeTier(address);
  if (!data || !data.tiers?.length) return null;

  const current = data.tier ?? null;
  const next = data.nextTier ?? null;
  const progress = Math.max(0, Math.min((data.progressBps ?? 0) / 100, 100));
  const windowLabel = data.windowDays > 0 ? `${data.windowDays}d volume` : 'lifetime volume';

  return (
    <div className="volume-tier-strip">
      <div className="volume-tier-summary">
        <div className="volume-tier-labels">
          <span className="volume-tier-title">{t('tradingTier')}</span>
          <span className="volume-tier-window">{windowLabel}</span>
        </div>
        {address ? (
          <div className="volume-tier-current">
            <span className="volume-tier-volume">{exactUsd(data.volumeUsd ?? 0)}</span>
            {current && (
              <span className={`volume-tier-badge vt-tier-${current.tier}`}>{current.name}</span>
            )}
          </div>
        ) : (
          <span className="volume-tier-window">{t('connectAWalletToSeeYourTier')}</span>
        )}
      </div>

      <div className="volume-tier-track">
        <div className="volume-tier-rail">
          <div className="volume-tier-rail-fill" style={{ width: `${address ? progress : 0}%` }} />
        </div>
        <div className="volume-tier-steps">
          {data.tiers.map((t) => {
            const reached = current ? t.minVolumeUsd <= current.minVolumeUsd : false;
            const isCurrent = current ? t.tier === current.tier : false;
            return (
              <div
                key={t.tier}
                className={`volume-tier-step${isCurrent ? ' is-current' : ''}${reached ? ' is-reached' : ''}`}
              >
                <span className={`volume-tier-node vt-tier-${t.tier}`} />
                <span className="volume-tier-step-name">{t.name}</span>
                <span className="volume-tier-step-req">{compactUsd(t.minVolumeUsd)}+</span>
              </div>
            );
          })}
        </div>
      </div>

      {address && (
        <div className="volume-tier-footnote">
          {next
            ? `${compactUsd(data.remainingUsd ?? 0)} more to reach ${next.name}`
            : 'Top tier reached'}
        </div>
      )}
    </div>
  );
};

export default VolumeTier;
