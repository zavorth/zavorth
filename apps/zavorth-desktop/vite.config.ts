import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // The shared design system is consumed from source: the repository is
      // not an npm workspace, so there is no package to install.
      '@zavorth/ui': path.resolve(import.meta.dirname, '../../packages/zavorth-ui/src'),
      '@': path.resolve(import.meta.dirname, './src'),
    },
    // The design system carries its own React as a development dependency.
    // Without dedupe the renderer would load two copies and hooks would break.
    dedupe: ['react', 'react-dom'],
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
})
