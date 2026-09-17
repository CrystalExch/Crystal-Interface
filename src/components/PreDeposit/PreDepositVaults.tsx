import { ChevronLeft, ExternalLink } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import walleticon from "../../assets/wallet_icon.svg";
import { useLanguage } from "../../contexts/LanguageContext";
import { settings } from "../../settings";
import getAddress from "../../utils/getAddress";
import VaultSelect from "../LPVaults/VaultSelect";

import "../LP/LP.css";
import "./PreDeposit.css";

type Side = "quote" | "base";
type AssetMode = "wrapped" | "native";

const SIDES: Side[] = ["quote", "base"];
const DEPOSIT_STEPS = ["idle", "validating", "approve-quote", "approve-base", "depositing", "success"] as const;
type DepositStep = (typeof DEPOSIT_STEPS)[number];
const VAULT_TABS = ["Balances", "Depositors", "Deposit History", "Withdraw History"] as const;
const SKELETON_CARDS = ["skeleton-first", "skeleton-second"];
const CARD_METRICS = ["tvl", "deposit-cap", "your-position", "status"];
type VaultTab = (typeof VAULT_TABS)[number];

export interface PreDepositDeposit {
  amounts: { shares: bigint; quote: bigint; base: bigint };
  inputs: { quote: string; base: string };
  exceedsBalance: { quote: boolean; base: boolean };
  maxHint: { field: Side; ticker: string } | null;
  step: DepositStep;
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

const holdsShares = (vault: any) => {
  try {
    return BigInt(vault?.userShares ?? 0) > 0n;
  } catch {
    return false;
  }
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
  if (s <= 0) return "0s";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
};

const formatTimestamp = (value: any) => {
  const ts = value == null ? null : Number(value);
  if (!ts) return "N/A";
  const dt = new Date(ts * 1000);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(dt.getMonth() + 1)}/${pad(dt.getDate())}, ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
};

