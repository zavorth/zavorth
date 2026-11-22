#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJsonAtomic } from './test-governance/adapters/filesystem.mjs';
import { buildDesktopInventory, DESKTOP_JEST_CONFIG, loadDesktopCanary } from './test-governance/desktop.mjs';
import { resolveJestBinary } from './test-governance/jest-bin.mjs';
import { governanceRoot, loadGovernanceValidator } from './test-governance/schemas.mjs';

function optionValue(name, fallback) {
  const prefix = `--${name}=`;
  const argument = process.argv.find((entry) => entry.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : fallback;
}

export function discoverDesktopTests({ spawn = spawnSync, jestBin = resolveJestBinary() } = {}) {
  const result = spawn(process.execPath, [
    '--experimental-vm-modules',
    jestBin,
    '--config', DESKTOP_JEST_CONFIG,
    '--listTests', '--json',
  ], {
    cwd: governanceRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Desktop Jest discovery failed: ${result.error?.message || result.stderr || `exit ${result.status}`}`);
  }
  const tests = JSON.parse(result.stdout);
  if (!Array.isArray(tests) || tests.some((entry) => typeof entry !== 'string')) {
    throw new Error('Desktop Jest discovery did not return a JSON path array.');
  }
  return tests;
}

function main() {
  const validator = loadGovernanceValidator();
  const canary = loadDesktopCanary(validator);
  const inventory = buildDesktopInventory(discoverDesktopTests(), canary, new Date().toISOString());
  validator.validate('desktopInventory', inventory);
  const output = optionValue('output', 'coverage/desktop-test-inventory.json');
  writeJsonAtomic(governanceRoot, output, inventory);
  console.log(`[desktop-inventory] ${inventory.discoveredCount} Jest test file(s) discovered; execution remains separate.`);
  console.log(`[desktop-inventory] ${inventory.canaryPaths.length} canary path(s), ${inventory.outsideCanaryPaths.length} path(s) outside the canary.`);
  console.log(`[desktop-inventory] inventory written to ${output}`);
  if (inventory.missingCanaryPaths.length > 0) {
    throw new Error(`Canary paths missing from discovery: ${inventory.missingCanaryPaths.join(', ')}`);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[desktop-inventory] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
