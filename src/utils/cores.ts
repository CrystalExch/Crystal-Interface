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
