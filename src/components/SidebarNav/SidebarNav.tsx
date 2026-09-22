import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import GatedLink from './GatedLink';
import { DEPOSIT_PAGE_ENABLED } from '../../launchMode';
import './SidebarNav.css';
import { useLanguage } from '../../contexts/LanguageContext';
import candlestick from '../../assets/candlestick.png';
import portfolio from '../../assets/wallet_icon.svg';
import leaderboard from '../../assets/leaderboard.png';
import referrals from '../../assets/referrals.png';
import swap from '../../assets/circulararrow.png';
import twitter from '../../assets/twitter.png';
import discord from '../../assets/Discord.svg'
import docs from '../../assets/docs.png';
import liquidity from '../../assets/liquidity.svg';
import explorer from '../../assets/prism.png';
import tracker from '../../assets/tracker.png';
import perps from '../../assets/infinity.png'
import launchpad from '../../assets/launchpad.png';

interface SidebarNavProps {
  simpleView: boolean;
  setSimpleView: (value: boolean) => void;
}

const SidebarNav: React.FC<SidebarNavProps> = ({ simpleView, setSimpleView }) => {
  const location = useLocation();
  const path = location.pathname;
  const { t } = useLanguage();
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [expanded, setExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [linkClicked, setLinkClicked] = useState(false);
  const resizeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const backgroundlesslogo = '/CrystalLogo.png';

  const isMobile = windowWidth <= 1020;

  const handleSidebarMouseEnter = () => {
    if (!isMobile && !isResizing && !linkClicked) {
      setExpanded(true);
      document.body.classList.add('sidebar-hover-overlay');
    }
  };

  const handleSidebarMouseLeave = () => {
    if (!isMobile && !isResizing) {
      setExpanded(false);
      document.body.classList.remove('sidebar-hover-overlay');
      setLinkClicked(false);
    }
  };

  const handleLinkClick = () => {
    if (!isMobile) {
      setExpanded(false);
      setLinkClicked(true);
      document.body.classList.remove('sidebar-hover-overlay');
    }
  };

  useEffect(() => {
    const handleResize = () => {
      setIsResizing(true);
      if (resizeTimeoutRef.current) {
        clearTimeout(resizeTimeoutRef.current);
      }

      const newWidth = window.innerWidth;
      setWindowWidth(newWidth);

      if (newWidth <= 1020) {
        setExpanded(false);
      }
      if (newWidth > 1020 && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
      resizeTimeoutRef.current = setTimeout(() => {
        setIsResizing(false);
      }, 100);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeTimeoutRef.current) {
        clearTimeout(resizeTimeoutRef.current);
      }
    };
  }, [expanded, mobileMenuOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (mobileMenuOpen && event.target instanceof Element) {
        const mobileMenu = document.querySelector('.mobile-hamburger-menu');
        const hamburgerButton = document.querySelector('.mobile-hamburger-button');

        if (mobileMenu && !mobileMenu.contains(event.target) &&
          hamburgerButton && !hamburgerButton.contains(event.target)) {
          setMobileMenuOpen(false);
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [mobileMenuOpen]);

  const isTradingPage = ['/swap', '/limit', '/send', '/scale', '/market', '/sneakymarket', '/sneakylimit', '/sneakyscale'].some(
    (tradePath) => path === tradePath || path.startsWith(tradePath),
  );

  return (
    <>
      <div
        className={`sidebar-nav ${simpleView ? 'simple-view' : 'advanced-view'} ${expanded ? 'expanded' : 'collapsed'} ${isResizing ? 'no-transition' : ''}`}
      >
        {/* the outer is pointer-events:none so hover is driven from the inner, which
            holds every visible element in both collapsed and expanded states */}
        <div
          className={`sidebar-nav-inner ${isResizing ? 'no-transition' : ''}`}
          onMouseEnter={handleSidebarMouseEnter}
          onMouseLeave={handleSidebarMouseLeave}
        >
          {!isMobile && (
            <GatedLink to="/" className="sidebar-logo" onClick={handleLinkClick}>
              <img src={backgroundlesslogo} className="sidebar-logo-image" />
              <span className={`sidebar-logo-text ${isResizing ? 'no-transition' : ''}`}>CRYSTAL</span>
            </GatedLink>
          )}
          <div className="sidebar-links">
            <GatedLink
              to="/market"
              className={`view-mode-button ${path === '/market' || (isTradingPage && !simpleView) ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={(e) => {
                if (location.pathname === '/market' && !simpleView) {
                  e.preventDefault();
                } else {
                  setSimpleView(false);
                }
                handleLinkClick();
              }}
            >
              <img src={candlestick} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('trade')}</span>
            </GatedLink>
            {/* <GatedLink
              to="/perps"
              className={`page-mode-button ${path.startsWith('/perps') 
                  ? 'active'
                  : ''
                } ${isResizing ? 'no-transition' : ''}`}              
                onClick={handleLinkClick}
            >
              <img src={perps} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('Perpetuals')}</span>
            </GatedLink> */}
            <GatedLink
              to="/spectra"
              className={`page-mode-button ${path === '/spectra' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={explorer} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('spectra')}</span>
            </GatedLink>
            <GatedLink
              to="/launchpad"
              className={`page-mode-button ${path === '/launchpad' || path.startsWith('/launchpad/') ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={launchpad} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>crystal.fun</span>
            </GatedLink>
            <GatedLink
              to="/swap"
              className={`view-mode-button ${path === '/swap' || (isTradingPage && simpleView) ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={(e) => {
                if (location.pathname === '/swap' && simpleView) {
                  e.preventDefault();
                } else {
                  setSimpleView(true);
                }
                handleLinkClick();
              }}
            >
              <img src={swap} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('swap')}</span>
            </GatedLink>
            <GatedLink
              to="/earn"
              className={`page-mode-button ${path === '/earn' || path.startsWith('/earn/liquidity') || path.startsWith('/earn/vaults')
                  ? 'active'
                  : ''
                } ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={liquidity} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>
                {t('earn')}
              </span>
            </GatedLink>
            {DEPOSIT_PAGE_ENABLED && (
              <GatedLink
                to="/deposit"
                className={`page-mode-button ${path.startsWith('/deposit') ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={liquidity} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>
                  {t('preDeposit')}
                </span>
              </GatedLink>
            )}
            <GatedLink
              to="/portfolio"
              className={`page-mode-button ${path === '/portfolio' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={portfolio} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('portfolio')}</span>
            </GatedLink>
            {!isMobile && (
              <GatedLink
                to="/referrals"
                className={`page-mode-button ${path === '/referrals' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={referrals} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('referrals')}</span>
              </GatedLink>
            )}
            {!isMobile && <GatedLink
              to="/trackers"
              className={`page-mode-button ${path === '/trackers' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={tracker} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('Trackers')}</span>
            </GatedLink>}
            {/* leaderboard is hidden until its backend lands
            {!isMobile && (
              <GatedLink
                to="/leaderboard"
                className={`page-mode-button ${path === '/leaderboard' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={leaderboard} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('leaderboard')}</span>
              </GatedLink>
            )} */}
            {/* <GatedLink
              to="/lending"
              className={`page-mode-button ${path === '/lending' ? 'active' : ''} ${isResizing ? 'no-transition' : ''}`}
              onClick={handleLinkClick}
            >
              <img src={vaults} className="sidebar-icon" />
              <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('Lending')}</span>
            </GatedLink> */}

            {isMobile && (
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="mobile-hamburger-button"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="3" y1="12" x2="21" y2="12"></line>
                  <line x1="3" y1="6" x2="21" y2="6"></line>
                  <line x1="3" y1="18" x2="21" y2="18"></line>
                </svg>
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('Menu')}</span>
              </button>
            )}
          </div>

          {!isMobile && (
            <div className="sidebar-bottom">
              <a
                href="https://docs.crystal.exchange"
                target="_blank"
                rel="noreferrer"
                className={`sidebar-bottom-link ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={docs} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('docs')}</span>
              </a>
              <a
                href="https://discord.gg/CrystalExch"
                target="_blank"
                rel="noreferrer"
                className={`sidebar-bottom-link ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={discord} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{t('discord')}</span>
              </a>
              <a
                href="https://x.com/CrystalExch"
                target="_blank"
                rel="noreferrer"
                className={`sidebar-bottom-link ${isResizing ? 'no-transition' : ''}`}
                onClick={handleLinkClick}
              >
                <img src={twitter} className="sidebar-icon" />
                <span className={`sidebar-label ${isResizing ? 'no-transition' : ''}`}>{'X / ' + t('twitter')}</span>
              </a>
            </div>
          )}
        </div>
      </div>

      {isMobile && (
        <>
          <div
            className={`mobile-menu-backdrop ${mobileMenuOpen ? 'open' : ''}`}
            onClick={() => setMobileMenuOpen(false)}
          />

          <div className={`mobile-hamburger-menu ${mobileMenuOpen ? 'open' : ''}`}>
            <div className="mobile-menu-header">
              <div className="mobile-menu-logo">
                <img src={backgroundlesslogo} className="extitle-logo" />
                <span className="sidebar-mobile-text">CRYSTAL</span>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="mobile-menu-close">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>

            <div className="mobile-menu-content">
              <GatedLink
                to="/referrals"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={referrals} className="mobile-menu-icon" />
                <span>{t('referrals')}</span>
              </GatedLink>

              <GatedLink
                to="/trackers"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={tracker} className="mobile-menu-icon" />
                <span>{t('Trackers')}</span>
              </GatedLink>

              {/* leaderboard is hidden until its backend lands
              <GatedLink
                to="/leaderboard"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={leaderboard} className="mobile-menu-icon" />
                <span>{t('leaderboard')}</span>
              </GatedLink> */}

              <a
                href="https://docs.crystal.exchange"
                target="_blank"
                rel="noreferrer"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={docs} className="mobile-menu-icon" />
                <span>{t('docs')}</span>
              </a>
              <a
                href="https://discord.gg/CrystalExch"
                target="_blank"
                rel="noreferrer"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={discord} className="mobile-menu-icon" />
                <span>{t('discord')}</span>
              </a>
              <a
                href="https://x.com/CrystalExch"
                target="_blank"
                rel="noreferrer"
                className="mobile-menu-item"
                onClick={() => setMobileMenuOpen(false)}
              >
                <img src={twitter} className="mobile-menu-icon" />
                <span>{'X / ' + t('twitter')}</span>
              </a>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default SidebarNav;
