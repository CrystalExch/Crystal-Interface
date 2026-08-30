import { useLanguage } from '../../contexts/LanguageContext';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Plus,
} from 'lucide-react';
import LP from '../LP/LP';
import LPVaults from '../LPVaults/LPVaults';

import './Earn.css';

interface EarnProps {
  setpopup: (value: number) => void;
  onSelectToken: (token: { symbol: string; icon: string }) => void;
  setOnSelectTokenCallback?: (callback: ((token: { symbol: string; icon: string }) => void) | null) => void;
  selectedToken?: any;
  tokenBalances: Record<string, any>;
  tokendict: { [address: string]: any };
  address: string;
  connected: boolean;
  refetch?: () => void;
  tradesByMarket: Record<string, any[]>;
  markets: Record<string, any>;
  usdc: any;
  wethticker: any;
  ethticker: any;
  account: any;
  sendUserOperationAsync: any;
  activechain: number;
  setChain: () => void;
  isVaultDepositSigning: boolean;
  setIsVaultDepositSigning: (signing: boolean) => void;
  isVaultWithdrawSigning: boolean;
  setIsVaultWithdrawSigning: (signing: boolean) => void;
  crystalVaultsAddress: any;
  router: string;
  formatUSDDisplay: any;
  calculateUSDValue: any;
  getMarket: any;
  vaultList: any;
  vaultListSearchQuery: string;
  setVaultListSearchQuery: (q: string) => void;
  vaultListStatusFilter: 'Active' | 'Closed' | 'All';
  setVaultListStatusFilter: (f: 'Active' | 'Closed' | 'All') => void;
  vaultListSortBy: 'latest_deposit' | 'tvl' | 'user_position';
  vaultListSortOrder: 'asc' | 'desc';
  onVaultListSortChange: (sortBy: 'latest_deposit' | 'tvl' | 'user_position', order: 'asc' | 'desc') => void;
  onVaultActionSettled?: () => void;
  isLoading: any;
  depositors: any;
  depositHistory: any;
  withdrawHistory: any;
  selectedVaultStrategy: any;
  setSelectedVaultStrategy: any;
  valueSeries: Array<{ name: string; value: number; ts: number }>;
  pnlSeries: Array<{ name: string; value: number; ts: number }>
  seriesLoading: boolean;
  seriesError: any;
  activeVaultPerformance: any;
  vaultStrategyTimeRange: '1D' | '1W' | '1M' | 'All';
  setVaultStrategyTimeRange: (r: '1D' | '1W' | '1M' | 'All') => void;
  vaultStrategyChartType: 'value' | 'pnl';
  setVaultStrategyChartType: (t: 'value' | 'pnl') => void;
  chartData: any;
}

