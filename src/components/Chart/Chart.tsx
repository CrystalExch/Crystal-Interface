import React, { useEffect, useState } from 'react';

import { settings } from '../../settings.ts';
import normalizeTicker from '../../utils/normalizeTicker.ts';
import Overlay from '../Loading/LoadingComponent.tsx';
import AdvancedTradingChart from './ChartCanvas/AdvancedTradingChart';
import PerpsAdvancedChart from './ChartCanvas/PerpsAdvancedChart.tsx';
import ChartCanvas from './ChartCanvas/ChartCanvas';
import TimeFrameSelector from './TimeFrameSelector/TimeFrameSelector';
import UTCClock from './UTCClock/UTCClock';

import './Chart.css';

interface ChartComponentProps {
  activeMarket: any;
  tradehistory: any;
  isMarksVisible: boolean;
  setIsMarksVisible: any;
  orders: any;
  isOrdersVisible: boolean;
  showChartOutliers: boolean;
  setShowChartOutliers: any;
  router: any;
  refetch: any;
  sendUserOperationAsync: any;
  setChain: any;
  usedRefAddress: any;
  data: any;
  setData: any;
  realtimeCallbackRef: any;
  limitPrice?: bigint;
  updateLimitAmount?: any;
  tokenIn?: string;
  amountIn?: bigint;
  selectedInterval: string;
  setSelectedInterval: any;
  isLimitOrderMode?: boolean;
  perps?: boolean;
  pendingBarsRef?: any;
}

