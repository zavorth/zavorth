import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const currentDir = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      'react': path.resolve(currentDir, 'node_modules/react'),
      'react-dom': path.resolve(currentDir, 'node_modules/react-dom'),
      '@zavorth/core': path.resolve(currentDir, '../../packages/zavorth-core/src/index.ts'),
      '@zavorth/ui': path.resolve(currentDir, '../../packages/zavorth-ui/src'),
      '@zavorth/gateway-client': path.resolve(currentDir, '../../packages/gateway-client/src'),
      '@zavorth/gateway-client-core': path.resolve(currentDir, '../../packages/gateway-client-core/src'),
      '@zavorth/gateway-protocol': path.resolve(currentDir, '../../packages/gateway-protocol/src'),
      '@': path.resolve(currentDir, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**', 'dist-electron/**', 'electron/**'],
    pool: 'threads',
    maxWorkers: process.env.ZAVORTH_LOW_MEM === '1'
      ? 1
      : process.env.ZAVORTH_TEST_WORKERS
        ? Number(process.env.ZAVORTH_TEST_WORKERS)
        : 4,
    fileParallelism: process.env.ZAVORTH_LOW_MEM !== '1',
    // Suites that restart the sqlite conversation store take 8-24s per
    // scenario on a loaded machine; vitest's 5s default fails them with
    // plain timeouts. The same load makes afterEach cleanup (close the
    // repository, remove temporary directories) exceed the 10s hook
    // default even when the test body finished. 30s still catches hangs.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
