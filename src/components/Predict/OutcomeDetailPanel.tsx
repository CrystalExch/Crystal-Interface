import { useLanguage } from '../../contexts/LanguageContext';
import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { OutcomeData, ChartPoint } from './Predict';
import './OutcomeDetailPanel.css';

type PanelInterval = '1H' | '24H' | '7D' | '30D' | 'ALL';

const INTERVALS: PanelInterval[] = ['1H', '24H', '7D', '30D', 'ALL'];

const getIntervalStart = (interval: PanelInterval, nowSec: number): number | null => {
  switch (interval) {
    case '1H':
      return nowSec - 60 * 60;
    case '24H':
      return nowSec - 24 * 60 * 60;
    case '7D':
      return nowSec - 7 * 24 * 60 * 60;
    case '30D':
      return nowSec - 30 * 24 * 60 * 60;
    default:
      return null;
  }
};

type BookRow = {
  price: number;
  size: number;
  cumulativeShares: number;
  cumulativeDollars: number;
};

const normalizeLevels = (levels: any[]): Array<{ price: number; size: number }> =>
  levels
    .map((level) => {
      const price = Number(level?.price ?? level?.[0]);
      const size = Number(level?.size ?? level?.[1]);
      if (!Number.isFinite(price) || !Number.isFinite(size)) return null;
      return { price, size };
    })
    .filter(Boolean) as Array<{ price: number; size: number }>;

const accumulate = (levels: Array<{ price: number; size: number }>): BookRow[] => {
  let shares = 0;
  let dollars = 0;
  return levels.map((level) => {
    shares += level.size;
    dollars += level.size * level.price;
    return {
      price: level.price,
      size: level.size,
      cumulativeShares: shares,
      cumulativeDollars: dollars,
    };
  });
};

const formatCents = (price: number) => `${(price * 100).toFixed(1)}¢`;

const formatShares = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 0 });

