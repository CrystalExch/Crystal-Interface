import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.PORT) || 5173,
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
