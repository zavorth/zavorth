import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Root vitest harness for tests/: jest-compatible globals (the suite is written
 * against jest-style globals) in a node environment. Discovery mirrors the jest
 * roots (tests/, devtools/tests/); tool worktrees (.zavorth/**) are excluded so
 * root-level runs do not execute duplicate trees.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts', 'devtools/tests/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '.zavorth/**'],
  },
});
