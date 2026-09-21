import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import './VaultSelect.css';

export interface VaultSelectOption {
  value: string;
  label: string;
  icon?: string;
}

// A custom dropdown styled to match the create-vault market selector, so every
// picker in the vault UI (lockup, native/wrapped asset toggle) looks the same
// instead of falling back to the browser's native <select> popup.
const VaultSelect: React.FC<{
  value: string;
  options: VaultSelectOption[];
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
  compact?: boolean;
}> = ({ value, options, onChange, className = '', ariaLabel, compact = false }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div className={`vault-select ${compact ? 'vault-select-compact' : ''} ${className}`} ref={ref}>
      <button
        type="button"
        className="vault-select-trigger"
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
      >
        {selected?.icon && <img src={selected.icon} alt="" className="vault-select-icon" />}
        <span className="vault-select-value">{selected?.label ?? ''}</span>
        <ChevronDown size={14} className={`vault-select-chevron ${open ? 'is-open' : ''}`} />
      </button>
      {open && (
        <div className="vault-select-dropdown">
          {options.map((o) => (
            <div
              key={o.value}
              className={`vault-select-option ${o.value === value ? 'is-selected' : ''}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.icon && <img src={o.icon} alt="" className="vault-select-icon" />}
              <span>{o.label}</span>
              {compact && (
                <svg
                  className="vault-select-check"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M20 6L9 17L4 12"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default VaultSelect;
