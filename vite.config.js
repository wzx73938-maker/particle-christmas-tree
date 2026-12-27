import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-addons', test: /node_modules[\\/]three[\\/]examples/ },
            { name: 'three-core', test: /node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    open: true,
    allowedHosts: true,
  },
  preview: {
    port: 4173,
    host: '127.0.0.1',
    allowedHosts: true,
  },
});
