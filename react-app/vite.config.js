import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Vite configuration
 *
 * The proxy is critical: Ollama's default CORS policy blocks browser
 * fetch() requests. The proxy routes /ollama/* → localhost:11434/*
 * server-side so the browser never sees a CORS error.
 *
 * In production, set VITE_OLLAMA_URL="" and configure nginx/caddy
 * to proxy /ollama → your Ollama host.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001,
    proxy: {
      // Proxy frontend `/api/*` calls to the local Flask helper server
      // so the dev server can call `/api/ingest`, `/api/search`, `/api/generate`.
      "/api": {
        target: "http://localhost:5001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, "/api"),
      },
      "/ollama": {
        target: "http://localhost:11434",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama/, ""),
      },
    },
  },
});
