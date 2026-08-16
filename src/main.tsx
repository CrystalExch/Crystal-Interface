import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Buffer } from 'buffer/';
import { useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter as Router } from 'react-router-dom';
import { WagmiProvider } from 'wagmi';
import Loader from './App.tsx';
import { alchemyconfig } from './config.ts';
import { cookieToInitialState } from "@account-kit/core";
import { config } from './wagmi.ts'
import { AlchemyAccountProvider } from "@account-kit/react";
import { LanguageProvider } from './contexts/LanguageContext';
import { SharedContextProvider } from './contexts/SharedContext.tsx';
import GlobalInitializer from './GlobalInitializer.tsx';

import './index.css';

const originalFetch = window.fetch;

window.fetch = async (...args) => {
  const url = args[0];
  if (typeof url === "string" && (url.includes("segment.com") || url.includes("segment.io") || url.includes("google-analytics.com"))) {
    return Promise.resolve(new Response(null, { status: 204 }));
  } else if (typeof url === "string" && url.includes("signer-config")) {
    return Promise.resolve(new Response(
      JSON.stringify({ email: { mode: "OTP" } }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    ));
  }
  
  return originalFetch(...args);
};

const initialState = cookieToInitialState(
  alchemyconfig,
);

(globalThis as any).Buffer = Buffer;

const queryClient = new QueryClient();
const APP_PASSWORD = 'crystal';
const APP_UNLOCK_KEY = 'crystal_app_unlocked';

const AppProviders = () => (
  <QueryClientProvider client={queryClient}>
    <AlchemyAccountProvider config={alchemyconfig} queryClient={queryClient} initialState={initialState}>
      <WagmiProvider config={config}>
        <Router>
          <SharedContextProvider>
            <LanguageProvider>
              <GlobalInitializer />
              <Loader />
            </LanguageProvider>
          </SharedContextProvider>
        </Router>
      </WagmiProvider>
    </AlchemyAccountProvider>
  </QueryClientProvider>
);

const PasswordGate = () => {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [unlocked, setUnlocked] = useState(() => {
    return !APP_PASSWORD || sessionStorage.getItem(APP_UNLOCK_KEY) === '1';
  });

  if (unlocked) return <AppProviders />;

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#000',
      color: '#eff0f6',
      fontFamily: 'FunnelDisplay, sans-serif',
    }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input === APP_PASSWORD) {
            sessionStorage.setItem(APP_UNLOCK_KEY, '1');
            setUnlocked(true);
            return;
          }
          setError('Wrong password');
        }}
        style={{
          width: 'min(360px, calc(100vw - 32px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          padding: 20,
          border: '1px solid rgba(179,184,249,.14)',
          borderRadius: 16,
          background: 'rgba(12,12,17,.94)',
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 600 }}>Enter Access Code</span>
        <input
          type="password"
          autoFocus
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setError('');
          }}
          style={{
            height: 42,
            borderRadius: 10,
            border: '1px solid rgba(179,184,249,.18)',
            background: '#050507',
            color: '#fff',
            padding: '0 12px',
            outline: 'none',
          }}
        />
        {error && <span style={{ color: 'rgb(235,112,112)', fontSize: 13 }}>{error}</span>}
        <button
          type="submit"
          style={{
            height: 42,
            border: 0,
            borderRadius: 10,
            background: '#aaaecf',
            color: '#050507',
            cursor: 'pointer',
            fontWeight: 600,
          }}
        >
          Start Trading
        </button>
      </form>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <PasswordGate />
);
