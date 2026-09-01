export interface ImportedWallet {
  address: string;
  name: string;
  emoji: string;
  balance: number;
  lastActiveAt: null;
  id: string;
  createdAt: string;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

const make = (address: unknown, name?: unknown, emoji?: unknown): ImportedWallet | null => {
  const addr = String(address ?? '').trim();
  if (!ADDRESS.test(addr)) return null;
  return {
    address: addr.toLowerCase(),
    name: (name ? String(name).trim() : '') || 'Imported Wallet',
    emoji: (emoji ? String(emoji).trim() : '') || '\u{1F464}',
    balance: 0,
    lastActiveAt: null,
    id: `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    createdAt: new Date().toISOString(),
  };
};

const fromText = (text: string): ImportedWallet[] => {
  const out: ImportedWallet[] = [];
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.includes(',')) {
      const [addr, name, emoji] = trimmed.split(',');
      const row = make(addr, name, emoji);
      if (row) out.push(row);
      return;
    }
    trimmed.split(/[\s;]+/).forEach((token) => {
      const row = make(token);
      if (row) out.push(row);
    });
  });
  return out;
};

export const parseImportedWallets = (
  walletsText: string,
  existing: Array<{ address?: string }> = [],
): ImportedWallet[] => {
  let rows: ImportedWallet[] = [];
  try {
    const parsed = JSON.parse(walletsText);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    rows = arr
      .map((w: any) =>
        typeof w === 'string' ? make(w) : make(w?.trackedWalletAddress ?? w?.address, w?.name, w?.emoji),
      )
      .filter(Boolean) as ImportedWallet[];
  } catch {
    rows = fromText(walletsText);
  }

  const seen = new Set(existing.map((w) => String(w?.address ?? '').toLowerCase()));
  return rows.filter((w) => {
    if (seen.has(w.address)) return false;
    seen.add(w.address);
    return true;
  });
};
