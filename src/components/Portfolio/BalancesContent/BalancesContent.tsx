import React from 'react';
import { tokenImageUrl } from '../../../utils/tokenImage';

import AssetRow from '../AssetRow/AssetRow.tsx';

import { settings } from '../../../settings.ts';
import customRound from '../../../utils/customRound.tsx';
import normalizeTicker from '../../../utils/normalizeTicker.ts';

import './BalancesContent.css';

interface SortConfig {
  column: string;
  direction: string;
}

interface PortfolioContentProps {
  tokenList: any;
  onMarketSelect: any;
  setSendTokenIn: any;
  setpopup: any;
  sortConfig: SortConfig;
  tokenBalances: any;
  marketsData: any;
  isBlurred?: boolean;
  spotRows?: any[] | null;
}

const PortfolioContent: React.FC<PortfolioContentProps> = ({
  tokenList,
  onMarketSelect,
  setSendTokenIn,
  setpopup,
  sortConfig,
  tokenBalances,
  marketsData,
  isBlurred = false,
  spotRows = null,
}) => {

  const marketsDataDict = marketsData.reduce((acc: any, market: any) => {
    acc[market?.marketKey] = market;
    return acc;
  }, {} as any);

  // server rows from /spot/{wallet}, keyed by address; the "native" row maps to
  // the chain's native token so it overrides the same list entry
  const spotDict = (spotRows ?? []).reduce((acc: any, row: any) => {
    const addr = row?.address === 'native'
      ? String(settings.chainConfig[activechain].eth || '').toLowerCase()
      : String(row?.address || '').toLowerCase();
    if (addr) acc[addr] = row;
    return acc;
  }, {} as any);

  const tokensWithBalances = tokenList.map((token: any) => {
    const normalizedTicker = normalizeTicker(token.ticker, activechain);
    const marketKeyUSDC = `${normalizedTicker}USDC`;
    let price = 0;
    let priceChange = 0;
    if (token.address == settings.chainConfig[activechain].usdc) {
      price = 1;
      priceChange = 0;
    }
    else if (marketsDataDict[marketKeyUSDC]) {
      price = Number(marketsDataDict[marketKeyUSDC]?.currentPrice?.replace(/,/g, ''))
      priceChange = Number(marketsDataDict[marketKeyUSDC].priceChange)
    }
    else {
      const quotePrice = marketsDataDict[settings.chainConfig[activechain].ethticker + 'USDC']?.currentPrice?.replace(/,/g, '')
      price = Number(marketsDataDict[`${normalizedTicker}${settings.chainConfig[activechain].ethticker}`]?.currentPrice?.replace(/,/g, '') * quotePrice);
      priceChange = (1 + Number(marketsDataDict[`${normalizedTicker}${settings.chainConfig[activechain].ethticker}`]?.priceChange)) * (1 + Number(marketsDataDict[settings.chainConfig[activechain].ethticker + 'USDC']?.priceChange)) - 1
    }
    let numericBalance =
      Number(tokenBalances?.[token.address] || 0) / 10 ** Number(token.decimals);

    // prefer the server snapshot: one cached rpc batch shared by every viewer
    // instead of a multicall per browser, priced off the exchange's own markets
    const spotRow = spotDict[String(token.address || '').toLowerCase()];
    if (spotRow) {
      const serverBalance = Number(spotRow.balance);
      if (!isNaN(serverBalance)) {
        numericBalance = serverBalance;
      }
      if (spotRow.priceUsd != null && !isNaN(Number(spotRow.priceUsd))) {
        price = Number(spotRow.priceUsd);
      }
      if (spotRow.priceChange24h != null && !isNaN(Number(spotRow.priceChange24h))) {
        priceChange = Number(spotRow.priceChange24h);
      }
    }

    const balance = customRound(numericBalance, 3);
    const value = numericBalance * price;

    return {
      ...token,
      balance,
      price,
      value,
      priceChange,
    };
  });

  const tokensToDisplay = tokensWithBalances.filter(
    (token: any) => token.balance > 0,
  );

  const sortTokens = (tokens: typeof tokensToDisplay) => {
    return [...tokens].sort((a, b) => {
      switch (sortConfig.column) {
        case 'assets':
          const comparison = a.ticker.localeCompare(b.ticker);
          return sortConfig.direction === 'asc' ? comparison : -comparison;

        case 'balance':
          const balanceValueA = (a.balance || 0) * (a.price || 0);
          const balanceValueB = (b.balance || 0) * (b.price || 0);
          return sortConfig.direction === 'asc'
            ? balanceValueA - balanceValueB
            : balanceValueB - balanceValueA;

        case 'price':
          const priceA = a.price || 0;
          const priceB = b.price || 0;
          return sortConfig.direction === 'asc'
            ? priceA - priceB
            : priceB - priceA;

        case 'value':
          const valueA = a.value || 0;
          const valueB = b.value || 0;
          return sortConfig.direction === 'asc'
            ? valueA - valueB
            : valueB - valueA;

        default:
          return 0;
      }
    });
  };

  const sortedTokens = sortTokens(tokensToDisplay);
  
  return (
    <div className="portfolio-content">
      {sortedTokens.length > 0 &&
        sortedTokens.map((token) => (
          <AssetRow
            key={token.address}
            logo={tokenImageUrl(token.image, 100)}
            assetName={token.ticker}
            assetAmount={token.balance.toString()}
            tokenName={token.name}
            tokenAddress={token.address}
            price={token.price}
            totalValue={token.value}
            onMarketSelect={onMarketSelect}
            setSendTokenIn={setSendTokenIn}
            setpopup={setpopup}
            priceChange={token.priceChange}
            isBlurred={isBlurred}
            isLST={token?.lst == true}
          />
        ))}
    </div>
  );
};

export default PortfolioContent;