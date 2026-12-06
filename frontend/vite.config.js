import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.CLIPORA_API || 'http://backend:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: backend, changeOrigin: false },
    },
  },
});
