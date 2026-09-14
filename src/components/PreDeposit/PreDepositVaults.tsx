import { ChevronLeft, ExternalLink } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import walleticon from "../../assets/wallet_icon.svg";
import { useLanguage } from "../../contexts/LanguageContext";
import { settings } from "../../settings";
import getAddress from "../../utils/getAddress";
import VaultSelect from "../LPVaults/VaultSelect";

import "./PreDeposit.css";

type Side = "quote" | "base";
type AssetMode = "wrapped" | "native";

const SIDES: Side[] = ["quote", "base"];
const DEPOSIT_STEPS = ["idle", "validating", "approve-quote", "approve-base", "depositing", "success"] as const;
type DepositStep = (typeof DEPOSIT_STEPS)[number];

export interface PreDepositDeposit {
  amounts: { shares: bigint; quote: bigint; base: bigint };
  inputs: { quote: string; base: string };
  exceedsBalance: { quote: boolean; base: boolean };
  maxHint: { field: Side; ticker: string } | null;
  step: DepositStep;
  error: string;
  signing: boolean;
  canSubmit: boolean;
  buttonText: string;
  assetMode: { quote: AssetMode; base: AssetMode };
  wrappedTicker: string;
  nativeTicker: string;
  nativeAddress: string;
  isWrappedNativeSide: (side: Side) => boolean;
  assetAddress: (side: Side) => string | undefined;
  tokenData: (side: Side) => any;
  walletBalance: (side: Side) => bigint;
  usdValue: (side: Side, amount: bigint) => string;
  slippageControl: React.ReactNode;
  onAmountChange: (side: Side, value: string) => void;
  onMax: (side: Side) => void;
  onAssetModeChange: (side: Side, mode: AssetMode) => void;
  onSubmit: () => void;
}

export interface PreDepositVaultsProps {
  setpopup: (value: number) => void;
  tokendict: { [address: string]: any };
  currentRoute?: string;
  onRouteChange?: (route: string) => void;
  connected: boolean;
  activechain: number;
  formatUSDDisplay: any;
  calculateUSDValue: any;
  tradesByMarket: any;
  getMarket: any;
  vaultList: any;
  isLoading: any;
  depositors: any;
  depositHistory: any;
  withdrawHistory: any;
  selectedVaultStrategy: any;
  setSelectedVaultStrategy: any;
  deposit: PreDepositDeposit;
}

const STATUS_LABELS = { active: "Active", locked: "Locked", closed: "Closed" } as const;

const statusOf = (vault: any): keyof typeof STATUS_LABELS =>
  vault?.closed ? "closed" : vault?.locked ? "locked" : "active";

const holdsShares = (vault: any) => {
  try {
    return BigInt(vault?.userShares ?? 0) > 0n;
  } catch {
    return false;
  }
};

const shortAddress = (value: string) => {
  const address = getAddress(value) || String(value || "");
  return address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "";
};

