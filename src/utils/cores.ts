import { settings } from '../settings';

// Crystal can run on more than one core contract at a time. Every core has the
// same ABI, so the only thing that differs per call is the target (and, for an
// approval, the spender). The cores the app may call are the ones listed in
// settings: a `core` on an api row only selects one of them. An address that is
// not in that list is never called, whatever the row says.

export type Core = { address: `0x${string}`; vaultFactory: `0x${string}` };

type Chain = number | string;

export const listCores = (chain: Chain): Core[] =>
  (settings.chainConfig[chain]?.cores ?? []) as Core[];

/** The core spot markets, vaults and LP live on: the newest one. */
export const spotCore = (chain: Chain): `0x${string}` =>
  settings.chainConfig[chain].router;

/** The core new tokens launch on. */
export const launchCore = (chain: Chain): `0x${string}` =>
  settings.chainConfig[chain].launchpadRouter;

/**
 * The configured core a row lives on.
 *
 * A row without a core (older backend, subgraph rows, rows the app builds itself)
 * gets `fallback`. A row that names a core the app does not know gets null, and the
 * caller has to block the action rather than send it anywhere else.
 */
export const resolveCore = <F extends `0x${string}` | null>(
  chain: Chain,
  value: unknown,
  fallback: F,
): `0x${string}` | F | null => {
  if (value === undefined || value === null || value === '') return fallback;
  const wanted = String(value).toLowerCase();
  const core = listCores(chain).find((c) => c.address.toLowerCase() === wanted);
  return core ? core.address : null;
};

/** The vault factory that belongs to a core, or null when the core is not configured. */
export const vaultFactoryOf = (chain: Chain, core: unknown): `0x${string}` | null => {
  if (!core) return null;
  const wanted = String(core).toLowerCase();
  const hit = listCores(chain).find((c) => c.address.toLowerCase() === wanted);
  return hit ? hit.vaultFactory : null;
};

/** Every configured core address, for log filters and "is this the core" checks. */
export const coreAddresses = (chain: Chain): `0x${string}`[] =>
  listCores(chain).map((c) => c.address);

/** True when `address` is one of the configured cores. */
export const isCore = (chain: Chain, address: unknown): boolean =>
  !!address && resolveCore(chain, address, null) !== null;

// Two markets of one pair, side by side. While a market on a newer core is lined up to
// replace the one listed for its pair, the api returns both: the listed one as always, and
// the newer one flagged not canonical with `succeeds` set to the listed one's address. The
// app keys markets by ticker, so a pair has one market at a time: the listed one, unless
// the viewer picked the other. The pick is kept in localStorage under the listed market's
// address and holds the picked market's address; no entry means the listed one.

const MARKET_PICK_PREFIX = 'crystal_market_pick_';

// A pick is read once per page load. The market list is walked more than once, and every
// pass has to give the two markets the same roles; changing the pick reloads the page.
const marketPicks: Record<string, string | null> = {};

/** The market the viewer picked over the listed one, or null when there is no pick. */
export const readMarketPick = (listed: string): string | null => {
  const key = String(listed).toLowerCase();
  if (!(key in marketPicks)) {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(MARKET_PICK_PREFIX + key);
    } catch {
      stored = null;
    }
    marketPicks[key] = stored ? stored.toLowerCase() : null;
  }
  return marketPicks[key];
};

/**
 * Stores the viewer's pick for the pair `listed` is the default market of, or clears it
 * when `pick` is null. It takes effect on the next page load. False when it could not be
 * stored.
 */
export const storeMarketPick = (listed: string, pick: string | null): boolean => {
  try {
    const key = MARKET_PICK_PREFIX + String(listed).toLowerCase();
    if (pick) window.localStorage.setItem(key, String(pick).toLowerCase());
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
};

/**
 * What tells two markets of one pair apart: `v1` on the first configured core, `v2` on
 * the next. Null when the row names a core the app does not know.
 */
export const coreLabel = (chain: Chain, core: unknown): string | null => {
  const resolved = resolveCore(chain, core, spotCore(chain));
  if (!resolved) return null;
  const at = listCores(chain).findIndex((c) => c.address.toLowerCase() === resolved.toLowerCase());
  return at < 0 ? null : `v${at + 1}`;
};

/**
 * The market list with the viewer's picks applied, for the loops that store it.
 *
 * For a listed market and the row that succeeds it, exactly one comes back canonical: the
 * picked one, or the listed one when there is no pick. The other comes back not canonical
 * and is stored the way a replaced market is. Both also get their own `label` and a
 * `sibling` naming the other, so the UI can offer the switch. A pick only counts while
 * the response still pairs the two, which is what makes a stale one harmless. The two
 * have to be the same pair on two different configured cores, or the rows are left as
 * they came. So is a list without `succeeds`, which comes back as the same array.
 */
export const applyMarketPicks = (chain: Chain, rows: any[]): any[] => {
  const lower = (value: unknown) => String(value ?? '').toLowerCase();
  const roles = new Map<any, { isCanonical: boolean; label: string; sibling: { address: string; label: string } }>();
  for (const next of rows) {
    if (!next?.succeeds || next.isCanonical !== false) continue;
    const listed = rows.find((row) => row?.id && lower(row.id) === lower(next.succeeds));
    if (!listed || listed.isCanonical === false || roles.has(listed) || roles.has(next)) continue;
    if (lower(listed.baseAsset) !== lower(next.baseAsset) || lower(listed.quoteAsset) !== lower(next.quoteAsset)) continue;
    const listedLabel = coreLabel(chain, listed.core);
    const nextLabel = coreLabel(chain, next.core);
    if (!listedLabel || !nextLabel || listedLabel === nextLabel) continue;
    const picked = readMarketPick(lower(listed.id)) === lower(next.id);
    roles.set(listed, { isCanonical: !picked, label: listedLabel, sibling: { address: lower(next.id), label: nextLabel } });
    roles.set(next, { isCanonical: picked, label: nextLabel, sibling: { address: lower(listed.id), label: listedLabel } });
  }
  return roles.size ? rows.map((row) => (roles.has(row) ? { ...row, ...roles.get(row) } : row)) : rows;
};

/**
 * Makes a market's sibling the one the viewer gets for the pair, from the next page load
 * on. `market` is a stored market entry. False when it has no sibling or nothing could be
 * stored, and then there is nothing to reload for.
 */
export const pickSiblingMarket = (market: any): boolean => {
  if (!market?.address || !market?.sibling?.address) return false;
  // the pick is filed under the listed market: going back to it clears the entry
  return market.succeeds
    ? storeMarketPick(market.succeeds, null)
    : storeMarketPick(market.address, market.sibling.address);
};
