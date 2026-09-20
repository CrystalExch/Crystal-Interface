import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import type React from "react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
const SKELETON_CARDS = ["skeleton-first", "skeleton-second"];
const CARD_STATS = ["apy", "your-position", "share", "lockup"];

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

const shortAddress = (value: string) => {
  try {
    const a = getAddress(value);
    return `${a.slice(0, 6)}...${a.slice(-4)}`;
  } catch {
    return String(value || "");
  }
};

const socialHref = (link: string) => (/^https?:\/\//i.test(link) ? link : `https://${link}`);

const socialParts = (link: string) => {
  try {
    const url = new URL(socialHref(link));
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    const handle = path.split("/")[0] || "";
    if ((host === "twitter.com" || host === "x.com") && handle) return { name: "X", text: `@${handle}` };
    if ((host === "t.me" || host === "telegram.me") && handle) return { name: "Telegram", text: `@${handle}` };
    if (host === "discord.gg" || host.endsWith("discord.com")) return { name: "Discord", text: path || host };
    return { name: "", text: path ? `${host}/${path}` : host };
  } catch {
    return { name: "", text: link };
  }
};

const TvlBackdrop = ({ series }: { series: any }) => {
  const gradientId = `tvl-backdrop-${useId().replace(/:/g, "")}`;
  const pts = (Array.isArray(series) ? series : [])
    .map((p: any) => ({ ts: Number(p?.[0]), value: Number(p?.[1]) }))
    .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.value))
    .sort((a, b) => a.ts - b.ts);
  if (pts.length < 2) return <div className="predeposit-backdrop" aria-hidden="true" />;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    if (p.value < lo) lo = p.value;
    if (p.value > hi) hi = p.value;
  }
  const mid = (lo + hi) / 2;
  const minSpan = Math.max(Math.abs(mid) * 0.02, 1e-9);
  if (hi - lo < minSpan) {
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const t0 = pts[0].ts;
  const tSpan = pts[pts.length - 1].ts - t0 || 1;
  const x = (ts: number) => (((ts - t0) / tSpan) * 100).toFixed(2);
  const y = (v: number) => (38 - ((v - lo) / (hi - lo)) * 24).toFixed(2);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.ts)},${y(p.value)}`).join(" ");
  const color = pts[pts.length - 1].value >= pts[0].value ? "#aaaecf" : "rgb(235, 112, 112)";
  return (
    <svg className="predeposit-backdrop" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.16} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L100,40 L0,40 Z`} fill={`url(#${gradientId})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeOpacity={0.6}
        strokeWidth={1.25}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

const apyWindowLabel = (secs: any): string => {
  const s = Number(secs || 0);
  if (!s) return "";
  const days = s / 86400;
  return days >= 2 ? `${Math.round(days)}d` : `${Math.max(1, Math.round(s / 3600))}h`;
};

const apyDisplay = (pct: any, mode?: any): string => {
  const n = Number(pct);
  if (pct == null || !Number.isFinite(n)) return "—";
  if (mode === "apy" && n > 999) return ">+999%";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
};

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

  const legValuesUsd = (vault: any): { quote: number; base: number } | null => {
    try {
      const market = getMarket(vault?.quoteAsset, vault?.baseAsset);
      const nativeKey = (ticker: string) => (ticker === chain.wethticker ? chain.ethticker : ticker);
      const key = nativeKey(market.baseAsset) + nativeKey(market.quoteAsset);
      const quote = Number(calculateUSDValue(vault.quoteBalance, tradesByMarket[key], vault?.quoteAsset, market));
      const base = Number(calculateUSDValue(vault.baseBalance, tradesByMarket[key], vault?.baseAsset, market));
      if (!Number.isFinite(quote) || !Number.isFinite(base) || quote < 0 || base < 0) return null;
      return { quote, base };
    } catch {
      return null;
    }
  };

  const calculateTVL = (vault: any) => {
    const tvl = Number(vault?.tvlUsd);
    if (Number.isFinite(tvl) && tvl > 0) return tvl;
    const legs = legValuesUsd(vault);
    return legs ? legs.quote + legs.base : 0;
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

  const renderCapFill = (vault: any) => {
    const tvl = calculateTVL(vault);
    const capUsd = vault?.closed ? null : effectiveCapUsd(vault, tvl);
    return (
      <>
        <div className="predeposit-fill-head">
          <div className="predeposit-figure">
            <span className="predeposit-label">{t("totalValueLocked")}</span>
            <span className="predeposit-hero">{formatUSDDisplay(tvl)}</span>
          </div>
          <div className="predeposit-figure predeposit-figure-end">
            <span className="predeposit-label">{t("depositCap")}</span>
            <span className="predeposit-cap">{capUsd != null ? formatUSDDisplay(capUsd) : depositCapText(vault)}</span>
          </div>
        </div>
        <TvlBackdrop series={vault?.snapshot?.tvl} />
      </>
    );
  };

  const renderApyStat = (vault: any) => {
    const n = Number(vault?.apyPct);
    const known = vault?.apyPct != null && Number.isFinite(n);
    const mode = vault?.apyMode;
    const head = mode === "apy" ? "APY" : t("periodReturn");
    const win = mode === "year" ? "1y" : mode === "period" ? t("sinceLaunch") : apyWindowLabel(vault?.apyWindowSecs);
    return (
      <div className="predeposit-stat">
        <dt className="predeposit-label">{win ? `${head} (${win})` : head}</dt>
        <dd className={known ? (n >= 0 ? "metric-positive" : "metric-negative") : ""}>
          {apyDisplay(vault?.apyPct, vault?.apyMode)}
        </dd>
      </div>
    );
  };

  const userSharePctText = (vault: any) => {
    let pct = Number(vault?.userSharePct);
    if (!Number.isFinite(pct) || pct <= 0) {
      try {
        const user = BigInt(vault?.userShares ?? 0);
        const total = BigInt(vault?.totalShares ?? 0);
        pct = total > 0n && user > 0n ? Number(user) / Number(total) : 0;
      } catch {
        pct = 0;
      }
    }
    return `${(pct * 100).toFixed(2)}%`;
  };

  const statusClass = (vault: any) =>
    vault?.closed ? "metric-negative" : vault?.locked ? "metric-warning" : "metric-positive";
  const statusText = (vault: any) =>
    vault?.closed ? t("vaultStatusClosed") : vault?.locked ? t("vaultStatusLocked") : t("vaultStatusActive");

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

  if (!selectedVaultStrategy || !selectedVault) {
    return (
      <div className="predeposit-page">
        <h1 className="predeposit-heading">{t("preDeposit")}</h1>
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
                  <div className="predeposit-card-body">
                    <div className="predeposit-card-top">
                      <div className="vault-tokens">
                        <div className="vault-skeleton vault-skeleton-token-icon" />
                        <div className="vault-skeleton vault-skeleton-token-icon" />
                      </div>
                      <div className="vault-skeleton vault-skeleton-name" />
                    </div>
                    <div className="vault-skeleton vault-skeleton-value" />
                    <div className="vault-skeleton predeposit-skeleton-chart" />
                  </div>
                  <div className="predeposit-stats predeposit-stats-4">
                    {CARD_STATS.map((metric) => (
                      <div key={metric} className="predeposit-stat">
                        <div className="vault-skeleton vault-skeleton-value" />
                      </div>
                    ))}
                  </div>
                </div>
              ))
            : vaults.map((vault: any) => {
                const cardLockup = Number(vault?.lockup ?? 0);
                return (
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
                    <div className="predeposit-card-body">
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
                        <div className="predeposit-card-name">
                          <h3>{vault.name}</h3>
                          <span>
                            {getTokenTicker(vault.baseAsset, vault.baseTicker)}/
                            {getTokenTicker(vault.quoteAsset, vault.quoteTicker)}
                          </span>
                        </div>
                        <span className={`predeposit-card-status ${statusClass(vault)}`}>{statusText(vault)}</span>
                      </div>
                      {renderCapFill(vault)}
                    </div>
                    <dl className="predeposit-stats predeposit-stats-4">
                      {renderApyStat(vault)}
                      <div className="predeposit-stat">
                        <dt className="predeposit-label">{t("yourPosition")}</dt>
                        <dd>{formatUSDDisplay(calculateUserPositionValue(vault))}</dd>
                      </div>
                      <div className="predeposit-stat">
                        <dt className="predeposit-label">{t("shareOfVault")}</dt>
                        <dd>{userSharePctText(vault)}</dd>
                      </div>
                      <div className="predeposit-stat">
                        <dt className="predeposit-label">{t("lockup")}</dt>
                        <dd>{cardLockup > 0 ? formatLockupDuration(cardLockup) : "—"}</dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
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
      title: `${t("approve")} ${deposit.tokenData(side)?.ticker || (side === "quote" ? t("quoteTokenFallback") : t("baseTokenFallback"))}`,
      description: t("grantVaultContractPermission"),
    })),
    { key: "depositing", title: t("depositing"), description: t("sendingTokensToVault") },
  ];
  const currentStepIndex = DEPOSIT_STEPS.indexOf(deposit.step);

  const confirmDisabled =
    connected && (!!blockReason || !deposit.canSubmit || deposit.signing || deposit.step === "success");
  const confirmLabel = !connected ? t("connectWallet") : (blockReason ?? deposit.buttonText);

  const bareLabel = (label: string) => label.replace(/[:\uFF1A]\s*$/, "");

  return (
    <div className="predeposit-page predeposit-detail">
      <div className="add-liquidity-breadcrumb predeposit-breadcrumb">
        <button type="button" onClick={backToList} className="breadcrumb-link">
          {t("preDeposit")}
        </button>
        <ChevronLeft size={16} className="earn-breadcrumb-arrow" />
        <span className="breadcrumb-current">{vault.name}</span>
      </div>

      <div className="predeposit-layout">
        <div className="predeposit-main">
          <section className="predeposit-box predeposit-summary">
            <div className="predeposit-fill">
              <div className="predeposit-card-top">
                <div className="vault-tokens">
                  <div className="quote-token">
                    {getTokenIcon(vault.quoteAsset) && (
                      <img src={getTokenIcon(vault.quoteAsset)} className="vault-token-icon" alt="" />
                    )}
                  </div>
                  <div className="base-token">
                    {getTokenIcon(vault.baseAsset) && (
                      <img src={getTokenIcon(vault.baseAsset)} className="vault-token-icon" alt="" />
                    )}
                  </div>
                </div>
                <div className="predeposit-card-name">
                  <h1>{vault.name}</h1>
                  <span>
                    {getTokenTicker(vault.baseAsset, vault.baseTicker)}/
                    {getTokenTicker(vault.quoteAsset, vault.quoteTicker)}
                    <a
                      className="predeposit-link"
                      href={`${explorer}/address/${vault.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {shortAddress(vault.address)}
                      <ExternalLink size={11} />
                    </a>
                  </span>
                </div>
                <span className={`predeposit-card-status ${statusClass(vault)}`}>{statusText(vault)}</span>
              </div>
              {renderCapFill(vault)}
            </div>

            <dl className="predeposit-stats predeposit-stats-4">
              {renderApyStat(vault)}
              <div className="predeposit-stat">
                <dt className="predeposit-label">{t("yourPositionValue")}</dt>
                <dd>{formatUSDDisplay(calculateUserPositionValue(vault))}</dd>
              </div>
              <div className="predeposit-stat">
                <dt className="predeposit-label">{t("lockup")}</dt>
                <dd>{lockup > 0 ? formatLockupDuration(lockup) : "—"}</dd>
              </div>
              <div className="predeposit-stat">
                <dt className="predeposit-label">{t("vaultDepositors")}</dt>
                <dd>{Array.isArray(depositors) ? depositors.length : "—"}</dd>
              </div>
            </dl>

            <div className="predeposit-card-links">
              {[vault.social1, vault.social2].filter(Boolean).map((link: string) => {
                const parts = socialParts(link);
                return (
                  <a
                    key={link}
                    className="predeposit-link"
                    href={socialHref(link)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="predeposit-label">{parts.name || t("website")}</span>
                    {parts.text}
                    <ExternalLink size={11} />
                  </a>
                );
              })}
              <button
                type="button"
                className="predeposit-more"
                onClick={() => onRouteChange?.(`/earn/vaults/${vault.address}`)}
              >
                {t("viewFullVault")}
                <ChevronRight size={14} />
              </button>
            </div>
          </section>
        </div>

        <aside className="modal-content vault-action-modal predeposit-deposit-panel">
          <div className="modal-header">
            <h2>{t("deposit")}</h2>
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
                                ariaLabel={side === "quote" ? t("quoteDepositAsset") : t("baseDepositAsset")}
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
                  <div className="preview-title">{bareLabel(t("yourPosition2"))}</div>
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
                    <span className="preview-title">{bareLabel(t("shareOfVault"))}</span>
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
                    <span className="preview-title">{bareLabel(t("maxSlippage"))}</span>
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
  );
};

export default PreDepositVaults;
