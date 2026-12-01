#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isValidDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value));
}

export function validateFlakyRegistry(registry, now = new Date()) {
  const errors = [];
  if (registry.schemaVersion !== 1) {
    errors.push('Registry schemaVersion must be 1.');
  }
  if (!Array.isArray(registry.quarantined)) {
    return [...errors, 'Registry quarantined must be an array.'];
  }

  const seenTests = new Set();
  const today = now.toISOString().slice(0, 10);
  for (const entry of registry.quarantined) {
    const label = entry.testPath || '<unknown>';
    for (const field of ['testPath', 'owner', 'reason', 'addedAt', 'expiresAt']) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) {
        errors.push(`${label} requires ${field}.`);
      }
    }
    if (seenTests.has(entry.testPath)) {
      errors.push(`${label} is registered more than once.`);
    }
    seenTests.add(entry.testPath);
    if (!isValidDate(entry.addedAt) || !isValidDate(entry.expiresAt)) {
      errors.push(`${label} must use YYYY-MM-DD for addedAt and expiresAt.`);
      continue;
    }
    if (entry.addedAt > entry.expiresAt) {
      errors.push(`${label} has addedAt after expiresAt.`);
    }
    if (entry.expiresAt < today) {
      errors.push(`${label} quarantine expired on ${entry.expiresAt}.`);
    }
  }
  return errors;
}

function main() {
  const registryPath = path.join(repoRoot, 'config', 'flaky-tests.json');
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const errors = validateFlakyRegistry(registry);
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[flaky-registry] ${error}`);
    }
    console.error('[flaky-registry] FAIL: update or remove expired entries; quarantine never skips a test.');
    process.exitCode = 1;
    return;
  }
  console.log(`[flaky-registry] PASS: ${registry.quarantined.length} active quarantine record(s); no test is skipped by this registry.`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[flaky-registry] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
