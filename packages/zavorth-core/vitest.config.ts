import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.ts'],
    maxWorkers: process.env.ZAVORTH_LOW_MEM === '1' ? 1 : undefined,
    fileParallelism: process.env.ZAVORTH_LOW_MEM !== '1',
  },
});
