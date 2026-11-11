import path from 'node:path';
import type { UserConfig } from 'vitest/config';

/**
 * The desktop is proven in two environments.
 *
 * The main process runs in a plain node environment: the bridges talk to
 * Electron through ports, so the behavior that matters — the channels, the
 * validation, the state machine — runs without booting Electron.
 *
 * The renderer runs in jsdom: the island draws, answers and remembers, and
 * a surface that cannot be drawn is a surface that is broken.
 *
 * The configuration is typed with a type-only import on purpose: the value
 * of the config is plain data, and a type-only import leaves nothing to
 * resolve at runtime.
 */
const config = {
  test: {
    pool: 'threads',
    projects: [
      {
        test: {
          name: 'electron',
          environment: 'node',
          pool: 'threads',
          include: ['electron/**/*.test.ts'],
        },
      },
      {
        resolve: {
          alias: {
            // The shared design system is consumed from source: the
            // repository is not an npm workspace, so there is no package to
            // install.
            '@zavorth/ui': path.resolve(import.meta.dirname, '../../packages/zavorth-ui/src'),
            '@': path.resolve(import.meta.dirname, './src'),
          },
          // The design system carries its own React as a development
          // dependency. Without dedupe the renderer would load two copies
          // and the hooks would break.
          dedupe: ['react', 'react-dom'],
        },
        test: {
          name: 'ui',
          environment: 'jsdom',
          pool: 'threads',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          server: {
            deps: {
              // The animation library is processed by Vite instead of being
              // required by Node: an externalized copy would bring its own
              // React and the hooks of the island would break.
              inline: ['motion', 'framer-motion', 'motion-dom'],
            },
          },
        },
      },
    ],
  },
} satisfies UserConfig;

export default config;
