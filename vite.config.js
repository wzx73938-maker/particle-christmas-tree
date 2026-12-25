import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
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
