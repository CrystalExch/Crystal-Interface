import { settings } from "../settings";
import { sha256Hex } from "./trackerKey";

export interface EncryptedTrackerPayload {
  version: 1;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

const apiUrl = (storageKey: string) => `${settings.backend.replace(/\/+$/, "")}/trackers/wallets/${storageKey}`;

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = "";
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

const hexToBytes = (value: string) => {
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

const encryptionKey = async (trackerKey: string) => {
  const digest = await sha256Hex(`crystal-wallet-trackers-encryption-v1:${trackerKey}`);
  return crypto.subtle.importKey("raw", hexToBytes(digest), "AES-GCM", false, ["encrypt", "decrypt"]);
};

export const trackerWalletStorageKey = (trackerKey: string) =>
  sha256Hex(`crystal-wallet-trackers-storage-v1:${trackerKey}`);

export const encryptTrackerWallets = async (trackerKey: string, wallets: unknown[]) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(trackerKey);
  const plaintext = new TextEncoder().encode(JSON.stringify(wallets));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return {
    version: 1,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    updatedAt: Date.now(),
  } satisfies EncryptedTrackerPayload;
};

export const decryptTrackerWallets = async (
  trackerKey: string,
  payload: EncryptedTrackerPayload,
): Promise<unknown[]> => {
  if (payload?.version !== 1) throw new Error("Unsupported tracker payload version");
  const key = await encryptionKey(trackerKey);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(payload.iv) },
    key,
    base64ToBytes(payload.ciphertext),
  );
  const parsed = JSON.parse(new TextDecoder().decode(plaintext));
  if (!Array.isArray(parsed)) throw new Error("Invalid tracker payload");
  return parsed;
};

export const fetchEncryptedTrackerWallets = async (
  trackerKey: string,
  signal?: AbortSignal,
): Promise<EncryptedTrackerPayload | null> => {
  const storageKey = await trackerWalletStorageKey(trackerKey);
  const response = await fetch(apiUrl(storageKey), { signal });
  if (!response.ok) throw new Error(`Tracker load failed (${response.status})`);
  const body = await response.json();
  return body?.payload ?? null;
};

export const saveEncryptedTrackerWallets = async (trackerKey: string, wallets: unknown[]) => {
  const [storageKey, payload] = await Promise.all([
    trackerWalletStorageKey(trackerKey),
    encryptTrackerWallets(trackerKey, wallets),
  ]);
  const response = await fetch(apiUrl(storageKey), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Tracker save failed (${response.status})`);
};
