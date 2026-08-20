import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // stable vendor chunks so a deploy only invalidates app code instead of
        // forcing returning users to re-download one monolithic bundle
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return;
          const p = id.replace(/\\/g, '/');
          if (p.includes('@account-kit/') || p.includes('@aa-sdk/')) return 'account-kit';
          if (p.includes('/wagmi/') || p.includes('@wagmi/') || p.includes('/viem/') || p.includes('/ox/')) return 'web3';
          // only the lazy polymarket code path needs ethers, so it gets its own
          // chunk that nothing eager references instead of riding in vendor
          if (p.includes('/ethers/') || p.includes('@ethersproject/')) return 'ethers-legacy';
          if (p.includes('@noble/') || p.includes('@scure/')) return 'crypto';
          if (p.includes('/lightweight-charts/') || p.includes('/fancy-canvas/')) return 'charts';
          // pinned separately from the catch-all so these lazy-page-only libs
          // don't ride in the eager vendor chunk
          if (p.includes('/recharts/') || p.includes('/d3-') || p.includes('victory-vendor')) return 'charts-extra';
          if (p.includes('@polymarket/')) return 'polymarket';
          if (p.includes('emoji-picker-react')) return 'emoji';
          if (p.includes('/react-dom/') || p.includes('/react/') || p.includes('/react-router') || p.includes('/scheduler/')) return 'react-vendor';
          return 'vendor';
        },
      },
    },
  },
  server: {
    proxy: {
      '/ws': {
        target: 'wss://rpc-mainnet.monadinfra.com',
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ws/, ''),
        secure: true
      },
      '/api': {
        target: 'wss://api-ui.hyperliquid.xyz',
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '/ws'),
        secure: true
      },
      '/predictapi': {
        target: 'https://gamma-api.polymarket.com',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/predictapi/, ''),
        secure: true
      },
      '/predictdata': {
        target: 'https://data-api.polymarket.com',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/predictdata/, ''),
        secure: true
      },
      '/clob': {
        target: 'https://clob.polymarket.com',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/clob/, ''),
        secure: true
      },
    },
  },
  publicDir: 'public', 
});
