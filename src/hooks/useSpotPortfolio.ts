import { useEffect, useRef, useState } from 'react';

import { settings } from '../settings';
import { subscribeBackendChannel } from '../utils/backendSocket';

// one-call spot portfolio from the backend: the rest fetch delivers the initial
// body plus the graph, then the shared websocket's balances channel keeps the
// rows and totals live. the poll below only fires while the socket is quiet, so
// it is failure resilience rather than the data path
export default function useSpotPortfolio(address: string | undefined | null, enabled: boolean) {
  const [data, setData] = useState<any | null>(null);
  const addrRef = useRef(address);
  addrRef.current = address;
  const lastFrameAtRef = useRef(0);

  useEffect(() => {
    if (!enabled || !address) {
      setData(null);
      return;
    }
    const addr = String(address).toLowerCase();
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/spot/${addr}`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && addrRef.current === address) setData(body);
      } catch {
        // keep the last snapshot; the caller's fallback covers a cold failure
      }
    };

    load();

    const unsub = subscribeBackendChannel('portfolio', 'balances', (msg: any) => {
      const body = msg?.wallets?.[addr];
      if (!body || cancelled || addrRef.current !== address) return;
      lastFrameAtRef.current = Date.now();
      // socket bodies carry no graph; the one from rest stays as-is
      setData((prev: any) => ({ ...(prev || {}), ...body, graph: prev?.graph ?? null }));
    }, [addr]);

    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastFrameAtRef.current < 15000) return;
      load();
    }, 10000);

    return () => {
      cancelled = true;
      clearInterval(id);
      unsub();
    };
  }, [address, enabled]);

  return data;
}
