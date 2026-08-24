import React from 'react';
import { compactUsd, exactUsd, useVolumeTier } from './useVolumeTier';
import './VolumeTier.css';

interface VolumeTierProps {
  address: `0x${string}` | undefined;
}

const VolumeTier: React.FC<VolumeTierProps> = ({ address }) => {
  const data = useVolumeTier(address);
  if (!data || !data.tiers?.length) return null;

  const current = data.tier ?? null;
  const next = data.nextTier ?? null;
  const progress = Math.max(0, Math.min((data.progressBps ?? 0) / 100, 100));
  const windowLabel = data.windowDays > 0 ? `${data.windowDays}d volume` : 'lifetime volume';

  return (
    <div className="volume-tier-card">
      <div className="volume-tier-head">
        <div className="volume-tier-heading">
          <span className="volume-tier-title">Trading Tier</span>
          <span className="volume-tier-window">{windowLabel}</span>
        </div>
        {current && (
          <span className={`volume-tier-badge vt-tier-${current.tier}`}>{current.name}</span>
        )}
      </div>

      {address && (
        <div className="volume-tier-progress-block">
          <div className="volume-tier-volume">{exactUsd(data.volumeUsd ?? 0)}</div>
          <div className="volume-tier-bar">
            <div className="volume-tier-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className="volume-tier-progress-labels">
            {next ? (
              <>
                <span>{compactUsd(data.remainingUsd ?? 0)} to {next.name}</span>
                <span>{compactUsd(next.minVolumeUsd)}</span>
              </>
            ) : (
              <span>Top tier reached</span>
            )}
          </div>
        </div>
      )}

      <div className="volume-tier-ladder">
        {data.tiers.map((t) => {
          const reached = current ? t.minVolumeUsd <= current.minVolumeUsd : false;
          const isCurrent = current ? t.tier === current.tier : false;
          return (
            <div
              key={t.tier}
              className={`volume-tier-row${isCurrent ? ' is-current' : ''}${reached ? ' is-reached' : ''}`}
            >
              <span className={`volume-tier-dot vt-tier-${t.tier}`} />
              <span className="volume-tier-row-name">{t.name}</span>
              <span className="volume-tier-row-req">{compactUsd(t.minVolumeUsd)}+</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default VolumeTier;
