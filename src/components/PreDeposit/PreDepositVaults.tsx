import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import VaultTvlChart, { formatTvlTime } from "./VaultTvlChart";
import type { TvlPoint } from "./VaultTvlChart";
import VaultSelect from "../LPVaults/VaultSelect";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import walleticon from "../../assets/wallet_icon.svg";
import { useLanguage } from "../../contexts/LanguageContext";
import { settings } from "../../settings";
import getAddress from "../../utils/getAddress";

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
  tokenData: (side: Side, mode?: AssetMode) => any;
  walletBalance: (side: Side) => bigint;
  usdValue: (side: Side, amount: bigint) => string;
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

const positionShares = (vault: any): bigint => {
  try {
    return BigInt(vault?.userShares ?? 0) + BigInt(vault?.otherWalletShares ?? 0);
  } catch {
    return 0n;
  }
};

const positionSharePct = (vault: any): number =>
  Number(vault?.userSharePct ?? 0) + Number(vault?.otherWalletSharePct ?? 0);

const holdsShares = (vault: any) => {
  try {
    return positionShares(vault) > 0n;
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
    if ((host === "twitter.com" || host === "x.com") && handle) return { name: "X", kind: "x", text: `@${handle}` };
    if ((host === "t.me" || host === "telegram.me") && handle) return { name: "Telegram", kind: "telegram", text: `@${handle}` };
    if (host === "discord.gg" || host.endsWith("discord.com")) return { name: "Discord", kind: "discord", text: path || host };
    return { name: "", kind: "web", text: path ? `${host}/${path}` : host };
  } catch {
    return { name: "", kind: "web", text: link };
  }
};

