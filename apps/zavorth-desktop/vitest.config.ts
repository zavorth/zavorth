import type { UserConfig } from 'vitest/config';

/**
 * The main process of the desktop is proven in a plain node environment:
 * the bridges talk to Electron through ports, so the behavior that matters
 * — the channels, the validation, the state machine — runs without booting
 * Electron.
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
    ],
  },
} satisfies UserConfig;

export default config;
