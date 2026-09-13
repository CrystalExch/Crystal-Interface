import { useEffect, useRef, useState } from 'react';

import { settings } from '../settings';
import { subscribeBackendChannel } from '../utils/backendSocket';

// the socket's balances snapshot is the initial body and its deltas keep the rows and
// totals live; the graph is stored history that only rest serves, so it is fetched alone
// and the live end point is drawn from whatever body is current. the full rest load runs
// only if the socket has not answered within the window, or has gone quiet since
const SOCKET_FIRST_MS = 2000;

const withLivePoint = (body: any, graph: any) => {
  if (!graph) return null;
  const value = Number(body?.summary?.totalAccountValue ?? 0);
  const points = (graph.points ?? []).filter((p: any) => !p?.live);
  return { ...graph, points: [...points, { t: Math.floor(Date.now() / 1000), v: value, live: true }] };
};

export default function useSpotPortfolio(address: string | undefined | null, enabled: boolean) {
  const [data, setData] = useState<any | null>(null);
  const addrRef = useRef(address);
  addrRef.current = address;
  const lastFrameAtRef = useRef(0);
  const graphRef = useRef<any>(null);

  useEffect(() => {
    if (!enabled || !address) {
      setData(null);
      return;
    }
    const addr = String(address).toLowerCase();
    let cancelled = false;
    lastFrameAtRef.current = 0;
    graphRef.current = null;

    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/spot/${addr}`);
        if (!res.ok) return;
        const body = await res.json();
        if (cancelled || addrRef.current !== address) return;
        graphRef.current = body.graph ?? null;
        setData(body);
      } catch {
        // keep the last snapshot; the caller's fallback covers a cold failure
      }
    };

    const loadGraph = async () => {
      try {
        const res = await fetch(`${settings.backend}/spot/${addr}?graph_only=1`);
        if (!res.ok) return;
        const body = await res.json();
        if (cancelled || addrRef.current !== address) return;
        graphRef.current = body.graph ?? null;
        setData((prev: any) => (prev ? { ...prev, graph: withLivePoint(prev, graphRef.current) } : prev));
      } catch {
        // the next full load carries the graph
      }
    };

    const unsub = subscribeBackendChannel('portfolio', 'balances', (msg: any) => {
      const body = msg?.wallets?.[addr];
      if (!body || cancelled || addrRef.current !== address) return;
      lastFrameAtRef.current = Date.now();
      setData((prev: any) => {
        const next = { ...(prev || {}), ...body };
        return { ...next, graph: withLivePoint(next, graphRef.current ?? prev?.graph ?? null) };
      });
    }, [addr]);

    loadGraph();
    const socketFirst = setTimeout(() => { if (!lastFrameAtRef.current) load(); }, SOCKET_FIRST_MS);

    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastFrameAtRef.current < 15000) return;
      load();
    }, 10000);

    return () => {
      cancelled = true;
      clearTimeout(socketFirst);
      clearInterval(id);
      unsub();
    };
  }, [address, enabled]);

  return data;
}
