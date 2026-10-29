#!/usr/bin/env node
/**
 * runner.mjs
 *
 * Standalone Test Runner for Zavorth 4 Architectural Evolutions E2E Suite.
 * Executes Tiers 1-4 with proper flags, memory limits, and summary output.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../../..');
const jestBin = path.join(projectRoot, 'node_modules', 'jest', 'bin', 'jest.js');

const args = [
  '--experimental-vm-modules',
  jestBin,
  'tests/e2e/evolutions/',
  '--runInBand',
  '--colors',
  ...process.argv.slice(2),
];

console.log('[E2E Runner] Starting Zavorth 4 Architectural Evolutions E2E Test Suite...');
console.log(`[E2E Runner] Command: node ${args.join(' ')}\n`);

const child = spawn(process.execPath, args, {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_OPTIONS: '--experimental-vm-modules',
  },
});

child.on('close', (code) => {
  if (code === 0) {
    console.log('\n[E2E Runner] SUCCESS: All E2E test suites passed cleanly!');
  } else {
    console.error(`\n[E2E Runner] FAILED: Jest exited with status code ${code}`);
  }
  process.exit(code ?? 1);
});
