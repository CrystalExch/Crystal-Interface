import React from 'react';
import { compactUsd, useVolumeTier } from './useVolumeTier';
import './VolumeTier.css';

interface VolumeTierBadgeProps {
  address: `0x${string}` | string | undefined;
  showProgress?: boolean;
}

const VolumeTierBadge: React.FC<VolumeTierBadgeProps> = ({ address, showProgress = false }) => {
  const data = useVolumeTier(address as string | undefined);
  const current = data?.tier ?? null;
  if (!address || !current) return null;

  const next = data?.nextTier ?? null;
  const progress = Math.max(0, Math.min((data?.progressBps ?? 0) / 100, 100));
  const title = next
    ? `${compactUsd(data?.volumeUsd ?? 0)} traded, ${compactUsd(data?.remainingUsd ?? 0)} to ${next.name}`
    : `${compactUsd(data?.volumeUsd ?? 0)} traded, top tier`;

  return (
    <div className="volume-tier-inline" title={title}>
      <span className={`volume-tier-badge volume-tier-badge-sm vt-tier-${current.tier}`}>
        {current.name}
      </span>
      {showProgress && (
        <div className="volume-tier-inline-progress">
          <div className="volume-tier-bar volume-tier-bar-sm">
            <div className="volume-tier-bar-fill" style={{ width: `${progress}%` }} />
          </div>
          <span className="volume-tier-inline-label">
            {next ? `${compactUsd(data?.remainingUsd ?? 0)} to ${next.name}` : 'Top tier'}
          </span>
        </div>
      )}
    </div>
  );
};

export default VolumeTierBadge;
