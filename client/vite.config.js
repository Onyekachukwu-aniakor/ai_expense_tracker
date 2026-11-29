import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The API runs on :8000 (server/). In development Vite forwards /api to it, so the
// browser sees one origin: the httpOnly `sid` cookie and the server's origin
// check both work without CORS. In production the app and API share a domain.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // React, React Router, Zod and Axios make the shared chunk ~180 KB gzipped;
    // Recharts is split into the lazy-loaded dashboard chunk.
    chunkSizeWarningLimit: 700,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // API_PROXY_TARGET lets a second copy (e.g. a test run) point at another API port.
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:8000', changeOrigin: true },
    },
  },
});
