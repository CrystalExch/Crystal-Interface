const TRACKER_KEY_STORAGE = 'crystal_tracker_key';

const trackerKeyMessage = () => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.crystal.exchange';
  return [
    `${origin} wants you to create your tracker key.`,
    '',
    'This signature only derives a private key for your tracked X accounts.',
    'It is not a transaction, it cannot move funds, and it costs no gas.',
    '',
    'Version: 1',
  ].join('\n');
};

const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

export const sha256Hex = async (input: string): Promise<string> => {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(digest);
};

export const readStoredTrackerKey = (): string | null => {
  try {
    const raw = localStorage.getItem(TRACKER_KEY_STORAGE);
    return raw && /^[0-9a-f]{64}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
};

const storeTrackerKey = (key: string) => {
  try {
    localStorage.setItem(TRACKER_KEY_STORAGE, key);
  } catch {
    void 0;
  }
};

const randomKey = (): string => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const ensureTrackerKey = async (
  signMessageAsync?: ((args: { message: string }) => Promise<string>) | null
): Promise<string> => {
  const existing = readStoredTrackerKey();
  if (existing) return existing;

  let key: string | null = null;
  if (signMessageAsync) {
    try {
      const signature = await signMessageAsync({ message: trackerKeyMessage() });
      if (signature) key = await sha256Hex(String(signature));
    } catch {
      key = null;
    }
  }

  const resolved = key ?? randomKey();
  storeTrackerKey(resolved);
  return resolved;
};

export { trackerKeyMessage };
