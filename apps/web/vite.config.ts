import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// The web app talks to the server only through /api. In development Vite
// proxies it, so the browser sees one origin and EventSource just works.
// PERIPHERA_API lets the end-to-end tests point at their own server.
const api = process.env.PERIPHERA_API ?? 'http://localhost:4317';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: api, changeOrigin: true } },
  },
});
