import React, { useEffect, useState } from 'react';
import BridgeModal from '../Predict/BridgeModal';
import './PredictPortfolio.css';

interface PredictPosition {
  asset: string;
  title?: string;
  icon?: string;
  outcome?: string;
  size: number;
  avgPrice: number;
  curPrice: number;
  currentValue: number;
  cashPnl?: number;
  percentPnl?: number;
}

interface PredictActivity {
  timestamp: number;
  type: string;
  size?: number;
  usdcSize?: number;
  transactionHash?: string;
  price?: number;
  asset?: string;
  side?: string;
  title?: string;
  icon?: string;
  outcome?: string;
}

interface BuilderTrade {
  id: string;
  side?: string;
  size?: string;
  sizeUsdc?: string;
  price?: string;
  outcome?: string;
  status?: string;
  matchTime?: string;
  market?: string;
}

interface PredictPortfolioProps {
  address: string;
}

const shortAddress = (addr: string) =>
  addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;

const formatUsd = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatCents = (price: number) => `${(price * 100).toFixed(1)}¢`;

const formatShares = (size: number) =>
  size.toLocaleString('en-US', { maximumFractionDigits: 1 });

const formatTimestamp = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const PredictPortfolio: React.FC<PredictPortfolioProps> = ({ address }) => {
  const [proxyWallet, setProxyWallet] = useState<string | null>(null);
  const [positionsValue, setPositionsValue] = useState<number | null>(null);
  const [positions, setPositions] = useState<PredictPosition[]>([]);
  const [activity, setActivity] = useState<PredictActivity[]>([]);
  const [builderTrades, setBuilderTrades] = useState<BuilderTrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [listTab, setListTab] = useState<'positions' | 'activity'>('positions');
  const [bridgeModalTab, setBridgeModalTab] = useState<'deposit' | 'withdraw' | null>(null);

  useEffect(() => {
    if (!address) {
      setProxyWallet(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `https://gamma-api.polymarket.com/public-profile?address=${address}`,
        );
        if (!res.ok) return;
        const profile = await res.json();
        if (!cancelled) setProxyWallet(profile?.proxyWallet || null);
      } catch (err) {
        console.error('[PredictPortfolio] failed to resolve proxy wallet', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [address]);

  // Builder attribution is site-wide, not tied to the connected wallet.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_SERVER_URL}/builder-trades`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.trades)) setBuilderTrades(data.trades);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch builder trades', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!proxyWallet) {
      setPositionsValue(null);
      setPositions([]);
      setActivity([]);
      return;
    }
    let cancelled = false;
    setLoading(true);

    const fetchValue = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/value?user=${proxyWallet}`);
        if (!res.ok) return;
        const rows = await res.json();
        const value = Number(Array.isArray(rows) ? rows[0]?.value : rows?.value);
        if (!cancelled) setPositionsValue(Number.isFinite(value) ? value : null);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch positions value', err);
      }
    };

    const fetchPositions = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/positions?user=${proxyWallet}`);
        if (!res.ok) return;
        const rows = await res.json();
        if (!cancelled && Array.isArray(rows)) {
          setPositions(rows.filter((pos: any) => Number(pos?.size) > 0));
        }
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch positions', err);
      }
    };

    const fetchActivity = async () => {
      try {
        const res = await fetch(`https://data-api.polymarket.com/activity?user=${proxyWallet}&limit=50`);
        if (!res.ok) return;
        const rows = await res.json();
        if (!cancelled && Array.isArray(rows)) setActivity(rows);
      } catch (err) {
        console.error('[PredictPortfolio] failed to fetch activity', err);
      }
    };

    void Promise.all([fetchValue(), fetchPositions(), fetchActivity()]).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [proxyWallet]);

  if (!address) {
    return (
      <div className="predict-portfolio">
        <div className="predict-portfolio-empty">Connect your wallet to view your predictions portfolio.</div>
      </div>
    );
  }

  return (
    <div className="predict-portfolio">
      <div className="predict-portfolio-top">
        <div className="predict-portfolio-card predict-portfolio-profile-card">
          <div className="predict-portfolio-profile-header">
            <span className="predict-portfolio-username">{shortAddress(address)}</span>
            {proxyWallet && (
              <span className="predict-portfolio-proxy">{shortAddress(proxyWallet)}</span>
            )}
          </div>
          <div className="predict-portfolio-stats">
            <div className="predict-portfolio-stat">
              <span className="predict-portfolio-stat-value">
                {positionsValue != null ? formatUsd(positionsValue) : '—'}
              </span>
              <span className="predict-portfolio-stat-label">Positions Value</span>
            </div>
            <div className="predict-portfolio-stat">
              <span className="predict-portfolio-stat-value">{positions.length}</span>
              <span className="predict-portfolio-stat-label">Predictions</span>
            </div>
          </div>
          <div className="predict-portfolio-actions">
            <button
              className="predict-portfolio-deposit-button"
              onClick={() => setBridgeModalTab('deposit')}
            >
              Deposit
            </button>
            <button
              className="predict-portfolio-withdraw-button"
              onClick={() => setBridgeModalTab('withdraw')}
            >
              Withdraw
            </button>
          </div>
        </div>
        <div className="predict-portfolio-card predict-portfolio-chart-card">
          <span className="predict-portfolio-chart-title">Profit/Loss</span>
          <div className="predict-portfolio-chart-placeholder">Chart coming soon</div>
        </div>
      </div>

      <div className="predict-portfolio-positions">
        <div className="predict-portfolio-list-tabs">
          <span
            className={`predict-portfolio-list-tab ${listTab === 'positions' ? 'active' : ''}`}
            onClick={() => setListTab('positions')}
          >
            Positions
          </span>
          <span
            className={`predict-portfolio-list-tab ${listTab === 'activity' ? 'active' : ''}`}
            onClick={() => setListTab('activity')}
          >
            Activity
          </span>
        </div>
        {listTab === 'activity' ? (
          loading && activity.length === 0 ? (
            <div className="predict-portfolio-empty">Loading activity…</div>
          ) : activity.length === 0 ? (
            <div className="predict-portfolio-empty">No activity yet.</div>
          ) : (
            activity.map((item, idx) => (
              <div className="predict-portfolio-row predict-portfolio-activity-row" key={`${item.transactionHash ?? idx}-${idx}`}>
                <div className="predict-portfolio-market-col">
                  {item.icon && (
                    <img className="predict-portfolio-market-icon" src={item.icon} alt="" />
                  )}
                  <div className="predict-portfolio-market-info">
                    <span className="predict-portfolio-market-title">{item.title}</span>
                    <div className="predict-portfolio-market-meta">
                      <span className={`predict-portfolio-side-badge ${String(item.side).toUpperCase() === 'SELL' ? 'sell' : 'buy'}`}>
                        {item.type === 'TRADE'
                          ? `${String(item.side).toUpperCase() === 'SELL' ? 'Sold' : 'Bought'} ${item.outcome ?? ''} at ${formatCents(Number(item.price) || 0)}`
                          : item.type}
                      </span>
                      {Number(item.size) > 0 && (
                        <span className="predict-portfolio-shares">
                          {formatShares(Number(item.size))} shares
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">
                  {Number.isFinite(Number(item.usdcSize)) ? formatUsd(Number(item.usdcSize)) : '—'}
                </span>
                <span className="predict-portfolio-cell predict-portfolio-activity-time">
                  {formatTimestamp(item.timestamp)}
                </span>
              </div>
            ))
          )
        ) : (
        <>
        <div className="predict-portfolio-table-header">
          <span>Market</span>
          <span>Avg</span>
          <span>Current</span>
          <span>Value</span>
        </div>
        {loading && positions.length === 0 ? (
          <div className="predict-portfolio-empty">Loading positions…</div>
        ) : positions.length === 0 ? (
          <div className="predict-portfolio-empty">No open positions.</div>
        ) : (
          positions.map((pos) => {
            const cashPnl = Number(pos.cashPnl);
            const percentPnl = Number(pos.percentPnl);
            const hasPnl = Number.isFinite(cashPnl) && Number.isFinite(percentPnl);
            const pnlNegative = hasPnl && cashPnl < 0;
            return (
              <div className="predict-portfolio-row" key={pos.asset}>
                <div className="predict-portfolio-market-col">
                  {pos.icon && (
                    <img className="predict-portfolio-market-icon" src={pos.icon} alt="" />
                  )}
                  <div className="predict-portfolio-market-info">
                    <span className="predict-portfolio-market-title">{pos.title}</span>
                    <div className="predict-portfolio-market-meta">
                      {pos.outcome && (
                        <span className="predict-portfolio-outcome-badge">
                          {pos.outcome} {formatCents(Number(pos.curPrice) || 0)}
                        </span>
                      )}
                      <span className="predict-portfolio-shares">
                        {formatShares(Number(pos.size))} shares
                      </span>
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">{formatCents(Number(pos.avgPrice) || 0)}</span>
                <span className="predict-portfolio-cell">{formatCents(Number(pos.curPrice) || 0)}</span>
                <div className="predict-portfolio-value-col">
                  <span className="predict-portfolio-cell">{formatUsd(Number(pos.currentValue) || 0)}</span>
                  {hasPnl && (
                    <span className={`predict-portfolio-pnl ${pnlNegative ? 'negative' : 'positive'}`}>
                      {pnlNegative ? '-' : '+'}{formatUsd(Math.abs(cashPnl))} ({percentPnl.toFixed(2)}%)
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        </>
        )}
      </div>

      {builderTrades.length > 0 && (
        <div className="predict-portfolio-card predict-portfolio-builder-card">
          <div className="predict-portfolio-builder-header">
            <span className="predict-portfolio-list-tab active">Builder Trades</span>
            <span className="predict-portfolio-builder-volume">
              {formatUsd(builderTrades.reduce((sum, t) => sum + (Number(t.sizeUsdc) || 0), 0))} attributed volume
            </span>
          </div>
          {[...builderTrades]
            .sort((a, b) => Number(b.matchTime) - Number(a.matchTime))
            .slice(0, 10)
            .map((trade) => (
              <div className="predict-portfolio-row predict-portfolio-activity-row" key={trade.id}>
                <div className="predict-portfolio-market-col">
                  <div className="predict-portfolio-market-info">
                    <div className="predict-portfolio-market-meta">
                      <span className={`predict-portfolio-side-badge ${String(trade.side).toUpperCase() === 'SELL' ? 'sell' : 'buy'}`}>
                        {String(trade.side).toUpperCase() === 'SELL' ? 'Sold' : 'Bought'} {trade.outcome ?? ''} at {formatCents(Number(trade.price) || 0)}
                      </span>
                      {Number(trade.size) > 0 && (
                        <span className="predict-portfolio-shares">
                          {formatShares(Number(trade.size))} shares
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="predict-portfolio-cell">
                  {Number.isFinite(Number(trade.sizeUsdc)) ? formatUsd(Number(trade.sizeUsdc)) : '—'}
                </span>
                <span className="predict-portfolio-cell predict-portfolio-activity-time">
                  {Number(trade.matchTime) > 0 ? formatTimestamp(Number(trade.matchTime)) : '—'}
                </span>
              </div>
            ))}
        </div>
      )}

      {bridgeModalTab && (
        <BridgeModal
          proxyWallet={proxyWallet}
          initialTab={bridgeModalTab}
          onClose={() => setBridgeModalTab(null)}
        />
      )}
    </div>
  );
};

export default PredictPortfolio;
