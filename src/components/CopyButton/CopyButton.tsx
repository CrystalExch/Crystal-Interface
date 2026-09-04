import React, { useState } from 'react';
import './CopyButton.css';

interface CopyButtonProps {
  textToCopy: string;
  style?: React.CSSProperties;
}

const CopyButton: React.FC<CopyButtonProps> = ({ textToCopy, style }) => {
  const [copySuccess, setCopySuccess] = useState(false);

  const handleCopy = (e: any) => {
    e.stopPropagation()
    navigator.clipboard.writeText(textToCopy);
    setCopySuccess(true);

    setTimeout(() => {
      setCopySuccess(false);
    }, 3000);
  };

  return (
    <div className="copy-wrapper" onClick={(e) => {handleCopy(e)}}>
      <div className="icon-container">
        <svg
          className={`copy-icon ${copySuccess ? 'hidden' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffffb5"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={style}
        >
          <rect x="7" y="7" width="15" height="15" rx="3" ry="3" />
          <path d="M17 7V5a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h2" />
        </svg>

        <svg
          className={`check-icon ${copySuccess ? 'visible' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffffb5"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={style}
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M8 12l3 3 6-6" />
        </svg>
      </div>
    </div>
  );
};

export default CopyButton;
