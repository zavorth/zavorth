import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// The design system is consumed from source, so the theme boot script is
// imported from the same place the renderer imports it. The relative path is
// deliberate: the workspace link is not installed, so the package name cannot
// be resolved from the config file at build time.
import { ZAVORTH_THEME_BOOT_SCRIPT } from '../../packages/zavorth-ui/src/themes/storage'
import { fetchBrowserReaderPage } from './electron/bridge/WebReaderExtractor'

function browserReaderMiddlewarePlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (path: string, handler: (req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (body: string) => void }) => void) => void
  }) => {
    middlewares.use('/api/browser/reader', async (req, res) => {
      try {
        const parsedReq = new URL(req.url || '/', 'http://127.0.0.1');
        const target = parsedReq.searchParams.get('url') || '';
        const result = await fetchBrowserReaderPage(target);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(result));
      } catch (err: unknown) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
      }
    });
  };

  return {
    name: 'zavorth-browser-reader-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

/**
 * Paints the chosen theme on the very first frame.
 *
 * The bundle loads after the document is parsed, so without this the window
 * would open on the default palette and then jump to the operator's theme —
 * a flash of the wrong product. The script is the one piece of code that
 * runs before the product exists, and it is owned by the design system so
 * there is exactly one copy of it.
 */
function themeBootPlugin(): Plugin {
  return {
    name: 'zavorth-theme-boot',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html,
        tags: [
          {
            tag: 'script',
            children: ZAVORTH_THEME_BOOT_SCRIPT,
            injectTo: 'head-prepend',
          },
        ],
      }),
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    themeBootPlugin(),
    browserReaderMiddlewarePlugin(),
  ],
  resolve: {
    alias: {
      // The shared design system is consumed from source: the repository is
      // not an npm workspace, so there is no package to install.
      '@zavorth/core': path.resolve(import.meta.dirname, '../../packages/zavorth-core/src/index.ts'),
      '@zavorth/ui': path.resolve(import.meta.dirname, '../../packages/zavorth-ui/src'),
      '@zavorth/gateway-client': path.resolve(import.meta.dirname, '../../packages/gateway-client/src'),
      '@zavorth/gateway-client-core': path.resolve(import.meta.dirname, '../../packages/gateway-client-core/src'),
      '@zavorth/gateway-protocol': path.resolve(import.meta.dirname, '../../packages/gateway-protocol/src'),
      '@': path.resolve(import.meta.dirname, './src'),
    },
    // The design system carries its own React as a development dependency.
    // Without dedupe the renderer would load two copies and hooks would break.
    dedupe: ['react', 'react-dom'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('node_modules/react/') || normalized.includes('node_modules/react-dom/') || normalized.includes('node_modules/scheduler/')) {
            return 'vendor-react';
          }
          if (normalized.includes('@tabler/icons-react') || normalized.includes('lucide-react')) {
            return 'vendor-icons';
          }
          if (normalized.includes('node_modules/zod') || normalized.includes('node_modules/nanostores')) {
            return 'vendor-state';
          }
          if (normalized.includes('@codemirror/') || normalized.includes('@lezer/') || normalized.includes('/codemirror/')) {
            return 'vendor-codemirror';
          }
          if (normalized.includes('@xterm/') || normalized.includes('/xterm/')) {
            return 'vendor-xterm';
          }
          if (normalized.includes('/three/') || normalized.includes('@react-three/')) {
            return 'vendor-three';
          }
          if (normalized.includes('pdfjs-dist') || normalized.includes('jszip') || normalized.includes('xlsx') || normalized.includes('mammoth')) {
            return 'vendor-viewers';
          }
          if (normalized.includes('marked') || normalized.includes('dompurify') || normalized.includes('highlight.js')) {
            return 'vendor-markdown';
          }
          if (normalized.includes('packages/zavorth-ui/src/i18n/dictionaries/')) {
            return 'vendor-i18n-dicts';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.ZAVORTH_WEB_PORT || '3000'}`,
        changeOrigin: true,
        ws: true,
        configure: (proxy) => {
          const targetOrigin = `http://127.0.0.1:${process.env.ZAVORTH_WEB_PORT || '3000'}`;
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('origin', targetOrigin);
          });
          proxy.on('proxyReqWs', (proxyReq) => {
            proxyReq.setHeader('origin', targetOrigin);
          });
        },
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
})
