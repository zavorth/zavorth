#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeJsonAtomic } from './test-governance/adapters/filesystem.mjs';
import { DESKTOP_JEST_CONFIG, loadDesktopCanary } from './test-governance/desktop.mjs';
import { createExecutionReport, readSanitizedFileMetrics } from './test-governance/execution-report.mjs';
import { resolveJestBinary } from './test-governance/jest-bin.mjs';
import { governanceRoot, loadGovernanceValidator } from './test-governance/schemas.mjs';

function optionValue(name, fallback) {
  const prefix = `--${name}=`;
  const argument = process.argv.find((entry) => entry.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : fallback;
}

export function runDesktopCanary({
  spawn = spawnSync,
  now = () => new Date(),
  jestBin = resolveJestBinary(),
  reportPath = null,
} = {}) {
  const validator = loadGovernanceValidator();
  const canary = loadDesktopCanary(validator);
  const timeoutMs = Number(optionValue('timeout-ms', '600000'));
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 3_600_000) {
    throw new Error('Desktop canary timeout must be between 1 and 3600000ms.');
  }
  const outputPath = reportPath || optionValue('report', 'coverage/test-time/desktop-canary.json');
  const metricsPath = path.join(governanceRoot, '.cache', 'test-governance', `desktop-canary-${process.pid}.json`);
  const reporterPath = path.join(governanceRoot, 'scripts', 'test-governance', 'jest-sanitized-reporter.cjs');
  const startedAt = now();
  const result = spawn(process.execPath, [
    '--experimental-vm-modules', jestBin,
    '--config', DESKTOP_JEST_CONFIG,
    '--runTestsByPath', ...canary.paths,
    '--runInBand', '--forceExit', '--bail=1',
    '--cacheDirectory=.cache/jest',
    '--reporters=default', `--reporters=${reporterPath}`,
  ], {
    cwd: governanceRoot,
    env: { ...process.env, ZAVORTH_JEST_FILE_METRICS: metricsPath },
    stdio: 'inherit',
    timeout: timeoutMs,
    windowsHide: true,
  });
  const durationMs = Math.max(0, now().getTime() - startedAt.getTime());
  const timedOut = result.error?.code === 'ETIMEDOUT';
  const status = timedOut ? 'timeout' : result.status === 0 && !result.error ? 'passed' : 'failed';
  const files = readSanitizedFileMetrics(metricsPath, 'desktop-canary', governanceRoot, fs);
  if (fs.existsSync(metricsPath)) {
    fs.unlinkSync(metricsPath);
  }
  const report = createExecutionReport({
    expectedGroups: [{ id: 'desktop-canary', lane: 'fast' }],
    results: [{ id: 'desktop-canary', status, code: timedOut ? 124 : result.status ?? 1, durationMs, signal: result.signal || null }],
    files,
    selection: { mode: 'full', requestedBase: null, resolvedBase: null, fallbackReason: null, shard: null },
    totalDurationMs: durationMs,
    runState: 'complete',
    createdAt: startedAt.toISOString(),
    validate: validator.validate,
  });
  writeJsonAtomic(governanceRoot, outputPath, report);
  console.log(`[desktop-canary] ADVISORY ${status.toUpperCase()}; report written to ${outputPath}.`);
  return { status, report };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    const outcome = runDesktopCanary();
    if (outcome.status !== 'passed') {
      process.exit(1);
    }
  } catch (error) {
    console.error(`[desktop-canary] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
