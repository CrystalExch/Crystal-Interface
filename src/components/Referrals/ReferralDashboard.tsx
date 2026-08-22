import React, { useState } from 'react';
import { Share2 } from 'lucide-react';
import EnterCode from './EnterACode';
import ReferralResources from './ReferralResources';
import Leaderboard from './Leaderboard';
import ReferralBackground from '../../assets/referrals_bg.webp';
import defaultPfp from '../../assets/leaderboard_default.png';

interface ReferralDashboardProps {
  tokenList: any;
  address: `0x${string}` | undefined;
  usedRefLink: string;
  totalClaimableFees: number;
  claimableFees: { [key: string]: number };
  refLink: string;
  setShowModal: (v: boolean) => void;
  account: any;
  referredCount: number;
  totalEarnedUsd: number;
  displayName: string;
  client: any;
  isLoading: boolean;
  bgLoaded: boolean;
  setBgLoaded: (v: boolean) => void;
  copySuccess: boolean;
  handleCopy: () => void;
  handleClaimFees: () => void;
  handleSetRef: (code: string) => void;
  typedRefCode: string;
  setTypedRefCode: (v: string) => void;
  isSigning: boolean;
  monUsdPrice: any;
}

const ReferralDashboard: React.FC<ReferralDashboardProps> = ({
  tokenList,
  address,
  usedRefLink,
  totalClaimableFees,
  claimableFees,
  refLink,
  setShowModal,
  account,
  referredCount,
  totalEarnedUsd,
  displayName,
  client,
  isLoading,
  bgLoaded,
  setBgLoaded,
  copySuccess,
  handleCopy,
  handleClaimFees,
  handleSetRef,
  typedRefCode,
  setTypedRefCode,
  isSigning,
  monUsdPrice
}) => {
  const [activeTab, setActiveTab] = useState<'rewards' | 'leaderboard'>('rewards');

  return (
    <div className="referral-scroll-wrapper">
      <div className="referral-content">
        <div className="referral-nav-tabs">
          <button
            className={`referral-nav-tab ${activeTab === 'rewards' ? 'active' : ''}`}
            onClick={() => setActiveTab('rewards')}
          >
            Rewards
          </button>
          <button
            className={`referral-nav-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('leaderboard')}
          >
            Leaderboard
          </button>
        </div>

        {activeTab === 'leaderboard' ? (
          <Leaderboard
            address={address}
            displayName={displayName}
            isLoading={isLoading}
          />
        ) : (
        <div className="referral-body-section">
          <div className="referral-top-section">
            <div className="earnings-section">
              
              <div className="earnings-dashboard">
                <h2 className="earnings-title">Earnings Dashboard</h2>
                <p className="earnings-subtitle">Track your referral earnings</p>
              </div>
              <div className="referred-count">
                <div className="referral-user-right-side">
                  {isLoading ? (
                    <>
                      <div className="referrals-skeleton referrals-username-skeleton"></div>
                      <div className="referrals-skeleton referrals-multiplier-skeleton"></div>
                    </>
                  ) : (
                    <>
                      <span className="referral-username">
                        {address ? `${address.slice(0, 6)}...${address.slice(-4)}` : displayName}
                      </span>
                      <div className="user-points-subtitle">
                        {client && usedRefLink
                          ? 1.375
                          : client
                          ? 1.25
                          : usedRefLink
                          ? 1.1
                          : 1}
                        x Crystals
                      </div>
                    </>
                  )}
                </div>
              </div>



              <div className="total-earnings-box">
                <div className="total-earnings-header">
                  <span className="total-earnings-label">Total Claimable</span>
                </div>
                <div className="total-earnings-amount">
                  ${totalClaimableFees.toFixed(2)}
                </div>
              </div>
              <button
                className="claim-button"
                onClick={handleClaimFees}
                disabled={totalClaimableFees === 0 || isSigning}
              >
                {isSigning ? 'Claiming...' : totalClaimableFees > 0 ? 'Claim Fees' : 'Nothing to Claim'}
              </button>
              <div className="help-text">
                Claim your referral earnings from trading fees
              </div>
            </div>
            <div className="referral-background-wrapper">
              <div className="main-title-container">
                              <div className="referrals-stats-section">
                <div className="referrals-stat-item">
                  <span className="referrals-stat-value">{referredCount}</span>
                  <span className="referrals-stat-label">Users Referred</span>
                </div>
                <div className="referrals-stat-item">
                  <span className="referrals-stat-value">${totalEarnedUsd.toFixed(2)}</span>
                  <span className="referrals-stat-label">Total Earned</span>
                </div>
              </div>
              </div>
            </div>
          </div>

          <div className="referral-grid">
            <div className="refer-section">
              <div className="refer-header">
                <div className="refer-header-content">
                  <h2 className="earnings-title">Share & Earn</h2>
                  <p className="earnings-subtitle">
                    Invite friends and earn rewards
                  </p>
                </div>
                <button
                  className="action-button"
                  onClick={() => setShowModal(true)}
                >
                  {refLink ? 'Customize' : 'Create'}
                </button>
              </div>

              <div className="referral-link-box">
                {refLink ? (
                  <>
                    <span className="link-text">
                      <span className="link-base">
                        https://app.crystal.exchange?ref=
                      </span>
                      <span className="link-url">{refLink}</span>
                    </span>
                    <div className="link-actions">
                      <div className="ref-icon-container" onClick={handleCopy}>
                        <svg
                          className={`ref-copy-icon ${
                            copySuccess ? 'hidden' : ''
                          }`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#aaaecf"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <rect
                            x="9"
                            y="9"
                            width="13"
                            height="13"
                            rx="2"
                            ry="2"
                          />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        <svg
                          className={`ref-check-icon ${
                            copySuccess ? 'visible' : ''
                          }`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#aaaecf"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="12" cy="12" r="10" />
                          <path d="M8 12l3 3 6-6" />
                        </svg>
                      </div>
                      <div
                        className="referral-share-button"
                        onClick={() => {
                          const tweetText =
                            "Join me on @CrystalExch, the EVM's fastest trading terminal.\n\nUse my referral link for a discount on all fees:\n\n";
                          const url = `https://app.crystal.exchange?ref=${refLink}`;
                          window.open(
                            `https://twitter.com/intent/tweet?text=${encodeURIComponent(
                              tweetText
                            )}&url=${encodeURIComponent(url)}`,
                            '_blank'
                          );
                        }}
                      >
                        <Share2 size={13} />
                      </div>
                    </div>
                  </>
                ) : (
                  <span className="link-text">
                    No referral link created yet
                  </span>
                )}
              </div>
            </div>
            <div className="enter-code-container">
              <EnterCode
                usedRefLink={usedRefLink}
                setUsedRefLink={handleSetRef}
                refLink={refLink}
                inputValue={typedRefCode}
                setInputValue={setTypedRefCode}
              />
            </div>
          </div>

          {/* Marketing Resources */}
          <ReferralResources />
        </div>
        )}
      </div>
    </div>
  );
};

export default ReferralDashboard;