const ChartComponent: React.FC<ChartComponentProps> = ({
  activeMarket,
  tradehistory,
  isMarksVisible,
  setIsMarksVisible,
  orders,
  isOrdersVisible,
  showChartOutliers,
  setShowChartOutliers,
  router,
  refetch,
  sendUserOperationAsync,
  setChain,
  usedRefAddress,
  data,
  setData,
  realtimeCallbackRef,
  limitPrice,
  updateLimitAmount,
  tokenIn,
  amountIn,
  selectedInterval,
  setSelectedInterval,
  isLimitOrderMode = false,
  perps = false,
  pendingBarsRef,
}) => {
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [_lastPair, setLastPair] = useState('');

  if (perps) return (
    <div className="chartwrapper">
      <PerpsAdvancedChart
        data={data}
        activeMarket={activeMarket}
        selectedInterval={selectedInterval}
        setSelectedInterval={setSelectedInterval}
        setOverlayVisible={setOverlayVisible}
        tradehistory={tradehistory}
        isMarksVisible={isMarksVisible}
        setIsMarksVisible={setIsMarksVisible}
        orders={orders}
        isOrdersVisible={isOrdersVisible}
        showChartOutliers={showChartOutliers}
        setShowChartOutliers={setShowChartOutliers}
        router={router}
        refetch={refetch}
        sendUserOperationAsync={sendUserOperationAsync}
        setChain={setChain}
        usedRefAddress={usedRefAddress}
        realtimeCallbackRef={realtimeCallbackRef}
        limitPrice={limitPrice}
        updateLimitAmount={updateLimitAmount}
        tokenIn={tokenIn}
        amountIn={amountIn}
        isLimitOrderMode={isLimitOrderMode}
        perps={perps}
        pendingBarsRef={pendingBarsRef}
      />
      <Overlay
        isVisible={overlayVisible}
        bgcolor={'rgb(6,6,6)'}
        height={15}
        maxLogoHeight={100}
      />
    </div>
  )

  useEffect(() => {
    if (perps) return;
    let isFetching = true;
    (async () => {
      setLastPair((lastPair) => {
        if (
          normalizeTicker(activeMarket.baseAsset, activechain) +
            normalizeTicker(activeMarket.quoteAsset, activechain) +
            selectedInterval !==
            lastPair &&
          !settings.useAdv
        ) {
          setOverlayVisible(true);
        }
        return (
          normalizeTicker(activeMarket.baseAsset, activechain) +
          normalizeTicker(activeMarket.quoteAsset, activechain) +
          selectedInterval
        );
      });
      try {
        if (showChartOutliers != data[2]) {
          setOverlayVisible(true);
        }
                
        let allCandles: any[] = [];
        const query = `
          query {
            markets(where: { id: "${activeMarket.address}" }) {
              series(where:{intervalSeconds: ${selectedInterval === '1m'
              ? 60
              : selectedInterval === '5m'
                ? 300
                : selectedInterval === '15m'
                  ? 900
                  : selectedInterval === '1h'
                    ? 3600
                    : selectedInterval === '4h'
                      ? 14400
                      : 86400} }) {
                intervalSeconds
                series1: klines(first: 1000, skip: 0, orderBy: time, orderDirection: desc) {
                  id
                  time
                  open
                  high
                  low
                  close
                  baseVolume
                  quoteVolume
                  usdVolume
                }
                series2: klines(first: 1000, skip: 1000, orderBy: time, orderDirection: desc) {
                  id
                  time
                  open
                  high
                  low
                  close
                  baseVolume
                  quoteVolume
                  usdVolume
                }
                series3: klines(first: 1000, skip: 2000, orderBy: time, orderDirection: desc) {
                  id
                  time
                  open
                  high
                  low
                  close
                  baseVolume
                  quoteVolume
                  usdVolume
                }
              }
            }
          }
        `;

        try {
          let res1 = await fetch(settings.chainConfig[activechain].graphurl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query }),
          });
          const json = await res1.json();

          allCandles = allCandles
            .concat(json.data.markets?.[0]?.series?.[0]?.series1 || [])
            .concat(json.data.markets?.[0]?.series?.[0]?.series2 || [])
            .concat(json.data.markets?.[0]?.series?.[0]?.series3 || []);
        } catch (err) {
          console.error('Error fetching from subgraph:', err);
        }
        if (!isFetching) return;

        allCandles.reverse();
        let lastClose: number | null = null;
        const outlierFactor =
          selectedInterval == '1d'
            ? 0.5
            : selectedInterval == '4h'
              ? 0.25
              : selectedInterval == '1h'
                ? 0.1
                : selectedInterval == '15m'
                  ? 0.05
                  : 0.01;
        const subgraphData = allCandles.map((candle: any) => {
          const priceFactor = Number(activeMarket.priceFactor);
          const open =
            lastClose !== null ? lastClose : candle.open / priceFactor;
          const close = candle.close / priceFactor;

          let high = candle.high / priceFactor;
          let low = candle.low / priceFactor;
          if (!showChartOutliers) {
            high = Math.min(high, Math.max(open, close) * (1 + outlierFactor));
            low = Math.max(low, Math.min(open, close) * (1 - outlierFactor));
          }

          lastClose = close;

          return {
            time: candle.time * 1000,
            open,
            high,
            low,
            close,
            volume:
              Number(candle.baseVolume) /
              10 ** Number(activeMarket.baseDecimals),
          };
        });
        // a bucket nobody traded in still has to occupy its slot on the time
        // axis, otherwise two candles an hour apart are drawn side by side and
        // the quiet stretch reads as continuous activity. filling only starts
        // after a real candle has been seen, so a market that has never traded
        // stays empty instead of growing a flat line out of nothing
        const stepMs =
          (selectedInterval === '1d'
            ? 86400
            : selectedInterval === '4h'
              ? 14400
              : selectedInterval === '1h'
                ? 3600
                : (Number(selectedInterval.replace('m', '')) || 1) * 60) * 1000;
        const gapFilled: any[] = [];
        // a runaway guard only: a wide range on a fine resolution should not be
        // able to allocate an unbounded number of bars
        let filled = 0;
        for (const bar of subgraphData) {
          const last = gapFilled[gapFilled.length - 1];
          if (last && stepMs > 0 && filled < 20000) {
            const flat = last.close;
            for (
              let t = last.time + stepMs;
              t < bar.time && filled < 20000;
              t += stepMs
            ) {
              gapFilled.push({
                time: t,
                open: flat,
                high: flat,
                low: flat,
                close: flat,
                volume: 0,
              });
              filled++;
            }
          }
          gapFilled.push(bar);
        }

        setData([
          gapFilled,
          normalizeTicker(activeMarket.baseAsset, activechain) +
            normalizeTicker(activeMarket.quoteAsset, activechain) +
            (selectedInterval === '1d'
              ? '1D'
              : selectedInterval === '4h'
                ? '240'
                : selectedInterval === '1h'
                  ? '60'
                  : selectedInterval.slice(0, -1)),
          showChartOutliers,
        ]);
      } catch (err) {
        console.error('Error fetching subgraph candles:', err);
      }
    })();
    return () => {
      isFetching = false;
    };
  }, [
    selectedInterval,
    normalizeTicker(activeMarket.baseAsset, activechain) +
      normalizeTicker(activeMarket.quoteAsset, activechain),
    showChartOutliers,
  ]);

  return (
    <div className="chartwrapper">
      {settings.useAdv ? (
        <AdvancedTradingChart
          data={data}
          activeMarket={activeMarket}
          selectedInterval={selectedInterval}
          setSelectedInterval={setSelectedInterval}
          setOverlayVisible={setOverlayVisible}
          tradehistory={tradehistory}
          isMarksVisible={isMarksVisible}
          setIsMarksVisible={setIsMarksVisible}
          orders={orders}
          isOrdersVisible={isOrdersVisible}
          showChartOutliers={showChartOutliers}
          setShowChartOutliers={setShowChartOutliers}
          router={router}
          refetch={refetch}
          sendUserOperationAsync={sendUserOperationAsync}
          setChain={setChain}
          usedRefAddress={usedRefAddress}
          realtimeCallbackRef={realtimeCallbackRef}
          limitPrice={limitPrice}
          updateLimitAmount={updateLimitAmount}
          tokenIn={tokenIn}
          amountIn={amountIn}
          isLimitOrderMode={isLimitOrderMode}
          perps={perps}
        />
      ) : (
        <>
          <div className="chart-options">
            <UTCClock />
            <TimeFrameSelector
              selectedInterval={selectedInterval}
              handleTimeChange={setSelectedInterval}
            />
          </div>
          <ChartCanvas
            data={data}
            activeMarket={activeMarket}
            selectedInterval={selectedInterval}
            setOverlayVisible={setOverlayVisible}
          />
        </>
      )}
      <Overlay
        isVisible={overlayVisible}
        bgcolor={'rgb(6,6,6)'}
        height={15}
        maxLogoHeight={100}
      />
    </div>
  );
};

export default ChartComponent;
