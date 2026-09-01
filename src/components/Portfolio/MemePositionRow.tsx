import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import monadicon from '../../assets/monadlogo.svg';

const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}> = ({ content, children, position = 'top' }) => {
  const [shouldRender, setShouldRender] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current || !tooltipRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop;

    let top = 0;
    let left = 0;

    switch (position) {
      case 'top':
        top = rect.top + scrollY - tooltipRect.height - 25;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'bottom':
        top = rect.bottom + scrollY + 10;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case 'left':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.left + scrollX - tooltipRect.width - 10;
        break;
      case 'right':
        top = rect.top + scrollY + rect.height / 2;
        left = rect.right + scrollX + 10;
        break;
    }

    const Perpetuals = 10;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (position === 'top' || position === 'bottom') {
      left = Math.min(
        Math.max(left, Perpetuals + tooltipRect.width / 2),
        viewportWidth - Perpetuals - tooltipRect.width / 2,
      );
    } else {
      top = Math.min(
        Math.max(top, Perpetuals),
        viewportHeight - Perpetuals - tooltipRect.height,
      );
    }

    setTooltipPosition({ top, left });
  }, [position]);

  const handleMouseEnter = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(false);
    setShouldRender(true);

    fadeTimeoutRef.current = setTimeout(() => {
      setIsVisible(true);
      fadeTimeoutRef.current = null;
    }, 10);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(true);
    setIsVisible(false);

    fadeTimeoutRef.current = setTimeout(() => {
      setShouldRender(false);
      setIsLeaving(false);
      fadeTimeoutRef.current = null;
    }, 150);
  }, []);

  useEffect(() => {
    if (shouldRender && !isLeaving) {
      updatePosition();
      window.addEventListener('scroll', updatePosition);
      window.addEventListener('resize', updatePosition);
      return () => {
        window.removeEventListener('scroll', updatePosition);
        window.removeEventListener('resize', updatePosition);
      };
    }
  }, [shouldRender, updatePosition, isLeaving]);

  useEffect(() => {
    return () => {
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="tooltip-container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
      {shouldRender && createPortal(
        <div
          ref={tooltipRef}
          className={`tooltip tooltip-${position} ${isVisible ? 'tooltip-entering' : isLeaving ? 'tooltip-leaving' : ''}`}
          style={{
            position: 'absolute',
            top: `${tooltipPosition.top}px`,
            left: `${tooltipPosition.left}px`,
            transform: `${position === 'top' || position === 'bottom'
              ? 'translateX(-50%)'
              : position === 'left' || position === 'right'
                ? 'translateY(-50%)'
                : 'none'} scale(${isVisible ? 1 : 0})`,
            opacity: isVisible ? 1 : 0,
            zIndex: 9999,
            pointerEvents: 'none',
            transition: 'opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1), transform 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
            willChange: 'transform, opacity'
          }}
        >
          <div className="tooltip-content">
            {content}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const fmt = (v: number, d = 2): string => {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  if (d <= 0) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  const abs = Math.abs(v);
  if (abs >= 1) return v.toLocaleString('en-US', { maximumFractionDigits: d });
  return v.toLocaleString('en-US', { maximumFractionDigits: 8 });
};

const fmtAmount = (v: number, mode: 'MON' | 'USD', monPrice: number) => {
  if (mode === 'USD' && monPrice > 0) return `$${fmt(v * monPrice)}`;
  return `${fmt(v)}`;
};

export const MemePositionRow: React.FC<{
  p: any;
  isBlurred?: boolean;
  isHidden?: boolean;
  amountMode?: 'MON' | 'USD';
  monUsdPrice?: number;
  tokenImageErrors?: Record<string, boolean>;
  setTokenImageErrors?: (fn: any) => void;
  showHiddenTokens?: boolean;
  address?: string;
  toggleHideToken?: (tokenId: string) => void;
  onSellPosition?: (p: any, amount: string) => void;
  onPnlShare?: (data: any) => void;
  setpopup?: (v: number) => void;
}> = ({
  p,
  isBlurred = false,
  isHidden = false,
  amountMode = 'MON',
  monUsdPrice = 0,
  tokenImageErrors = {},
  setTokenImageErrors = () => { },
  showHiddenTokens = false,
  address = '',
  toggleHideToken = () => { },
  onSellPosition,
  onPnlShare,
  setpopup,
}) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const tokenShort =
    p.symbol || (p.tokenId ? `${p.tokenId.slice(0, 6)}…${p.tokenId.slice(-4)}` : 'Unknown');
  const tokenImageUrl = p.imageUrl || null;

  return (
      <div
        key={p.tokenId}
        className={`meme-portfolio-oc-item ${isHidden ? 'hidden-token' : ''}`}
        style={{ opacity: isHidden && showHiddenTokens ? 0.6 : 1 }}
      >
        <div className="meme-oc-cell">
          <div className="oc-meme-wallet-info">
            <div
              className="meme-portfolio-token-info"
              style={{ display: 'flex', alignItems: 'center' }}
            >
              <div className="meme-portfolio-token-icon-container">
                {tokenImageUrl && !tokenImageErrors[p.tokenId] ? (
                  <img
                    src={tokenImageUrl}
                    alt={p.symbol}
                    className="meme-portfolio-token-icon"
                    onError={() => {
                      setTokenImageErrors((prev: any) => ({ ...prev, [p.tokenId]: true }));
                    }}
                  />
                ) : (
                  <div
                    className="meme-portfolio-token-icon"
                    style={{
                      backgroundColor: 'rgba(35, 34, 41, .7)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: (p.symbol || '').length <= 3 ? '14px' : '12px',
                      fontWeight: '200',
                      color: '#ffffff',
                      borderRadius: '1px',
                      letterSpacing: (p.symbol || '').length > 3 ? '-0.5px' : '0',
                    }}
                  >
                    {(p.symbol || p.name || '?').slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className={`portfolio-launchpad-indicator ${p.source === 'nadfun' ? 'nadfun' : ''}`}>
                  <Tooltip content="Nad.fun">
                    <svg width="10" height="10" viewBox="0 0 32 32" className="header-launchpad-logo" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <defs>
                        <linearGradient id="nadfun" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#7C55FF" stopOpacity="1" />
                          <stop offset="100%" stopColor="#AD5FFB" stopOpacity="1" />
                        </linearGradient>
                      </defs>
                      <path fill="url(#nadfun)" d="m29.202 10.664-4.655-3.206-3.206-4.653A6.48 6.48 0 0 0 16.004 0a6.48 6.48 0 0 0-5.337 2.805L7.46 7.458l-4.654 3.206a6.474 6.474 0 0 0 0 10.672l4.654 3.206 3.207 4.653A6.48 6.48 0 0 0 16.004 32a6.5 6.5 0 0 0 5.337-2.805l3.177-4.616 4.684-3.236A6.49 6.49 0 0 0 32 16.007a6.47 6.47 0 0 0-2.806-5.335zm-6.377 5.47c-.467 1.009-1.655.838-2.605 1.06-2.264.528-2.502 6.813-3.05 8.35-.424 1.484-1.916 1.269-2.272 0-.631-1.53-.794-6.961-2.212-7.993-.743-.542-2.502-.267-3.177-.95-.668-.675-.698-1.729-.023-2.412l5.3-5.298a1.734 1.734 0 0 1 2.45 0l5.3 5.298c.505.505.586 1.306.297 1.937z" />
                    </svg>
                  </Tooltip>
                </div>
              </div>
              <span
                className="portfolio-meme-wallet-address portfolio-meme-clickable-token"
                onClick={() => {
                  navigate(`/meme/${p.tokenId}`)
                }}
              >
                <span className="meme-token-symbol-portfolio">
                  {tokenShort}
                </span>
                <span className="meme-token-name-portfolio">
                  {p.name}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="meme-oc-cell">
          <div className="meme-trade-info">
            <div className="meme-ordercenter-info">
              {amountMode === 'MON' && (
                <img
                  className="meme-portfolio-monad-icon"
                  src={monadicon}
                  alt="MONAD"
                />
              )}
              <span className={`meme-usd-amount buy ${isBlurred ? 'blurred' : ''}`}>
                {fmtAmount(
                  p.spentNative,
                  amountMode,
                  monUsdPrice,
                )}{' '}
              </span>
            </div>
            <span className="meme-token-amount">
              {fmt(p.boughtTokens)} {p.symbol || ''}
            </span>
          </div>
        </div>

        <div className="meme-oc-cell">
          <div className="meme-trade-info">
            <div className="meme-ordercenter-info">
              {amountMode === 'MON' && (
                <img
                  className="meme-portfolio-monad-icon"
                  src={monadicon}
                  alt="MONAD"
                />
              )}
              <span className={`meme-usd-amount sell ${isBlurred ? 'blurred' : ''}`}>
                {fmtAmount(
                  p.receivedNative,
                  amountMode,
                  monUsdPrice,
                )}
              </span>
            </div>
            <span className="meme-token-amount">
              {fmt(p.soldTokens)} {p.symbol || ''}
            </span>
          </div>
        </div>

        <div className="meme-oc-cell">
          <div className="meme-remaining-info">
            <div className="meme-remaining-container">
              <span className={`meme-remaining ${isBlurred ? 'blurred' : ''}`}>
                <img
                  src={monadicon}
                  className="meme-portfolio-monad-icon"
                />
                {fmt((typeof p.remainingTokens === 'bigint'
                  ? Number(p.remainingTokens) / 1e18
                  : Number(p.remainingTokens ?? 0)) * (p.lastPrice || 0))}
              </span>
              <span className="meme-remaining-percentage">
                {Math.min(p.remainingPct ?? 0, 100).toFixed(2)}%
              </span>
            </div>
            <div className="meme-remaining-bar">
              <div
                className="meme-remaining-bar-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, p.remainingPct)).toFixed(0)}%`,
                }}
              />
            </div>
          </div>
        </div>

        <div className="meme-oc-cell">
          <div className="meme-ordercenter-info">
            {amountMode === 'MON' && (
              <img
                className="meme-portfolio-pnl-monad-icon"
                src={monadicon}
                alt="MONAD"
              />
            )}
            <div className="meme-pnl-info">
              <span
                className={`meme-portfolio-pnl ${p.pnlNative >= 0 ? 'positive' : 'negative'} ${isBlurred ? 'blurred' : ''}`}
              >
                {p.pnlNative >= 0 ? '+' : '-'}
                {fmtAmount(
                  Math.abs(p.pnlNative),
                  amountMode,
                  monUsdPrice,
                )}{' '}
                (
                {p.spentNative > 0
                  ? ((p.pnlNative / p.spentNative) * 100).toFixed(1)
                  : '0.0'}
                %)
              </span>
            </div>
          </div>
        </div>

        <div className="meme-oc-cell">
          <div className="meme-portfolio-actions">
            <Tooltip content="Sell Token">
              <button
                className="meme-portfolio-action-btn"
                onClick={() => {
                  if (onSellPosition) {
                    onSellPosition(p, (p.remainingTokens * (p.lastPrice || 0)).toString());
                  }
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
              </button>
            </Tooltip>
            <Tooltip content="Share PnL">
              <button
                className="share-pnl-btn"
                onClick={() => {
                  const shareData = {
                    tokenAddress: p.tokenId,
                    tokenSymbol: p.symbol || 'Unknown',
                    tokenName: p.name || 'Unknown Token',
                    userAddress: address,
                    externalUserStats: {
                      balance: typeof p.remainingTokens === 'bigint' ? Number(p.remainingTokens) / 1e18 : Number(p.remainingTokens ?? 0),
                      amountBought: p.boughtTokens,
                      amountSold: p.soldTokens,
                      valueBought: p.spentNative,
                      valueSold: p.receivedNative,
                      valueNet: p.pnlNative,
                    },
                    currentPrice: p.lastPrice || 0,
                  };

                  if (onPnlShare) {
                    onPnlShare(shareData);
                  }


                  if (setpopup) {
                    setpopup(27);
                  }
                }}
              >
                <svg fill="currentColor" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="14" height="14">
                  <path d="M 31.964844 2.0078125 A 2 2 0 0 0 30.589844 2.5898438 L 20.349609 12.820312 A 2.57 2.57 0 0 0 19.910156 13.470703 A 2 2 0 0 0 21.759766 16.240234 L 30 16.240234 L 30 39.779297 A 2 2 0 0 0 34 39.779297 L 34 16.240234 L 42.25 16.240234 A 2 2 0 0 0 43.660156 12.820312 L 33.410156 2.5898438 A 2 2 0 0 0 31.964844 2.0078125 z M 4 21.619141 A 2 2 0 0 0 2 23.619141 L 2 56 A 2 2 0 0 0 4 58 L 60 58 A 2 2 0 0 0 62 56 L 62 23.619141 A 2 2 0 0 0 60 21.619141 L 44.269531 21.619141 A 2 2 0 0 0 44.269531 25.619141 L 58 25.619141 L 58 54 L 6 54 L 6 25.619141 L 19.730469 25.619141 A 2 2 0 0 0 19.730469 21.619141 L 4 21.619141 z" />
                </svg>
              </button>
            </Tooltip>
            {isHidden && showHiddenTokens ? (
              <Tooltip content="Unhide Token">
                <button
                  className="unhide-token-btn"
                  onClick={() => toggleHideToken(p.tokenId)}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </Tooltip>
            ) : !isHidden ? (
              <Tooltip content="Hide Token">
                <button
                  className="hide-token-btn"
                  onClick={() => toggleHideToken(p.tokenId)}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                </button>
              </Tooltip>
            ) : null}
          </div>
        </div>
      </div>
  );
};

export default MemePositionRow;
