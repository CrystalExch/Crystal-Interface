import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Format } from "@number-flow/react";

import AnimatedNumber from "../AnimatedNumber";
import { useLanguage } from "../../../contexts/LanguageContext";
import { settings } from "../../../settings";
import "./TokenBoard.css";

interface Token {
  id: string;
  tokenAddress: string;
  name: string;
  symbol: string;
  image: string;
  price: number;
  marketCap: number;
  change24h: number;
  volume24h: number;
  holders: number;
  buyTransactions: number;
  sellTransactions: number;
  status: "new" | "graduating" | "graduated";
  description: string;
  created: number;
  graduatedAt: number;
  bondingPercentage: number;
  circulatingSupply: number;
  fullyDilutedValuation: number;
  creator: string;
}

interface RawToken {
  id?: string;
  token?: string;
  source?: string | number;
  sourceRaw?: string | number;
  price?: number | string;
  price_quote?: number | string;
  lastPriceNativePerTokenWad?: number | string;
  name?: string;
  symbol?: string;
  image?: string;
  metadataCID?: string;
  metadata_cid?: string;
  imageUrl?: string;
  marketCap?: number | string;
  marketcap_native_raw?: number | string;
  change24h?: number | string | null;
  change_pct_24h?: number | string | null;
  changeSinceLaunch?: number | string | null;
  change_pct_since_launch?: number | string | null;
  volume24h?: number | string;
  volumeNative?: number | string;
  volume_native_24h?: number | string;
  holders?: number | string;
  totalHolders?: number | string;
  buyTransactions?: number | string;
  buyTxs?: number | string;
  sellTransactions?: number | string;
  sellTxs?: number | string;
  tx?: { buy?: number | string; sell?: number | string };
  status?: Token["status"];
  migrated?: boolean;
  description?: string;
  created?: number | string;
  timestamp?: number | string;
  created_ts?: number | string;
  gradAt?: number | string;
  migratedAt?: number | string;
  migrated_at?: number | string;
  bondingPercentage?: number | string;
  graduationPercentageBps?: number | string;
  progressBps?: number | string;
  progress?: number | string;
  circulatingSupply?: number | string;
  circulating_supply?: number | string;
  fullyDilutedValuation?: number | string;
  fdv?: number | string;
  creator?: { id?: string } | string;
  dev?: string;
}

interface TokenBuckets {
  new?: RawToken[];
  graduating?: RawToken[];
  graduated?: RawToken[];
}

interface TokenBoardProps {
  sendUserOperationAsync: unknown;
  account: { connected: boolean; address: string; chainId: number };
  setChain: () => void;
  setpopup?: (popup: number) => void;
  terminalQueryData: unknown;
  terminalRefetch: unknown;
  setTokenData: (token: Token) => void;
  monUsdPrice: number;
  tokens: TokenBuckets;
  isLoading?: boolean;
}

type Feed = "newest" | "trending" | "almost" | "graduated";

const SKELETON_KEYS = Array.from({ length: 20 }, (_, index) => `skeleton-${index}`);
const FEATURED_SKELETON_KEYS = [
  "featured-one",
  "featured-two",
  "featured-three",
  "featured-four",
  "featured-five",
  "featured-six",
  "featured-seven",
  "featured-eight",
];

