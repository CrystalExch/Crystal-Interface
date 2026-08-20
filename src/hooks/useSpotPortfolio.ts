import { useEffect, useRef, useState } from 'react';

import { settings } from '../settings';

// one-call spot portfolio from the backend: server-batched balances priced off
// the exchange's own markets. null until the first successful load so callers
// keep their local computation as the fallback
export default function useSpotPortfolio(address: string | undefined | null, enabled: boolean) {
  const [data, setData] = useState<any | null>(null);
  const addrRef = useRef(address);
  addrRef.current = address;

  useEffect(() => {
    if (!enabled || !address) {
      setData(null);
      return;
    }
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${settings.backend}/spot/${String(address).toLowerCase()}`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && addrRef.current === address) setData(body);
      } catch {
        // keep the last snapshot; the caller's fallback covers a cold failure
      }
    };

    load();
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load();
    }, 10000);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [address, enabled]);

  return data;
}