const socialHref = (link: string) => (/^https?:\/\//i.test(link) ? link : `https://${link}`);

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

const ArrowRight = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="lucide lucide-arrow-right-icon lucide-arrow-right"
    style={{ margin: "0 4px", opacity: 0.7 }}
    aria-hidden="true"
  >
    <path d="M5 12h14" />
    <path d="m12 5 7 7-7 7" />
  </svg>
);

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M13.5 4L6 11.5L2.5 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const TxLink = ({ href }: { href: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    <svg
      className="txn-link"
      xmlns="http://www.w3.org/2000/svg"
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="currentColor"
      onMouseEnter={(e) => {
        e.currentTarget.style.color = "#73758b";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = "#b7bad8";
      }}
    >
      <title>View transaction</title>
      <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z" />
      <path d="M14 3h7v7h-2V6.41l-9.41 9.41-1.41-1.41L17.59 5H14V3z" />
    </svg>
  </a>
);

const TooltipLabel: React.FC<{
  content: string;
  children: React.ReactNode;
  position?: "top" | "bottom" | "left" | "right";
}> = ({ content, children, position = "top" }) => {
  const [shouldRender, setShouldRender] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const fadeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current || !tooltipRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop;

    let top = 0;
    let left = 0;

    switch (position) {
      case "top":
        top = rect.top + scrollY - tooltipRect.height - 10;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case "bottom":
        top = rect.bottom + scrollY + 10;
        left = rect.left + scrollX + rect.width / 2;
        break;
      case "left":
        top = rect.top + scrollY + rect.height / 2;
        left = rect.left + scrollX - tooltipRect.width - 10;
        break;
      case "right":
        top = rect.top + scrollY + rect.height / 2;
        left = rect.right + scrollX + 10;
        break;
    }

    const margin = 10;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (position === "top" || position === "bottom") {
      left = Math.min(Math.max(left, margin + tooltipRect.width / 2), viewportWidth - margin - tooltipRect.width / 2);
    } else {
      top = Math.min(Math.max(top, margin), viewportHeight - margin - tooltipRect.height);
    }

    setTooltipPosition({ top, left });
  }, [position]);

  const handleMouseEnter = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(false);
    setShouldRender(true);

    fadeTimeoutRef.current = setTimeout(() => {
      setIsVisible(true);
      fadeTimeoutRef.current = null;
    }, 10);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
    }

    setIsLeaving(true);
    setIsVisible(false);

    fadeTimeoutRef.current = setTimeout(() => {
      setShouldRender(false);
      setIsLeaving(false);
      fadeTimeoutRef.current = null;
    }, 150);
  }, []);

  useEffect(() => {
    if (shouldRender && !isLeaving) {
      updatePosition();
      window.addEventListener("scroll", updatePosition);
      window.addEventListener("resize", updatePosition);
      return () => {
        window.removeEventListener("scroll", updatePosition);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [shouldRender, updatePosition, isLeaving]);

  useEffect(() => {
    return () => {
      if (fadeTimeoutRef.current) {
        clearTimeout(fadeTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="tooltip-container"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
      {shouldRender &&
        createPortal(
          <div
            ref={tooltipRef}
            className={`tooltip tooltip-${position} ${isVisible ? "tooltip-entering" : isLeaving ? "tooltip-leaving" : ""}`}
            style={{
              position: "absolute",
              top: `${tooltipPosition.top - 20}px`,
              left: `${tooltipPosition.left}px`,
              transform: `${
                position === "top" || position === "bottom"
                  ? "translateX(-50%)"
                  : position === "left" || position === "right"
                    ? "translateY(-50%)"
                    : "none"
              } scale(${isVisible ? 1 : 0})`,
              opacity: isVisible ? 1 : 0,
              zIndex: 9999,
              pointerEvents: "none",
              transition: "opacity 0.15s cubic-bezier(0.4, 0, 0.2, 1), transform 0.15s cubic-bezier(0.4, 0, 0.2, 1)",
              willChange: "transform, opacity",
            }}
          >
            <div className="tooltip-content">{content}</div>
          </div>,
          document.body,
        )}
    </div>
  );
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

  const [activeVaultStrategyTab, setActiveVaultStrategyTab] = useState<VaultTab>("Balances");
  const vaultStrategyIndicatorRef = useRef<HTMLDivElement>(null);
  const vaultStrategyTabsRef = useRef<(HTMLDivElement | null)[]>([]);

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

  const updateVaultStrategyIndicatorPosition = useCallback((activeTab: VaultTab) => {
    const indicator = vaultStrategyIndicatorRef.current;
    const activeTabElement = vaultStrategyTabsRef.current[VAULT_TABS.indexOf(activeTab)];
    if (!indicator || !activeTabElement) return;
    indicator.style.width = `${activeTabElement.offsetWidth}px`;
    indicator.style.left = `${activeTabElement.offsetLeft}px`;
  }, []);

  useEffect(() => {
    if (!selectedVaultStrategy || !selectedVault) return;
    const timeoutId = window.setTimeout(() => updateVaultStrategyIndicatorPosition(activeVaultStrategyTab), 0);
    const handleResize = () => updateVaultStrategyIndicatorPosition(activeVaultStrategyTab);
    window.addEventListener("resize", handleResize);
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener("resize", handleResize);
    };
  }, [activeVaultStrategyTab, selectedVaultStrategy, selectedVault, updateVaultStrategyIndicatorPosition]);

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
      if (selectedVaultStrategy !== match.address) {
        setSelectedVaultStrategy(match.address);
        setActiveVaultStrategyTab("Balances");
      }
    } else if (String(selectedVaultStrategy || "").toLowerCase() === addr.toLowerCase()) {
      setDeepLinkMissAddr(null);
    } else if (!isLoading) {
      setDeepLinkMissAddr(addr);
    }
  }, [currentRoute, vaultList, selectedVaultStrategy, setSelectedVaultStrategy, isLoading]);

  const getTokenIcon = (tokenIdentifier: string) => tokendict[tokenIdentifier]?.image;
  const getTokenName = (tokenIdentifier: string, fallback = "") => tokendict[tokenIdentifier]?.name ?? fallback;
  const getTokenTicker = (tokenIdentifier: string, fallback = "") => tokendict[tokenIdentifier]?.ticker ?? fallback;
  const getTokenDecimals = (tokenIdentifier: string) => Number(tokendict[tokenIdentifier]?.decimals || 18);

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

  const statusClass = (vault: any) =>
    vault?.closed ? "metric-negative" : vault?.locked ? "metric-warning" : "metric-positive";
  const statusText = (vault: any) => (vault?.closed ? "Closed" : vault?.locked ? "Locked" : "Active");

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
    setActiveVaultStrategyTab("Balances");
    onRouteChange?.(`/pre-deposit/${vaultAddress}`);
  };

  const backToList = () => {
    setSelectedVaultStrategy(null);
    onRouteChange?.("/pre-deposit");
  };

  if (!selectedVaultStrategy || !selectedVault) {
    return (
      <div className="predeposit-page">
        {deepLinkMissAddr && (
          <div className="no-vaults-message">
            <p>
              {t("vault")} {String(deepLinkMissAddr).slice(0, 6)}...{String(deepLinkMissAddr).slice(-4)}{" "}
              {t("wasNotFound")}
            </p>
          </div>
        )}
        <div className="predeposit-card-grid">
          {isLoading && vaults.length === 0
            ? SKELETON_CARDS.map((card) => (
                <div key={card} className="predeposit-card vault-loading">
                  <div className="predeposit-card-top">
                    <div className="vault-tokens">
                      <div className="vault-skeleton vault-skeleton-token-icon" />
                      <div className="vault-skeleton vault-skeleton-token-icon" />
                    </div>
                    <div className="vault-skeleton vault-skeleton-name" />
                  </div>
                  <div className="vault-strategy-metrics">
                    {CARD_METRICS.map((metric) => (
                      <div key={metric} className="vault-skeleton vault-skeleton-value" />
                    ))}
                  </div>
                </div>
              ))
            : vaults.map((vault: any) => (
                <div
                  key={vault.address}
                  className="predeposit-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => openVault(vault.address)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openVault(vault.address);
                    }
                  }}
                >
                  <div className="predeposit-card-top">
                    <div className="vault-tokens">
                      <TooltipLabel content={getTokenName(vault.quoteAsset, vault.quoteTicker)}>
                        <div className="quote-token">
                          {getTokenIcon(vault.quoteAsset) && (
                            <img src={getTokenIcon(vault.quoteAsset)} className="vault-token-icon" alt="" />
                          )}
                        </div>
                      </TooltipLabel>
                      <TooltipLabel content={getTokenName(vault.baseAsset, vault.baseTicker)}>
                        <div className="base-token">
                          {getTokenIcon(vault.baseAsset) && (
                            <img src={getTokenIcon(vault.baseAsset)} className="vault-token-icon" alt="" />
                          )}
                        </div>
                      </TooltipLabel>
                    </div>
                    <h3 className="vault-name">
                      {getTokenTicker(vault.baseAsset, vault.baseTicker)}/
                      {getTokenTicker(vault.quoteAsset, vault.quoteTicker)}
                    </h3>
                  </div>

                  <div className="vault-strategy-metrics">
                    <div className="vault-metric">
                      <span className="vault-metric-label">TVL</span>
                      <span className="vault-metric-value">{formatUSDDisplay(calculateTVL(vault))}</span>
                    </div>
                    <div className="vault-metric">
                      <span className="vault-metric-label">{t("depositCap")}</span>
                      <span className="vault-metric-value">{depositCapText(vault)}</span>
                    </div>
                    <div className="vault-metric">
                      <span className="vault-metric-label">{t("yourPosition")}</span>
                      <span className="vault-metric-value">{formatUSDDisplay(calculateUserPositionValue(vault))}</span>
                    </div>
                    <div className="vault-metric">
                      <span className="vault-metric-label">{t("status")}</span>
                      <span className={`vault-metric-value ${statusClass(vault)}`}>{statusText(vault)}</span>
                    </div>
                  </div>
                </div>
              ))}
        </div>
        {!isLoading && vaults.length === 0 && (
          <div className="no-vaults-message">
            <p>{t("noVaultsFoundMatchingYourCriteria")}</p>
          </div>
        )}
      </div>
    );
  }

  const vault = selectedVault;
  const quoteDecimals = getTokenDecimals(vault.quoteAsset);
  const baseDecimals = getTokenDecimals(vault.baseAsset);
  const blockReason = depositBlockReason(vault);
  const lockup = Number(vault?.lockup ?? 0);

  const userPortion = (balance: any): bigint => {
    try {
      const total = BigInt(vault?.totalShares || 0);
      if (total <= 0n) return 0n;
      return (BigInt(balance || 0) * BigInt(vault?.userShares || 0)) / total;
    } catch {
      return 0n;
    }
  };

  const totalShares = Number(vault?.totalShares ?? 0);
  const userShares = Number(vault?.userShares ?? 0);
  const addedShares = Number(deposit.amounts?.shares ?? 0);
  const formatShare = (ratio: number) => `${(Number.isFinite(ratio) ? ratio * 100 : 0).toFixed(2)}%`;

  const needsApproval = (side: Side) =>
    String(deposit.assetAddress(side) || "").toLowerCase() !== String(deposit.nativeAddress || "").toLowerCase() &&
    deposit.amounts[side] > 0n;
  const progressSteps: { key: DepositStep; title: string; description: string }[] = [
    { key: "validating", title: t("validating"), description: t("checkingBalancesAndAmounts") },
    ...SIDES.filter(needsApproval).map((side) => ({
      key: `approve-${side}` as DepositStep,
      title: `${t("approve")} ${deposit.tokenData(side)?.ticker || (side === "quote" ? "Quote Token" : "Base Token")}`,
      description: t("grantVaultContractPermission"),
    })),
    { key: "depositing", title: t("depositing"), description: t("sendingTokensToVault") },
  ];
  const currentStepIndex = DEPOSIT_STEPS.indexOf(deposit.step);

  const confirmDisabled =
    connected && (!!blockReason || !deposit.canSubmit || deposit.signing || deposit.step === "success");
  const confirmLabel = !connected ? t("connectWallet") : (blockReason ?? deposit.buttonText);

  return (
    <div className="predeposit-page">
      <div className="vault-strategy-detail">
        <div className="vault-strategy-header">
          <div className="vault-strategy-breadcrumb-container">
            <div className="add-liquidity-breadcrumb">
              <button type="button" onClick={backToList} className="breadcrumb-link">
                {t("preDeposit")}
              </button>
              <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
              <span className="breadcrumb-current">{vault.name}</span>
            </div>
          </div>

          <div className="vault-strategy-sticky-bar">
            <div className="vault-strategy-info">
              <div className="vault-strategy-name">{vault.name}</div>
              <div className="vault-strategy-contract">
                <span className="contract-label">{t("vaultAddress")}</span>
                <span className="contract-address">
                  {getAddress(vault.address).slice(0, 6)}...
                  {getAddress(vault.address).slice(-4)}
                </span>
                <a
                  className="copy-address-btn"
                  href={`${explorer}/address/${vault.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} />
                </a>
              </div>
            </div>

            <div className="vault-strategy-metrics">
              <div className="vault-metric">
                <span className="vault-metric-label">{t("totalValueLocked")}</span>
                <span className="vault-metric-value">{formatUSDDisplay(calculateTVL(vault))}</span>
              </div>
              <div className="vault-metric">
                <span className="vault-metric-label">{t("depositCap")}</span>
                <span className="vault-metric-value">{depositCapText(vault)}</span>
              </div>
              <div className="vault-metric">
                <span className="vault-metric-label">{t("yourPositionValue")}</span>
                <span className="vault-metric-value">{formatUSDDisplay(calculateUserPositionValue(vault))}</span>
              </div>
              <div className="vault-metric">
                <span className="vault-metric-label">{t("status")}</span>
                <span className={`vault-metric-value ${statusClass(vault)}`}>{statusText(vault)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="predeposit-detail-grid">
          <div className="vault-strategy-content predeposit-detail-main">
            <div className="vault-strategy-overview">
              <div className="vault-strategy-description predeposit-vault-info">
                <div className="description-header">
                  <span className="leader-label">{t("vaultLeader")}</span>
                  <span className="leader-address">
                    {getAddress(vault.owner).slice(0, 6)}...
                    {getAddress(vault.owner).slice(-4)}
                  </span>
                </div>
                <div className="predeposit-vault-info-field predeposit-vault-info-text">
                  <span className="vault-description">{t("description")}</span>
                  <p className="description-text">{vault.desc}</p>
                </div>
                {lockup > 0 && (
                  <div className="predeposit-vault-info-field">
                    <span className="vault-description">{t("lockup")}</span>
                    <p className="description-text vault-lockup-description-text">{formatLockupDuration(lockup)}</p>
                  </div>
                )}
                {(vault.social1 || vault.social2) && (
                  <div className="vault-socials">
                    <span className="vault-description">{t("socials")}</span>
                    <div className="predeposit-vault-info-links">
                      {[vault.social1, vault.social2].filter(Boolean).map((link: string) => (
                        <a
                          key={link}
                          href={socialHref(link)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="twitter-link-description"
                        >
                          {link}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="vault-strategy-tabs">
              <div className="vault-strategy-tabs-container">
                <div className="vault-strategy-types-rectangle" role="tablist">
                  {VAULT_TABS.map((tab, index) => (
                    <div
                      key={tab}
                      ref={(el) => {
                        vaultStrategyTabsRef.current[index] = el;
                      }}
                      role="tab"
                      tabIndex={0}
                      aria-selected={activeVaultStrategyTab === tab}
                      className={`vault-strategy-type ${activeVaultStrategyTab === tab ? "active" : ""}`}
                      onClick={() => setActiveVaultStrategyTab(tab)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveVaultStrategyTab(tab);
                        }
                      }}
                    >
                      {tab}
                    </div>
                  ))}
                </div>
                <div ref={vaultStrategyIndicatorRef} className="vault-strategy-sliding-indicator" />
              </div>
              <div className="vault-tab-content">
                {activeVaultStrategyTab === "Balances" && (
                  <div className="balances-tab">
                    <div className="vault-holdings">
                      <div className="vault-holdings-table">
                        <div className="vault-holdings-header">
                          <div className="vault-holdings-col-header">{t("asset")}</div>
                          <div className="vault-holdings-col-header">{t("symbol")}</div>
                          <div className="vault-holdings-col-header">{t("vaultBalance")}</div>
                          <div className="vault-holdings-col-header">{t("yourBalance")}</div>
                        </div>
                        {(
                          [
                            [vault.quoteAsset, vault.quoteTicker, vault.quoteBalance, quoteDecimals],
                            [vault.baseAsset, vault.baseTicker, vault.baseBalance, baseDecimals],
                          ] as const
                        ).map(([asset, ticker, balance, decimals]) => (
                          <div key={asset} className="vault-holdings-row">
                            <div className="vault-holding-asset">
                              {getTokenIcon(asset) && (
                                <img src={getTokenIcon(asset)} className="vault-holding-icon" alt="" />
                              )}
                              <span>{getTokenName(asset, ticker)}</span>
                            </div>
                            <div className="vault-holdings-col">{getTokenTicker(asset, ticker)}</div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(BigInt(balance ?? 0), decimals)}
                            </div>
                            <div className="vault-holdings-col">
                              {formatDisplayValue(userPortion(balance), decimals)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeVaultStrategyTab === "Depositors" && (
                  <div className="balances-tab">
                    <div className="vault-depositors">
                      {(depositors || []).length === 0 ? (
                        <p>{t("noDepositorsYet")}</p>
                      ) : (
                        <div className="vault-depositors-table">
                          <div className="vault-depositors-header">
                            <div className="vault-depositors-col-header">{t("boardAccount")}</div>
                            <div className="vault-depositors-col-header">{t("vaultShare")}</div>
                            <div className="vault-depositors-col-header">{t("deposits")}</div>
                            <div className="vault-depositors-col-header">{t("withdrawals")}</div>
                            <div className="vault-depositors-col-header">{t("lastDeposit")}</div>
                            <div className="vault-depositors-col-header">{t("lastWithdrawal")}</div>
                          </div>
                          {depositors.map((d: any) => (
                            <div key={d.id} className="vault-depositors-row">
                              <div className="vault-depositors-col">
                                {d.account?.id
                                  ? `${getAddress(d.account.id).slice(0, 6)}...${getAddress(d.account.id).slice(-4)}`
                                  : ""}
                              </div>
                              <div className="vault-depositors-col">
                                {formatShare(totalShares > 0 ? Number(d?.shares ?? 0) / totalShares : 0)}
                              </div>
                              <div className="vault-depositors-col">{d.depositCount}</div>
                              <div className="vault-depositors-col">{d.withdrawCount}</div>
                              <div className="vault-depositors-col">{formatTimestamp(d.lastDepositAt)}</div>
                              <div className="vault-depositors-col">{formatTimestamp(d.lastWithdrawAt)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {(activeVaultStrategyTab === "Deposit History" || activeVaultStrategyTab === "Withdraw History") &&
                  (() => {
                    const entries = activeVaultStrategyTab === "Deposit History" ? depositHistory : withdrawHistory;
                    const emptyText =
                      activeVaultStrategyTab === "Deposit History" ? t("noDepositsYet") : t("noWithdrawalsYet");
                    return (
                      <div className="balances-tab">
                        <div className="vault-dh">
                          {(entries || []).length === 0 ? (
                            <p>{emptyText}</p>
                          ) : (
                            <div className="vault-dh-table">
                              <div className="vault-dh-header">
                                <div className="vault-dh-col-header">{t("boardTime")}</div>
                                <div className="vault-dh-col-header">{t("boardAccount")}</div>
                                <div className="vault-dh-col-header">{t("quote")}</div>
                                <div className="vault-dh-col-header">{t("base")}</div>
                                <div className="vault-dh-col-header">{t("tx")}</div>
                              </div>
                              {entries.map((e: any) => (
                                <div key={e.id} className="vault-dh-row">
                                  <div className="vault-depositors-col">{formatTimestamp(e.timestamp)}</div>
                                  <div className="vault-dh-col">
                                    {e.account?.id
                                      ? `${getAddress(e.account.id).slice(0, 6)}...${getAddress(e.account.id).slice(-4)}`
                                      : ""}
                                  </div>
                                  <div className="vault-dh-col">
                                    {formatDisplayValue(e.amountQuote, vault.quoteDecimals)} {vault.quoteTicker}
                                  </div>
                                  <div className="vault-dh-col">
                                    {formatDisplayValue(e.amountBase, vault.baseDecimals)} {vault.baseTicker}
                                  </div>
                                  <div className="vault-dh-col">
                                    <TxLink href={`${explorer}/tx/${e.txHash}`} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            </div>
          </div>

          <aside className="modal-content vault-action-modal predeposit-deposit-panel">
            <div className="modal-header">
              <h2>
                {t("depositTo")} {vault.name}
              </h2>
            </div>

            <div className="modal-body">
              {deposit.step === "idle" && (
                <div className="vault-deposit-form">
                  <div className="deposit-amounts-section">
                    {SIDES.map((side) => {
                      const token = deposit.tokenData(side);
                      const exceeds = connected && deposit.exceedsBalance[side];
                      return (
                        <div
                          key={side}
                          className={`deposit-input-group ${exceeds ? "lp-input-container-balance-error" : ""}`}
                        >
                          <div className="deposit-input-wrapper">
                            <input
                              type="text"
                              placeholder="0.0"
                              className={`deposit-amount-input ${exceeds ? "lp-input-balance-error" : ""}`}
                              value={deposit.inputs[side]}
                              disabled={!!blockReason}
                              onChange={(e) => deposit.onAmountChange(side, e.target.value)}
                            />
                            <div
                              className={`deposit-token-badge ${deposit.isWrappedNativeSide(side) ? "vault-deposit-token-select" : ""}`}
                            >
                              <img src={token?.image} className="deposit-token-icon" alt="" />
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

                          <div className="lp-deposit-balance-wrapper">
                            <div className={`lp-deposit-usd-value ${exceeds ? "lp-usd-value-balance-error" : ""}`}>
                              {deposit.amounts[side] > 0n ? deposit.usdValue(side, deposit.amounts[side]) : "$0.00"}
                            </div>
                            <div className="deposit-balance">
                              <div className="deposit-balance-value">
                                <img src={walleticon} className="balance-wallet-icon" alt="" />
                                {formatDisplayValue(deposit.walletBalance(side), Number(token?.decimals || 18))}
                              </div>
                              <button type="button" className="vault-max-button" onClick={() => deposit.onMax(side)}>
                                {t("boardMax")}
                              </button>
                            </div>
                            {deposit.maxHint?.field === side && (
                              <div className="vault-max-hint">
                                {t("insufficient2")} {deposit.maxHint.ticker} {t("balance2")}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="withdraw-preview">
                    <div className="preview-title">{t("yourPosition2")}</div>
                    <div className="withdraw-token-preview">
                      {SIDES.map((side) => {
                        const asset = side === "quote" ? vault.quoteAsset : vault.baseAsset;
                        const decimals = side === "quote" ? quoteDecimals : baseDecimals;
                        const before = userPortion(side === "quote" ? vault.quoteBalance : vault.baseBalance);
                        return (
                          <div key={side} className="withdraw-token-item">
                            <div className="deposit-token-info">
                              <img src={getTokenIcon(asset)} className="withdraw-token-icon" alt="" />
                              <span className="token-symbol">{getTokenTicker(asset)}</span>
                            </div>
                            <span className="token-amount">
                              <span className="deposit-token-amount-before">
                                {formatDisplayValue(before, decimals)}
                              </span>
                              {deposit.amounts[side] > 0n && (
                                <>
                                  <ArrowRight />
                                  {formatDisplayValue(before + deposit.amounts[side], decimals)}
                                </>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="deposit-summary">
                    <div className="deposit-summary-row">
                      <span className="preview-title">{t("shareOfVault")}</span>
                      <span className="token-amount">
                        <span className="deposit-token-amount-before">
                          {formatShare(totalShares > 0 ? userShares / totalShares : 0)}
                        </span>
                        {addedShares > 0 && (
                          <>
                            <ArrowRight />
                            {formatShare((userShares + addedShares) / (totalShares + addedShares))}
                          </>
                        )}
                      </span>
                    </div>
                    <div className="deposit-summary-row">
                      <span className="preview-title">{t("maxSlippage")}</span>
                      {deposit.slippageControl}
                    </div>
                  </div>
                </div>
              )}

              {deposit.step !== "idle" && (
                <div className="create-vault-progress-container">
                  <div className="create-vault-progress-steps">
                    {progressSteps.map((step, index) => {
                      const stepIndex = DEPOSIT_STEPS.indexOf(step.key);
                      const state =
                        currentStepIndex > stepIndex ? "completed" : currentStepIndex === stepIndex ? "active" : "";
                      return (
                        <div key={step.key} className={`create-vault-progress-step ${state}`}>
                          <div className="step-progress-indicator">
                            {state === "completed" ? <CheckIcon /> : <span>{index + 1}</span>}
                          </div>
                          <div className="step-progress-content">
                            <div className="step-progress-title">{step.title}</div>
                            <div className="step-progress-description">{step.description}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className={`vault-confirm-button ${deposit.step === "idle" && confirmDisabled ? "disabled" : ""} ${deposit.step === "success" ? "success" : ""}`}
                disabled={confirmDisabled || (deposit.step !== "idle" && deposit.step !== "success")}
                onClick={() => (connected ? deposit.onSubmit() : setpopup(4))}
              >
                {deposit.step === "success" ? (
                  <div className="button-content">
                    <CheckIcon />
                    {t("depositComplete")}
                  </div>
                ) : deposit.step !== "idle" ? (
                  <div className="button-content">
                    <div className="loading-spinner" />
                  </div>
                ) : (
                  confirmLabel
                )}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default PreDepositVaults;
