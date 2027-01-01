import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The FastAPI backend is expected on http://localhost:8000 during development.
// Requests to /api are proxied there so the browser never needs CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        // Keep the framework runtime in a long-cacheable chunk shared by all
        // lazily loaded routes so app updates only invalidate page chunks.
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
})
