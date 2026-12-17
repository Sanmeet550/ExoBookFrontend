import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // Dev only: "/api/..." is forwarded to the FastAPI backend, so the browser only talks to this
    // server (no cross-origin requests). Use VITE_API_BASE_URL=/api in .env to go through it.
    proxy: {
      '/api': {
        // 127.0.0.1, not "localhost": Node resolves localhost to IPv6 (::1), where `fastapi dev`
        // does not listen, and the proxy then fails with a 500.
        // In Docker (docker-compose.dev.yml) VITE_PROXY_TARGET=http://backend:8000: the backend container.
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
