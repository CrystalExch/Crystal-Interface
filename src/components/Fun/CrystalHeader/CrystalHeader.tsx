import { Plus, Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { useLanguage } from "../../../contexts/LanguageContext";
import "./CrystalHeader.css";

interface SearchToken {
  id?: string;
  source?: string;
  name?: string;
  symbol?: string;
  image?: string;
  metadataCID?: string;
  description?: string;
  price?: number | string;
  lastPriceNativePerTokenWad?: number | string;
  circulatingSupply?: number | string;
  circulating_supply?: number | string;
  marketCap?: number | string;
  created?: number | string;
  timestamp?: number | string;
  gradAt?: number | string;
  migratedAt?: number | string;
  migrated_at?: number | string;
  status?: "new" | "graduating" | "graduated";
  migrated?: boolean;
  dev?: string;
  creator?: string | { id?: string };
}

const tokenCreator = (token: SearchToken) => {
  const creator = typeof token.creator === "object" ? token.creator?.id : token.creator;
  return String(creator || token.dev || "").toLowerCase();
};

const compactAmount = (value: number) => {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

const searchMarketCapLabel = (token: SearchToken, monUsdPrice: number) => {
  const price = Number(token.price ?? Number(token.lastPriceNativePerTokenWad || 0) / 1e9) || 0;
  const explicitMarketCap = Number(token.marketCap || 0);
  const marketCap = explicitMarketCap || price * 1e9;
  if (Number.isFinite(monUsdPrice) && monUsdPrice > 0) return `$${compactAmount(marketCap * monUsdPrice)}`;
  return `${compactAmount(marketCap)} MON`;
};

const searchUnixTimestamp = (value: unknown) => {
  const timestamp = Number(value || 0);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return Math.floor(timestamp > 1e12 ? timestamp / 1000 : timestamp);
};

const searchTimeAgoLabel = (token: SearchToken) => {
  const isGraduated = token.status === "graduated" || token.migrated;
  const graduatedAt = searchUnixTimestamp(token.gradAt ?? token.migratedAt ?? token.migrated_at);
  const created = searchUnixTimestamp(token.created ?? token.timestamp);
  const timestamp = isGraduated ? graduatedAt || created : created;
  if (!timestamp) return "Just now";
  const seconds = Math.max(0, Math.floor(Date.now() / 1000) - timestamp);
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / 604800)}w ago`;
};

interface CrystalHeaderProps<T extends SearchToken> {
  tokens: Record<"new" | "graduating" | "graduated", T[]>;
  setTokenData: (token: T) => void;
  monUsdPrice?: number;
}

const SECTION_TABS = [
  { to: "/launchpad", label: "navDiscover", match: (path: string) => path === "/launchpad" },
  { to: "/launchpad/create", label: "create", match: (path: string) => path === "/launchpad/create" },
];

const CrystalHeader = <T extends SearchToken>({
  tokens,
  setTokenData,
  monUsdPrice = 0,
}: CrystalHeaderProps<T>) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const searchPanelRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useLanguage();

  const searchResults = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const indexedTokens = [...tokens.new, ...tokens.graduating, ...tokens.graduated].filter((token) => token.id);
    if (!normalizedQuery) return indexedTokens.slice(0, 8);
    return indexedTokens
      .filter((token) =>
        [token.name, token.symbol, token.id, token.description, tokenCreator(token)].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(normalizedQuery),
        ),
      )
      .slice(0, 8);
  }, [query, tokens]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useLayoutEffect(() => {
    if (!searchOpen) return;
    const panel = searchPanelRef.current;
    const button = searchButtonRef.current;
    if (!panel || !button) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const panelRect = panel.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    if (!panelRect.width || !panelRect.height) return;

    const scaleX = buttonRect.width / panelRect.width;
    const scaleY = buttonRect.height / panelRect.height;
    const translateX = buttonRect.left + buttonRect.width / 2 - (panelRect.left + panelRect.width / 2);
    const translateY = buttonRect.top + buttonRect.height / 2 - (panelRect.top + panelRect.height / 2);

    panel.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})`;
    panel.style.borderRadius = "999px";
    panel.style.opacity = "0.4";

    // Force a style flush so the browser commits the "from" frame before we
    // switch to the "to" values below — otherwise both writes can coalesce
    // into a single paint and the transition never visibly plays.
    void panel.offsetWidth;

    const raf = requestAnimationFrame(() => {
      panel.classList.add("opening");
      panel.style.transform = "translate(0, 0) scale(1, 1)";
      panel.style.borderRadius = "26px";
      panel.style.opacity = "1";
    });

    const clearAnimatedStyles = () => {
      panel.classList.remove("opening");
      panel.style.transform = "";
      panel.style.borderRadius = "";
      panel.style.opacity = "";
    };
    panel.addEventListener("transitionend", clearAnimatedStyles, { once: true });

    return () => {
      cancelAnimationFrame(raf);
      panel.removeEventListener("transitionend", clearAnimatedStyles);
    };
  }, [searchOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSearchOpen(false);
      const target = event.target as HTMLElement | null;
      const typingInField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        !!target?.isContentEditable;
      if (event.key === "/" && !searchOpen && !typingInField) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [searchOpen]);

  const openToken = (token: T) => {
    if (!token.id) return;
    setTokenData(token);
    setQuery("");
    setSearchOpen(false);
    navigate(`/launchpad/${token.id}`);
  };

  return (
    <>
      <header className="crystal-header">
        <nav className="crystal-section-tabs" aria-label="crystal.fun">
          {SECTION_TABS.map((tab) => (
            <Link key={tab.to} to={tab.to} className={`crystal-section-tab ${tab.match(pathname) ? "active" : ""}`}>
              {t(tab.label)}
            </Link>
          ))}
        </nav>

        <div className="crystal-header-actions">
          <button
            ref={searchButtonRef}
            aria-label="Search coins, creators, or addresses"
            className="crystal-search-button"
            onClick={() => setSearchOpen(true)}
            type="button"
          >
            <Search size={16} />
            <span>{t("funHeaderSearch")}</span>
            <kbd>/</kbd>
          </button>

          <Link aria-label="Create coin" className="crystal-header-launch-link" to="/launchpad/create">
            <Plus size={15} />
          </Link>
        </div>
      </header>

      {searchOpen && (
        <div className="crystal-search-overlay" onMouseDown={() => setSearchOpen(false)}>
          <section
            ref={searchPanelRef}
            className="crystal-search-panel"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <label className="crystal-search-input">
              <Search size={17} />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search Crystal coins or paste an address"
              />
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
                <X size={16} />
              </button>
            </label>
            <div className="crystal-search-results">
              {searchResults.map((token) => (
                <button key={token.id} type="button" onClick={() => openToken(token)}>
                  <span className="crystal-search-token-image">
                    {token.image || token.metadataCID ? (
                      <img src={token.image || token.metadataCID} alt="" />
                    ) : (
                      String(token.symbol || "?").slice(0, 2)
                    )}
                  </span>
                  <span>
                    <strong>{token.name || "Untitled coin"}</strong>
                    <small>
                      ${token.symbol || "COIN"} · {searchMarketCapLabel(token, monUsdPrice)} ·{" "}
                      {searchTimeAgoLabel(token)}
                    </small>
                  </span>
                  <code>{`${String(token.id).slice(0, 6)}...${String(token.id).slice(-4)}`}</code>
                </button>
              ))}
              {searchResults.length === 0 && <div className="crystal-search-empty">No coins match that search.</div>}
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default CrystalHeader;
