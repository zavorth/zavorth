#!/usr/bin/env node
/**
 * Phase 2 Parity Test Framework
 *
 * Compares legacy agent runtime output vs new Code CLI native implementation
 * for a given command. Ensures behavioral parity before strategy switch.
 *
 * Usage:
 *   node scripts/phase2-parity-test.mjs <command> [args...]
 *   node scripts/phase2-parity-test.mjs --all
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const LEGACY_CLI = path.join(root, 'dist', 'src', 'zavorth-cli.js');
const CODE_CLI = path.join(root, 'packages', 'code', 'cli');
const ZAVORTH_BIN = path.join(root, 'bin', 'zavorth.js');

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function pass(msg) {
  console.log(`PASS: ${msg}`);
}

function runLegacy(args, env = {}) {
  if (!fs.existsSync(LEGACY_CLI)) {
    return { skipped: true, reason: 'Legacy CLI not built' };
  }
  const result = spawnSync(process.execPath, [LEGACY_CLI, ...args], {
    cwd: root,
    env: { ...process.env, ZAVORTH_PUBLIC_CLI: '1', ZAVORTH_AGENT_RUNTIME: '1', ...env },
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error,
  };
}

function runCodeCLI(args, env = {}) {
  const result = spawnSync(process.execPath, [ZAVORTH_BIN, 'code', ...args], {
    cwd: root,
    env: { ...process.env, ZAVORTH_CODE_PREFER_SOURCES: '0', ...env },
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error,
  };
}

function normalizeOutput(output) {
  return output
    .replace(/\r\n/g, '\n')
    .replace(/\x1b\[[0-9;]*m/g, '') // strip ANSI
    .replace(/v\d+\.\d+\.\d+/g, 'vX.Y.Z') // normalize version
    .replace(/\d{4}-\d{2}-\d{2}/g, 'YYYY-MM-DD') // normalize dates
    .trim();
}

function compareOutputs(legacy, codecli, label) {
  const normLegacy = normalizeOutput(legacy.stdout + legacy.stderr);
  const normCode = normalizeOutput(codecli.stdout + codecli.stderr);

  if (legacy.status !== codecli.status) {
    console.error(`  ❌ Exit code mismatch: legacy=${legacy.status}, codecli=${codecli.status}`);
    return false;
  }

  if (normLegacy !== normCode) {
    console.error(`  ❌ Output mismatch for ${label}:`);
    console.error(`     Legacy: ${normLegacy.slice(0, 200)}`);
    console.error(`     CodeCLI: ${normCode.slice(0, 200)}`);
    return false;
  }

  console.log(`  ✅ ${label}: exit=${legacy.status}, output matches`);
  return true;
}

async function testCommand(command, testCases) {
  console.log(`\n=== Testing: ${command} ===`);
  let allPass = true;

  for (const tc of testCases) {
    const args = [command, ...(tc.args || [])];
    const label = `${command} ${tc.args?.join(' ') || ''}`.trim();

    console.log(`\nTest: ${label}`);

    const legacy = runLegacy(args, tc.env);
    if (legacy.skipped) {
      console.log(`  ⚠️  Skipped: ${legacy.reason}`);
      continue;
    }

    const codecli = runCodeCLI(args, tc.env);

    if (legacy.error || codecli.error) {
      console.error(`  ❌ Spawn error: legacy=${legacy.error?.message}, codecli=${codecli.error?.message}`);
      allPass = false;
      continue;
    }

    if (!compareOutputs(legacy, codecli, label)) {
      allPass = false;
    }
  }

  return allPass;
}

// Test definitions
const TEST_SUITE = {
  ready: [
    { args: ['--help'], env: {} },
    { args: [], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  providers: [
    { args: ['--help'], env: {} },
    { args: ['list'], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  models: [
    { args: ['--help'], env: {} },
    { args: ['list'], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  channels: [
    { args: ['--help'], env: {} },
    { args: ['list'], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  approve: [
    { args: ['--help'], env: {} },
    { args: ['list'], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  trust: [
    { args: ['--help'], env: {} },
    { args: [], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9' } },
  ],
  inspect: [
    { args: ['--help'], env: {} },
    { args: [], env: { ZAVORTH_GATEWAY_BASE_URL: 'http://127.0.0.1:9', ZAVORTH_RUNTIME_SOURCE: 'workspace' } },
  ],
  // Pure delegated (no hybrid native summary)
  chat: [
    { args: ['--help'], env: {} },
  ],
  memory: [
    { args: ['--help'], env: {} },
  ],
  tasks: [
    { args: ['--help'], env: {} },
  ],
  config: [
    { args: ['--help'], env: {} },
  ],
  system: [
    { args: ['--help'], env: {} },
  ],
  // Add more as implemented
};

async function main() {
  const target = process.argv[2];

  if (target === '--all') {
    console.log('Running all parity tests...');
    let allPass = true;
    for (const [cmd, cases] of Object.entries(TEST_SUITE)) {
      const pass = await testCommand(cmd, cases);
      if (!pass) allPass = false;
    }
    if (allPass) {
      console.log('\n✅ ALL PARITY TESTS PASSED');
    } else {
      console.error('\n❌ SOME PARITY TESTS FAILED');
      process.exit(1);
    }
  } else if (target && TEST_SUITE[target]) {
    const pass = await testCommand(target, TEST_SUITE[target]);
    if (!pass) process.exit(1);
  } else if (target) {
    console.error(`Unknown command: ${target}`);
    console.error('Available:', Object.keys(TEST_SUITE).join(', '), 'or --all');
    process.exit(1);
  } else {
    console.log('Usage: node scripts/phase2-parity-test.mjs <command>|--all');
    console.log('Commands:', Object.keys(TEST_SUITE).join(', '));
  }
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});