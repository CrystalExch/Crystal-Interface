import React, { useEffect, useState, useRef } from 'react';

import AdditionalMetrics from './AdditionalMetrics/AdditionalMetrics';
import TokenInfo from './TokenInfo/TokenInfo.tsx';

import { formatCommas } from '../../../utils/numberDisplayFormat';
import { settings } from '../../../settings.ts';
import './ChartHeader.css';


interface ChartHeaderProps {
  externalUserStats?: {
    balance: number;
    amountBought: number;
    amountSold: number;
    valueBought: number;
    valueSold: number;
    valueNet: number;
  };
  in_icon: string;
  out_icon: string;
  price: string;
  priceChangeAmount: string;
  priceChangePercent: string;
  activeMarket: {
    id?: string;
    marketSymbol?: string;
    address?: string;
    baseAddress?: string;
    [key: string]: any;
  };
  high24h: string;
  low24h: string;
  volume: string;
  orderdata: any;
  tokendict: any;
  onMarketSelect: any;
  setpopup: (value: number) => void;
  marketsData: any;
  simpleView: boolean;
  tradesByMarket: any;
  memeTokenData?: {
    symbol: string;
    name: string;
    image: string;
    id: string;
    marketCap: number;
    change24h: number;
    status: 'new' | 'graduating' | 'graduated';
    created: string;
    website?: string;
    twitterHandle?: string;
    telegramHandle?: string;
    discordHandle?: string;
    graduatedTokens?: number;
    launchedTokens?: number;
    developerAddress?: string;
    reserveQuote?: bigint;
    reserveBase?: bigint;
    bondingPercentage: number;
    source?: 'nadfun' | 'crystal' | string;
  };
  route: string;
  perpsActiveMarketKey: any;
  perpsMarketsData: any;
  perpsFilterOptions: any;
  monUsdPrice: number;
  showLoadingPopup?: (id: string, config: any) => void;
  updatePopup?: (id: string, config: any) => void;
  setperpsActiveMarketKey: any;
  userAddress?: string;
  onSharePNL?: (shareData: any) => void;
}
const ChartHeader: React.FC<ChartHeaderProps> = ({
  in_icon,
  out_icon,
  price,
  priceChangeAmount,
  priceChangePercent,
  activeMarket,
  high24h,
  low24h,
  volume,
  orderdata,
  tokendict,
  onMarketSelect,
  setpopup,
  marketsData,
  simpleView,
  tradesByMarket,
  memeTokenData,
  route,
  perpsActiveMarketKey,
  perpsMarketsData,
  perpsFilterOptions,
  monUsdPrice,
  showLoadingPopup,
  updatePopup,
  setperpsActiveMarketKey,
  externalUserStats,
  onSharePNL,
  userAddress
}) => {
  const [buyLiquidity, setBuyLiquidity] = useState('0');
  const [sellLiquidity, setSellLiquidity] = useState('0');
  const isLoading = orderdata?.liquidityBuyOrders?.market != activeMarket?.address;
  const shouldShowFullHeader = route == 'trade' && !simpleView;

  useEffect(() => {
    if (orderdata.liquidityBuyOrders?.orders || orderdata.liquiditySellOrders?.orders || orderdata?.reserveQuote || orderdata?.reserveBase) {
      const roundedBuys: { price: number; size: number }[] =
        orderdata.liquidityBuyOrders?.orders.length !== 0
          ? orderdata.liquidityBuyOrders?.orders
          : [];
      const roundedSells: { price: number; size: number }[] =
        orderdata.liquiditySellOrders?.orders.length !== 0
          ? orderdata.liquiditySellOrders?.orders
          : [];

      const activechain = Object.keys(settings.chainConfig)[0];
      const quotePrice = activeMarket.quoteAsset == 'USDC' ? 1 :
        tradesByMarket[(activeMarket.quoteAsset == settings.chainConfig[activechain]?.wethticker ?
          settings.chainConfig[activechain]?.ethticker : activeMarket.quoteAsset) + 'USDC']?.[0]?.[3] / Number(markets[(activeMarket.quoteAsset == settings.chainConfig[activechain]?.wethticker ? settings.chainConfig[activechain]?.ethticker : activeMarket.quoteAsset) + 'USDC']?.priceFactor);

      if ((roundedBuys.length !== 0 || orderdata?.reserveQuote != 0) && quotePrice) {
        const bestBid = Math.max(...roundedBuys.map((order) => order.price));
        const ammBuyLiquidity = Number(orderdata?.reserveQuote) / Number(10n ** activeMarket.quoteDecimals) * (1 - Math.sqrt(0.95)) * quotePrice || 0;
        const buyLiquidity = roundedBuys.filter((order) => order.price >= bestBid * 0.95).reduce((total, order) => total + order.size, 0) * quotePrice + ammBuyLiquidity;
        setBuyLiquidity(formatCommas(buyLiquidity.toFixed(2)));
      } else {
        setBuyLiquidity('N/A');
      }
      if ((roundedSells.length !== 0 || orderdata?.reserveQuote != 0) && quotePrice) {
        const bestAsk = Math.min(...roundedSells.map((order) => order.price));
        const ammSellLiquidity = Number(orderdata?.reserveQuote) / Number(10n ** activeMarket.quoteDecimals) * (Math.sqrt(1.05) - 1) * quotePrice || 0;
        const sellLiquidity = roundedSells.filter((order) => order.price <= bestAsk * 1.05).reduce((total, order) => total + order.size, 0) * quotePrice + ammSellLiquidity;
        setSellLiquidity(formatCommas(sellLiquidity.toFixed(2)));
      } else {
        setSellLiquidity('N/A');
      }
    }
  }, [orderdata, activeMarket.address, activeMarket.quoteAsset, activeMarket.quoteDecimals, tradesByMarket]);

  const priceChangeAmountStr = String(priceChangeAmount || '');
  const priceChangePercentStr = String(priceChangePercent || '');

  const metrics = [
    {
      label: t('dayChange'),
      value: (
        <span className={`price-change ${priceChangeAmountStr.trim().startsWith('-') ? 'negative' : priceChangeAmountStr.replace(/[^0-9]/g, '').split('').every(c => c == '0') ? 'neutral' : 'positive'}`}>
          {priceChangeAmountStr !== 'N/A'
            ? `${priceChangeAmountStr} / ${priceChangePercentStr}%`
            : 'N/A'}
        </span>
      ),
    },
    {
      label: t('availableLiquidity'),
      value: (
        <>
          <span className="long">
            {'↗\uFE0E'} ${buyLiquidity === 'N/A' ? '0.00' : buyLiquidity}
          </span>
          <span className="short">
            {'↘\uFE0E'} ${sellLiquidity === 'N/A' ? '0.00' : sellLiquidity}
          </span>
        </>
      ),
    },
    {
      label: t('dayVolume'),
      value: `$${volume}`,
    },
    {
      label: t('dayHigh'),
      value: high24h,
    },
    {
      label: t('dayLow'),
      value: low24h,
    },
  ];

  return (
    <div className={`chart-header ${!shouldShowFullHeader ? 'simplified' : ''}`}>
      <TokenInfo
        in_icon={in_icon}
        out_icon={out_icon}
        price={price}
        activeMarket={activeMarket}
        onMarketSelect={onMarketSelect}
        tokendict={tokendict}
        setpopup={setpopup}
        marketsData={marketsData}
        isLoading={isLoading || price == 'N/A'}
        route={route}
        simpleView={simpleView}
        memeTokenData={memeTokenData}
        perpsActiveMarketKey={perpsActiveMarketKey}
        perpsMarketsData={perpsMarketsData}
        perpsFilterOptions={perpsFilterOptions}
        monUsdPrice={monUsdPrice}
        showLoadingPopup={showLoadingPopup}
        updatePopup={updatePopup}
        setperpsActiveMarketKey={setperpsActiveMarketKey}
        externalUserStats={externalUserStats}
        onSharePNL={onSharePNL}
        userAddress={userAddress}
      />
      {shouldShowFullHeader && (
        <AdditionalMetrics
          metrics={metrics}
          isLoading={isLoading || price == 'N/A'}
        />
      )}
    </div>
  );
};

export default ChartHeader;