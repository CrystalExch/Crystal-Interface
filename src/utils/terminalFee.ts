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

/**
 * The tier is the *executing* address's, not the connected wallet's.
 *
 * Trades leave from 1CT subwallets, and a subwallet earns its own status because the product keeps
 * an EOA and its subwallets as separate portfolios. So the fee follows whichever address is sending
 * the trade. An address nobody has fetched a tier for pays the full fee.
 */
const feeByAddress = new Map<string, bigint>();

const key = (address?: string | null): string => String(address ?? "").toLowerCase();

export function setTerminalFee(address: string | null | undefined, feeBps: bigint | number | null): void {
  const k = key(address);
  if (k.length !== 42) return;
  feeByAddress.set(k, terminalFeeBps(feeBps));
}

export function terminalFeeBpsFor(address?: string | null): bigint {
  return feeByAddress.get(key(address)) ?? FULL_FEE_BPS;
}

export function tradeBpsFor(address?: string | null): bigint {
  return BPS - terminalFeeBpsFor(address);
}

export function forgetTerminalFees(): void {
  feeByAddress.clear();
}

/** Ask the backend for each address's tier. A failure leaves them on the full fee. */
export async function loadTerminalFees(backend: string, addresses: (string | null | undefined)[]): Promise<void> {
  const wanted = Array.from(new Set(addresses.map(key).filter((a) => a.length === 42)));
  const base = String(backend || "").replace(/\/+$/, "");
  if (!base || wanted.length === 0) return;
  await Promise.all(
    wanted.map(async (address) => {
      try {
        const res = await fetch(`${base}/results/fee/${address}`);
        if (!res.ok) return;
        const body = await res.json();
        const bps = Number(body?.feeBps);
        if (Number.isFinite(bps)) setTerminalFee(address, bps);
      } catch {
        // an address we could not price stays on the full fee, which is the safe direction
      }
    }),
  );
}
