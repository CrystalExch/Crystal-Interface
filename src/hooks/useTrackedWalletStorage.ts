import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { TrackedWallet } from "../components/Tracker/AddWalletModal";
import { ensureTrackerKey, normalizeWalletAddress, readStoredTrackerKey } from "../utils/trackerKey";
import {
  decryptTrackerWallets,
  fetchEncryptedTrackerWallets,
  saveEncryptedTrackerWallets,
} from "../utils/trackerWalletStorage";

const LEGACY_STORAGE_KEY = "tracked_wallets_data";

const readLegacyWallets = (): TrackedWallet[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writePendingWallets = (wallets: TrackedWallet[]) => {
  try {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(wallets));
  } catch {
    void 0;
  }
};

const clearPendingWallets = () => {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    void 0;
  }
};

const sameWallets = (left: TrackedWallet[], right: TrackedWallet[]) => JSON.stringify(left) === JSON.stringify(right);

const mergeWallets = (stored: TrackedWallet[], pending: TrackedWallet[]): TrackedWallet[] => {
  if (!pending.length) return stored;
  const byAddress = new Map<string, TrackedWallet>();
  for (const wallet of stored) byAddress.set(String(wallet?.address || "").toLowerCase(), wallet);
  for (const wallet of pending) byAddress.set(String(wallet?.address || "").toLowerCase(), wallet);
  return Array.from(byAddress.values());
};

export const useTrackedWalletStorage = (
  walletAddress: string | null | undefined,
  signMessageAsync: ((args: { message: string }) => Promise<string>) | null | undefined,
  requestAccess: boolean,
) => {
  const [trackedWallets, setTrackedWalletsState] = useState<TrackedWallet[]>([]);
  const trackedWalletsRef = useRef<TrackedWallet[]>([]);
  const ownerRef = useRef("");
  const trackerKeyRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const saveRevisionRef = useRef(0);
  const signMessageRef = useRef(signMessageAsync);
  signMessageRef.current = signMessageAsync;

  const persist = useCallback(async (wallets: TrackedWallet[], revision: number) => {
    if (revision !== saveRevisionRef.current) return;

    if (!readyRef.current) {
      writePendingWallets(wallets);
      return;
    }

    let key = trackerKeyRef.current || readStoredTrackerKey(ownerRef.current);
    if (!key && ownerRef.current) {
      try {
        key = await ensureTrackerKey(ownerRef.current, signMessageRef.current);
      } catch {
        key = null;
      }
    }
    if (revision !== saveRevisionRef.current) return;

    if (!key) {
      writePendingWallets(wallets);
      return;
    }

    trackerKeyRef.current = key;
    try {
      await saveEncryptedTrackerWallets(key, wallets);
      clearPendingWallets();
    } catch (error) {
      writePendingWallets(wallets);
      console.error("Failed to save encrypted trackers", error);
    }
  }, []);

  const setTrackedWallets = useCallback<Dispatch<SetStateAction<TrackedWallet[]>>>(
    (value) => {
      const next = typeof value === "function" ? value(trackedWalletsRef.current) : value;
      if (!Array.isArray(next) || sameWallets(next, trackedWalletsRef.current)) return;
      trackedWalletsRef.current = next;
      setTrackedWalletsState(next);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      const revision = ++saveRevisionRef.current;
      saveTimerRef.current = window.setTimeout(() => {
        void persist(trackedWalletsRef.current, revision);
      }, 250);
    },
    [persist],
  );

  useEffect(() => {
    const owner = normalizeWalletAddress(walletAddress);
    if (ownerRef.current !== owner) {
      ownerRef.current = owner;
      trackerKeyRef.current = null;
      readyRef.current = false;
      saveRevisionRef.current += 1;
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      trackedWalletsRef.current = [];
      setTrackedWalletsState([]);
    }
    if (!owner) return;
    if (readyRef.current && trackerKeyRef.current) return;

    let cancelled = false;
    const abort = new AbortController();
    const load = async () => {
      // Anything the user adds or renames while this is in flight must survive it.
      // ensureTrackerKey can sit on a signature prompt for seconds, and the load
      // used to finish by overwriting state outright, so a wallet added in that
      // window silently vanished and the user retried until a load was no longer
      // pending.
      const startRevision = saveRevisionRef.current;
      let trackerKey = readStoredTrackerKey(owner);
      if (!trackerKey && !requestAccess) return;
      if (!trackerKey) {
        try {
          trackerKey = await ensureTrackerKey(owner, signMessageAsync);
        } catch {
          return;
        }
      }
      if (cancelled || ownerRef.current !== owner) return;
      try {
        const payload = await fetchEncryptedTrackerWallets(trackerKey, abort.signal);
        if (cancelled || ownerRef.current !== owner) return;
        const stored: TrackedWallet[] = payload
          ? ((await decryptTrackerWallets(trackerKey, payload)) as TrackedWallet[])
          : [];
        if (cancelled || ownerRef.current !== owner) return;

        const pending = readLegacyWallets();
        const editedDuringLoad = saveRevisionRef.current !== startRevision;
        const wallets = mergeWallets(
          mergeWallets(stored, pending),
          editedDuringLoad ? trackedWalletsRef.current : [],
        );

        trackerKeyRef.current = trackerKey;
        readyRef.current = true;
        trackedWalletsRef.current = wallets;
        setTrackedWalletsState(wallets);

        if (wallets.length > 0 && (pending.length > 0 || editedDuringLoad || !payload)) {
          await saveEncryptedTrackerWallets(trackerKey, wallets);
          clearPendingWallets();
        }
      } catch (error) {
        const isAbortError = error instanceof DOMException && error.name === "AbortError";
        if (!cancelled && !isAbortError) {
          console.error("Failed to load encrypted trackers", error);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [walletAddress, signMessageAsync, requestAccess]);

  useEffect(() => {
    const handleUpdate = (event: CustomEvent<{ wallets?: TrackedWallet[] }>) => {
      if (Array.isArray(event.detail?.wallets)) setTrackedWallets(event.detail.wallets);
    };
    window.addEventListener("wallets-updated", handleUpdate as EventListener);
    return () => window.removeEventListener("wallets-updated", handleUpdate as EventListener);
  }, [setTrackedWallets]);

  useEffect(
    () => () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    },
    [],
  );

  return { trackedWallets, setTrackedWallets, trackedWalletsRef };
};
