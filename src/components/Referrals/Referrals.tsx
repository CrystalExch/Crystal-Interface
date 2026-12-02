import { readContracts } from '@wagmi/core';
import { TrendingUp, Users, Zap } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { encodeFunctionData } from 'viem';
import { config } from '../../wagmi';

import CustomLinkModal from './CustomLinkModal';
import FeatureModal from './FeatureModal';
// parked: the landing page's commission, benefit and faq copy is not backed by the engine
// import ReferralLandingPage from './ReferralLandingPage';
import ReferralDashboard from './ReferralDashboard';

import { CrystalReferralAbi } from '../../abis/CrystalReferralAbi';
import { CrystalRouterAbi } from '../../abis/CrystalRouterAbi';
import { settings } from '../../settings.ts';
import { resolveCore } from '../../utils/cores';
import customRound from '../../utils/customRound';

import './Referrals.css';

interface ReferralProps {
  tokenList: any;
  markets: { [key: string]: any };
  claimableFeesByCore: { [core: string]: string[] };
  address: `0x${string}` | undefined;
  usedRefLink: string;
  setUsedRefLink: any;
  usedRefAddress: `0x${string}` | undefined;
  setUsedRefAddress: any;
  totalClaimableFees: number;
  claimableFees: { [key: string]: number };
  refLink: string;
  setRefLink: any;
  showModal: boolean;
  setShowModal: any;
  setChain: any;
  setpopup: any;
  account: any;
  refetch: any;
  sendUserOperationAsync: any;
  waitForTxReceipt: any;
  monUsdPrice: any;
  lastRefGroupFetch: any;
}

