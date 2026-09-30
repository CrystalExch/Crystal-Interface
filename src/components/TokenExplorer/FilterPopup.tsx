import { useLanguage } from '../../contexts/LanguageContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import crystallogo from '../../assets/CrystalSVG.svg';
import kaching from '../../assets/ka-ching.mp3';
import reset from '../../assets/reset.svg';
import stepaudio from '../../assets/step_audio.mp3';

interface AlertSettings {
  soundAlertsEnabled: boolean;
  volume: number;
  sounds: {
    newPairs: string;
    pairMigrating: string;
    migrated: string;
  };
}

interface TabFilters {
  new: any;
  graduating: any;
  graduated: any;
}

export type ExplorerFilterTab = 'new' | 'graduating' | 'graduated';
export type ExplorerFilterSection = 'audit' | 'metrics' | 'socials';

interface FilterPopupProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AlertSettings;
  onSettingsChange: (settings: AlertSettings) => void;
  explorerFilters: TabFilters;
  explorerFiltersActiveTab: ExplorerFilterTab;
  explorerFiltersActiveSection: ExplorerFilterSection;
  setExplorerFiltersActiveSection: React.Dispatch<React.SetStateAction<ExplorerFilterSection>>;
  handleExplorerTabSwitch: (tab: ExplorerFilterTab) => void;
  handleExplorerFiltersReset: () => void;
  handleExplorerFilterInputChange: (field: string, value: string | boolean) => void;
  handleExplorerFiltersApply: () => void;
  dropdown?: boolean;
}

