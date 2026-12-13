import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The web client talks to the API through the Vite dev server so that the
// session cookie stays same-origin in every environment.
const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: Number(process.env.PORT || 3000),
    strictPort: true,
    // Safe hardening for the document itself. Frame protection and CSP are
    // intentionally left to the hosting layer so the preview iframe keeps working.
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-DNS-Prefetch-Control': 'off',
    },
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
})
