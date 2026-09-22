import { useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/inter/wght.css';
import '@fontsource/instrument-serif/latin-italic.css';

import CrystalHeader from './CrystalHeader/CrystalHeader';
import TokenBoard from './DegenToken/TokenBoard';
import TokenDetail from './DegenToken/TokenDetail';
import Launchpad from './Launchpad/Launchpad';
import { settings } from '../../settings';
import { subscribeBackendChannel } from '../../utils/backendSocket';
import './FunApp.css';

type Buckets = Record<'new' | 'graduating' | 'graduated', any[]>;

interface FunAppProps {
  account: { connected: boolean; address: any; chainId: number };
  activechain: number;
  sendUserOperationAsync: any;
  setChain: () => void;
  setpopup: (popup: number) => void;
  logout: () => void;
  terminalQueryData: any;
  terminalRefetch: any;
  walletTokenBalances: any;
  monUsdPrice: number;
  tokens: Buckets;
  onBuy: (...args: any[]) => Promise<unknown>;
  onSell: (...args: any[]) => Promise<unknown>;
  setTokenData: (token: any) => void;
  token: any;
  tokenMissing: boolean;
  onTokenCreated: (seed: {
    address: string;
    name: string;
    symbol: string;
    imageUrl: string;
    description: string;
    creator: string;
  }) => void;
  selectedInterval: string;
  setSelectedInterval: (interval: string) => void;
  selectedIntervalRef: any;
  realtimeCallbackRef: any;
  holders: any[];
  chartData: any;
  trades: any[];
}

const isCrystalToken = (token: any) => token?.source !== 'nadfun' && Number(token?.source) !== 1;

const BUCKET_STATUS: Record<string, keyof Buckets> = {
  recent_created: 'new',
  recent_approaching: 'graduating',
  recent_graduated: 'graduated',
};
const EMPTY_BUCKETS: Buckets = { new: [], graduating: [], graduated: [] };
const rowId = (row: any) => String(row?.token || row?.id || '').toLowerCase();

const rowToToken = (row: any, status: keyof Buckets) => ({
  ...row,
  id: rowId(row),
  image: row?.image || row?.imageUrl || row?.metadata_cid || '',
  metadataCID: row?.metadataCID || row?.metadata_cid || row?.imageUrl || '',
  marketCap: Number(row?.marketCap ?? row?.marketcap_native_raw ?? 0) || 0,
  created: Number(row?.created ?? row?.created_ts ?? 0) || 0,
  status: row?.migrated ? 'graduated' : status,
});

const useCrystalTokens = (): { buckets: Buckets; loaded: boolean } => {
  const [buckets, setBuckets] = useState<Buckets>(EMPTY_BUCKETS);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    let snapshotSeen = false;
    const rows = new Map<string, any>();
    let ids: Record<string, string[]> = {};
    const idsOf = (body: any) =>
      Object.fromEntries(Object.keys(BUCKET_STATUS).map((k) => [k, (body?.[k] ?? []).map(rowId)]));
    const publish = () => {
      if (cancelled) return;
      const next: Buckets = { new: [], graduating: [], graduated: [] };
      for (const [k, st] of Object.entries(BUCKET_STATUS)) {
        for (const addr of ids[k] ?? []) {
          const row = rows.get(String(addr).toLowerCase());
          if (row) next[st].push(rowToToken(row, st));
        }
      }
      setBuckets(next);
    };
    const reset = (body: any) => {
      rows.clear();
      for (const k of Object.keys(BUCKET_STATUS)) {
        for (const row of body?.[k] ?? []) rows.set(rowId(row), row);
      }
      ids = body?.ids ?? idsOf(body);
      publish();
      if (!cancelled) setLoaded(true);
    };
    const load = async () => {
      try {
        const res = await fetch(`${settings.backend.replace(/\/+$/, '')}/tokens?source=0`);
        if (!res.ok || cancelled) return;
        reset(await res.json());
      } catch {
        return;
      }
    };
    const fallback = window.setTimeout(() => {
      if (snapshotSeen) return;
      load().finally(() => {
        if (!cancelled) setLoaded(true);
      });
    }, 2000);
    const unsub = subscribeBackendChannel('tokens:0', 'tokens', (msg: any) => {
      const next = Number(msg?.seq ?? 0);
      if (msg?.kind === 'snapshot') {
        snapshotSeen = true;
        window.clearTimeout(fallback);
        seq = next;
        reset(msg);
        return;
      }
      if (seq && next !== seq + 1) {
        seq = next;
        load();
        return;
      }
      seq = next;
      for (const row of msg?.new ?? []) rows.set(rowId(row), row);
      for (const [addr, patch] of Object.entries(msg?.u ?? {})) {
        const key = String(addr).toLowerCase();
        const base = rows.get(key);
        if (base) rows.set(key, { ...base, ...(patch as any) });
      }
      for (const addr of msg?.gone ?? []) rows.delete(String(addr).toLowerCase());
      if (msg?.ids) ids = msg.ids;
      publish();
    });
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      unsub();
    };
  }, []);
  return { buckets, loaded };
};

