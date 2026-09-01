import { useLanguage } from '../../contexts/LanguageContext';
import React, { useState } from 'react';
import closebutton from '../../assets/close_button.png';

interface ImportWalletsPopupProps {
  onClose: () => void;
  onImport: (walletsText: string, addToSingleGroup: boolean) => boolean;
}

const ImportWalletsPopup: React.FC<ImportWalletsPopupProps> = ({ onClose, onImport }) => {
  const { t } = useLanguage();

  const [importText, setImportText] = useState('');
  const [addToSingleGroup, setAddToSingleGroup] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleImport = () => {
    if (!importText.trim()) return;
    if (onImport(importText, addToSingleGroup)) {
      onClose();
      return;
    }
    setFailed(true);
  };

  return (
    <div className="import-wallets-backdrop" onClick={onClose}>
      <div className="import-wallets-container" onClick={(e) => e.stopPropagation()}>
        <div className="import-wallets-header">
          <h3 className="import-wallets-title">{t('importWallets')}</h3>
          <button className="import-wallets-close" onClick={onClose}>
            <img src={closebutton} className="close-button-icon" alt={t('close')} />
          </button>
        </div>

        <div className="import-wallets-content">
          <textarea
            className="import-wallets-textarea"
            placeholder={t('pasteYourExportedWalletsHere')}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              if (failed) setFailed(false);
            }}
          />
          {failed && <div className="import-wallets-error">{t('noNewWalletsFound')}</div>}
          <div className="import-wallets-button-container">
            <button
                className="import-wallets-button"
                onClick={handleImport}
                disabled={!importText.trim()}
            >
                {t('import')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImportWalletsPopup;