import { useLanguage } from '../../contexts/LanguageContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import './TrackerWidget.css';

import { AlertTokenRow, TweetCard, useTweetTracker, QuickBuyDeps } from './tweetTracker';
import { DisplayDropdown, DisplaySettings, Tooltip, loadDisplaySettings, safeParse } from '../SpectraWidget/SpectraWidget';
import circle from '../../assets/circle_handle.png';
import { loadBuyPresets } from '../../utils/presetManager';

interface TrackerWidgetProps extends QuickBuyDeps {
  isOpen: boolean;
  onClose: () => void;
  ownerAddress?: string;
  onSnapChange?: (snapSide: 'left' | 'right' | null, width: number) => void;
  monUsdPrice?: number;
  onQuickBuy?: (tradeAmount: string, token: any, setTradeAmount: any, setSliderPercent: any, setIsSigning: any, buySlippageValue: any, buyPriorityFee: any) => Promise<void>;
  quickAmounts?: Record<'new' | 'graduating' | 'graduated', string>;
  setQuickAmount?: (status: 'new' | 'graduating' | 'graduated', amount: string) => void;
  activePresets?: Record<'new' | 'graduating' | 'graduated', number>;
  setActivePreset?: (status: 'new' | 'graduating' | 'graduated', preset: number) => void;
  loadingTokens?: Set<string>;
}

const HEADER_HEIGHT = 53;
const SIDEBAR_WIDTH = 50;
const SNAP_THRESHOLD = 10;
const SNAP_HOVER_TIME = 300;

const TrackerWidget: React.FC<TrackerWidgetProps> = ({ isOpen, onClose, ownerAddress, onSnapChange, monUsdPrice = 1, onQuickBuy, quickAmounts = { new: '1000', graduating: '1000', graduated: '1000' }, setQuickAmount = () => {}, activePresets = { new: 1, graduating: 1, graduated: 1 }, setActivePreset = () => {}, loadingTokens = new Set() }) => {
  const [alertBuyPresets] = useState(() => loadBuyPresets());
  const handleAlertQuickBuy = useCallback(async (alertToken: any, amount: string) => {
    if (!onQuickBuy || !alertToken?.id) return;
    const status = (alertToken.status ?? 'new') as 'new' | 'graduating' | 'graduated';
    const preset = alertBuyPresets[activePresets?.[status] ?? 0];
    await onQuickBuy(
      amount,
      {
        ...alertToken,
        migrated: alertToken.migrated ?? status === 'graduated',
        market: alertToken.market ?? null,
        reserveQuote: alertToken.reserveQuote ?? null,
        reserveBase: alertToken.reserveBase ?? null,
      },
      () => {},
      () => {},
      () => {},
      preset?.slippage,
      preset?.priority,
    );
  }, [onQuickBuy, activePresets, alertBuyPresets]);
  const { t } = useLanguage();

  const widgetRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(() => safeParse(localStorage.getItem('tracker-widget-position'), { x: 100, y: 100 }));
  const [size, setSize] = useState(() => safeParse(localStorage.getItem('tracker-widget-size'), { width: 480, height: 700 }));
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [resizeDirection, setResizeDirection] = useState('');
  const [isSnapped, setIsSnapped] = useState<'left' | 'right' | null>(() => {
    const saved = localStorage.getItem('tracker-widget-snapped');
    return saved ? (saved as 'left' | 'right') : null;
  });
  const [snapZoneHover, setSnapZoneHover] = useState<'left' | 'right' | null>(null);
  const dragStartPos = useRef({ x: 0, y: 0 });
  const resizeStartPos = useRef({ x: 0, y: 0 });
  const resizeStartSize = useRef({ width: 0, height: 0 });
  const resizeStartPosition = useRef({ x: 0, y: 0 });
  const snapHoverTimeout = useRef<NodeJS.Timeout | null>(null);
  const presnapState = useRef<{ position: { x: number; y: number }; size: { width: number; height: number } } | null>(null);

  // Tweet tracking state
  const { tweets, kolTweets, alerts, tokenByHandle, trackedUsers, isConnected, addUser, removeUsers } = useTweetTracker(isOpen, ownerAddress);
  const [widgetTab, setWidgetTab] = useState<'alerts' | 'tweets'>('alerts');
  const [newUsername, setNewUsername] = useState('');
  const tweetsEndRef = useRef<HTMLDivElement>(null);

  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(loadDisplaySettings);
  useEffect(() => {
    localStorage.setItem('spectra-display-settings', JSON.stringify(displaySettings));
  }, [displaySettings]);
  useEffect(() => {
    localStorage.setItem('tracker-widget-position', JSON.stringify(position));
    localStorage.setItem('tracker-widget-size', JSON.stringify(size));

    if (isSnapped) {
      localStorage.setItem('tracker-widget-snapped', isSnapped);
    } else {
      localStorage.removeItem('tracker-widget-snapped');
    }
  }, [position, size, isSnapped]);

  const scrollToBottom = () => {
    tweetsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [tweets]);

  const handleDragStart = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).classList.contains('resize-handle')) {
      return;
    }
    if ((e.target as HTMLElement).closest('.tracker-controls, button')) {
      return;
    }

    if (isSnapped && presnapState.current) {
      setIsSnapped(null);
      setPosition(presnapState.current.position);
      setSize(presnapState.current.size);
      dragStartPos.current = {
        x: e.clientX - presnapState.current.position.x,
        y: e.clientY - presnapState.current.position.y,
      };
      presnapState.current = null;
    } else {
      dragStartPos.current = {
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      };
    }

    setIsDragging(true);
  }, [position, isSnapped]);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent, direction: string) => {
      e.stopPropagation();
      setIsResizing(true);
      setResizeDirection(direction);
      resizeStartPos.current = { x: e.clientX, y: e.clientY };
      resizeStartSize.current = { ...size };
      resizeStartPosition.current = { ...position };
    },
    [size, position]
  );

  useEffect(() => {
    if (onSnapChange) {
      onSnapChange(isSnapped, size.width);
    }
  }, [isSnapped, size.width, onSnapChange]);

  useEffect(() => {
    const handleWindowResize = () => {
      if (isSnapped) {
        if (isSnapped === 'left') {
          setPosition({ x: SIDEBAR_WIDTH, y: HEADER_HEIGHT });
          setSize(prev => ({
            width: Math.min(prev.width, window.innerWidth - SIDEBAR_WIDTH - 200),
            height: window.innerHeight - HEADER_HEIGHT
          }));
        } else if (isSnapped === 'right') {
          const maxWidth = window.innerWidth - SIDEBAR_WIDTH - 200;
          const newWidth = Math.min(size.width, maxWidth);
          setSize({
            width: newWidth,
            height: window.innerHeight - HEADER_HEIGHT
          });
          setPosition({
            x: window.innerWidth - newWidth,
            y: HEADER_HEIGHT
          });
        }
      } else {
        setPosition(prev => ({
          x: Math.max(SIDEBAR_WIDTH, Math.min(prev.x, window.innerWidth - size.width)),
          y: Math.max(HEADER_HEIGHT, Math.min(prev.y, window.innerHeight - size.height))
        }));
        setSize(prev => ({
          width: Math.min(prev.width, window.innerWidth - SIDEBAR_WIDTH),
          height: Math.min(prev.height, window.innerHeight - HEADER_HEIGHT)
        }));
      }
    };

    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [isSnapped, size.width]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        let newX = e.clientX - dragStartPos.current.x;
        let newY = e.clientY - dragStartPos.current.y;

        const maxX = window.innerWidth - size.width;
        const maxY = window.innerHeight - size.height;

        newX = Math.max(SIDEBAR_WIDTH, Math.min(newX, maxX));
        newY = Math.max(HEADER_HEIGHT, Math.min(newY, maxY));

        setPosition({ x: newX, y: newY });

        const distanceFromLeft = newX - SIDEBAR_WIDTH;
        const distanceFromRight = window.innerWidth - (newX + size.width);

        if (distanceFromLeft <= SNAP_THRESHOLD) {
          if (!snapHoverTimeout.current) {
            setSnapZoneHover('left');
            snapHoverTimeout.current = setTimeout(() => {
              presnapState.current = { position: { x: newX, y: newY }, size };

              setIsSnapped('left');
              const snappedWidth = Math.min(size.width, window.innerWidth - SIDEBAR_WIDTH - 200);
              setPosition({ x: SIDEBAR_WIDTH, y: HEADER_HEIGHT });
              setSize({ width: snappedWidth, height: window.innerHeight - HEADER_HEIGHT });
              setSnapZoneHover(null);
              snapHoverTimeout.current = null;
            }, SNAP_HOVER_TIME);
          }
        } else if (distanceFromRight <= SNAP_THRESHOLD) {
          if (!snapHoverTimeout.current) {
            setSnapZoneHover('right');
            snapHoverTimeout.current = setTimeout(() => {
              presnapState.current = { position: { x: newX, y: newY }, size };

              setIsSnapped('right');
              const snappedWidth = Math.min(size.width, window.innerWidth - SIDEBAR_WIDTH - 200);
              setPosition({ x: window.innerWidth - snappedWidth, y: HEADER_HEIGHT });
              setSize({ width: snappedWidth, height: window.innerHeight - HEADER_HEIGHT });
              setSnapZoneHover(null);
              snapHoverTimeout.current = null;
            }, SNAP_HOVER_TIME);
          }
        } else {
          if (snapHoverTimeout.current) {
            clearTimeout(snapHoverTimeout.current);
            snapHoverTimeout.current = null;
          }
          setSnapZoneHover(null);
        }
      } else if (isResizing) {
        const deltaX = e.clientX - resizeStartPos.current.x;
        const deltaY = e.clientY - resizeStartPos.current.y;

        let newWidth = resizeStartSize.current.width;
        let newHeight = resizeStartSize.current.height;
        let newX = resizeStartPosition.current.x;
        let newY = resizeStartPosition.current.y;

        if (isSnapped === 'left' && resizeDirection === 'right') {
          newWidth = Math.max(200, Math.min(resizeStartSize.current.width + deltaX, window.innerWidth - SIDEBAR_WIDTH));
        } else if (isSnapped === 'right' && resizeDirection === 'left') {
          newWidth = Math.max(200, Math.min(resizeStartSize.current.width - deltaX, window.innerWidth));
          newX = window.innerWidth - newWidth;
        } else if (!isSnapped) {
          if (resizeDirection.includes('right')) {
            newWidth = Math.max(200, Math.min(resizeStartSize.current.width + deltaX, window.innerWidth - newX));
          }
          if (resizeDirection.includes('left')) {
            const maxWidthIncrease = newX - SIDEBAR_WIDTH;
            newWidth = Math.max(200, Math.min(resizeStartSize.current.width - deltaX, resizeStartSize.current.width + maxWidthIncrease));
            if (newWidth > 200) {
              newX = Math.max(SIDEBAR_WIDTH, resizeStartPosition.current.x + deltaX);
            }
          }
          if (resizeDirection.includes('bottom')) {
            newHeight = Math.max(150, Math.min(resizeStartSize.current.height + deltaY, window.innerHeight - newY));
          }
          if (resizeDirection.includes('top')) {
            const maxHeightIncrease = newY - HEADER_HEIGHT;
            newHeight = Math.max(150, Math.min(resizeStartSize.current.height - deltaY, resizeStartSize.current.height + maxHeightIncrease));
            if (newHeight > 150) {
              newY = Math.max(HEADER_HEIGHT, resizeStartPosition.current.y + deltaY);
            }
          }
        }

        setSize({ width: newWidth, height: newHeight });
        setPosition({ x: newX, y: newY });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
      setResizeDirection('');

      if (snapHoverTimeout.current) {
        clearTimeout(snapHoverTimeout.current);
        snapHoverTimeout.current = null;
      }
      setSnapZoneHover(null);
    };

    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, isResizing, resizeDirection, size, isSnapped]);

  if (!isOpen) return null;

  return (
    <>
      {(isDragging || isResizing) && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          zIndex: 10000,
          cursor: isDragging ? 'move' : 'resize',
          userSelect: 'none'
        }} />
      )}
      {snapZoneHover && (
        <>
          <div className={`snap-zone-overlay left ${snapZoneHover === 'left' ? 'active' : ''}`} />
          <div className={`snap-zone-overlay right ${snapZoneHover === 'right' ? 'active' : ''}`} />
        </>
      )}

      <div
        ref={widgetRef}
        className={`tracker-widget ${isDragging ? 'dragging' : ''} ${isResizing ? 'resizing' : ''} ${isSnapped ? `snapped snapped-${isSnapped}` : ''}`}
        style={{
          left: `${position.x}px`,
          top: `${position.y}px`,
          width: `${size.width}px`,
          height: `${size.height - 35}px`,
        }}
      >
        <div className="spectra-widget-header">
          <div className="spectra-filters-header" onMouseDown={handleDragStart}>
          <div className="spectra-status-tabs">
            <button
              className={`spectra-status-tab ${widgetTab === 'alerts' ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setWidgetTab('alerts');
              }}
            >
              {t('alerts')}
            </button>
            <button
              className={`spectra-status-tab ${widgetTab === 'tweets' ? 'active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setWidgetTab('tweets');
              }}
            >
              {t('tweets')}
            </button>
          </div>
          <div className="spectra-widget-header-right">
            <div className="spectra-column-title-right">
              <div className="spectra-filters-button-wrapper">
                <DisplayDropdown
                  settings={displaySettings}
                  onSettingsChange={setDisplaySettings}
                  quickAmountsSecond={quickAmounts}
                  setQuickAmountSecond={setQuickAmount}
                  activePresetsSecond={activePresets}
                  setActivePresetSecond={setActivePreset}
                />
              </div>
            </div>
            <div className="spectra-divider" />
            <Tooltip content="Open Trackers in a new tab">
              <button
                className="spectra-open-new-tab-button"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(`${window.location.origin}/trackers`, '_blank');
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="link-icon"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
              </button>
            </Tooltip>
            <button
              className="spectra-filters-close-button"
              onClick={() => {
                if (onSnapChange) {
                  onSnapChange(null, 0);
                }
                setIsSnapped(null);
                onClose();
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>
          <div className="quickbuy-drag-handle">
            <div className="circle-row">
              <img src={circle} className="circle" />
            </div>
          </div>
          </div>
        </div>

        <div className="tracker-content">
          {/* <div className="tracker-controls">
            <div className="add-user-section">
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && (addUser(newUsername), setNewUsername(''))}
                placeholder="Enter username (e.g., elonmusk)"
                className="username-input"
              />
              <button onClick={() => (addUser(newUsername), setNewUsername(''))} className="add-button">
                Track
              </button>
            </div>

            {trackedUsers.length > 0 && (
              <div className="tracked-users">
                <div className="tracked-users-title">Tracking:</div>
                {trackedUsers.map((user) => (
                  <div key={user} className="tracked-user-chip">
                    @{user}
                    <button onClick={() => removeUsers([user])} className="remove-user-btn">
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div> */}

          {widgetTab === 'alerts' ? (
            <div className="tweets-container alerts-list">
              {alerts.length === 0 ? (
                <div className="empty-state">
                  <p>{t('noAlertsYet')}</p>
                </div>
              ) : (
                alerts.map((alert) => (
                  <AlertTokenRow
                    key={alert.token.id}
                    token={alert.token}
                    tweet={alert.tweet}
                    displaySettings={displaySettings}
                    monUsdPrice={monUsdPrice}
                    quickbuyAmount={quickAmounts[alert.token.status]}
                    quickbuyAmountSecond={quickAmounts[alert.token.status]}
                    loadingTokens={loadingTokens}
                    handleQuickBuy={handleAlertQuickBuy}
                  />
                ))
              )}
            </div>
          ) : (
            <div className="tweets-container">
              {kolTweets.length === 0 ? (
                <div className="empty-state">
                  <p>{t('noTweetsYet')}</p>
                  <p className="empty-subtext">{t('addUsersAboveToStartTracking')}</p>
                </div>
              ) : (
                kolTweets.map((tweet, idx) => (
                  <TweetCard key={`${tweet.tweet.id}-${idx}`} tweet={tweet} />
                ))
              )}
              <div ref={tweetsEndRef} />
            </div>
          )}
        </div>

        {!isSnapped && (
          <>
            <div className="resize-handle top-left" onMouseDown={(e) => handleResizeStart(e, 'top-left')} />
            <div className="resize-handle top-right" onMouseDown={(e) => handleResizeStart(e, 'top-right')} />
            <div className="resize-handle bottom-left" onMouseDown={(e) => handleResizeStart(e, 'bottom-left')} />
            <div className="resize-handle bottom-right" onMouseDown={(e) => handleResizeStart(e, 'bottom-right')} />
            <div className="resize-handle top" onMouseDown={(e) => handleResizeStart(e, 'top')} />
            <div className="resize-handle bottom" onMouseDown={(e) => handleResizeStart(e, 'bottom')} />
            <div className="resize-handle left" onMouseDown={(e) => handleResizeStart(e, 'left')} />
            <div className="resize-handle right" onMouseDown={(e) => handleResizeStart(e, 'right')} />
          </>
        )}

        {isSnapped === 'left' && (
          <div className="resize-handle right snapped-resize" onMouseDown={(e) => handleResizeStart(e, 'right')} />
        )}
        {isSnapped === 'right' && (
          <div className="resize-handle left snapped-resize" onMouseDown={(e) => handleResizeStart(e, 'left')} />
        )}
      </div>
    </>
  );
};

export default TrackerWidget;