const FunApp = (props: FunAppProps) => {
  const {
    account,
    activechain,
    sendUserOperationAsync,
    setChain,
    setpopup,
    logout,
    terminalQueryData,
    terminalRefetch,
    walletTokenBalances,
    monUsdPrice,
    tokens,
    setTokenData,
  } = props;

  const { buckets: live, loaded: liveLoaded } = useCrystalTokens();

  const crystalTokens = useMemo<Buckets>(() => {
    const seen = new Set<string>();
    const bucket = (key: keyof Buckets) =>
      [...live[key], ...(tokens?.[key] ?? []).filter(isCrystalToken)].filter((t: any) => {
        const id = String(t?.id || '').toLowerCase();
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    return { graduated: bucket('graduated'), graduating: bucket('graduating'), new: bucket('new') };
  }, [tokens, live]);

  return (
    <div className="crystal-fun-app">
      <CrystalHeader tokens={crystalTokens} setTokenData={setTokenData} monUsdPrice={monUsdPrice} />
      <div className="crystal-fun-main">
        <Routes>
          <Route
            index
            element={
              <TokenBoard
                sendUserOperationAsync={sendUserOperationAsync}
                account={account}
                setChain={setChain}
                setpopup={setpopup}
                terminalQueryData={terminalQueryData}
                terminalRefetch={terminalRefetch}
                setTokenData={setTokenData}
                monUsdPrice={monUsdPrice}
                tokens={crystalTokens as any}
                isLoading={!liveLoaded}
              />
            }
          />
          <Route
            path="create"
            element={
              <Launchpad
                onTokenCreated={props.onTokenCreated}
                address={account.address}
                sendUserOperationAsync={sendUserOperationAsync}
                account={{ ...account, logout }}
                setChain={setChain}
                setpopup={setpopup}
                activechain={activechain}
              />
            }
          />
          <Route
            path=":tokenAddress"
            element={
              <TokenDetail
                tokenMissing={props.tokenMissing}
                onBuy={props.onBuy}
                onSell={props.onSell}
                account={account}
                setChain={setChain}
                setpopup={setpopup}
                terminalQueryData={terminalQueryData}
                terminalRefetch={terminalRefetch}
                walletTokenBalances={walletTokenBalances}
                monUsdPrice={monUsdPrice}
                token={props.token}
                selectedInterval={props.selectedInterval}
                setSelectedInterval={props.setSelectedInterval}
                holders={props.holders}
                chartData={props.chartData}
                trades={props.trades}
                realtimeCallbackRef={props.realtimeCallbackRef}
                selectedIntervalRef={props.selectedIntervalRef}
              />
            }
          />
          <Route path="*" element={<Navigate to="/launchpad" replace />} />
        </Routes>
      </div>
    </div>
  );
};

export default FunApp;
