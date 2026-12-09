import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Root vitest harness for tests/: jest-compatible globals (the suite is written
 * against jest-style globals) in a node environment. Discovery mirrors the jest
 * roots (tests/, devtools/tests/); tool worktrees (.zavorth/**) are excluded so
 * root-level runs do not execute duplicate trees.
 */
export default defineConfig({
  resolve: {
    alias: [
      // Most specific aliases first
      { find: '@zavorth/shared', replacement: './apps/shared/src/index' },
      { find: '@zavorth/config/', replacement: './src/shared/config/' },
      { find: '@zavorth/contracts/', replacement: './src/contracts/' },
      { find: '@zavorth/runtime/', replacement: './src/runtime/' },
      { find: '@zavorth/domain/', replacement: './src/domain/' },
      { find: '@zavorth/application/', replacement: './src/application/' },
      { find: '@zavorth/infrastructure/', replacement: './src/infrastructure/' },
      { find: '@zavorth/presentation/', replacement: './src/presentation/' },
      { find: '@zavorth/security/', replacement: './src/security/' },
      { find: '@zavorth/storage/', replacement: './src/storage/' },
      { find: '@zavorth/providers/', replacement: './src/providers/' },
      { find: '@zavorth/adapters/', replacement: './src/adapters/' },
      { find: '@zavorth/skills/', replacement: './src/skills/' },
      { find: '@zavorth/core/', replacement: './src/core/' },
      { find: '@zavorth/agent/', replacement: './src/agent/' },
      { find: '@zavorth/autonomy/', replacement: './src/autonomy/' },
      { find: '@zavorth/canvas/', replacement: './src/canvas/' },
      { find: '@zavorth/mesh/', replacement: './src/mesh/' },
      { find: '@zavorth/hardware/', replacement: './src/hardware/' },
      { find: '@zavorth/agents/', replacement: './src/agents/' },
      { find: '@zavorth/shared/', replacement: './src/shared/' },
      { find: '@zavorth/plugin-sdk', replacement: './packages/plugin-sdk/dist/index.js' },
      { find: '@zavorth/plugin-sdk/', replacement: './packages/plugin-sdk/dist/' },
      // Catch-all last
      { find: '@zavorth/', replacement: './src/' },
    ],
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts', 'devtools/tests/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '.zavorth/**'],
    maxWorkers: process.env.ZAVORTH_LOW_MEM === '1'
      ? 1
      : process.env.ZAVORTH_TEST_WORKERS
        ? Number(process.env.ZAVORTH_TEST_WORKERS)
        : undefined,
    fileParallelism: process.env.ZAVORTH_LOW_MEM !== '1',
  },
});
