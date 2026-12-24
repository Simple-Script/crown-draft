import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const serverTarget = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8080';
const clientPort = Number(process.env.VITE_PORT || 5173);
const previewPort = Number(process.env.VITE_PREVIEW_PORT || 4173);

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: clientPort,
    strictPort: true,
    proxy: {
      '/socket.io': {
        target: serverTarget,
        ws: true,
      },
      '/api': {
        target: serverTarget,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: previewPort,
    proxy: {
      '/socket.io': {
        target: serverTarget,
        ws: true,
      },
      '/api': {
        target: serverTarget,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