const finiteNumber = (value: unknown) => {
  if (value === null || value === undefined || value === "") return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const isNadfunSource = (source: unknown) => {
  const normalized = String(source ?? "").trim().toLowerCase();
  return normalized === "1" || normalized === "2" || normalized === "nadfun";
};

const isCrystalSource = (source: unknown) => !isNadfunSource(source);

const marketCapValue = (marketCap: number) => marketCap;
const marketCapFormat = (): Format => ({ notation: "compact", maximumFractionDigits: 1 });
const marketCapSuffix = () => " MON";

const unixTimestamp = (value: unknown) => {
  const timestamp = Number(value || 0);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return Math.floor(timestamp > 1e12 ? timestamp / 1000 : timestamp);
};

const normalizeRawToken = (token: RawToken, forcedStatus?: Token["status"]): Token | null => {
  if (!isCrystalSource(token.source ?? token.sourceRaw)) return null;

  const id = String(token.id || token.token || "").toLowerCase();
  if (!id) return null;

  const price = Number(
    token.price
      ?? token.price_quote
      ?? Number(token.lastPriceNativePerTokenWad || 0) / 1e9,
  ) || 0;
  const circulatingSupply = Number(token.circulatingSupply ?? token.circulating_supply ?? 0) || 0;
  const fallbackValuation = price * 1e9;
  const explicitMarketCap = Number(token.marketCap ?? token.marketcap_native_raw ?? 0);
  const marketCap = explicitMarketCap || fallbackValuation;
  const volume24h = token.volume24h !== undefined
    ? Number(token.volume24h) || 0
    : Number(token.volumeNative ?? token.volume_native_24h ?? 0) / 1e18;
  const change24h = finiteNumber(token.change24h ?? token.change_pct_24h);
  const status = forcedStatus || token.status || (token.migrated ? "graduated" : "new");

  return {
    id,
    tokenAddress: id,
    name: token.name || "Untitled coin",
    symbol: token.symbol || "COIN",
    image: token.image || token.metadataCID || token.metadata_cid || token.imageUrl || "",
    price,
    marketCap,
    change24h: Number.isFinite(change24h)
      ? change24h
      : finiteNumber(token.changeSinceLaunch ?? token.change_pct_since_launch),
    volume24h,
    holders: Number(token.holders || token.totalHolders || 0),
    buyTransactions: Number(token.buyTransactions ?? token.buyTxs ?? token.tx?.buy ?? 0),
    sellTransactions: Number(token.sellTransactions ?? token.sellTxs ?? token.tx?.sell ?? 0),
    status,
    description: token.description || "",
    created: unixTimestamp(token.created ?? token.timestamp ?? token.created_ts),
    graduatedAt: unixTimestamp(token.gradAt ?? token.migratedAt ?? token.migrated_at),
    bondingPercentage: Number(
      token.bondingPercentage
        ?? token.graduationPercentageBps
        ?? token.progressBps
        ?? token.progress
        ?? 0,
    ),
    circulatingSupply,
    fullyDilutedValuation: Number(token.fullyDilutedValuation ?? token.fdv ?? fallbackValuation) || marketCap,
    creator: String(
      (typeof token.creator === "object" ? token.creator?.id : token.creator) || token.dev || "",
    ).toLowerCase(),
  };
};

const timeAgo = (timestamp: number) => {
  if (!timestamp) return "Just now";
  const seconds = Math.max(0, Math.floor(Date.now() / 1000) - Number(timestamp));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / 604800)}w ago`;
};

const tokenProgress = (token: Pick<Token, "status" | "bondingPercentage"> & { progress?: number | string }) => {
  if (token.status === "graduated") return 100;
  const raw = Number(token?.bondingPercentage ?? token?.progress ?? 0);
  if (!Number.isFinite(raw)) return 0;
  return Math.min(100, Math.max(0, raw <= 1 ? raw * 100 : raw));
};

const NEAR_GRADUATION_MIN_PCT = 75;

const GraduationRing: React.FC<{ progress: number; graduated: boolean }> = ({ progress, graduated }) => {
  const pct = graduated ? 100 : Math.min(100, Math.max(0, progress));
  const tone = graduated ? "graduated" : pct >= NEAR_GRADUATION_MIN_PCT ? "near" : "early";
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  return (
    <span
      className={`crystal-graduation-ring ${tone}`}
      role="img"
      aria-label={graduated ? "Graduated" : `${pct.toFixed(0)}% to graduation`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle className="crystal-graduation-ring-track" cx="10" cy="10" r={radius} />
        <circle
          className="crystal-graduation-ring-fill"
          cx="10"
          cy="10"
          r={radius}
          strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
        />
      </svg>
    </span>
  );
};

const creatorLabel = (creator: string) => {
  if (!creator) return "";
  if (creator.length <= 15) return creator;
  return `${creator.slice(0, 6)}…${creator.slice(-4)}`;
};

const tickerLabel = (symbol: string) => (symbol.startsWith("$") ? symbol : `$${symbol}`);

const changeLabel = (change: number) => {
  if (!Number.isFinite(change)) return "—";
  return `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
};

const changeClass = (change: number) => {
  if (!Number.isFinite(change)) return "neutral";
  return change >= 0 ? "positive" : "negative";
};

