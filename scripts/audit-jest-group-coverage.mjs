#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS } from './run-jest-ci-groups.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function matchesPath(testPath, ownerPath) {
  return testPath === ownerPath || testPath.startsWith(`${ownerPath}/`);
}

export function findGroupOwners(testPath, groups = GROUPS) {
  return groups
    .filter((group) => group.paths.some((entry) => matchesPath(testPath, entry)))
    .filter((group) => !(group.exclude || []).some((entry) => matchesPath(testPath, entry)))
    .map((group) => group.id);
}

export function validateOwnershipExemptions(exemptions, now = new Date()) {
  const errors = [];
  const seenPaths = new Set();
  const today = now.toISOString().slice(0, 10);
  for (const exemption of exemptions) {
    for (const field of ['path', 'owner', 'reason', 'expiresAt']) {
      if (typeof exemption[field] !== 'string' || !exemption[field].trim()) {
        errors.push(`Exemption ${exemption.path || '<unknown>'} requires ${field}.`);
      }
    }
    if (seenPaths.has(exemption.path)) {
      errors.push(`Duplicate exemption path: ${exemption.path}.`);
    }
    seenPaths.add(exemption.path);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exemption.expiresAt || '') || Number.isNaN(Date.parse(exemption.expiresAt))) {
      errors.push(`Exemption ${exemption.path || '<unknown>'} has an invalid expiresAt date.`);
    } else if (exemption.expiresAt < today) {
      errors.push(`Exemption ${exemption.path} expired on ${exemption.expiresAt}.`);
    }
  }
  return errors;
}

export function auditTestOwnership(testFiles, groups = GROUPS, exemptions = []) {
  const uniqueFiles = [...new Set(testFiles)].sort();
  const missing = [];
  const duplicates = [];
  const exempted = [];

  for (const testFile of uniqueFiles) {
    const owners = findGroupOwners(testFile, groups);
    if (owners.length === 0) {
      const exemption = exemptions.find((entry) => matchesPath(testFile, entry.path));
      if (exemption) {
        exempted.push({ path: testFile, owner: exemption.owner, reason: exemption.reason, expiresAt: exemption.expiresAt });
      } else {
        missing.push(testFile);
      }
    } else if (owners.length > 1) {
      duplicates.push({ path: testFile, owners });
    }
  }

  return {
    discovered: uniqueFiles.length,
    valid: uniqueFiles.length - missing.length - duplicates.length - exempted.length,
    missing,
    duplicates,
    exempted,
  };
}

function optionValue(name) {
  const prefix = `--${name}=`;
  const argument = process.argv.find((arg) => arg.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : null;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function discoverTests() {
  const filesArgument = optionValue('files');
  if (filesArgument) {
    const input = readJson(path.resolve(repoRoot, filesArgument));
    if (!Array.isArray(input) || input.some((entry) => typeof entry !== 'string')) {
      throw new Error('--files must point to a JSON array of test paths.');
    }
    return input;
  }

  const jestBin = path.join(repoRoot, 'node_modules', 'jest', 'bin', 'jest.js');
  const result = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', jestBin, '--listTests', '--json'],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true },
  );
  if (result.error || result.status !== 0) {
    throw new Error(`Jest test discovery failed: ${result.error?.message || result.stderr || `exit ${result.status}`}`);
  }
  const tests = JSON.parse(result.stdout);
  if (!Array.isArray(tests) || tests.some((entry) => typeof entry !== 'string')) {
    throw new Error('Jest test discovery did not return a JSON array of paths.');
  }
  return tests;
}

function printViolations(audit) {
  for (const testFile of audit.missing.slice(0, 50)) {
    console.error(`[test-ownership] MISSING ${testFile}`);
  }
  for (const duplicate of audit.duplicates.slice(0, 50)) {
    console.error(`[test-ownership] DUPLICATE ${duplicate.path}: ${duplicate.owners.join(', ')}`);
  }
  const hidden = Math.max(0, audit.missing.length - 50) + Math.max(0, audit.duplicates.length - 50);
  if (hidden > 0) {
    console.error(`[test-ownership] ${hidden} additional violation(s) are available in the JSON report.`);
  }
}

function main() {
  const ownershipConfig = readJson(path.join(repoRoot, 'config', 'test-ownership.json'));
  const exemptions = Array.isArray(ownershipConfig.exemptions) ? ownershipConfig.exemptions : [];
  const exemptionErrors = validateOwnershipExemptions(exemptions);
  if (exemptionErrors.length > 0) {
    for (const error of exemptionErrors) {
      console.error(`[test-ownership] ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  const discoveredTests = discoverTests().map((testFile) => {
    const absolutePath = path.isAbsolute(testFile) ? testFile : path.resolve(repoRoot, testFile);
    return path.relative(repoRoot, absolutePath).replace(/\\/g, '/');
  });
  const audit = auditTestOwnership(discoveredTests, GROUPS, exemptions);
  const outputPath = path.resolve(repoRoot, optionValue('output') || 'coverage/test-ownership.json');
  const report = {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    ...audit,
  };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`[test-ownership] ${audit.discovered} test file(s), ${audit.valid} with exactly one group, ${audit.exempted.length} temporarily exempted.`);
  console.log(`[test-ownership] report written to ${outputPath}`);
  if (audit.missing.length > 0 || audit.duplicates.length > 0) {
    printViolations(audit);
    console.error(`[test-ownership] FAIL: ${audit.missing.length} missing and ${audit.duplicates.length} duplicate ownership assignment(s).`);
    process.exitCode = 1;
    return;
  }
  console.log('[test-ownership] PASS: every discovered test has exactly one group.');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[test-ownership] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
