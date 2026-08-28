import { useLanguage } from '../../contexts/LanguageContext';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import './BridgeModal.css';

// bridge.polymarket.com is not Cloudflare-restricted, so calls go directly
// from the browser (no crystal-server proxy needed).
const BRIDGE_BASE = 'https://bridge.polymarket.com';
// Withdrawals always originate as USDC.e on Polygon from the proxy wallet.
const POLYGON_CHAIN_ID = '137';
const POLYGON_USDCE = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174';
const USDCE_DECIMALS = 6;
const NON_EVM_CHAIN_IDS = new Set([
  '8253038', // Bitcoin
  '728126428', // Tron
  '1151111081099710', // Solana
]);
const STATUS_POLL_MS = 15000;
const STATUS_STEPS = [
  'DEPOSIT_DETECTED',
  'PROCESSING',
  'ORIGIN_TX_CONFIRMED',
  'SUBMITTED',
  'COMPLETED',
];
const STATUS_LABELS: Record<string, string> = {
  DEPOSIT_DETECTED: 'Deposit detected',
  PROCESSING: 'Processing',
  ORIGIN_TX_CONFIRMED: 'Origin tx confirmed',
  SUBMITTED: 'Submitted',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

interface SupportedAsset {
  chainId: string;
  chainName: string;
  token: { name: string; symbol: string; address: string; decimals: number };
  minCheckoutUsd: number;
}

interface BridgeModalProps {
  proxyWallet: string | null;
  initialTab: 'deposit' | 'withdraw';
  onClose: () => void;
}

const shortAddress = (addr: string) =>
  addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;

const isTerminal = (status: string) => status === 'COMPLETED' || status === 'FAILED';

// Polls GET /status/{address} every 15s until every transaction reaches a
// terminal state (COMPLETED / FAILED). Keeps polling while no transaction
// has shown up yet, since the user may not have sent funds.
function useBridgeStatus(watchAddress: string | null) {
  const [transactions, setTransactions] = useState<any[]>([]);

  useEffect(() => {
    setTransactions([]);
    if (!watchAddress) return;
    let stopped = false;
    let timer: number | undefined;

    const poll = async () => {
      let done = false;
      try {
        const res = await fetch(`${BRIDGE_BASE}/status/${watchAddress}`);
        if (res.ok) {
          const data = await res.json();
          const txs = Array.isArray(data?.transactions) ? data.transactions : [];
          if (!stopped) setTransactions(txs);
          done =
            txs.length > 0 &&
            txs.every((tx: any) => isTerminal(String(tx?.status ?? '').toUpperCase()));
        }
      } catch {
        // transient network error — keep polling
      }
      if (!stopped && !done) timer = window.setTimeout(poll, STATUS_POLL_MS);
    };

    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [watchAddress]);

  return transactions;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="predict-bridge-copy-btn"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function AddressCard({ address }: { address: string }) {
  return (
    <div className="predict-bridge-address-card">
      <div className="predict-bridge-qr">
        <QRCodeSVG
          value={address}
          size={170}
          level="H"
          marginSize={2}
          bgColor="#000000"
          fgColor="#ffffff"
        />
      </div>
      <div className="predict-bridge-address-row">
        <span className="predict-bridge-address" title={address}>
          {address}
        </span>
        <CopyButton text={address} />
      </div>
    </div>
  );
}

function StatusList({ transactions, emptyLabel }: { transactions: any[]; emptyLabel: string }) {
  if (!transactions.length) {
    return <div className="predict-bridge-status-empty">{emptyLabel}</div>;
  }
  return (
    <div className="predict-bridge-status-list">
      {transactions.map((tx: any, idx: number) => {
        const status = String(tx?.status ?? '').toUpperCase();
        const stepIdx = STATUS_STEPS.indexOf(status);
        const progress =
          status === 'FAILED'
            ? 100
            : stepIdx >= 0
              ? ((stepIdx + 1) / STATUS_STEPS.length) * 100
              : 10;
        return (
          <div key={tx?.id ?? tx?.originTxHash ?? idx} className="predict-bridge-status-item">
            <div className="predict-bridge-status-item-row">
              <span
                className={`predict-bridge-status-label ${
                  status === 'FAILED' ? 'failed' : status === 'COMPLETED' ? 'completed' : ''
                }`}
              >
                {STATUS_LABELS[status] || status || 'Pending'}
              </span>
              {tx?.originTxHash && (
                <span className="predict-bridge-status-hash" title={String(tx.originTxHash)}>
                  {shortAddress(String(tx.originTxHash))}
                </span>
              )}
            </div>
            <div className="predict-bridge-progress-track">
              <div
                className={`predict-bridge-progress-fill ${status === 'FAILED' ? 'failed' : ''}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function BridgeModal({ proxyWallet, initialTab, onClose }: BridgeModalProps) {
  const { t } = useLanguage();

  const [tab, setTab] = useState<'deposit' | 'withdraw'>(initialTab);

  // ---- supported assets (used by both tabs) ----
  const [assets, setAssets] = useState<SupportedAsset[]>([]);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${BRIDGE_BASE}/supported-assets`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!cancelled) setAssets(Array.isArray(data?.supportedAssets) ? data.supportedAssets : []);
      } catch (err: any) {
        if (!cancelled) setAssetsError(err?.message ?? String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const evmChains = useMemo(() => {
    const byId = new Map<string, { name: string; minUsd: number }>();
    for (const asset of assets) {
      if (NON_EVM_CHAIN_IDS.has(asset.chainId)) continue;
      const existing = byId.get(asset.chainId);
      if (!existing) {
        byId.set(asset.chainId, { name: asset.chainName, minUsd: asset.minCheckoutUsd });
      } else {
        existing.minUsd = Math.min(existing.minUsd, asset.minCheckoutUsd);
      }
    }
    return Array.from(byId.entries()).map(([chainId, info]) => ({ chainId, ...info }));
  }, [assets]);

  const withdrawChains = useMemo(() => {
    const byId = new Map<string, string>();
    for (const asset of assets) byId.set(asset.chainId, asset.chainName);
    return Array.from(byId.entries()).map(([chainId, name]) => ({ chainId, name }));
  }, [assets]);

  // ---- deposit ----
  const [depositAddress, setDepositAddress] = useState<string | null>(null);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const depositRequestedRef = useRef(false);

  const requestDepositAddress = async () => {
    if (!proxyWallet) return;
    setDepositLoading(true);
    setDepositError(null);
    try {
      const res = await fetch(`${BRIDGE_BASE}/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: proxyWallet }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const evm = data?.address?.evm;
      if (!evm) throw new Error('No EVM deposit address returned');
      setDepositAddress(String(evm));
    } catch (err: any) {
      setDepositError(err?.message ?? String(err));
    } finally {
      setDepositLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== 'deposit' || !proxyWallet || depositRequestedRef.current) return;
    depositRequestedRef.current = true;
    void requestDepositAddress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, proxyWallet]);

  const depositTransactions = useBridgeStatus(depositAddress);

  // ---- withdraw ----
  const [withdrawChainId, setWithdrawChainId] = useState('');
  const [withdrawTokenAddress, setWithdrawTokenAddress] = useState('');
  const [recipient, setRecipient] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [quote, setQuote] = useState<any>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  // Generated only when the user submits — never pre-generated.
  const [withdrawAddress, setWithdrawAddress] = useState<string | null>(null);
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);

  const chainTokens = useMemo(
    () => assets.filter((asset) => asset.chainId === withdrawChainId),
    [assets, withdrawChainId],
  );

  useEffect(() => {
    if (!withdrawChains.length || withdrawChainId) return;
    const preferred = withdrawChains.find((c) => c.chainId === '1') ?? withdrawChains[0];
    setWithdrawChainId(preferred.chainId);
  }, [withdrawChains, withdrawChainId]);

  useEffect(() => {
    if (!chainTokens.length) {
      setWithdrawTokenAddress('');
      return;
    }
    if (!chainTokens.some((asset) => asset.token.address === withdrawTokenAddress)) {
      const usdc = chainTokens.find((asset) => asset.token.symbol.toUpperCase().includes('USDC'));
      setWithdrawTokenAddress((usdc ?? chainTokens[0]).token.address);
    }
  }, [chainTokens, withdrawTokenAddress]);

  const amountNumber = Number(withdrawAmount);
  const amountValid = Number.isFinite(amountNumber) && amountNumber > 0;
  const formReady =
    Boolean(withdrawChainId && withdrawTokenAddress && recipient.trim() && amountValid);

  const invalidateQuote = () => setQuote(null);

  const handleGetQuote = async () => {
    if (!formReady) return;
    setQuoteLoading(true);
    setWithdrawError(null);
    try {
      const res = await fetch(`${BRIDGE_BASE}/quote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromAmountBaseUnit: String(Math.round(amountNumber * 10 ** USDCE_DECIMALS)),
          fromChainId: POLYGON_CHAIN_ID,
          fromTokenAddress: POLYGON_USDCE,
          toChainId: withdrawChainId,
          toTokenAddress: withdrawTokenAddress,
          recipientAddress: recipient.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setQuote(data);
    } catch (err: any) {
      setQuote(null);
      setWithdrawError(err?.message ?? String(err));
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleWithdraw = async () => {
    if (!proxyWallet || !formReady) return;
    setWithdrawSubmitting(true);
    setWithdrawError(null);
    try {
      const res = await fetch(`${BRIDGE_BASE}/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: proxyWallet,
          toChainId: withdrawChainId,
          toTokenAddress: withdrawTokenAddress,
          recipientAddr: recipient.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const addr =
        typeof data?.address === 'string'
          ? data.address
          : data?.address?.evm ?? data?.withdrawalAddress;
      if (!addr) throw new Error('No withdrawal address returned');
      setWithdrawAddress(String(addr));
    } catch (err: any) {
      setWithdrawError(err?.message ?? String(err));
    } finally {
      setWithdrawSubmitting(false);
    }
  };

  const withdrawTransactions = useBridgeStatus(withdrawAddress);

  const feeBreakdown = quote?.estFeeBreakdown;

  return (
    <div className="predict-bridge-overlay" onMouseDown={onClose}>
      <div className="predict-bridge-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="predict-bridge-header">
          <div className="predict-bridge-tabs">
            <button
              type="button"
              className={`predict-bridge-tab ${tab === 'deposit' ? 'active' : ''}`}
              onClick={() => setTab('deposit')}
            >
              {t('deposit')}
            </button>
            <button
              type="button"
              className={`predict-bridge-tab ${tab === 'withdraw' ? 'active' : ''}`}
              onClick={() => setTab('withdraw')}
            >
              {t('withdraw')}
            </button>
          </div>
          <button type="button" className="predict-bridge-close" onClick={onClose}>
            ×
          </button>
        </div>

        {!proxyWallet ? (
          <div className="predict-bridge-empty">
            {t('connectYourWalletAndCreateAPolymarketAccount')}
          </div>
        ) : tab === 'deposit' ? (
          <div className="predict-bridge-body">
            <p className="predict-bridge-hint">
              {t('sendSupportedTokensOnAnyEvmChainTo')}{shortAddress(proxyWallet)}).
            </p>

            {depositLoading && <div className="predict-bridge-loading">{t('generatingDepositAddress')}</div>}
            {depositError && (
              <div className="predict-bridge-error">
                {depositError}{' '}
                <button
                  type="button"
                  className="predict-bridge-link-btn"
                  onClick={() => void requestDepositAddress()}
                >
                  {t('retry')}
                </button>
              </div>
            )}
            {depositAddress && <AddressCard address={depositAddress} />}

            {evmChains.length > 0 && (
              <div className="predict-bridge-chains">
                {evmChains.map((chain) => (
                  <span key={chain.chainId} className="predict-bridge-chain-chip">
                    {chain.name} · ${chain.minUsd} {t('min')}
                  </span>
                ))}
              </div>
            )}
            {assetsError && <div className="predict-bridge-error">{assetsError}</div>}

            {depositAddress && (
              <div className="predict-bridge-status-section">
                <span className="predict-bridge-section-title">{t('status')}</span>
                <StatusList
                  transactions={depositTransactions}
                  emptyLabel="Waiting for deposit… checks every 15s"
                />
              </div>
            )}
          </div>
        ) : withdrawAddress ? (
          <div className="predict-bridge-body">
            <p className="predict-bridge-hint">
              {t('send')} {amountValid ? `${withdrawAmount} ` : ''}{t('usdcEOnPolygonFromYourPolymarketWallet')}{shortAddress(proxyWallet)}{t('toThisAddressToCompleteTheWithdrawal')}
            </p>
            <AddressCard address={withdrawAddress} />
            <div className="predict-bridge-status-section">
              <span className="predict-bridge-section-title">{t('status')}</span>
              <StatusList
                transactions={withdrawTransactions}
                emptyLabel="Waiting for transfer… checks every 15s"
              />
            </div>
          </div>
        ) : (
          <div className="predict-bridge-body">
            <label className="predict-bridge-field">
              <span className="predict-bridge-field-label">{t('destinationChain')}</span>
              <select
                className="predict-bridge-select"
                value={withdrawChainId}
                onChange={(e) => {
                  setWithdrawChainId(e.target.value);
                  invalidateQuote();
                }}
              >
                {withdrawChains.map((chain) => (
                  <option key={chain.chainId} value={chain.chainId}>
                    {chain.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="predict-bridge-field">
              <span className="predict-bridge-field-label">{t('receiveToken')}</span>
              <select
                className="predict-bridge-select"
                value={withdrawTokenAddress}
                onChange={(e) => {
                  setWithdrawTokenAddress(e.target.value);
                  invalidateQuote();
                }}
              >
                {chainTokens.map((asset) => (
                  <option key={asset.token.address} value={asset.token.address}>
                    {asset.token.symbol} — {asset.token.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="predict-bridge-field">
              <span className="predict-bridge-field-label">{t('recipientAddress')}</span>
              <input
                className="predict-bridge-input"
                type="text"
                placeholder="0x…"
                value={recipient}
                onChange={(e) => {
                  setRecipient(e.target.value);
                  invalidateQuote();
                }}
              />
            </label>

            <label className="predict-bridge-field">
              <span className="predict-bridge-field-label">{t('amountUsdcE')}</span>
              <input
                className="predict-bridge-input"
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={withdrawAmount}
                onChange={(e) => {
                  setWithdrawAmount(e.target.value);
                  invalidateQuote();
                }}
              />
            </label>

            {feeBreakdown && (
              <div className="predict-bridge-quote">
                <div className="predict-bridge-quote-row">
                  <span>{t('estGas')}</span>
                  <span>${Number(feeBreakdown.gasUsd ?? 0).toFixed(4)}</span>
                </div>
                <div className="predict-bridge-quote-row">
                  <span>{t('minReceived')}</span>
                  <span>{Number(feeBreakdown.minReceived ?? 0).toFixed(4)}</span>
                </div>
                <div className="predict-bridge-quote-row">
                  <span>{t('estTime')}</span>
                  <span>{Math.round(Number(quote?.estCheckoutTimeMs ?? 0) / 1000)}s</span>
                </div>
              </div>
            )}

            {withdrawError && <div className="predict-bridge-error">{withdrawError}</div>}
            {assetsError && <div className="predict-bridge-error">{assetsError}</div>}

            <div className="predict-bridge-actions">
              <button
                type="button"
                className="predict-bridge-secondary-btn"
                disabled={!formReady || quoteLoading}
                onClick={() => void handleGetQuote()}
              >
                {quoteLoading ? 'Fetching quote…' : 'Get quote'}
              </button>
              <button
                type="button"
                className="predict-bridge-primary-btn"
                disabled={!formReady || !quote || withdrawSubmitting}
                onClick={() => void handleWithdraw()}
              >
                {withdrawSubmitting ? 'Creating…' : 'Withdraw'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