const formatDisplayValue = (rawAmount: bigint, decimals = 18): string => {
  const amount = Number(rawAmount) / 10 ** decimals;
  if (amount >= 1e12) return `${(amount / 1e12).toFixed(2)}T`;
  if (amount >= 1e9) return `${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `${(amount / 1e6).toFixed(2)}M`;
  const [integerPart, decimalPart] = amount.toFixed(2).split(".");
  return `${integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${decimalPart}`;
};

const formatLockupDuration = (secs: number) => {
  const s = Math.max(0, Math.floor(Number(secs || 0)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
};

const formatTimestamp = (value: any) => {
  const ts = Number(value || 0);
  if (!ts) return "N/A";
  const dt = new Date(ts * 1000);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
};

const socialHref = (link: string) => (/^https?:\/\//i.test(link) ? link : `https://${link}`);

const formatPercent = (ratio: number) => `${(Number.isFinite(ratio) ? ratio * 100 : 0).toFixed(2)}%`;

const effectiveCapUsd = (vault: any, tvl: number): number | null => {
  try {
    const eff = BigInt(vault?.effectiveMaxShares ?? 0);
    const total = BigInt(vault?.totalShares ?? 0);
    if (eff <= 0n || total <= 0n || !(tvl > 0)) return null;
    return tvl * (Number(eff) / Number(total));
  } catch {
    return null;
  }
};

const PreDepositVaults: React.FC<PreDepositVaultsProps> = ({
  setpopup,
  tokendict,
  currentRoute = "/pre-deposit",
  onRouteChange,
  connected,
  activechain,
  formatUSDDisplay,
  calculateUSDValue,
  tradesByMarket,
  getMarket,
  vaultList,
  isLoading,
  depositors,
  depositHistory,
  withdrawHistory,
  selectedVaultStrategy,
  setSelectedVaultStrategy,
  deposit,
}) => {
  const { t } = useLanguage();
  const chain = settings.chainConfig[activechain];
  const explorer = chain?.explorer ?? "";

  const vaults = useMemo(
    () => (vaultList || []).filter((vault: any) => !vault?.closed || holdsShares(vault)),
    [vaultList],
  );

  const selectedVaultRef = useRef<any>(null);
  const selectedVault = useMemo(() => {
    if (!selectedVaultStrategy) return null;
    const fromList = (vaultList || []).find((v: any) => v.address === selectedVaultStrategy);
    const next = fromList ?? selectedVaultRef.current;
    if (next) selectedVaultRef.current = next;
    return next;
  }, [vaultList, selectedVaultStrategy]);

  const [activity, setActivity] = useState<"history" | "depositors">("history");
  const [deepLinkMissAddr, setDeepLinkMissAddr] = useState<string | null>(null);
  useEffect(() => {
    if (!currentRoute.startsWith("/pre-deposit")) return;
    const addr = currentRoute.split("/")[2] || null;
    if (!addr) {
      setSelectedVaultStrategy(null);
      setDeepLinkMissAddr(null);
      return;
    }
    const match = (vaultList || []).find((v: any) => String(v.address || "").toLowerCase() === addr.toLowerCase());
    if (match) {
      setDeepLinkMissAddr(null);
      if (selectedVaultStrategy !== match.address) setSelectedVaultStrategy(match.address);
    } else if (String(selectedVaultStrategy || "").toLowerCase() === addr.toLowerCase()) {
      setDeepLinkMissAddr(null);
    } else if (!isLoading) {
      setDeepLinkMissAddr(addr);
    }
  }, [currentRoute, vaultList, selectedVaultStrategy, isLoading]);

  const tokenTicker = (asset: string, fallback = "") => tokendict[asset]?.ticker ?? fallback;
  const tokenIcon = (asset: string) => tokendict[asset]?.image;
  const tokenDecimals = (asset: string) => Number(tokendict[asset]?.decimals || 18);

  const calculateTVL = (vault: any) => {
    const tvl = Number(vault?.tvlUsd);
    if (Number.isFinite(tvl) && tvl > 0) return tvl;
    try {
      const market = getMarket(vault?.quoteAsset, vault?.baseAsset);
      const nativeKey = (ticker: string) => (ticker === chain.wethticker ? chain.ethticker : ticker);
      const key = nativeKey(market.baseAsset) + nativeKey(market.quoteAsset);
      const quote = calculateUSDValue(vault.quoteBalance, tradesByMarket[key], vault?.quoteAsset, market);
      const base = calculateUSDValue(vault.baseBalance, tradesByMarket[key], vault?.baseAsset, market);
      return quote + base;
    } catch {
      return 0;
    }
  };

  const calculateUserPositionValue = (vault: any) => {
    const tvl = calculateTVL(vault);
    if (tvl <= 0) return 0;
    const pct = Number(vault?.userSharePct);
    if (Number.isFinite(pct) && pct > 0) return tvl * pct;
    const user = BigInt(vault?.userShares ?? 0);
    const total = BigInt(vault?.totalShares ?? 0);
    if (total === 0n || user === 0n) return 0;
    return tvl * (Number(user) / Number(total));
  };

  const depositCapText = (vault: any) => {
    if (vault?.closed) return "—";
    const cap = effectiveCapUsd(vault, calculateTVL(vault));
    if (cap != null) return formatUSDDisplay(cap);
    return BigInt(vault?.maxShares ?? 0) === 0n
      ? t("none")
      : `${formatDisplayValue(BigInt(vault.maxShares), 0)} shares`;
  };

  const depositBlockReason = (vault: any): string | null => {
    if (vault?.closed) return t("vaultClosed");
    if (vault?.locked) return t("depositsPaused");
    try {
      const total = BigInt(vault?.totalShares ?? 0);
      const effective = BigInt(vault?.effectiveMaxShares ?? 0);
      if (effective > 0n && total + 1n >= effective) return t("depositCapReached");
      const max = BigInt(vault?.maxShares ?? 0);
      if (max > 0n && total >= max) return t("depositCapReached");
    } catch {}
    return null;
  };

  const openVault = (vaultAddress: string) => {
    setSelectedVaultStrategy(vaultAddress);
    onRouteChange?.(`/pre-deposit/${vaultAddress}`);
  };

  const backToList = () => {
    setSelectedVaultStrategy(null);
    onRouteChange?.("/pre-deposit");
  };

  const renderAssets = (vault: any) => (
    <div className="predeposit-assets">
      {[vault.baseAsset, vault.quoteAsset].map((asset: string) =>
        tokenIcon(asset) ? (
          <img key={asset} src={tokenIcon(asset)} className="predeposit-asset-icon" alt="" />
        ) : (
          <span key={asset} className="predeposit-asset-icon predeposit-asset-icon-empty" />
        ),
      )}
      <span className="predeposit-pair">
        {tokenTicker(vault.baseAsset, vault.baseTicker)} / {tokenTicker(vault.quoteAsset, vault.quoteTicker)}
      </span>
    </div>
  );

  const renderStatus = (vault: any) => {
    const status = statusOf(vault);
    return <span className={`predeposit-status predeposit-status-${status}`}>{STATUS_LABELS[status]}</span>;
  };

  if (!selectedVaultStrategy || !selectedVault) {
    return (
      <div className="predeposit-page">
        {deepLinkMissAddr && (
          <p className="predeposit-empty">
            {t("vault")} {String(deepLinkMissAddr).slice(0, 6)}...{String(deepLinkMissAddr).slice(-4)}{" "}
            {t("wasNotFound")}
          </p>
        )}
        <div className="predeposit-card-grid">
          {isLoading && vaults.length === 0
            ? Array.from({ length: 3 }).map((_, index) => (
                <div key={`predeposit-skeleton-${index}`} className="predeposit-card predeposit-card-skeleton" />
              ))
            : vaults.map((vault: any) => (
                <button
                  type="button"
                  key={vault.address}
                  className="predeposit-card"
                  onClick={() => openVault(vault.address)}
                >
                  <div className="predeposit-card-head">
                    {renderAssets(vault)}
                    {renderStatus(vault)}
                  </div>
                  <dl className="predeposit-card-stats">
                    <div>
                      <dt>TVL</dt>
                      <dd>{formatUSDDisplay(calculateTVL(vault))}</dd>
                    </div>
                    <div>
                      <dt>{t("depositCap")}</dt>
                      <dd>{depositCapText(vault)}</dd>
                    </div>
                    <div>
                      <dt>{t("yourPosition")}</dt>
                      <dd>{formatUSDDisplay(calculateUserPositionValue(vault))}</dd>
                    </div>
                  </dl>
                </button>
              ))}
        </div>
        {!isLoading && vaults.length === 0 && (
          <p className="predeposit-empty">{t("noVaultsFoundMatchingYourCriteria")}</p>
        )}
      </div>
    );
  }

  const vault = selectedVault;
  const blockReason = depositBlockReason(vault);
  const busy = deposit.step !== "idle" && deposit.step !== "success";
  const inputsDisabled = !!blockReason;
  const submitDisabled =
    connected && (!!blockReason || !deposit.canSubmit || deposit.signing || deposit.step === "success");
  const submitLabel = !connected
    ? t("connectWallet")
    : (blockReason ?? (deposit.step === "success" ? t("depositComplete") : deposit.buttonText));

  const totalShares = Number(vault.totalShares ?? 0);
  const userShares = Number(vault.userShares ?? 0);
  const addedShares = Number(deposit.amounts?.shares ?? 0);
  const shareBefore = totalShares > 0 ? userShares / totalShares : 0;
  const shareAfter = addedShares > 0 ? (userShares + addedShares) / (totalShares + addedShares) : shareBefore;

  const needsApproval = (side: Side) =>
    String(deposit.assetAddress(side) || "").toLowerCase() !== String(deposit.nativeAddress || "").toLowerCase() &&
    deposit.amounts[side] > 0n;
  const progressSteps: { key: DepositStep; title: string }[] = [
    { key: "validating", title: t("validating") },
    ...SIDES.filter(needsApproval).map((side) => ({
      key: `approve-${side}` as DepositStep,
      title: `${t("approve")} ${deposit.tokenData(side)?.ticker ?? ""}`,
    })),
    { key: "depositing", title: t("depositing") },
  ];
  const currentStepIndex = DEPOSIT_STEPS.indexOf(deposit.step);

  const history = [
    ...(depositHistory || []).map((entry: any) => ({ ...entry, kind: "deposit" as const })),
    ...(withdrawHistory || []).map((entry: any) => ({ ...entry, kind: "withdraw" as const })),
  ].sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));

  const socials = [vault.social1, vault.social2].filter(Boolean);
  const lockup = Number(vault?.lockup ?? 0);

  return (
    <div className="predeposit-page">
      <div className="add-liquidity-breadcrumb predeposit-breadcrumb">
        <button type="button" onClick={backToList} className="breadcrumb-link">
          {t("preDeposit")}
        </button>
        <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
        <span className="breadcrumb-current">{vault.name}</span>
      </div>

      <div className="predeposit-detail-grid">
        <div className="predeposit-detail-main">
          <section className="predeposit-section">
            <div className="predeposit-overview-stats">
              <div>
                <span className="predeposit-info-label">{t("vaultLeader")}</span>
                <span className="predeposit-info-value">{shortAddress(vault.owner)}</span>
              </div>
              <div>
                <span className="predeposit-info-label">{t("lockup")}</span>
                <span className="predeposit-info-value">{lockup > 0 ? formatLockupDuration(lockup) : t("none")}</span>
              </div>
              <div className="predeposit-overview-balances">
                <span className="predeposit-info-label">{t("vaultBalance")}</span>
                {(
                  [
                    [vault.quoteAsset, vault.quoteTicker, vault.quoteBalance],
                    [vault.baseAsset, vault.baseTicker, vault.baseBalance],
                  ] as const
                ).map(([asset, ticker, balance]) => (
                  <span key={asset} className="predeposit-info-value predeposit-balance-line">
                    {tokenIcon(asset) && <img src={tokenIcon(asset)} alt="" />}
                    {formatDisplayValue(BigInt(balance ?? 0), tokenDecimals(asset))} {tokenTicker(asset, ticker)}
                  </span>
                ))}
              </div>
            </div>
            {(vault.desc || socials.length > 0) && (
              <div className="predeposit-overview-about">
                {vault.desc && <p className="predeposit-description">{vault.desc}</p>}
                {socials.length > 0 && (
                  <div className="predeposit-socials">
                    {socials.map((link: string) => (
                      <a key={link} href={socialHref(link)} target="_blank" rel="noopener noreferrer">
                        {link.replace(/^https?:\/\//i, "")}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="predeposit-section">
            <div className="predeposit-tabs" role="tablist">
              {(
                [
                  ["history", t("history"), history.length],
                  ["depositors", "Depositors", (depositors || []).length],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activity === key}
                  className={`predeposit-tab ${activity === key ? "active" : ""}`}
                  onClick={() => setActivity(key)}
                >
                  {label}
                  <span className="predeposit-tab-count">{count}</span>
                </button>
              ))}
            </div>
            {activity === "depositors" ? (
              (depositors || []).length === 0 ? (
                <p className="predeposit-muted">{t("noDepositorsYet")}</p>
              ) : (
                <div className="predeposit-table-scroll">
                  <table className="predeposit-table">
                    <thead>
                      <tr>
                        <th>{t("boardAccount")}</th>
                        <th>{t("vaultShare")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {depositors.map((depositor: any) => (
                        <tr key={depositor.id}>
                          <td>{depositor.account?.id ? shortAddress(depositor.account.id) : ""}</td>
                          <td>{formatPercent(totalShares > 0 ? Number(depositor?.shares ?? 0) / totalShares : 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : history.length === 0 ? (
              <p className="predeposit-muted">{t("noDepositsYet")}</p>
            ) : (
              <div className="predeposit-table-scroll">
                <table className="predeposit-table">
                  <thead>
                    <tr>
                      <th>{t("boardTime")}</th>
                      <th>{t("type")}</th>
                      <th>{t("boardAccount")}</th>
                      <th>{tokenTicker(vault.quoteAsset, vault.quoteTicker)}</th>
                      <th>{tokenTicker(vault.baseAsset, vault.baseTicker)}</th>
                      <th>{t("tx")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((entry: any) => (
                      <tr key={`${entry.kind}-${entry.id}`}>
                        <td>{formatTimestamp(entry.timestamp)}</td>
                        <td className={`predeposit-kind-${entry.kind}`}>
                          {entry.kind === "deposit" ? t("deposit") : t("withdraw")}
                        </td>
                        <td>{entry.account?.id ? shortAddress(entry.account.id) : ""}</td>
                        <td>{formatDisplayValue(entry.amountQuote ?? 0, tokenDecimals(vault.quoteAsset))}</td>
                        <td>{formatDisplayValue(entry.amountBase ?? 0, tokenDecimals(vault.baseAsset))}</td>
                        <td>
                          <a
                            className="predeposit-tx-link"
                            href={`${explorer}/tx/${entry.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <ExternalLink size={13} />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="predeposit-deposit-panel">
          <h3 className="predeposit-panel-title">{t("deposit")}</h3>

          {deposit.step === "idle" ? (
            <>
              {SIDES.map((side) => {
                const token = deposit.tokenData(side);
                const decimals = Number(token?.decimals || 18);
                return (
                  <div key={side} className={`predeposit-input ${deposit.exceedsBalance[side] ? "error" : ""}`}>
                    <div className="predeposit-input-row">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.0"
                        value={deposit.inputs[side]}
                        disabled={inputsDisabled}
                        onChange={(e) => deposit.onAmountChange(side, e.target.value)}
                      />
                      <div className="predeposit-token">
                        {token?.image && <img src={token.image} alt="" />}
                        {deposit.isWrappedNativeSide(side) ? (
                          <VaultSelect
                            compact
                            ariaLabel={side === "quote" ? "Quote deposit asset" : "Base deposit asset"}
                            value={deposit.assetMode[side]}
                            onChange={(value) => deposit.onAssetModeChange(side, value as AssetMode)}
                            options={[
                              { value: "wrapped", label: deposit.wrappedTicker },
                              { value: "native", label: deposit.nativeTicker },
                            ]}
                          />
                        ) : (
                          <span>{token?.ticker}</span>
                        )}
                      </div>
                    </div>
                    <div className="predeposit-input-meta">
                      <span className="predeposit-usd">
                        {deposit.amounts[side] > 0n ? deposit.usdValue(side, deposit.amounts[side]) : "$0.00"}
                      </span>
                      <span className="predeposit-balance">
                        <img src={walleticon} alt="" />
                        {formatDisplayValue(deposit.walletBalance(side), decimals)}
                        <button
                          type="button"
                          className="predeposit-max"
                          disabled={inputsDisabled}
                          onClick={() => deposit.onMax(side)}
                        >
                          {t("boardMax")}
                        </button>
                      </span>
                    </div>
                    {deposit.maxHint?.field === side && (
                      <div className="vault-max-hint">
                        {t("insufficient2")} {deposit.maxHint.ticker} {t("balance2")}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="predeposit-summary">
                <div className="predeposit-summary-row">
                  <span>{t("shareOfVault")}</span>
                  <span className="predeposit-summary-value">
                    {formatPercent(shareBefore)}
                    {addedShares > 0 && ` → ${formatPercent(shareAfter)}`}
                  </span>
                </div>
                <div className="predeposit-summary-row">
                  <span>{t("maxSlippage")}</span>
                  {deposit.slippageControl}
                </div>
              </div>
            </>
          ) : (
            <div className="create-vault-progress-steps predeposit-progress">
              {progressSteps.map((step, index) => {
                const stepIndex = DEPOSIT_STEPS.indexOf(step.key);
                const state =
                  currentStepIndex > stepIndex ? "completed" : currentStepIndex === stepIndex ? "active" : "";
                return (
                  <div key={step.key} className={`create-vault-progress-step ${state}`}>
                    <div className="step-progress-indicator">
                      {state === "completed" ? (
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M13.5 4L6 11.5L2.5 8"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : (
                        <span>{index + 1}</span>
                      )}
                    </div>
                    <div className="step-progress-content">
                      <div className="step-progress-title">{step.title}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            className={`vault-confirm-button predeposit-submit ${submitDisabled ? "disabled" : ""} ${deposit.step === "success" ? "success" : ""}`}
            disabled={submitDisabled || busy}
            onClick={() => (connected ? deposit.onSubmit() : setpopup(4))}
          >
            {busy ? <div className="loading-spinner" /> : submitLabel}
          </button>
          {deposit.error && <p className="predeposit-error">{deposit.error}</p>}
        </aside>
      </div>
    </div>
  );
};

export default PreDepositVaults;
