// adaptive slippage bounds for vault deposits and withdrawals.
//
// the bound answers one question: how far may execution drift from the quoted
// amounts before the transaction should revert instead of succeeding? a fixed
// wide constant (the old 50%) authorizes a sandwich to take half the order; a
// fixed tight constant spuriously reverts on any vault that trades actively.
// so the tolerance adapts: it tracks how fast the vault's balances actually
// move between polls, allows a headroom multiple of that observed drift, and
// clamps to a hard floor and cap so it is never absurd in either direction.

export type VaultBalanceSample = {
  ts: number;
  quote: bigint;
  base: bigint;
};

const WINDOW_SECS = 90;
const HEADROOM = 3;
const MIN_TOLERANCE_BPS = 50;
const MAX_TOLERANCE_BPS = 500;
const DEFAULT_TOLERANCE_BPS = 100;

const relBps = (prev: bigint, next: bigint): number => {
  if (prev <= 0n) return 0;
  const diff = next > prev ? next - prev : prev - next;
  return Number((diff * 10000n) / prev);
};

class VaultDriftTracker {
  private buffers = new Map<string, VaultBalanceSample[]>();

  record(vault: string, quote: bigint, base: bigint, ts = Math.floor(Date.now() / 1000)): void {
    const key = String(vault || '').toLowerCase();
    if (!key) return;
    const buf = this.buffers.get(key) ?? [];
    const last = buf[buf.length - 1];
    if (last && last.ts === ts && last.quote === quote && last.base === base) return;
    buf.push({ ts, quote, base });
    const cutoff = ts - WINDOW_SECS;
    while (buf.length > 0 && buf[0].ts < cutoff) buf.shift();
    this.buffers.set(key, buf);
  }

  toleranceBps(vault: string): number {
    const buf = this.buffers.get(String(vault || '').toLowerCase());
    if (!buf || buf.length < 2) return DEFAULT_TOLERANCE_BPS;
    let maxStep = 0;
    for (let i = 1; i < buf.length; i++) {
      maxStep = Math.max(
        maxStep,
        relBps(buf[i - 1].quote, buf[i].quote),
        relBps(buf[i - 1].base, buf[i].base),
      );
    }
    const tol = Math.round(maxStep * HEADROOM);
    return Math.min(MAX_TOLERANCE_BPS, Math.max(MIN_TOLERANCE_BPS, tol));
  }
}

export const vaultDrift = new VaultDriftTracker();

export const applySlippageFloor = (amount: bigint, toleranceBps: number): bigint => {
  const bps = BigInt(Math.min(MAX_TOLERANCE_BPS, Math.max(0, Math.round(toleranceBps))));
  return (amount * (10000n - bps)) / 10000n;
};

export const formatToleranceBps = (toleranceBps: number): string =>
  `${(toleranceBps / 100).toFixed(2)}%`;
