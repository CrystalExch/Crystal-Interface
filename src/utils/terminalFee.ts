/**
 * The terminal's own fee, which no contract knows about.
 *
 * A trade is built as two Settler actions: the first sends `tradeBps` of the balance into the
 * swap, the second sweeps whatever is left to the fee address. The two are complementary by
 * construction, so the sweep never changes and this is the only number that moves.
 *
 * Do not confuse this with the fees the chain charges. `V3_POOL_FEE_NUM` / `V2_PAIR_FEE_NUM` in
 * MemeInterface are the AMM's own fee, and the `marketType === 4 ? 9900n : 9975n` in the orderbook
 * price math is the market's. Those happen to share the number 9900 and mean something else.
 *
 * A status is meant to buy a cheaper tier later. Until that is wired up every caller gets the full
 * fee, and anything unknown, negative, or larger than the full fee falls back to it — a wallet we
 * cannot price must never trade cheaper than one we can.
 */

export const BPS = 10_000n;

/** The full fee, 1%, charged when nothing says otherwise. */
export const FULL_FEE_BPS = 100n;

export function terminalFeeBps(feeBps?: bigint | number | null): bigint {
  if (feeBps === undefined || feeBps === null) return FULL_FEE_BPS;
  let value: bigint;
  try {
    value = typeof feeBps === "bigint" ? feeBps : BigInt(Math.trunc(feeBps));
  } catch {
    return FULL_FEE_BPS;
  }
  if (value < 0n || value > FULL_FEE_BPS) return FULL_FEE_BPS;
  return value;
}

/** The share of the balance that goes into the trade; the remainder is swept as the fee. */
export function tradeBps(feeBps?: bigint | number | null): bigint {
  return BPS - terminalFeeBps(feeBps);
}
