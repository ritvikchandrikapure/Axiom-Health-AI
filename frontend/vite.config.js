import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The dev server proxies /api to the backend so the httpOnly refresh cookie stays same-origin.
const target = process.env.VITE_PROXY_TARGET || 'http://localhost:5000';
// /socket.io carries real-time chat and WebRTC signaling (WebSocket upgrade must be proxied too).
const proxy = { '/api': { target, changeOrigin: false }, '/socket.io': { target, ws: true, changeOrigin: false } };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
  build: { sourcemap: false, chunkSizeWarningLimit: 700 },
});
