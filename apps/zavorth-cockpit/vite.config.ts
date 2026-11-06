import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '../zavorth-desktop/node_modules/@tailwindcss/vite/dist/index.mjs';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@domain': path.resolve(__dirname, 'src/domain'),
      '@application': path.resolve(__dirname, 'src/application'),
      '@infrastructure': path.resolve(__dirname, 'src/infrastructure'),
      '@presentation': path.resolve(__dirname, 'src/presentation'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 3333,
    host: '127.0.0.1',
    strictPort: false,
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('@tabler/icons-react')) {
              return 'vendor-icons';
            }
            return 'vendor-core';
          }
          if (id.includes('/presentation/sectors/terminal/')) {
            return 'sector-terminal';
          }
          if (id.includes('/presentation/sectors/operations/')) {
            return 'sector-operations';
          }
          if (id.includes('/presentation/sectors/governance/')) {
            return 'sector-governance';
          }
          if (id.includes('/presentation/sectors/codex/')) {
            return 'sector-codex';
          }
          if (id.includes('/presentation/sectors/fabric/')) {
            return 'sector-fabric';
          }
          return undefined;
        },
      },
    },
  },
});
