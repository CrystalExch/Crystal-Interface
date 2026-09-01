import { SubWallet, deduplicateWallets } from './walletUtils';

const DB_NAME = 'crystal-vault';
const DB_STORE = 'keys';
const KEY_ID = 'subwallets-v1';

export const encryptedWalletsKey = (scaAddress: string | undefined): string =>
  `crystal_sub_wallets_enc_${(scaAddress || 'default').toLowerCase()}`;

export const legacyWalletsKey = (scaAddress: string | undefined): string =>
  scaAddress ? `crystal_sub_wallets_${scaAddress.toLowerCase()}` : 'crystal_sub_wallets_default';

export interface VaultLoad {
  wallets: SubWallet[];
  // false means a ciphertext exists that we could not read. the caller must not
  // persist over it, or an unreadable vault silently becomes an empty one
  ok: boolean;
  migrated: boolean;
}

interface EncryptedBlob {
  version: 1;
  iv: string;
  ciphertext: string;
}

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
};

const base64ToBytes = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const cryptoAvailable = () =>
  typeof indexedDB !== 'undefined' &&
  typeof crypto !== 'undefined' &&
  !!crypto.subtle &&
  typeof crypto.subtle.generateKey === 'function';

const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const readKey = (db: IDBDatabase): Promise<CryptoKey | null> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get(KEY_ID);
    request.onsuccess = () => resolve((request.result as CryptoKey) ?? null);
    request.onerror = () => reject(request.error);
  });

const writeKey = (db: IDBDatabase, key: CryptoKey): Promise<void> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(key, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

let keyPromise: Promise<CryptoKey | null> | null = null;

// the key is generated non extractable, so no script can ever read its bytes back
// out of indexeddb. it can still be used to decrypt in page, which is why this
// raises the cost of disk and extension access rather than defeating live xss
const vaultKey = (): Promise<CryptoKey | null> => {
  if (keyPromise) return keyPromise;
  keyPromise = (async () => {
    if (!cryptoAvailable()) return null;
    try {
      const db = await openDb();
      const existing = await readKey(db);
      if (existing) return existing;
      const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
      await writeKey(db, created);
      return created;
    } catch {
      return null;
    }
  })();
  return keyPromise;
};

const encrypt = async (key: CryptoKey, wallets: SubWallet[]): Promise<EncryptedBlob> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(wallets));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { version: 1, iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
};

const decrypt = async (key: CryptoKey, blob: EncryptedBlob): Promise<SubWallet[]> => {
  if (blob?.version !== 1) throw new Error('unsupported vault version');
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(blob.iv) },
    key,
    base64ToBytes(blob.ciphertext),
  );
  const parsed = JSON.parse(new TextDecoder().decode(plaintext));
  if (!Array.isArray(parsed)) throw new Error('invalid vault payload');
  return parsed as SubWallet[];
};

const readLegacy = (scaAddress: string | undefined): SubWallet[] | null => {
  try {
    const raw = localStorage.getItem(legacyWalletsKey(scaAddress));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? deduplicateWallets(parsed) : null;
  } catch {
    return null;
  }
};

export const loadWalletsFromVault = async (scaAddress: string | undefined): Promise<VaultLoad> => {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(encryptedWalletsKey(scaAddress));
  } catch {
    stored = null;
  }

  const key = await vaultKey();

  if (stored) {
    if (!key) return { wallets: [], ok: false, migrated: false };
    try {
      const wallets = await decrypt(key, JSON.parse(stored) as EncryptedBlob);
      return { wallets: deduplicateWallets(wallets), ok: true, migrated: false };
    } catch {
      // a legacy copy is only removed after a verified write, so it is the
      // recovery path when the vault key is gone
      const legacy = readLegacy(scaAddress);
      if (legacy) return { wallets: legacy, ok: true, migrated: true };
      return { wallets: [], ok: false, migrated: false };
    }
  }

  const legacy = readLegacy(scaAddress);
  if (legacy) return { wallets: legacy, ok: true, migrated: true };
  return { wallets: [], ok: true, migrated: false };
};

// encrypting is asynchronous, so two quick saves can finish out of order and leave
// the older list on disk. only the newest save is allowed to write
let saveRevision = 0;

export const saveWalletsToVault = async (
  wallets: SubWallet[],
  scaAddress: string | undefined,
): Promise<SubWallet[]> => {
  const revision = ++saveRevision;
  const deduplicated = deduplicateWallets(wallets);
  const key = await vaultKey();

  if (!key) {
    // no webcrypto or no indexeddb: keep the previous plaintext behaviour rather
    // than dropping the user's wallets on the floor
    try {
      if (revision === saveRevision) {
        localStorage.setItem(legacyWalletsKey(scaAddress), JSON.stringify(deduplicated));
      }
    } catch {
      void 0;
    }
    return deduplicated;
  }

  try {
    const blob = await encrypt(key, deduplicated);
    const serialized = JSON.stringify(blob);
    // read it back before trusting it, so a bad write never costs the plaintext
    const verified = await decrypt(key, JSON.parse(serialized) as EncryptedBlob);
    if (JSON.stringify(verified) !== JSON.stringify(deduplicated)) {
      throw new Error('vault round trip mismatch');
    }
    if (revision !== saveRevision) return deduplicated;
    localStorage.setItem(encryptedWalletsKey(scaAddress), serialized);
    localStorage.removeItem(legacyWalletsKey(scaAddress));
  } catch (error) {
    console.error('failed to write the encrypted wallet vault', error);
    try {
      localStorage.setItem(legacyWalletsKey(scaAddress), JSON.stringify(deduplicated));
    } catch {
      void 0;
    }
  }
  return deduplicated;
};
