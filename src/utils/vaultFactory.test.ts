import { describe, it, expect } from 'vitest';
import {
  ZERO_ADDRESS,
  vaultFactoryCandidates,
  mergedLegacyFactories,
  pickVaultFactory,
} from './vaultFactory';

// Four generations of factory, oldest to newest. GEN2 is the current primary in
// production; GEN3 is a not-yet-deployed factory that will become primary.
const GEN0 = '0x69e385b1A78B12beaF30f6fE2Df3c37bde1f1f33'; // oldest observed
const GEN1 = '0x3dbf7Da6BeC21F82E75e693cfF1d0BFA0Cd07Db1'; // legacy
const GEN2 = '0xe35937f2c0E01589a9E8E9A2C9223b7B816247E7'; // current primary
const GEN3 = '0x1111111111111111111111111111111111111111'; // future primary

const QUOTE = '0x754704Bc059F8C67012fEd69BC8A327a5aafb603'; // some non-zero quote asset
const owns = QUOTE;
const unknown = ZERO_ADDRESS;

describe('mergedLegacyFactories', () => {
  it('keeps working with only the single legacy field', () => {
    expect(mergedLegacyFactories(GEN1, undefined)).toEqual([GEN1]);
  });

  it('merges the single field and the list, deduped case-insensitively', () => {
    expect(mergedLegacyFactories(GEN1, [GEN1, GEN0])).toEqual([GEN1, GEN0]);
    expect(mergedLegacyFactories(GEN1.toLowerCase(), [GEN1, GEN0])).toEqual([
      GEN1.toLowerCase(),
      GEN0,
    ]);
  });

  it('is empty when nothing is configured', () => {
    expect(mergedLegacyFactories(undefined, undefined)).toEqual([]);
    expect(mergedLegacyFactories(null, [null, undefined])).toEqual([]);
  });
});

describe('vaultFactoryCandidates', () => {
  it('lists primary first, then legacies in order', () => {
    expect(vaultFactoryCandidates(GEN2, [GEN1, GEN0])).toEqual([GEN2, GEN1, GEN0]);
  });

  it('drops empties and dedupes the primary appearing in the legacy list', () => {
    expect(vaultFactoryCandidates(GEN2, [GEN2, GEN1, undefined, GEN0])).toEqual([
      GEN2,
      GEN1,
      GEN0,
    ]);
  });

  it('returns just the primary when there are no legacies', () => {
    expect(vaultFactoryCandidates(GEN2, [])).toEqual([GEN2]);
  });
});

describe('pickVaultFactory across the current primary + 2 legacy generations', () => {
  const candidates = vaultFactoryCandidates(GEN2, [GEN1, GEN0]);

  it('routes a vault owned by the current primary to the primary', () => {
    expect(pickVaultFactory(candidates, [owns, unknown, unknown])).toBe(GEN2);
  });

  it('routes a vault owned by the first legacy to that legacy', () => {
    expect(pickVaultFactory(candidates, [unknown, owns, unknown])).toBe(GEN1);
  });

  it('routes a vault owned by the oldest legacy to that legacy', () => {
    expect(pickVaultFactory(candidates, [unknown, unknown, owns])).toBe(GEN0);
  });

  it('treats a reverted/null getVault (RPC hiccup) as not-owned', () => {
    expect(pickVaultFactory(candidates, [null, undefined, owns])).toBe(GEN0);
  });

  it('falls back to the primary when no generation claims the vault', () => {
    expect(pickVaultFactory(candidates, [unknown, unknown, unknown])).toBe(GEN2);
  });
});

describe('a newly introduced primary demotes the old one to legacy', () => {
  // the migration the settings comment prescribes: GEN3 becomes primary, and
  // the outgoing GEN2 joins the legacy list ahead of the older generations.
  const candidates = vaultFactoryCandidates(GEN3, [GEN2, GEN1, GEN0]);

  it('lists the new primary first, old primary next', () => {
    expect(candidates).toEqual([GEN3, GEN2, GEN1, GEN0]);
  });

  it('routes brand-new vaults to the new primary', () => {
    expect(pickVaultFactory(candidates, [owns, unknown, unknown, unknown])).toBe(GEN3);
  });

  it('still routes vaults created by the just-demoted factory correctly', () => {
    // the exact regression the old two-slot resolver would have produced:
    // a GEN2 vault, after GEN3 became primary, must NOT be sent to GEN3.
    expect(pickVaultFactory(candidates, [unknown, owns, unknown, unknown])).toBe(GEN2);
  });

  it('still routes the two older legacy generations correctly', () => {
    expect(pickVaultFactory(candidates, [unknown, unknown, owns, unknown])).toBe(GEN1);
    expect(pickVaultFactory(candidates, [unknown, unknown, unknown, owns])).toBe(GEN0);
  });
});