const formatDollars = (value: number) =>
  `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const MAX_ROWS_PER_SIDE = 10;

export interface OutcomeDetailPanelProps {
  outcome: OutcomeData;
  yesTokenId?: string;
  noTokenId?: string;
  initialSide?: 'Yes' | 'No';
  orderbooks: Record<string, any>;
  lastTradePriceByAsset: Record<string, number>;
  chartPoints: ChartPoint[] | null;
  loadSeries: () => Promise<ChartPoint[]>;
  ensureOrderbook: (tokenIds: string[]) => void;
  onClose: () => void;
}

const OutcomeDetailPanel: React.FC<OutcomeDetailPanelProps> = ({
  outcome,
  yesTokenId,
  noTokenId,
  initialSide = 'Yes',
  orderbooks,
  lastTradePriceByAsset,
  chartPoints,
  loadSeries,
  ensureOrderbook,
  onClose,
}) => {
  const { t } = useLanguage();

  const [tab, setTab] = useState<'book' | 'graph'>('book');
  const [side, setSide] = useState<'Yes' | 'No'>(initialSide);
  const [interval, setInterval] = useState<PanelInterval>('ALL');
  const [fetchedPoints, setFetchedPoints] = useState<ChartPoint[] | null>(null);
  const [seriesLoading, setSeriesLoading] = useState(false);

  const activeTokenId =
    side === 'Yes' ? yesTokenId ?? noTokenId : noTokenId ?? yesTokenId;
  const hasBothSides = Boolean(yesTokenId && noTokenId);
  const rawBook = activeTokenId ? orderbooks?.[activeTokenId] : undefined;

  useEffect(() => {
    if (tab !== 'book' || rawBook) return;
    const ids = [yesTokenId, noTokenId].filter(Boolean) as string[];
    if (ids.length) ensureOrderbook(ids);
  }, [tab, rawBook, yesTokenId, noTokenId, ensureOrderbook]);

  const book = useMemo(() => {
    const bids = Array.isArray(rawBook?.bids)
      ? normalizeLevels(rawBook.bids).sort((a, b) => b.price - a.price)
      : [];
    const asks = Array.isArray(rawBook?.asks)
      ? normalizeLevels(rawBook.asks).sort((a, b) => a.price - b.price)
      : [];
    const bidRows = accumulate(bids).slice(0, MAX_ROWS_PER_SIDE);
    const askRows = accumulate(asks).slice(0, MAX_ROWS_PER_SIDE);
    const bestBid = bids[0]?.price ?? null;
    const bestAsk = asks[0]?.price ?? null;
    const spread =
      bestBid != null && bestAsk != null ? Math.max(0, bestAsk - bestBid) : null;
    const midpoint =
      bestBid != null && bestAsk != null ? (bestBid + bestAsk) / 2 : bestBid ?? bestAsk;
    const maxCumulative = Math.max(
      bidRows[bidRows.length - 1]?.cumulativeShares ?? 0,
      askRows[askRows.length - 1]?.cumulativeShares ?? 0,
    );
    return { bidRows, askRows, spread, midpoint, maxCumulative };
  }, [rawBook]);

  const lastTradePrice = activeTokenId
    ? lastTradePriceByAsset[activeTokenId] ?? null
    : null;
  const lastPrice = lastTradePrice ?? book.midpoint;

  const points = chartPoints && chartPoints.length ? chartPoints : fetchedPoints;

  useEffect(() => {
    if (tab !== 'graph' || (chartPoints && chartPoints.length) || fetchedPoints || seriesLoading) {
      return;
    }
    let cancelled = false;
    setSeriesLoading(true);
    loadSeries()
      .then((result) => {
        if (!cancelled) setFetchedPoints(result);
      })
      .catch(() => {
        if (!cancelled) setFetchedPoints([]);
      })
      .finally(() => {
        if (!cancelled) setSeriesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, chartPoints, fetchedPoints, seriesLoading, loadSeries]);

  const visiblePoints = useMemo(() => {
    if (!points?.length) return [];
    const start = getIntervalStart(interval, Math.floor(Date.now() / 1000));
    if (start == null) return points;
    const inWindow = points.filter((p) => p.time > start);
    let boundaryValue: number | null = null;
    for (const p of points) {
      if (p.time > start) break;
      boundaryValue = p.value;
    }
    if (boundaryValue == null) return inWindow;
    // Synthetic point pins the X-axis to the interval start even when the
    // series is sparse inside the window.
    return [{ time: start, value: boundaryValue }, ...inWindow];
  }, [points, interval]);

  const formatXAxisTick = (time: number) => {
    const date = new Date(time * 1000);
    if (interval === '1H' || interval === '24H') {
      return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const renderBookRows = (rows: BookRow[], kind: 'ask' | 'bid') =>
    rows.map((row) => (
      <div key={`${kind}-${row.price}`} className={`predict-outcome-detail-book-row ${kind}`}>
        <div
          className="predict-outcome-detail-book-depth"
          style={{
            width: `${book.maxCumulative > 0 ? Math.min(100, (row.cumulativeShares / book.maxCumulative) * 100) : 0}%`,
          }}
        />
        <span className="predict-outcome-detail-book-price">{formatCents(row.price)}</span>
        <span>{formatShares(row.size)}</span>
        <span>{formatDollars(row.cumulativeDollars)}</span>
      </div>
    ));

  const hasBookData = book.bidRows.length > 0 || book.askRows.length > 0;

  return (
    <div className="predict-outcome-detail-panel">
      <div className="predict-outcome-detail-header">
        <div className="predict-outcome-detail-tabs">
          <button
            className={`predict-outcome-detail-tab ${tab === 'book' ? 'active' : ''}`}
            onClick={() => setTab('book')}
          >
            {t('orderbook')}
          </button>
          <button
            className={`predict-outcome-detail-tab ${tab === 'graph' ? 'active' : ''}`}
            onClick={() => setTab('graph')}
          >
            {t('graph')}
          </button>
        </div>
        <div className="predict-outcome-detail-header-right">
          {tab === 'book' && hasBothSides && (
            <div className="predict-outcome-detail-side-toggle">
              <button
                className={side === 'Yes' ? 'active yes' : ''}
                onClick={() => setSide('Yes')}
              >
                {t('yes')}
              </button>
              <button
                className={side === 'No' ? 'active no' : ''}
                onClick={() => setSide('No')}
              >
                {t('no')}
              </button>
            </div>
          )}
          <button
            className="predict-outcome-detail-close"
            onClick={onClose}
            aria-label={t('closeOutcomeDetails')}
          >
            ×
          </button>
        </div>
      </div>

      {tab === 'book' && (
        <div className="predict-outcome-detail-book">
          {!rawBook && (
            <div className="predict-outcome-detail-loading">{t('loadingOrderBook')}</div>
          )}
          {rawBook && !hasBookData && (
            <div className="predict-outcome-detail-empty">{t('noOpenOrdersForThisOutcome')}</div>
          )}
          {rawBook && hasBookData && (
            <>
              <div className="predict-outcome-detail-book-cols">
                <span>PRICE</span>
                <span>SHARES</span>
                <span>TOTAL</span>
              </div>
              <div className="predict-outcome-detail-book-body">
                {renderBookRows([...book.askRows].reverse(), 'ask')}
                <div className="predict-outcome-detail-spread-row">
                  <span>
                    {lastPrice != null ? `Last: ${formatCents(lastPrice)}` : 'Last: —'}
                  </span>
                  <span>
                    {book.spread != null ? `Spread: ${formatCents(book.spread)}` : 'Spread: —'}
                  </span>
                </div>
                {renderBookRows(book.bidRows, 'bid')}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'graph' && (
        <div className="predict-outcome-detail-graph">
          <div className="predict-outcome-detail-graph-header">
            <span className="predict-outcome-detail-graph-chance">
              {Math.round(outcome.probability * 100)}{t('chance')}
            </span>
            <div className="predict-outcome-detail-intervals">
              {INTERVALS.map((option) => (
                <button
                  key={option}
                  className={`predict-outcome-detail-interval-btn ${interval === option ? 'active' : ''}`}
                  onClick={() => setInterval(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          {seriesLoading && !points?.length ? (
            <div className="predict-outcome-detail-loading">{t('loadingHistory')}</div>
          ) : visiblePoints.length ? (
            <div className="predict-outcome-detail-chart">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={visiblePoints} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <XAxis
                    dataKey="time"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={formatXAxisTick}
                    stroke="rgba(255,255,255,0.25)"
                    tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={40}
                  />
                  <YAxis
                    orientation="right"
                    domain={[0, 100]}
                    tickFormatter={(value: number) => `${value}%`}
                    stroke="rgba(255,255,255,0.25)"
                    tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgb(8, 8, 8)',
                      border: '1px solid rgba(179, 184, 249, 0.15)',
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                    labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
                    itemStyle={{ color: '#3B82F6' }}
                    formatter={(value: number) => [`${value.toFixed(1)}%`, outcome.name]}
                    labelFormatter={(time: number) =>
                      new Date(time * 1000).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#3B82F6"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="predict-outcome-detail-empty">{t('historyUnavailable')}</div>
          )}
        </div>
      )}
    </div>
  );
};

export default OutcomeDetailPanel;
