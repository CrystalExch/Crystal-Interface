import React, { useState } from 'react';
import customRound from '../../utils/customRound';
import { useLanguage } from '../../contexts/LanguageContext';
import cancelOrder from '../../scripts/cancelOrder'; 
import multiBatchOrders from '../../scripts/multiBatchOrders';
import './SimpleOrdersContainer.css';
import chevron from '../../assets/chevron_arrow.png';
import { settings } from '../../settings.ts';
import { resolveCore } from '../../utils/cores';

interface SimpleOrdersContainerProps {
  orders: any[];
  router: `0x${string}`;
  address: string | undefined;
  refetch: () => void;
  sendUserOperationAsync: any;
  setChain: () => Promise<void>;
}

const SimpleOrdersContainer: React.FC<SimpleOrdersContainerProps> = ({
  orders,
  router,
  address,
  refetch,
  sendUserOperationAsync,
  setChain,
}) => {
  const { t } = useLanguage();
  const [loadingOrders, setLoadingOrders] = useState<{ [key: string]: boolean }>(
    {}
  );
  const [cancelAllLoading, setCancelAllLoading] = useState(false);
  const [expandedOrders, setExpandedOrders] = useState<{ [key: string]: boolean }>(
    {}
  );

  const toggleOrderExpansion = (orderId: string) => {
    setExpandedOrders(prev => ({
      ...prev,
      [orderId]: !prev[orderId]
    }));
  };

  const handleCancelOrder = async (order: any) => {
    if (!order || !address) {
      return;
    }
    const orderId = order[0].toString();
    try {   
      if (!markets[order[4]]) {
        return;
      }
      // the order is cancelled on the core its market lives on
      const orderRouter = resolveCore(activechain, markets[order[4]].core, router);
      if (!orderRouter) {
        return;
      }
      
      await setChain();
      let hash;
      setLoadingOrders((prev) => ({ ...prev, [orderId]: true }));
      hash = await cancelOrder(
        sendUserOperationAsync,
      orderRouter,
      order[3] == 1
        ? markets[order[4]].quoteAddress
        : markets[order[4]].baseAddress,
      order[3] == 1
        ? markets[order[4]].baseAddress
        : markets[order[4]].quoteAddress,
      BigInt(order[0]),
      BigInt(order[1]),
      BigInt(Math.floor(Date.now() / 1000) + 900),
      );
      refetch()
    } catch (error) {
    } finally {
      setLoadingOrders((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  const cancelAllOrders = async () => {
    if (!orders || orders.length === 0 || !address || cancelAllLoading) {
      return;
    }      
    // a batch executes on one router: the cancels are grouped by the core of their market
    const orderbatch: Record<string, Record<string, { market: `0x${string}`; actions: any[]; options: bigint }>> = {}

    orders.forEach(order => {
      const marketData = markets[order[4]]
      const orderRouter = resolveCore(activechain, marketData.core, router)
      if (!orderRouter) return
      if (!orderbatch[orderRouter]) orderbatch[orderRouter] = {}
      const corebatch = orderbatch[orderRouter]
      const marketAddress = marketData.address as `0x${string}`
      const isBuy = order[3] === 1
      const lockedTokenAddress = (isBuy ? marketData.quoteAddress : marketData.baseAddress)?.toLowerCase()
      const isEthSide =
        lockedTokenAddress === settings.chainConfig[activechain].eth ||
        (isBuy ? marketData.quoteAsset : marketData.baseAsset) === settings.chainConfig[activechain].ethticker
      const batchKey = isEthSide ? `${marketAddress}-eth-side` : marketAddress

      if (!corebatch[batchKey]) {
        corebatch[batchKey] = {
          market: marketAddress,
          actions: [],
          options: isEthSide ? 1n << 44n : 0n,
        }
      }

      corebatch[batchKey].actions.push({
        isRequireSuccess: false,
        action: 1n,
        param1: order[0], // price
        param2: order[1], // size/id
        param3: BigInt(0),  // cloid or extra id
      })
    })

    try {
      await setChain();
      setCancelAllLoading(true);
      for (const [orderRouter, corebatch] of Object.entries(orderbatch)) {
        const batches: any = Object.values(corebatch).map(({ market, actions, options }) => ({
          market,
          actions,
          options
        }))

        await sendUserOperationAsync({
          uo: multiBatchOrders(
            orderRouter as `0x${string}`,
            BigInt(0),
            batches,
            BigInt(Math.floor(Date.now() / 1000) + 900),
            '0x0000000000000000000000000000000000000000',
          )
        });
      }
      refetch()
    } catch (error) {
    } finally {
      setCancelAllLoading(false);
    }
  };

  return (
    <>
      <div className="orders-header">
        <div className="orders-header-title">{t('openOrders')}</div>
        {orders && orders.length > 0 && (
          <button
            className="orders-cancel-all"
            onClick={cancelAllOrders}
            type="button"
            disabled={cancelAllLoading}
            style={{cursor: cancelAllLoading ? 'not-allowed' : ''}}
          >
            {cancelAllLoading ? <div className="orders-cancel-all-spinner"></div> : t('cancelAll')}
          </button>
        )}
      </div>

      {orders && orders.length > 0 ? (
        <div className="orders-table-body">
          {orders.slice()
            .sort((a, b) => {
              const aFilled = a[7] && a[2] ? (a[7] / a[2]) : 0;
              const bFilled = b[7] && b[2] ? (b[7] / b[2]) : 0;
              return bFilled - aFilled;
            }).map((order, index) => {
            if (!order || !order[4] || !markets[order[4]]) return null;
            
            const market = markets[order[4]];
            const filledPercent =
              Number(order[7]) && Number(order[2]) ? (Number(order[7]) / Number(order[2])) * 100 : 0;
            const isBuy = order[3] === 1;
            const value = Number(order[2]) / 10 ** Number(market.baseDecimals)
            const orderKey = order[0].toString();
            const isExpanded = expandedOrders[orderKey];

            return (
              <div key={`order-${index}`} className="order-card">
                <div className="order-summary-row" onClick={() => toggleOrderExpansion(orderKey)}>
                  <div className="order-summary-left">
                    <span className={`direction-indicator ${isBuy ? 'buy' : 'sell'}`}>
                      {isBuy ? t('buy') : t('sell')}
                    </span>
                    <span className="order-market-name">
                      <img className="simple-market-image" src={market.image}/>{market.baseAsset}-{market.quoteAsset}
                    </span>
                  </div>
                  <div className="order-summary-right">
                    <div className="order-progress-container">
                      <div className="simple-progress-bar">
                        <div
                          className="order-progress-fill"
                          style={{
                            width: `${filledPercent}%`,
                          }}
                        ></div>
                      </div>
                    </div>
                    <div className="expand-arrow">
                      <span className={`toggle-arrow ${isExpanded ? 'open' : ''}`}><img className="chevron" src={chevron}/></span>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="order-details-row">
                    <div className="order-details-grid">
                      <div className="order-detail-item">
                        <span className="detail-label">{t('price') || 'Price'}</span>
                        <span className="detail-value">
                          {(order[0]/Number(market.priceFactor)).toFixed(Math.floor(Math.log10(Number(market.priceFactor))))}
                        </span>
                      </div>
                      <div className="order-detail-item">
                        <span className="detail-label">{t('size') || 'Size'}</span>
                        <span className="detail-value">
                          {customRound(value, 3)} {market.baseAsset}
                        </span>
                      </div>
                      <div className="order-detail-item">
                        <span className="detail-label">{t('filled') || 'Filled'}</span>
                        <span className="detail-value">
                          {filledPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="order-detail-item">
                        <div
                          className={`order-cancel-button ${loadingOrders[orderKey] ? 'signing' : ''}`}
                          onClick={loadingOrders[orderKey] ? () => {} : (e) => {
                            e.stopPropagation();
                            handleCancelOrder(order);
                          }}
                        >
                          {loadingOrders[orderKey] ? (
                            <div className="spinner"></div>
                          ) : (
                            t('cancel') || 'Cancel'
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="no-orders-message">{t('noOpenOrders')}</div>
      )}
    </>
  );
};

export default SimpleOrdersContainer;