const Referrals: React.FC<ReferralProps> = ({
  tokenList,
  markets,
  claimableFeesByCore,
  address,
  usedRefLink,
  setUsedRefLink,
  usedRefAddress,
  setUsedRefAddress,
  totalClaimableFees,
  claimableFees,
  refLink,
  setRefLink,
  showModal,
  setShowModal,
  setChain,
  setpopup,
  account,
  refetch,
  sendUserOperationAsync,
  waitForTxReceipt,
  monUsdPrice,
  lastRefGroupFetch,
}) => {
  // const { t } = useLanguage(); // TODO: Uncomment when translations are needed
  const [bgLoaded, setBgLoaded] = useState(false);
  const [refLinkString, setRefLinkString] = useState(refLink);
  const [referredCount, setReferredCount] = useState(0);
  const [isSigning, setIsSigning] = useState(false);
  const [selectedFeatureIndex, setSelectedFeatureIndex] = useState<
    number | null
  >(null);
  const [error, setError] = useState('');
  const [totalEarnedUsd, setTotalEarnedUsd] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const featureData = [
    {
      icon: <Users size={20} />,
      iconClass: 'blue',
      title: 'Community Rewards', // t('communityRewards'),
      description: 'Earn together', // t('communityRewardsText'),
    },
    {
      icon: <Zap size={20} />,
      iconClass: 'purple',
      title: 'Instant Tracking', // t('instantTracking'),
      description: 'Real-time updates', // t('instantTrackingText'),
    },
    {
      icon: <TrendingUp size={20} />,
      iconClass: 'green',
      title: 'Tier Benefits', // t('tierBenefits'),
      description: 'Unlock rewards', // t('tierBenefitsText'),
    },
  ];
  const [copySuccess, setCopySuccess] = useState(false);
  const [typedRefCode, setTypedRefCode] = useState<string>('');

  const handleCopy = () => {
    navigator.clipboard.writeText(
      `https://app.crystal.exchange?ref=${refLink}`,
    );
    setCopySuccess(true);
    setTimeout(() => {
      setCopySuccess(false);
    }, 3000);
  };

  const getDisplayAddress = (addr: string) =>
    addr && addr.startsWith('0x') ? `${addr.slice(0, 6)}...${addr.slice(-4)}` : addr;

  useEffect(() => {
    if (!address) {
      setTotalEarnedUsd(0);
      setReferredCount(0);
      setIsLoading(false);
      return;
    }

    // a wallet switch must not let the previous wallet's late responses
    // overwrite the new wallet's referral identity
    let cancelled = false;

    (async () => {
      try {
      const refs = (await readContracts(config, {
        contracts: [
          {
            abi: CrystalReferralAbi,
            address: settings.chainConfig[activechain].referralManager,
            functionName: 'addressToRefCode',
            args: [address ?? '0x0000000000000000000000000000000000000000'],
          },
          {
            abi: CrystalReferralAbi,
            address: settings.chainConfig[activechain].referralManager,
            functionName: 'addressToReferrer',
            args: [address ?? '0x0000000000000000000000000000000000000000'],
          },
          {
            abi: CrystalReferralAbi,
            address: settings.chainConfig[activechain].referralManager,
            functionName: 'referrerToReferredAddressCount',
            args: [address ?? '0x0000000000000000000000000000000000000000'],
          },
        ],
      })) as any[];
      if (cancelled) return;

      setRefLink(refs[0].result ?? '');

      // Get the referrer address and fetch their code
      const referrerAddress = refs[1].result as `0x${string}`;
      if (referrerAddress && referrerAddress !== '0x0000000000000000000000000000000000000000') {
        setUsedRefAddress(referrerAddress);

        // Fetch the referrer's code
        const referrerCodeResult = (await readContracts(config, {
          contracts: [
            {
              abi: CrystalReferralAbi,
              address: settings.chainConfig[activechain].referralManager,
              functionName: 'addressToRefCode',
              args: [referrerAddress],
            },
          ],
        })) as any[];
        if (cancelled) return;

        setUsedRefLink(referrerCodeResult[0].result ?? '');
      } else {
        setUsedRefLink('');
        setUsedRefAddress('0x0000000000000000000000000000000000000000');
      }

      // Set on-chain referred count
      const onChainCount = Number(refs[2].result || 0);
      setReferredCount(onChainCount);
      } catch (err) {
        console.error('referral registry read failed', err);
        if (!cancelled) setIsLoading(false);
      }
    })();

    setIsLoading(true);

    const fetchInfo = async () => {
      try {
        const res = await fetch(
          `${settings.backend}/referral/${address.toLowerCase()}`
        )
        if (cancelled) return
        if (!res.ok) {
          setIsLoading(false)
          return
        }
        const data = await res.json()
        if (cancelled) return
        if (!data?.ok) {
          setIsLoading(false)
          return
        }
        if (Number(data.referredCount) > 0) {
          setReferredCount(Number(data.referredCount))
        }
        setTotalEarnedUsd(Number(data.totalEarnedUsd) || 0)
        setIsLoading(false)
      } catch (err) {
        console.error('referral summary fetch failed', err)
        if (!cancelled) setIsLoading(false)
      }
    }

    fetchInfo()
    const iv = setInterval(fetchInfo, 60000)
    return () => {
      cancelled = true
      clearInterval(iv)
    }
  }, [address]);

  const handleCreateRef = async () => {
    setError('');
    try {
      let lookup
      lookup = (await readContracts(config, {
        contracts: [
          {
            abi: CrystalReferralAbi,
            address: settings.chainConfig[activechain].referralManager,
            functionName: 'refCodeToAddress',
            args: [refLinkString.toLowerCase()],
          },
        ],
      })) as any[];

      if (lookup[0].result != '0x0000000000000000000000000000000000000000') {
        setError('Code already taken'); // t('codeTaken')
        return false;
      }

      const hash = await sendUserOperationAsync({
        uo: {
          target: settings.chainConfig[activechain].referralManager,
          data: encodeFunctionData({
            abi: CrystalReferralAbi,
            functionName: 'setReferral',
            args: [refLinkString.toLowerCase()],
          }),
          value: 0n,
        },
      });
      await waitForTxReceipt(hash.hash);
      setRefLink(refLinkString.toLowerCase());
      return true;
    } catch (error) {
      console.error('Error creating code:', error);
      return false;
    }
  };

  const handleSetRef = async (used: string) => {
    // Prevent self-referral
    if (used !== '' && used.toLowerCase() === refLink.toLowerCase()) {
      setError('Cannot use your own referral code'); // t('noSelfRefer')
      return false;
    }

    let lookup
    if (used !== '') {
      lookup = (await readContracts(config, {
        contracts: [
          {
            abi: CrystalReferralAbi,
            address: settings.chainConfig[activechain].referralManager,
            functionName: 'refCodeToAddress',
            args: [used.toLowerCase()],
          },
        ],
      })) as any[];

      if (lookup[0].result === '0x0000000000000000000000000000000000000000') {
        // setError('Referral code not found'); // t('codeNotFound')
        return false;
      }
      // the code compare above misses a stale refLink, so also block by address
      if (String(lookup[0].result || '').toLowerCase() === String(address || '').toLowerCase()) {
        setError('Cannot use your own referral code'); // t('noSelfRefer')
        return false;
      }
    }
    if (account.connected && account.chainId === activechain) {
      if (used === '') {
        try {
          const hash = await sendUserOperationAsync({
            uo: {
              target: settings.chainConfig[activechain].referralManager,
              data: encodeFunctionData({
                abi: CrystalReferralAbi,
                functionName: 'setUsedRef',
                args: [used],
              }),
              value: 0n,
            },
          });
          await waitForTxReceipt(hash.hash);
          setUsedRefLink(used);
          setUsedRefAddress('0x0000000000000000000000000000000000000000')
          return true;
        } catch {
          return false;
        }
      } else {
        try {
          const hash = await sendUserOperationAsync({
            uo: {
              target: settings.chainConfig[activechain].referralManager,
              data: encodeFunctionData({
                abi: CrystalReferralAbi,
                functionName: 'setUsedRef',
                args: [used.toLowerCase()],
              }),
              value: 0n,
            },
          });
          await waitForTxReceipt(hash.hash);
          setUsedRefLink(used.toLowerCase());
          setUsedRefAddress(lookup?.[0].result as `0x${string}`)
          return true;
        } catch (error) {
          return false;
        }
      }
    } else {
      !account.connected ? setpopup(4) : setChain();
      return false
    }
  };

  const handleClaimFees = async () => {
    if (account.connected && account.chainId === activechain) {
      try {
        setIsSigning(true);
        // fees are held by the core that collected them: one claim per core that owes any
        const claims = Object.entries(claimableFeesByCore || {}).map(([core, tokens]) => ({
          core: resolveCore(activechain, core, null),
          claimTokens: Array.from(
            new Set(
              tokens.map((token) =>
                token.toLowerCase() === settings.chainConfig[activechain].weth.toLowerCase()
                  ? settings.chainConfig[activechain].eth
                  : token,
              ) as `0x${string}`[],
            ),
          ),
        })).filter((claim) => claim.core && claim.claimTokens.length > 0);
        if (claims.length === 0) {
          setIsSigning(false);
          return;
        }
        for (const { core, claimTokens } of claims) {
          const hash = await sendUserOperationAsync({
            uo: {
              target: core,
              data: encodeFunctionData({
                abi: CrystalRouterAbi,
                functionName: 'claimFees',
                args: [address as `0x${string}`, claimTokens],
              }),
              value: 0n,
            },
          }, 10000000n);

          // Wait for transaction to be mined before refetching
          if (hash.hash) {
            await waitForTxReceipt(hash.hash);
          }
        }
        
        lastRefGroupFetch.current[0] = 0;
        refetch();
      } catch (error) {
        console.error('Claim fees error:', error);
      } finally {
        setIsSigning(false);
      }
    } else {
      !account.connected ? setpopup(4) : setChain();
    }
  };
const displayName = getDisplayAddress(address || '');

  // Show landing page if user doesn't have a referral code yet
  // Add ?dashboard=true to URL to force show dashboard for testing
  const urlParams = new URLSearchParams(window.location.search);
  const forceDashboard = urlParams.get('dashboard') === 'true';
  const hasAffiliateAccess = (refLink && refLink !== '') || forceDashboard;

  return (
    <>
      <ReferralDashboard
        tokenList={tokenList}
        address={address}
        usedRefLink={usedRefLink}
        totalClaimableFees={totalClaimableFees}
        claimableFees={claimableFees}
        refLink={refLink}
        setShowModal={setShowModal}
        account={account}
        referredCount={referredCount}
        totalEarnedUsd={totalEarnedUsd}
        displayName={displayName}
        isLoading={isLoading}
        bgLoaded={bgLoaded}
        setBgLoaded={setBgLoaded}
        copySuccess={copySuccess}
        handleCopy={handleCopy}
        handleClaimFees={handleClaimFees}
        handleSetRef={handleSetRef}
        typedRefCode={typedRefCode}
        setTypedRefCode={setTypedRefCode}
        isSigning={isSigning}
        monUsdPrice={monUsdPrice}
      />

      {/* Modal rendered for both landing page and dashboard */}
      <CustomLinkModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        refLinkString={refLinkString}
        setRefLinkString={setRefLinkString}
        onCreateRef={handleCreateRef}
        refLink={refLink}
        setpopup={setpopup}
        setChain={setChain}
        setError={setError}
        error={error}
        account={account}
      />
      {selectedFeatureIndex !== null && (
        <FeatureModal
          feature={featureData[selectedFeatureIndex]}
          onClose={() => setSelectedFeatureIndex(null)}
        />
      )}
    </>
  );
};

export default Referrals;
