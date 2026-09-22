import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../../../contexts/LanguageContext';
import './SlippageSettingsPopup.css';

const SLIPPAGE_PRESETS = ['0.5', '1', '2', '5'];

export default function SlippageSettingsPopup({
  onClose,
  onApply,
  initial,
}: {
  onClose: () => void;
  onApply: (v: { slippage: string; fr: boolean; tip: string }) => void;
  initial: { slippage: string; fr: boolean; tip: string };
}) {
  const { t } = useLanguage();
  const [slippage, setSlippage] = useState(initial.slippage);
  const [fr] = useState(initial.fr);
  const [tip, setTip] = useState(initial.tip);
  const reset = () => { setSlippage('2'); setTip('50'); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsed = Number(slippage);
  const slippageWarning = Number.isFinite(parsed) && parsed >= 10
    ? t('boardHighSlippage')
    : Number.isFinite(parsed) && parsed > 0 && parsed < 0.5
      ? t('boardLowSlippage')
      : '';

  return createPortal(
    <div className="crystal-fun-portal">
    <div className="slippage-popup-backdrop" onMouseDown={onClose}>
      <div className="slippage-popup" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="slippage-popup-header">
          <h3 className="slippage-popup-title">{t('boardTradeSettings')}</h3>
          <button className="slippage-popup-close" onClick={onClose} aria-label={t('boardBack')}>×</button>
        </div>

        <div className="slippage-popup-body">
          <div className="slippage-popup-group">
            <div className="slippage-popup-label-row">
              <label className="slippage-popup-label">{t('boardMaxSlippage')}</label>
            </div>
            <div className="slippage-popup-preset-row">
              {SLIPPAGE_PRESETS.map(p => (
                <button
                  key={p}
                  className={`slippage-popup-preset ${slippage === p ? 'active' : ''}`}
                  onClick={() => setSlippage(p)}
                >
                  {p}%
                </button>
              ))}
              <div className={`slippage-popup-input-wrap ${SLIPPAGE_PRESETS.includes(slippage) ? '' : 'active'}`}>
                <input
                  className="slippage-popup-input"
                  value={slippage}
                  onChange={(e) => { const c = e.target.value.replace(/[^\d.]/g, ''); const i = c.indexOf('.'); setSlippage(i === -1 ? c : c.slice(0, i + 1) + c.slice(i + 1).replace(/\./g, '')); }}
                  placeholder="2"
                  inputMode="decimal"
                  aria-label={t('boardMaxSlippage')}
                />
                <span className="slippage-popup-suffix">%</span>
              </div>
            </div>
            {slippageWarning && <div className="slippage-popup-warning">{slippageWarning}</div>}
          </div>

          <div className="slippage-popup-group disabled" title={t('boardComingSoon')}>
            <div className="slippage-popup-label-row">
              <label className="slippage-popup-label">{t('boardFrontRun')}</label>
              <span className="slippage-popup-soon">{t('boardComingSoon')}</span>
            </div>
            <div className="slippage-popup-toggle">
              <button className="slippage-popup-toggle-option" disabled>{t('boardOn')}</button>
              <button className="slippage-popup-toggle-option active" disabled>{t('boardOff')}</button>
            </div>
          </div>

          <div className="slippage-popup-group">
            <div className="slippage-popup-label-row">
              <label className="slippage-popup-label">{t('boardTipAmount')}</label>
              <span className="slippage-popup-hint">{t('boardTipHint')}</span>
            </div>
            <div className="slippage-popup-input-wrap full">
              <input
                className="slippage-popup-input"
                value={tip}
                onChange={(e) => { const c = e.target.value.replace(/[^\d.]/g, ''); const i = c.indexOf('.'); setTip(i === -1 ? c : c.slice(0, i + 1) + c.slice(i + 1).replace(/\./g, '')); }}
                placeholder="50"
                inputMode="decimal"
                aria-label={t('boardTipAmount')}
              />
              <span className="slippage-popup-suffix">gwei</span>
            </div>
          </div>
        </div>

        <div className="slippage-popup-footer">
          <button className="slippage-popup-reset" onClick={reset}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M3 21v-5h5" />
            </svg>
            {t('boardReset')}
          </button>
          <button className="slippage-popup-apply" onClick={() => onApply({ slippage, fr, tip })}>{t('boardApply')}</button>
        </div>
      </div>
    </div>
    </div>,
    document.body,
  );
}