const TokenImage: React.FC<{ token: Token; large?: boolean }> = ({ token, large }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [token.image]);

  return (
    <span
      className={`crystal-coin-image ${large ? "large" : ""} ${token.image && !failed ? "has-art" : "is-fallback"}`}
    >
      {token.image && !failed ? (
        <>
          <img
            className="crystal-coin-image-blur"
            src={token.image}
            alt=""
            aria-hidden="true"
            onError={() => setFailed(true)}
          />
          <img className="crystal-coin-image-main" src={token.image} alt="" onError={() => setFailed(true)} />
        </>
      ) : (
        <span className="crystal-coin-image-fallback">{token.symbol.slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  );
};

const CROWN_THEMES = [
  { id: "gold", from: "#FFE9A8", mid: "#FFC531", to: "#E68A00", jewel: "#FF5252", shine: "#FFFBEA" },
  { id: "silver", from: "#F6F8FB", mid: "#CBD3DD", to: "#8C97A6", jewel: "#4FA6FF", shine: "#FFFFFF" },
  { id: "bronze", from: "#F0B87C", mid: "#C97A3E", to: "#8A4E23", jewel: "#57C78A", shine: "#FFE7C4" },
] as const;

const TrendingCrown: React.FC<{ rank: number }> = ({ rank }) => {
  const theme = CROWN_THEMES[rank];
  if (!theme) return null;
  const gradId = `crystalCrownGrad-${theme.id}`;
  const clipId = `crystalCrownClip-${theme.id}`;
  const crownPath = "M6,44 L21,16 L32,33 L50,6 L68,33 L79,16 L94,44 L94,55 L6,55 Z";

  return (
    <span className={`crystal-trending-crown crystal-trending-crown-${theme.id}`} aria-hidden="true">
      <svg viewBox="0 0 100 60" className="crystal-trending-crown-svg">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={theme.from} />
            <stop offset="55%" stopColor={theme.mid} />
            <stop offset="100%" stopColor={theme.to} />
          </linearGradient>
          <clipPath id={clipId}>
            <path d={crownPath} />
          </clipPath>
        </defs>
        <path
          d={crownPath}
          fill={`url(#${gradId})`}
          stroke="rgba(40, 20, 0, 0.35)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect x="6" y="47" width="88" height="5" rx="2.5" fill="rgba(255,255,255,0.4)" />
        <circle cx="50" cy="11" r="5.5" fill={theme.jewel} />
        <circle cx="21" cy="20" r="3.6" fill={theme.jewel} opacity="0.92" />
        <circle cx="79" cy="20" r="3.6" fill={theme.jewel} opacity="0.92" />
        <circle cx="48.5" cy="9.5" r="1.6" fill="rgba(255,255,255,0.75)" />
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="crystal-trending-crown-shine"
            x="-40"
            y="-10"
            width="26"
            height="90"
            fill={theme.shine}
            opacity="0.55"
            transform="rotate(28 0 0)"
          />
        </g>
      </svg>
    </span>
  );
};

const FeaturedTokenArt: React.FC<{ token: Token; rank?: number }> = ({ token, rank }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [token.image]);

  if (!token.image || failed) {
    return (
      <span className="crystal-featured-art-fallback" aria-hidden="true">
        {token.symbol.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <>
      <img
        className="crystal-featured-art-backdrop"
        src={token.image}
        alt=""
        aria-hidden="true"
        onError={() => setFailed(true)}
      />
      <span className="crystal-featured-art-frame-wrap">
        <span className="crystal-featured-art-frame">
          <img className="crystal-featured-art-image" src={token.image} alt="" onError={() => setFailed(true)} />
        </span>
        {typeof rank === "number" && rank < 3 && <TrendingCrown rank={rank} />}
      </span>
    </>
  );
};

const TokenCard: React.FC<{
  token: Token;
  onClick: () => void;
  animate: boolean;
  monUsdPrice: number;
}> = ({ token, onClick, animate, monUsdPrice }) => {
  const { t } = useLanguage();
  const progress = tokenProgress(token);
  const isGraduated = token.status === "graduated";
  const ageTimestamp = token.created || (isGraduated ? token.graduatedAt : 0);

  return (
    <button
      className={`crystal-coin-card ${isGraduated ? "is-graduated" : "is-live"} ${animate ? "animate" : ""}`}
      onClick={onClick}
      type="button"
      aria-label={`Open ${token.name}, ${token.symbol}`}
    >
      <span className="crystal-coin-card-media">
        <TokenImage token={token} />
      </span>

      <span className="crystal-coin-card-body">
        <span className="crystal-coin-name">
          <span className="crystal-coin-name-line">
            <strong>{token.name}</strong>
            <GraduationRing progress={progress} graduated={isGraduated} />
          </span>
          <small>{tickerLabel(token.symbol)}</small>
        </span>

        <span className="crystal-coin-market-row">
          <strong>
            <AnimatedNumber
              value={marketCapValue(token.marketCap)}
              format={marketCapFormat()}
              suffix={marketCapSuffix()}
            />
          </strong>
          <small>MC</small>
        </span>


        <span className="crystal-coin-card-foot">
          <code>{creatorLabel(token.tokenAddress)}</code>
          <time dateTime={ageTimestamp ? new Date(ageTimestamp * 1000).toISOString() : undefined}>
            {timeAgo(ageTimestamp)}
          </time>
        </span>
      </span>
    </button>
  );
};

const FeaturedCard: React.FC<{ token: Token; onClick: () => void; monUsdPrice: number; rank?: number }> = ({
  token,
  onClick,
  monUsdPrice,
  rank,
}) => {
  const { t } = useLanguage();
  return (
  <button
    className="crystal-featured-card"
    onClick={onClick}
    type="button"
    aria-label={`Open trending coin ${token.name}`}
  >
    <span className="crystal-featured-art">
      <FeaturedTokenArt token={token} rank={rank} />
    </span>

    <span className="crystal-featured-creator">
      {creatorLabel(token.creator) || token.symbol}
    </span>

    <span className="crystal-featured-body">
      <span className="crystal-featured-name">
        <strong>{token.name}</strong>
        <small>{token.symbol}</small>
      </span>

      <span className="crystal-featured-market">
        <strong>
          <AnimatedNumber
            value={marketCapValue(token.marketCap)}
            format={marketCapFormat()}
            suffix={marketCapSuffix()}
          />
        </strong>
        <small className={changeClass(token.change24h)}>{changeLabel(token.change24h)}</small>
      </span>

      <span className="crystal-featured-action">{t("funView")}</span>
    </span>
  </button>
  );
};

const SkeletonCard = () => (
  <div className="crystal-coin-card crystal-skeleton-card" aria-hidden="true">
    <span className="crystal-coin-card-media">
      <span className="crystal-coin-image" />
    </span>
    <span className="crystal-coin-card-body">
      <span className="crystal-skeleton-line wide" />
      <span className="crystal-skeleton-line" />
      <span className="crystal-skeleton-line short" />
    </span>
  </div>
);

const FeaturedSkeleton = () => (
  <div className="crystal-featured-card crystal-featured-skeleton" aria-hidden="true">
    <span className="crystal-featured-art crystal-skeleton-shimmer" />
    <span className="crystal-skeleton-line wide" />
    <span className="crystal-skeleton-line short" />
  </div>
);

const TokenBoard: React.FC<TokenBoardProps> = ({ tokens, setTokenData, isLoading, monUsdPrice }) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const featuredRailRef = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<Feed>("trending");
  const [searchTerm, setSearchTerm] = useState("");
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const rawTokenCount =
    (tokens?.new?.length || 0) + (tokens?.graduating?.length || 0) + (tokens?.graduated?.length || 0);

  const normalizedTokens = useMemo<Token[]>(() => {
    const groups = [...(tokens?.new || []), ...(tokens?.graduating || []), ...(tokens?.graduated || [])];
    return groups.map((token) => normalizeRawToken(token)).filter((token): token is Token => token !== null);
  }, [tokens]);

  useEffect(() => {
    if (normalizedTokens.length || rawTokenCount > 0 || isLoading === false) {
      const timer = window.setTimeout(() => setHasLoadedOnce(true), 350);
      return () => window.clearTimeout(timer);
    }
  }, [isLoading, normalizedTokens.length, rawTokenCount]);

  const featured = useMemo(
    () => [...normalizedTokens].sort((a, b) => b.marketCap - a.marketCap).slice(0, 8),
    [normalizedTokens],
  );

  const visibleTokens = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    let list: Token[];
    if (term) {
      const everyToken = [...normalizedTokens];
      const byId = new Map<string, Token>();
      for (const token of everyToken) {
        if (!byId.has(token.id)) byId.set(token.id, token);
      }
      list = [...byId.values()].filter(
        (token) =>
          token.name.toLowerCase().includes(term) ||
          token.symbol.toLowerCase().includes(term) ||
          token.description.toLowerCase().includes(term) ||
          token.creator.includes(term) ||
          token.id.includes(term),
      );
    } else {
      list = [...normalizedTokens];
      if (feed === "graduated") list = list.filter((token) => token.status === "graduated");
      if (feed === "newest") list = list.filter((token) => token.status !== "graduated");
    }

    if (!term && feed === "almost") {
      list = list.filter((token) => token.status !== "graduated" && tokenProgress(token) >= NEAR_GRADUATION_MIN_PCT);
    }

    if (feed === "almost") {
      list.sort((a, b) => tokenProgress(b) - tokenProgress(a));
    } else if (feed === "trending") {
      list.sort((a, b) => b.marketCap - a.marketCap);
    } else if (feed === "graduated") {
      list.sort((a, b) => b.graduatedAt - a.graduatedAt);
    } else {
      list.sort((a, b) => b.created - a.created);
    }
    return list;
  }, [feed, normalizedTokens, searchTerm]);

  const openToken = (token: Token) => {
    setTokenData(token);
    navigate(`/launchpad/${token.id}`);
  };

  const scrollFeatured = (direction: -1 | 1) => {
    featuredRailRef.current?.scrollBy({
      behavior: "smooth",
      left: direction * Math.min(featuredRailRef.current.clientWidth * 0.84, 430),
    });
  };

  const showSkeletons = !hasLoadedOnce && normalizedTokens.length === 0;

  return (
    <main className="crystal-board">
      <section className="crystal-featured" aria-labelledby="crystal-trending-title">
        <div className="crystal-section-heading">
          <h1 id="crystal-trending-title">{t("funTrendingNow")}</h1>

          <div className="crystal-featured-controls" aria-label="Scroll trending coins">
            <button type="button" onClick={() => scrollFeatured(-1)} aria-label="Previous trending coins">
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => scrollFeatured(1)} aria-label="Next trending coins">
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="crystal-featured-rail" ref={featuredRailRef}>
          {showSkeletons
            ? FEATURED_SKELETON_KEYS.map((key) => <FeaturedSkeleton key={key} />)
            : featured.map((token, index) => (
                <FeaturedCard key={token.id} token={token} monUsdPrice={monUsdPrice} rank={index} onClick={() => openToken(token)} />
              ))}

          {hasLoadedOnce && featured.length === 0 && <p className="crystal-featured-empty">No trending coins yet.</p>}
        </div>
      </section>

      <section className="crystal-live-feed" aria-labelledby="crystal-explore-title">
        <div className="crystal-section-heading crystal-explore-heading">
          <h2 id="crystal-explore-title">{t("funExploreCoins")}</h2>
        </div>

        <div className="crystal-feed-toolbar">
          <fieldset className="crystal-feed-tabs">
            <legend className="crystal-visually-hidden">Choose coin feed</legend>
            {(
              [
                ["trending", t("funTrending")],
                ["newest", t("funNew")],
                ["almost", t("funNearGraduation")],
                ["graduated", t("boardGraduated")],
              ] as [Feed, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                className={feed === value ? "active" : ""}
                onClick={() => setFeed(value)}
                type="button"
                aria-pressed={feed === value}
              >
                {label}
              </button>
            ))}
          </fieldset>

          <div className="crystal-board-search">
            <label className="crystal-visually-hidden" htmlFor="crystal-coin-search">
              Search coins by name, ticker, creator, or address
            </label>
            <Search size={16} aria-hidden="true" />
            <input
              id="crystal-coin-search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={t("funSearchCoins")}
              type="search"
            />
            {searchTerm && (
              <button type="button" onClick={() => setSearchTerm("")} aria-label="Clear coin search">
                {t("clear")}
              </button>
            )}
          </div>
        </div>

        <div
          className="crystal-coin-grid"
          aria-live="polite"
          aria-label={`${visibleTokens.length} coins in ${feed} feed`}
        >
          {showSkeletons
            ? SKELETON_KEYS.map((key) => <SkeletonCard key={key} />)
            : visibleTokens.map((token) => (
                <TokenCard
                  key={token.id}
                  token={token}
                  monUsdPrice={monUsdPrice}
                  onClick={() => openToken(token)}
                  animate={hasLoadedOnce}
                />
              ))}
        </div>

        {hasLoadedOnce && visibleTokens.length === 0 && (
          <output className="crystal-board-empty">
            <Search size={20} aria-hidden="true" />
            <h3>{t("funNoCoinsFound")}</h3>
            <p>{t("funTryAnotherSearch")}</p>
          </output>
        )}
      </section>
    </main>
  );
};

export default TokenBoard;