const FilterPopup: React.FC<FilterPopupProps> = ({
  isOpen,
  onClose,
  settings,
  onSettingsChange,
  explorerFilters,
  explorerFiltersActiveTab,
  explorerFiltersActiveSection,
  setExplorerFiltersActiveSection,
  handleExplorerTabSwitch,
  handleExplorerFiltersReset,
  handleExplorerFilterInputChange,
  handleExplorerFiltersApply,
  dropdown = false,
}) => {
  const { t } = useLanguage();

  const [isDragging, setIsDragging] = useState(false);
  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>(
    {},
  );

  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const setUploadError = (k: string, msg: string) =>
    setUploadErrors((prev) => ({ ...prev, [k]: msg }));

  const sliderRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastVolumeRef = useRef<number>(settings.volume);

  const toggleDropdown = (key: string) => {
    setOpenDropdowns((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const closeDropdown = (key: string) => {
    setOpenDropdowns((prev) => ({
      ...prev,
      [key]: false,
    }));
  };

  const getSoundDisplayName = (soundPath: string) => {
    if (soundPath === stepaudio) return 'Step Audio';
    if (soundPath === kaching) return 'Ka-ching';
    if (soundPath.includes('blob:')) return 'Custom Audio';
    return 'Step Audio';
  };

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = settings.volume / 100;
    }
  }, [settings.volume]);

  const updateSetting = <K extends keyof AlertSettings>(
    key: K,
    value: AlertSettings[K],
  ) => onSettingsChange({ ...settings, [key]: value });

  const updateSoundSetting = (
    key: keyof AlertSettings['sounds'],
    value: string,
  ) => {
    onSettingsChange({
      ...settings,
      sounds: { ...settings.sounds, [key]: value },
    });
  };

  const handleVolumeChange = useCallback((clientX: number) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const percentage = Math.max(
      0,
      Math.min(100, ((clientX - rect.left) / rect.width) * 100),
    );
    updateSetting('volume', Math.round(percentage));
  }, []);

  const handleVolumeSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newVolume = parseInt(e.target.value, 10);
      updateSetting('volume', newVolume);
    },
    [],
  );

  const handleVolumeChangeEnd = useCallback(() => {
    if (
      audioRef.current &&
      Math.abs(settings.volume - lastVolumeRef.current) > 0
    ) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(console.error);
    }
    lastVolumeRef.current = settings.volume;
    setIsDragging(false);
  }, [settings.volume]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) handleVolumeChange(e.clientX);
    };
    const handleMouseUp = () => {
      if (isDragging) handleVolumeChangeEnd();
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleVolumeChange, handleVolumeChangeEnd]);

  const playSound = (soundType: keyof AlertSettings['sounds']) => {
    if (!audioRef.current) return;

    const raw = settings.sounds[soundType];
    const dead = typeof raw === 'string' && raw.startsWith('blob:');
    const soundUrl = !raw || raw === 'Default' || dead ? stepaudio : raw;

    const audio = new Audio(soundUrl);
    audio.volume = settings.volume / 100;
    audio.currentTime = 0;
    audio.play().catch(() => { });
  };

  const handleFileUpload = (
    soundType: keyof AlertSettings['sounds'],
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    // an object URL dies with the document, so a custom sound saved that way played
    // nothing after a refresh. a data URL survives, at the cost of a size limit.
    const MAX_BYTES = 1024 * 1024;
    if (file.size > MAX_BYTES) {
      setUploadError(soundType, 'File too large (max 1MB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setUploadError(soundType, 'Could not read that file');
        return;
      }
      setUploadError(soundType, '');
      updateSoundSetting(soundType, result);
    };
    reader.onerror = () => setUploadError(soundType, 'Could not read that file');
    reader.readAsDataURL(file);
  };

  const selectSound = (
    soundType: keyof AlertSettings['sounds'],
    soundValue: string,
  ) => {
    updateSoundSetting(soundType, soundValue);
  };

  if (!isOpen) return null;

  const popup = (
      <div className="explorer-filters-popup" onClick={(e) => e.stopPropagation()}>
        <div className="explorer-filters-header">
          <h2 className="filters-title">{t('filters')}</h2>
          <button className="filters-close-button" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div className="status-tabs">
          <button
            className={`status-tab ${explorerFiltersActiveTab === 'new' ? 'active' : ''}`}
            onClick={() => handleExplorerTabSwitch('new')}
          >
            {t('newPairs')}
          </button>
          <button
            className={`status-tab ${explorerFiltersActiveTab === 'graduating' ? 'active' : ''}`}
            onClick={() => handleExplorerTabSwitch('graduating')}
          >
            {t('graduating')}
          </button>
          <button
            className={`status-tab ${explorerFiltersActiveTab === 'graduated' ? 'active' : ''}`}
            onClick={() => handleExplorerTabSwitch('graduated')}
          >
            {t('boardGraduated')}
          </button>
          <button className="explorer-revert-button" onClick={handleExplorerFiltersReset}>
            <img className="filters-reset-icon" src={reset} />
          </button>
        </div>
        <div className="protocols-section">
          <span className="keyword-label">{t('protocols')}</span>
          <div className="protocols-content">
            <div
              className={`protocol-crystal-container ${explorerFilters[explorerFiltersActiveTab]?.sourceCrystal ? 'active' : ''}`}
              onClick={() => handleExplorerFilterInputChange(
                'sourceCrystal',
                !explorerFilters[explorerFiltersActiveTab]?.sourceCrystal,
              )}
              style={{
                cursor: 'pointer',
                opacity: explorerFilters[explorerFiltersActiveTab]?.sourceCrystal ? 1 : 0.55,
              }}
            >
              <img
                className="protocol-crystal"
                src={crystallogo}
                loading="lazy"
                decoding="async"
                style={{ width: 15, height: 15 }}
              />
              <span className="protocol-crystal" style={{ color: '#aaaecf' }}>Crystal</span>
            </div>
            <div
              className={`protocol-nadfun-container ${explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV1 ? 'active' : ''}`}
              onClick={() => handleExplorerFilterInputChange(
                'sourceNadfunV1',
                !explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV1,
              )}
              style={{
                cursor: 'pointer',
                opacity: explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV1 ? 1 : 0.55,
              }}
            >
              <svg width="15" height="15" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path fill="#945AFF" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
              </svg>
              <span className="protocol-nadfun">{t('nadFun')} V1</span>
            </div>
            <div
              className={`protocol-nadfun-container ${explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV2 ? 'active' : ''}`}
              onClick={() => handleExplorerFilterInputChange(
                'sourceNadfunV2',
                !explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV2,
              )}
              style={{
                cursor: 'pointer',
                opacity: explorerFilters[explorerFiltersActiveTab]?.sourceNadfunV2 ? 1 : 0.55,
              }}
            >
              <svg width="15" height="15" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path fill="#945AFF" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
              </svg>
              <span className="protocol-nadfun">{t('nadFun')} V2</span>
            </div>
          </div>
        </div>
        <div className="keywords-section">
          <div className="keyword-group">
            <div className="keyword-label">{t('search')}</div>
            <input
              type="text"
              placeholder={t('search2')}
              value={explorerFilters[explorerFiltersActiveTab]?.searchKeywords || ''}
              onChange={(e) => handleExplorerFilterInputChange('searchKeywords', e.target.value)}
              className="keyword-input"
            />
          </div>
        </div>

        <div className="section-tabs">
          <button
            className={`section-tab ${explorerFiltersActiveSection === 'audit' ? 'active' : ''}`}
            onClick={() => {
              setExplorerFiltersActiveSection('audit')
              localStorage.setItem('crystal_explorer_active_section', 'audit');
            }}
          >
            {t('audit')}
          </button>
          <button
            className={`section-tab ${explorerFiltersActiveSection === 'metrics' ? 'active' : ''}`}
            onClick={() => {
              setExplorerFiltersActiveSection('metrics')
              localStorage.setItem('crystal_explorer_active_section', 'metrics');
            }}
          >
            {t('metrics')}
          </button>
          <button
            className={`section-tab ${explorerFiltersActiveSection === 'socials' ? 'active' : ''}`}
            onClick={() => {
              setExplorerFiltersActiveSection('socials')
              localStorage.setItem('crystal_explorer_active_section', 'socials');
            }}
          >
            {t('socials')}
          </button>
        </div>

        <div className="filters-content">
          {explorerFiltersActiveSection === 'audit' && (
            <div className="audit-filters">
              <div className="filter-row">
                <span className="filter-label">{t('ageHours')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.ageMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('ageMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.ageMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('ageMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('boardHolders')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.holdersMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('holdersMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.holdersMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('holdersMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              {/* <div className="filter-row">
                <span className="filter-label">Pro Traders</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder="Min"
                    value={explorerFilters[explorerFiltersActiveTab]?.proTradersMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('proTradersMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder="Max"
                    value={explorerFilters[explorerFiltersActiveTab]?.proTradersMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('proTradersMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div> */}

              <div className="filter-row">
                <span className="filter-label">{t('top10Holders')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.top10HoldingMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('top10HoldingMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.top10HoldingMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('top10HoldingMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('devHolding')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.devHoldingMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('devHoldingMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.devHoldingMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('devHoldingMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('snipers')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.sniperHoldingMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('sniperHoldingMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.sniperHoldingMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('sniperHoldingMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              {/* <div className="filter-row">
                <span className="filter-label">Insider Holding %</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder="Min"
                    value={explorerFilters[explorerFiltersActiveTab]?.insiderHoldingMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('insiderHoldingMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder="Max"
                    value={explorerFilters[explorerFiltersActiveTab]?.insiderHoldingMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('insiderHoldingMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div> */}
            </div>
          )}

          {explorerFiltersActiveSection === 'metrics' && (
            <div className="metrics-filters">
              <div className="filter-row">
                <span className="filter-label">{t('boardMarketCap')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.marketCapMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('marketCapMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.marketCapMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('marketCapMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('volume')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.volume24hMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('volume24hMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.volume24hMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('volume24hMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('buyTransactions')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.buyTransactionsMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('buyTransactionsMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.buyTransactionsMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('buyTransactionsMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>

              <div className="filter-row">
                <span className="filter-label">{t('sellTransactions')}</span>
                <div className="filter-inputs">
                  <input
                    type="text"
                    placeholder={t('min3')}
                    value={explorerFilters[explorerFiltersActiveTab]?.sellTransactionsMin || ''}
                    onChange={(e) => handleExplorerFilterInputChange('sellTransactionsMin', e.target.value)}
                    className="filter-input"
                  />
                  <input
                    type="text"
                    placeholder={t('boardMax')}
                    value={explorerFilters[explorerFiltersActiveTab]?.sellTransactionsMax || ''}
                    onChange={(e) => handleExplorerFilterInputChange('sellTransactionsMax', e.target.value)}
                    className="filter-input"
                  />
                </div>
              </div>
            </div>
          )}

          {explorerFiltersActiveSection === 'socials' && (
            <div className="socials-filters">
              <div className="social-checkboxes">
                <div className="checkbox-row">
                  <input
                    type="checkbox"
                    id="hasWebsite"
                    checked={explorerFilters[explorerFiltersActiveTab]?.hasWebsite || false}
                    onChange={(e) => handleExplorerFilterInputChange('hasWebsite', e.target.checked)}
                    className="filter-checkbox"
                  />
                  <label htmlFor="hasWebsite" className="checkbox-label">{t('hasWebsite')}</label>
                </div>

                <div className="checkbox-row">
                  <input
                    type="checkbox"
                    id="hasTwitter"
                    checked={explorerFilters[explorerFiltersActiveTab]?.hasTwitter || false}
                    onChange={(e) => handleExplorerFilterInputChange('hasTwitter', e.target.checked)}
                    className="filter-checkbox"
                  />
                  <label htmlFor="hasTwitter" className="checkbox-label">{t('hasTwitter')}</label>
                </div>

                <div className="checkbox-row">
                  <input
                    type="checkbox"
                    id="hasTelegram"
                    checked={explorerFilters[explorerFiltersActiveTab]?.hasTelegram || false}
                    onChange={(e) => handleExplorerFilterInputChange('hasTelegram', e.target.checked)}
                    className="filter-checkbox"
                  />
                  <label htmlFor="hasTelegram" className="checkbox-label">{t('hasTelegram')}</label>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="filters-actions">
          <div className="action-buttons-right">
            <button className="apply-button" onClick={() => {
              handleExplorerFiltersApply();
              onClose();
            }}>
              {t('applyAll')}
            </button>
          </div>
        </div>
      </div>
  );

  return dropdown ? (
    <div className="spectra-filter-dropdown">{popup}</div>
  ) : (
    <div className="alerts-popup-overlay" onClick={onClose}>{popup}</div>
  );
};

export default FilterPopup;
