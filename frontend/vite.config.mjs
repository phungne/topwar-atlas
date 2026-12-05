import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/gold': 'http://127.0.0.1:3000',
      '/engine.mjs': 'http://127.0.0.1:3000',
    },
  },
});
