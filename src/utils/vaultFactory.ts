// Vault factories are versioned: each protocol generation deploys a fresh
// factory, and every vault stays owned by the factory that created it forever.
// Deposits and creates always go to the current primary, but a withdraw has to
// be routed to whichever generation actually holds the vault, or the call
// reverts. This module keeps that routing generic over an arbitrary number of
// past generations instead of a hardcoded primary + one legacy.

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/**
 * Ordered list of factories to consult for a vault, newest first.
 *
 * `primary` is the current generation; `legacies` are older generations in any
 * order. Duplicates and empties are dropped, original casing is preserved (the
 * returned value is used as a contract target), and the result is deduped
 * case-insensitively so the same factory listed twice is queried once.
 */
export function vaultFactoryCandidates(
  primary: string | undefined | null,
  legacies: readonly (string | undefined | null)[] | undefined | null,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const addr of [primary, ...(legacies ?? [])]) {
    if (!addr) continue;
    const lc = addr.toLowerCase();
    if (seen.has(lc)) continue;
    seen.add(lc);
    out.push(addr);
  }
  return out;
}

/**
 * Merge the single-legacy config field and the list field into one legacy set.
 *
 * Existing configs only carry `crystalVaultsLegacy` (one address); newer ones
 * can carry `crystalVaultsLegacyList` (many). Supporting both means a config can
 * migrate to the list form without a flag day, and a config that sets both
 * still ends up with every generation, deduped.
 */
export function mergedLegacyFactories(
  legacy: string | undefined | null,
  legacyList: readonly (string | undefined | null)[] | undefined | null,
): string[] {
  return vaultFactoryCandidates(undefined, [legacy, ...(legacyList ?? [])]);
}

/**
 * Choose the factory that owns a vault from the getVault() quoteAsset each
 * candidate reported. A factory that does not know the vault returns the zero
 * address (or reverts, surfaced here as null/empty). The first candidate in
 * priority order that reports ownership wins; if none do — an unreachable RPC,
 * or a vault from a generation not in the list — fall back to the primary so
 * behavior is never worse than the old single-legacy path.
 */
export function pickVaultFactory(
  candidates: readonly string[],
  reportedQuoteAssets: readonly (string | null | undefined)[],
): string | null {
  for (let i = 0; i < candidates.length; i++) {
    const q = (reportedQuoteAssets[i] ?? '').toLowerCase();
    if (q && q !== ZERO_ADDRESS) return candidates[i];
  }
  return candidates.length > 0 ? candidates[0] : null;
}
