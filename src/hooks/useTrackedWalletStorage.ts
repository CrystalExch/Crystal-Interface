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

const sameWallets = (left: TrackedWallet[], right: TrackedWallet[]) => JSON.stringify(left) === JSON.stringify(right);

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

  const setTrackedWallets = useCallback<Dispatch<SetStateAction<TrackedWallet[]>>>((value) => {
    const next = typeof value === "function" ? value(trackedWalletsRef.current) : value;
    if (!Array.isArray(next) || sameWallets(next, trackedWalletsRef.current)) return;
    trackedWalletsRef.current = next;
    setTrackedWalletsState(next);
    if (!readyRef.current || !trackerKeyRef.current) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    const revision = ++saveRevisionRef.current;
    saveTimerRef.current = window.setTimeout(async () => {
      const key = trackerKeyRef.current;
      const wallets = trackedWalletsRef.current;
      if (!key || revision !== saveRevisionRef.current) return;
      try {
        await saveEncryptedTrackerWallets(key, wallets);
      } catch (error) {
        console.error("Failed to save encrypted trackers", error);
      }
    }, 250);
  }, []);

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
        let wallets: TrackedWallet[];
        if (payload) {
          wallets = (await decryptTrackerWallets(trackerKey, payload)) as TrackedWallet[];
        } else {
          wallets = readLegacyWallets();
        }
        if (cancelled || ownerRef.current !== owner) return;
        trackerKeyRef.current = trackerKey;
        readyRef.current = true;
        trackedWalletsRef.current = wallets;
        setTrackedWalletsState(wallets);
        if (!payload && wallets.length > 0) {
          await saveEncryptedTrackerWallets(trackerKey, wallets);
          localStorage.removeItem(LEGACY_STORAGE_KEY);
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