const Earn: React.FC<EarnProps> = (props) => {
  const { t } = useLanguage();

  const location = useLocation();
  const navigate = useNavigate();
  const [showAddLiquidity, setShowAddLiquidity] = useState(false);
  const initialTab = location.pathname.includes('/earn/vaults') ? 'vaults' : 'liquidity';
  const [activeTab, setActiveTab] = useState<'liquidity' | 'vaults'>(initialTab);
  const [mountedTabs, setMountedTabs] = useState({
    liquidity: initialTab === 'liquidity',
    vaults: initialTab === 'vaults',
  });

  useEffect(() => {
    const nextTab = location.pathname.includes('/earn/vaults') ? 'vaults' : 'liquidity';
    setActiveTab(nextTab);
    setMountedTabs((prev) => prev[nextTab] ? prev : { ...prev, [nextTab]: true });
  }, [location.pathname]);

  const handleTabChange = (tab: 'liquidity' | 'vaults') => {
    setActiveTab(tab);
    setMountedTabs((prev) => prev[tab] ? prev : { ...prev, [tab]: true });
    if (tab === 'liquidity') {
      navigate('/earn/liquidity');
    } else {
      navigate(props.selectedVaultStrategy
        ? `/earn/vaults/${props.selectedVaultStrategy}`
        : '/earn/vaults');
    }
  };

  const handleRouteChange = (route: string) => {
    navigate(route);
  };

  return (
    <div className="earn-page-container">
      <div className="portfolio-top-row">
        <div className="portfolio-tab-selector" style={{height: '100%'}}>
          <div className="earn-toggle" data-active={activeTab}>
            <button
              className={`earn-toggle-tab ${activeTab === 'liquidity' ? 'active' : ''}`}
              onClick={() => handleTabChange('liquidity')}
            >
              {t('liquidityPools')}
            </button>
            <button
              className={`earn-toggle-tab ${activeTab === 'vaults' ? 'active' : ''}`}
              onClick={() => handleTabChange('vaults')}
            >
              {t('vaults')}
            </button>
          </div>
        </div>
        {activeTab === 'vaults' && (
          <button
            className="create-vault-button"
            onClick={() => {
              if (!props.account.connected) {
                props.setpopup(4);
              } else {
                props.setpopup(29);
              }
            }}
          >
            <Plus size={16} />
            {t('createVault')}
          </button>
        )}
      </div>

      <div className="earn-content">
        {mountedTabs.liquidity && (
          <div className={`earn-tab-panel ${activeTab === 'liquidity' ? 'active' : ''}`}>
            <LP
              setpopup={props.setpopup}
              onSelectToken={props.onSelectToken}
              setOnSelectTokenCallback={props.setOnSelectTokenCallback}
              tokendict={props.tokendict}
              tradesByMarket={props.tradesByMarket}
              markets={props.markets}
              tokenBalances={props.tokenBalances}
              connected={props.connected}
              account={props.account}
              sendUserOperationAsync={props.sendUserOperationAsync}
              setChain={props.setChain}
              address={props.address}
              refetch={props.refetch}
              showAddLiquidity={showAddLiquidity}
              setShowAddLiquidity={setShowAddLiquidity}
            />
          </div>
        )}
        {mountedTabs.vaults && (
          <div className={`earn-tab-panel ${activeTab === 'vaults' ? 'active' : ''}`}>
            <LPVaults
              setpopup={props.setpopup}
              onSelectToken={props.onSelectToken}
              setOnSelectTokenCallback={props.setOnSelectTokenCallback}
              tokendict={props.tokendict}
              currentRoute={location.pathname}
              onRouteChange={handleRouteChange}
              connected={props.connected}
              account={props.account}
              isVaultWithdrawSigning={props.isVaultWithdrawSigning}
              setIsVaultWithdrawSigning={props.setIsVaultWithdrawSigning}
              sendUserOperationAsync={props.sendUserOperationAsync}
              setChain={props.setChain}
              address={props.address}
              activechain={props.activechain}
              crystalVaultsAddress={props.crystalVaultsAddress}
              formatUSDDisplay={props.formatUSDDisplay}
              calculateUSDValue={props.calculateUSDValue}
              tradesByMarket={props.tradesByMarket}
              getMarket={props.getMarket}
              vaultList={props.vaultList}
              vaultListSearchQuery={props.vaultListSearchQuery}
              setVaultListSearchQuery={props.setVaultListSearchQuery}
              vaultListStatusFilter={props.vaultListStatusFilter}
              setVaultListStatusFilter={props.setVaultListStatusFilter}
              vaultListSortBy={props.vaultListSortBy}
              vaultListSortOrder={props.vaultListSortOrder}
              onVaultListSortChange={props.onVaultListSortChange}
              onVaultActionSettled={props.onVaultActionSettled}
              isLoading={props.isLoading}
              depositors={props.depositors}
              depositHistory={props.depositHistory}
              withdrawHistory={props.withdrawHistory}
              selectedVaultStrategy={props.selectedVaultStrategy}
              setSelectedVaultStrategy={props.setSelectedVaultStrategy}
              valueSeries={props.valueSeries}
              pnlSeries={props.pnlSeries}
              seriesLoading={props.seriesLoading}
              seriesError={props.seriesError}
              activeVaultPerformance={props.activeVaultPerformance}
              vaultStrategyTimeRange={props.vaultStrategyTimeRange}
              setVaultStrategyTimeRange={props.setVaultStrategyTimeRange}
              vaultStrategyChartType={props.vaultStrategyChartType}
              setVaultStrategyChartType={props.setVaultStrategyChartType}
              chartData={props.chartData}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default Earn;
