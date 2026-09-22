const trackerKeyStorage = (walletAddress: string) => `crystal_tracker_key_${walletAddress.toLowerCase()}`;
const pendingTrackerKeys = new Map<string, Promise<string>>();

const normalizeWalletAddress = (walletAddress?: string | null) => {
  const normalized = String(walletAddress || "").toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(normalized) ? normalized : "";
};

const trackerKeyMessage = (walletAddress: string) => {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://app.crystal.exchange";
  return [
    `${origin} wants you to unlock trackers for ${walletAddress}.`,
    "",
    "This signature allows you to view your tracked wallets and socials.",
    "It is not a transaction, cannot move funds, and costs no gas.",
    "",
    "Version: Crystal v0.0.1 Mainnet",
  ].join("\n");
};

const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export const sha256Hex = async (input: string): Promise<string> => {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(digest);
};

export const readStoredTrackerKey = (walletAddress?: string | null): string | null => {
  const normalized = normalizeWalletAddress(walletAddress);
  if (!normalized) return null;
  try {
    const raw = localStorage.getItem(trackerKeyStorage(normalized));
    return raw && /^[0-9a-f]{64}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
};

const storeTrackerKey = (walletAddress: string, key: string) => {
  try {
    localStorage.setItem(trackerKeyStorage(walletAddress), key);
    window.dispatchEvent(new CustomEvent("tracker-key-updated", { detail: { walletAddress, key } }));
  } catch {
    void 0;
  }
};

export const ensureTrackerKey = async (
  walletAddress: string,
  signMessageAsync?: ((args: { message: string }) => Promise<string>) | null,
): Promise<string> => {
  const normalized = normalizeWalletAddress(walletAddress);
  if (!normalized) throw new Error("Connect a wallet to use trackers");
  const existing = readStoredTrackerKey(normalized);
  if (existing) return existing;
  if (!signMessageAsync) throw new Error("Wallet signing is unavailable");
  const pending = pendingTrackerKeys.get(normalized);
  if (pending) return pending;
  const created = (async () => {
    const signature = await signMessageAsync({ message: trackerKeyMessage(normalized) });
    if (!signature) throw new Error("Tracker signature was not provided");
    const key = await sha256Hex(String(signature));
    storeTrackerKey(normalized, key);
    return key;
  })();
  pendingTrackerKeys.set(normalized, created);
  try {
    return await created;
  } finally {
    pendingTrackerKeys.delete(normalized);
  }
};

export { normalizeWalletAddress, trackerKeyMessage };
