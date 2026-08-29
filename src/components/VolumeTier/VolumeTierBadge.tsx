import React from 'react';
import { compactUsd, useVolumeTier } from './useVolumeTier';
import { useLanguage } from '../../contexts/LanguageContext';
import './VolumeTier.css';

interface VolumeTierBadgeProps {
  address: `0x${string}` | string | undefined;
  showProgress?: boolean;
}

const VolumeTierBadge: React.FC<VolumeTierBadgeProps> = ({ address, showProgress = false }) => {
  const { t } = useLanguage();
  const data = useVolumeTier(address as string | undefined);
  const current = data?.tier ?? null;
  if (!address || !current) return null;

  const next = data?.nextTier ?? null;
  const volume = data?.volumeUsd ?? 0;
  const remaining = data?.remainingUsd ?? 0;
  const progress = Math.max(0, Math.min((data?.progressBps ?? 0) / 100, 100));
  const title = next
    ? `${compactUsd(volume)} traded, ${compactUsd(remaining)} to ${next.name}`
    : `${compactUsd(volume)} traded, top tier`;

  const chip = (
    <span className={`vt-chip vt-tier-${current.tier}`}>
      <span className="vt-chip-gem" />
      {current.name}
    </span>
  );

  if (!showProgress) {
    return (
      <div className="volume-tier-inline" title={title}>
        {chip}
      </div>
    );
  }

  return (
    <div className="vt-status" data-tier={current.tier} title={title}>
      <div className="vt-status-head">
        <span className="vt-status-scale">
          {compactUsd(volume)}
          {next && <span className="vt-status-scale-max"> / {compactUsd(next.minVolumeUsd)}</span>}
        </span>
        <span className="vt-status-goal">
          {next ? (
            <>
              <span className="vt-status-goal-amount">{compactUsd(remaining)}</span>
              {` ${t('toTier')} `}
              <span className="vt-status-goal-tier">{next.name}</span>
            </>
          ) : (
            <span className="vt-status-goal-tier">{t('topTier')}</span>
          )}
        </span>
      </div>
      <div className="vt-status-rail">
        <div className="vt-status-fill" style={{ width: `${next ? progress : 100}%` }} />
      </div>
    </div>
  );
};

export default VolumeTierBadge;
