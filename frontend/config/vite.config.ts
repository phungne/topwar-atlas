import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (!id.includes('/node_modules/')) {
            return;
          }
          if (
            id.includes('/lightweight-charts/') ||
            id.includes('/@mui/x-charts/') ||
            id.includes('/d3-')
          ) {
            return 'charts';
          }
          if (id.includes('/@mui/')) {
            return 'ui';
          }
          if (id.includes('/@emotion/')) {
            return 'emotion';
          }
          if (
            id.includes('/@tanstack/react-') ||
            id.includes('/@tanstack/query-')
          ) {
            return 'tanstack';
          }
          if (id.includes('/i18next') || id.includes('/react-i18next')) {
            return 'i18n';
          }
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (id.includes('/axios/')) {
            return 'http';
          }

          return 'vendor';
        },
      },
    },
  },
  plugins: [
    tanstackRouter({
      routesDirectory: './src/routes',
      generatedRouteTree: './src/routeTree.gen.ts',
    }),
    tailwindcss(),
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '^/gold(?:-engine)?\\.(?:html|css|mjs)(?:\\?|$)': 'http://127.0.0.1:3000',
      '/engine.mjs': 'http://127.0.0.1:3000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
});