const SocialGlyph = ({ kind }: { kind: string }) => {
  if (kind === "x") {
    return (
      <svg className="predeposit-social-glyph" viewBox="0 0 30 30" width="12" height="12" fill="currentColor" aria-hidden="true">
        <path d="M26.37,26l-8.795-12.822l0.015,0.012L25.52,4h-2.65l-6.46,7.48L11.28,4H4.33l8.211,11.971L12.54,15.97L3.88,26h2.65 l7.182-8.322L19.42,26H26.37z M10.23,6l12.34,18h-2.1L8.12,6H10.23z" />
      </svg>
    );
  }
  if (kind === "telegram") {
    return (
      <svg className="predeposit-social-glyph" viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
        <path d="M9.04 15.47 8.7 20.2c.47 0 .68-.2.93-.45l2.23-2.13 4.62 3.38c.85.47 1.45.22 1.68-.78l3.04-14.25c.27-1.25-.45-1.74-1.28-1.43L1.7 9.8c-1.22.47-1.2 1.15-.2 1.45l4.63 1.44 10.75-6.77c.5-.33.96-.15.58.18L9.04 15.47Z" />
      </svg>
    );
  }
  if (kind === "discord") {
    return (
      <svg className="predeposit-social-glyph" viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
        <path d="M19.3 5.34A16.9 16.9 0 0 0 15.1 4l-.2.4a12.6 12.6 0 0 1 3.7 1.9 14.8 14.8 0 0 0-12.6-.5l.4-.2c.5-.3 1.1-.6 1.8-.9L8 4a16.9 16.9 0 0 0-4.2 1.3C1.5 8.8.9 12.2 1.2 15.6a17 17 0 0 0 5.1 2.6l1-1.7c-.6-.2-1.1-.5-1.6-.8l.4-.3a12.1 12.1 0 0 0 10.4 0l.4.3c-.5.3-1 .6-1.6.8l1 1.7a17 17 0 0 0 5.1-2.6c.4-4-.6-7.4-3.1-10.3ZM8.4 13.8c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7.2 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
      </svg>
    );
  }
  return null;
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

const LAUNCH_TS = Date.UTC(2026, 8, 21, 14, 0, 0);

const LaunchCountdown = () => {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const remaining = LAUNCH_TS - now;
  if (remaining <= 0) return <p>{t("noVaultsFoundMatchingYourCriteria")}</p>;

  const hours = Math.floor(remaining / 3600000);
  const mins = Math.floor((remaining % 3600000) / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);

  return (
    <div className="predeposit-countdown">
      <span className="predeposit-countdown-label">{t("depositsOpenIn")}</span>
      <p className="predeposit-countdown-clock">
        <span className="predeposit-count-part">{hours}<i>h</i></span>
        <span className="predeposit-count-part">{String(mins).padStart(2, "0")}<i>m</i></span>
        <span className="predeposit-count-part">{String(secs).padStart(2, "0")}<i>s</i></span>
      </p>
      <span className="predeposit-countdown-when">{t("depositsOpenAt")}</span>
    </div>
  );
};

const PreDepositVaults: React.FC<PreDepositVaultsProps> = ({
  setpopup,
  tokendict,
  currentRoute = "/deposit",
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

  const [tvlHover, setTvlHover] = useState<TvlPoint | null>(null);
  useEffect(() => {
    if (!currentRoute.startsWith("/deposit")) return;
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
    const pct = positionSharePct(vault);
    if (Number.isFinite(pct) && pct > 0) return tvl * pct;
    const user = positionShares(vault);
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

  const renderCapFill = (vault: any, withChart = false) => {
    const tvl = calculateTVL(vault);
    const capUsd = vault?.closed ? null : effectiveCapUsd(vault, tvl);
    const hover = withChart ? tvlHover : null;
    return (
      <>
        <div className="predeposit-fill-head">
          <div className="predeposit-figure">
            <span className="predeposit-label">
              {t("totalValueLocked")}
              {hover && <span className="vault-apr-time">{formatTvlTime(hover.ts)}</span>}
            </span>
            <span className="predeposit-hero">{formatUSDDisplay(hover ? hover.value : tvl)}</span>
          </div>
          <div className="predeposit-figure predeposit-figure-end">
            <span className="predeposit-label">{t("depositCap")}</span>
            <span className="predeposit-cap">{capUsd != null ? formatUSDDisplay(capUsd) : depositCapText(vault)}</span>
          </div>
        </div>
        {renderFillBar(tvl, capUsd)}
        {withChart ? <VaultTvlChart vaultAddress={vault?.address} tvlUsd={tvl} onHover={setTvlHover} /> : null}
      </>
    );
  };

  const renderFillBar = (tvl: number, capUsd: number | null) => {
    const pct = capUsd && capUsd > 0 ? Math.min(100, Math.max(0, (tvl / capUsd) * 100)) : null;
    return (
      <div className="predeposit-fill-bar">
        <div
          className="predeposit-fill-track"
          role="progressbar"
          aria-valuenow={pct ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="predeposit-fill-value" style={{ width: `${pct ?? 0}%` }} />
        </div>
        <span className="predeposit-fill-pct">
          {pct == null ? "—" : `${pct < 0.1 && pct > 0 ? "<0.1" : pct.toFixed(1)}% ${t("capFilled")}`}
        </span>
      </div>
    );
  };

  const renderApyStat = (vault: any) => {
    const n = Number(vault?.apyPct);
    const known = vault?.apyPct != null && Number.isFinite(n);
    const mode = vault?.apyMode;
    const head = mode === "apy" ? "APY" : t("periodReturn");
    return (
      <div className="predeposit-stat">
        <dt className="predeposit-label">{head}</dt>
        <dd className={known ? (n >= 0 ? "metric-positive" : "metric-negative") : ""}>
          {apyDisplay(vault?.apyPct, vault?.apyMode)}
        </dd>
      </div>
    );
  };

  const userSharePctText = (vault: any) => {
    let pct = positionSharePct(vault);
    if (!Number.isFinite(pct) || pct <= 0) {
      try {
        const user = positionShares(vault);
        const total = BigInt(vault?.totalShares ?? 0);
        pct = total > 0n && user > 0n ? Number(user) / Number(total) : 0;
      } catch {
        pct = 0;
      }
    }
    return `${(pct * 100).toFixed(2)}%`;
  };

  const statusClass = (vault: any) =>
    vault?.closed ? "metric-negative" : vault?.deprecated || vault?.locked ? "metric-warning" : "metric-positive";
  const statusText = (vault: any) =>
    vault?.closed ? t("vaultStatusClosed") : vault?.deprecated ? t("deprecatedBadge") : vault?.locked ? t("vaultStatusLocked") : t("vaultStatusActive");

  const depositBlockReason = (vault: any): string | null => {
    if (vault?.closed) return t("vaultClosed");
    if (vault?.deprecated) return t("depositsClosedHere");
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
    onRouteChange?.(`/deposit/${vaultAddress}`);
  };

  const backToList = () => {
    setSelectedVaultStrategy(null);
    onRouteChange?.("/deposit");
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
            <LaunchCountdown />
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
      return (BigInt(balance || 0) * positionShares(vault)) / total;
    } catch {
      return 0n;
    }
  };

  const totalShares = Number(vault?.totalShares ?? 0);
  const userShares = Number(positionShares(vault));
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
              {renderCapFill(vault, true)}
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
                    {parts.kind === "web" ? (
                      <span className="predeposit-label">{t("website")}</span>
                    ) : (
                      <SocialGlyph kind={parts.kind} />
                    )}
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
                                  {
                                    value: "wrapped",
                                    label: deposit.wrappedTicker,
                                    icon: deposit.tokenData(side, "wrapped")?.image,
                                  },
                                  {
                                    value: "native",
                                    label: deposit.nativeTicker,
                                    icon: deposit.tokenData(side, "native")?.image,
                                  },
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
                        </div>
                      </div>
                    );
                  })}
                  <div className="vault-max-hint">
                    {deposit.maxHint ? `${t("insufficient2")} ${deposit.maxHint.ticker} ${t("balance2")}` : ""}
                  </div>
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
