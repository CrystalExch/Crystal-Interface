export interface OwnAddressSources {
  account?: { address?: string } | null;
  ownerAddress?: string | null;
  subWallets?: Array<{ address?: string }> | null;
}

export const buildOwnAddresses = ({ account, ownerAddress, subWallets }: OwnAddressSources): string[] => {
  const list = [
    String(account?.address || ''),
    String(ownerAddress || ''),
    ...(subWallets || []).map((w) => String(w?.address || '')),
  ];
  return list.map((a) => a.toLowerCase()).filter(Boolean);
};

export const isOwnAddress = (addr: string | null | undefined, ownAddresses: string[]): boolean =>
  ownAddresses.includes(String(addr || '').toLowerCase());
