#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildJestExecutionArgs,
  collectJestPassThroughArgs,
  createSelectionMetadata,
  parseShard,
  resolveChangedSince,
} from './jest-ci-execution-options.mjs';
import { createExecutionReport, readSanitizedFileMetrics } from './test-governance/execution-report.mjs';
import { writeJsonAtomic } from './test-governance/adapters/filesystem.mjs';
import { GROUPS } from './test-governance/groups.mjs';
import { governanceRoot } from './test-governance/schemas.mjs';
import { resolveJestBinary } from './test-governance/jest-bin.mjs';

const projectRoot = governanceRoot;
const jestBin = resolveJestBinary(projectRoot);
const reporterPath = path.join(projectRoot, 'scripts', 'test-governance', 'jest-sanitized-reporter.cjs');
const require = createRequire(import.meta.url);
const jestConfigPath = path.join(projectRoot, 'jest.config.js');
// Passing --testPathIgnorePatterns replaces the config array, so carry the
// canonical ignores (Vitest-only gateway suites, retired desktop shells) into
// every group invocation instead of silently dropping them.
const jestConfigIgnorePatterns = fs.existsSync(jestConfigPath)
  ? require(jestConfigPath).testPathIgnorePatterns ?? []
  : [];
const ARCHIVE_GROUPS = [];
const ALL_GROUPS = [...GROUPS, ...ARCHIVE_GROUPS];
const HEAVY_GROUP_IDS = new Set(GROUPS.filter((group) => group.lane === 'slow' && group.id !== 'e2e').map((group) => group.id));
const SLOW_LANE_GROUP_IDS = new Set(['e2e']);

export { GROUPS };

export function isFastGroup(group) {
  return group.lane ? group.lane === 'fast' : !HEAVY_GROUP_IDS.has(group.id) && !SLOW_LANE_GROUP_IDS.has(group.id);
}

function formatDurationMs(durationMs) {
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function argValue(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) {
    return inline.slice(prefix.length);
  }
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : null;
}

function hasArg(name) {
  return process.argv.includes(`--${name}`);
}

function existingPaths(paths) {
  return paths.filter((entry) => fs.existsSync(path.join(projectRoot, entry)));
}

function listGroups() {
  for (const group of GROUPS) {
    const paths = existingPaths(group.paths);
    const lane = isFastGroup(group) ? 'fast' : 'slow';
    console.log(`${group.id.padEnd(22, ' ')} [${lane}] ${group.label}`);
    console.log(`  ${paths.join(' ') || '(no existing test paths)'}`);
  }
  if (ARCHIVE_GROUPS.length === 0) {
    return;
  }
  console.log('\nArchived outside the default CI:');
  for (const group of ARCHIVE_GROUPS) {
    const paths = existingPaths(group.paths);
    console.log(`${group.id.padEnd(22, ' ')} ${group.label}`);
    console.log(`  ${paths.join(' ') || '(no existing test paths)'}`);
  }
}

function parseTimeoutMs() {
  const raw = argValue('timeout-ms') || process.env.ZAVORTH_JEST_GROUP_TIMEOUT_MS || '480000';
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 480000;
}

function parseExecutionOptions() {
  const requestedChangedSince = String(
    argValue('changed-since') || process.env.ZAVORTH_JEST_CHANGED_SINCE || '',
  ).trim();
  const changedSince = resolveChangedSince(requestedChangedSince, (revision) => spawnSync(
    'git',
    ['merge-base', revision, 'HEAD'],
    { cwd: projectRoot, encoding: 'utf8', windowsHide: true },
  ));
  if (requestedChangedSince && !changedSince) {
    console.warn(`[test:ci] could not resolve merge base for ${requestedChangedSince}; running the full selection.`);
  }
  const shard = parseShard(argValue('shard') || process.env.ZAVORTH_JEST_SHARD);
  const cacheDirectoryArg = String(
    argValue('cache-directory') || process.env.ZAVORTH_JEST_CACHE_DIRECTORY || '',
  ).trim();
  return {
    selection: createSelectionMetadata(requestedChangedSince, changedSince, shard),
    changedSince,
    shard,
    cacheDirectory: cacheDirectoryArg ? path.resolve(projectRoot, cacheDirectoryArg) : null,
  };
}

function selectedGroups() {
  const groupArg = argValue('group');
  if (hasArg('fast')) {
    if (groupArg) {
      throw new Error('Use either --fast or --group, not both.');
    }
    return GROUPS.filter(isFastGroup);
  }
  if (!groupArg || groupArg === 'all') {
    return GROUPS;
  }
  if (groupArg === 'fast') {
    return GROUPS.filter(isFastGroup);
  }
  if (groupArg === 'slow') {
    return GROUPS.filter((group) => !isFastGroup(group));
  }
  const requested = new Set(groupArg.split(',').map((entry) => entry.trim()).filter(Boolean));
  const groups = ALL_GROUPS.filter((group) => requested.has(group.id));
  const missing = [...requested].filter((id) => !ALL_GROUPS.some((group) => group.id === id));
  if (missing.length > 0) {
    throw new Error(`Unknown group(s): ${missing.join(', ')}`);
  }
  return groups;
}

function collectPassThroughArgs() {
  return collectJestPassThroughArgs(process.argv.slice(2));
}

function runGroup(group, timeoutMs, passThroughArgs, executionOptions, reporting) {
  const paths = existingPaths(group.paths);
  if (paths.length === 0) {
    console.log(`\n[test:ci:${group.id}] SKIPPED - no test path exists.`);
    return Promise.resolve({
      result: { id: group.id, status: 'skipped', code: 0, durationMs: 0, signal: null },
      files: [],
    });
  }
  console.log(`\n[test:ci:${group.id}] ${group.label}`);
  console.log(`[test:ci:${group.id}] paths: ${paths.join(' ')}`);
  console.log(`[test:ci:${group.id}] timeout: ${timeoutMs}ms`);
  if (executionOptions.shard) {
    console.log(`[test:ci:${group.id}] shard: ${executionOptions.shard}`);
  }

  const startedAt = Date.now();
  const ignorePatterns = [
    ...jestConfigIgnorePatterns,
    ...(group.exclude || [])
      .filter((entry) => fs.existsSync(path.join(projectRoot, entry)))
      .map((entry) => entry.replace(/\\/g, '/')),
  ].flatMap((entry) => ['--testPathIgnorePatterns', entry]);
  const isLiteMode = hasArg('lite') || process.env.ZAVORTH_LOW_MEM === '1';
  const memoryRecycledGroupIds = new Set(['platform', 'domain-services']);
  const isHeavy = HEAVY_GROUP_IDS.has(group.id);
  const concurrencyArgs = isLiteMode
    ? ['--runInBand', '--workerIdleMemoryLimit=512MB']
    : isHeavy
      ? memoryRecycledGroupIds.has(group.id)
        ? ['--maxWorkers=1', '--workerIdleMemoryLimit=2048MB']
        : ['--runInBand']
      : ['--maxWorkers=50%'];
  const metricsPath = reporting
    ? path.join(reporting.metricsDirectory, `${group.id}.json`)
    : null;
  const reporterArgs = metricsPath
    ? [`--reporters=default`, `--reporters=${reporterPath}`]
    : [];
  const args = [
    jestBin,
    ...paths,
    ...ignorePatterns,
    ...(group.jestArgs || []),
    ...concurrencyArgs,
    ...buildJestExecutionArgs(executionOptions),
    ...reporterArgs,
    '--bail=1',
    '--forceExit',
    ...passThroughArgs,
  ];
  const existingNodeOptions = String(process.env.NODE_OPTIONS || '').trim();
  const heapFloor = isLiteMode ? '--max-old-space-size=2048' : '--max-old-space-size=8192';
  const nodeOptions = existingNodeOptions.includes('max-old-space-size')
    ? existingNodeOptions
    : [existingNodeOptions, heapFloor].filter(Boolean).join(' ');
  const child = spawn(process.execPath, ['--experimental-vm-modules', ...args], {
    cwd: projectRoot,
    env: {
      ...process.env,
      ZAVORTH_JEST_CI_GROUP: group.id,
      ZAVORTH_JEST_FILE_METRICS: metricsPath || '',
      NODE_OPTIONS: nodeOptions,
    },
    stdio: 'inherit',
    windowsHide: true,
  });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
  }, timeoutMs);

  return new Promise((resolve) => {
    const finish = (result) => {
      clearTimeout(timer);
      let files = [];
      try {
        if (metricsPath) {
          files = readSanitizedFileMetrics(metricsPath, group.id, projectRoot, fs);
        }
      } catch (error) {
        result = {
          id: group.id,
          status: 'failed',
          code: 1,
          durationMs: Date.now() - startedAt,
          signal: null,
        };
        console.error(`[test:ci:${group.id}] invalid sanitized metrics: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (metricsPath && fs.existsSync(metricsPath)) {
        fs.unlinkSync(metricsPath);
      }
      resolve({ result, files });
    };
    child.on('error', () => {
      finish({ id: group.id, status: 'failed', code: 1, durationMs: Date.now() - startedAt, signal: null });
    });
    child.on('exit', (code, signal) => {
      const durationMs = Date.now() - startedAt;
      if (timedOut) {
        console.error(`[test:ci:${group.id}] TIMEOUT after ${formatDurationMs(durationMs)}.`);
        finish({ id: group.id, status: 'timeout', code: 124, durationMs, signal });
        return;
      }
      const status = code === 0 ? 'passed' : 'failed';
      console.log(`[test:ci:${group.id}] ${status.toUpperCase()} in ${formatDurationMs(durationMs)}.`);
      finish({ id: group.id, status, code: code ?? 1, durationMs, signal });
    });
  });
}

export function resolveReportPath({ explicitPath, reportDirectory, groups, selection }) {
  if (explicitPath) {
    return explicitPath;
  }
  if (!reportDirectory) {
    return null;
  }
  const groupName = groups.length === 1 ? groups[0].id : 'jest-groups';
  const shardSuffix = selection.shard ? `-shard-${selection.shard.replace('/', '-of-')}` : '';
  return path.join(reportDirectory, `${groupName}${shardSuffix}.json`);
}

async function main() {
  if (hasArg('list')) {
    listGroups();
    return;
  }
  if (!fs.existsSync(jestBin)) {
    throw new Error('local Jest not found. Run npm install before tests.');
  }
  const groups = selectedGroups();
  const timeoutMs = parseTimeoutMs();
  const executionOptions = parseExecutionOptions();
  const passThroughArgs = collectPassThroughArgs();
  const results = [];
  const files = [];
  const suiteStartedAt = Date.now();
  const suiteCreatedAt = new Date().toISOString();
  const reportPath = resolveReportPath({
    explicitPath: argValue('report'),
    reportDirectory: process.env.ZAVORTH_JEST_REPORT_DIR,
    groups,
    selection: executionOptions.selection,
  });
  const reporting = reportPath ? {
    metricsDirectory: path.join(projectRoot, '.cache', 'test-governance', 'file-profiles', String(process.pid)),
  } : null;
  const writeCheckpoint = (runState) => {
    if (!reportPath) {
      return;
    }
    const report = createExecutionReport({
      expectedGroups: groups,
      results,
      files,
      selection: executionOptions.selection,
      totalDurationMs: Date.now() - suiteStartedAt,
      runState,
      createdAt: suiteCreatedAt,
    });
    writeJsonAtomic(projectRoot, reportPath, report);
  };

  console.log(`\n[test:ci] running ${groups.length} group(s): ${groups.map((group) => group.id).join(', ')}`);
  if (executionOptions.changedSince) {
    console.log(`[test:ci] affected tests since merge base ${executionOptions.changedSince}`);
  }
  writeCheckpoint('in-progress');
  for (const group of groups) {
    const groupTimeout = Math.max(timeoutMs, Number(group.timeoutMs || 0) || 0);
    const outcome = await runGroup(group, groupTimeout, passThroughArgs, executionOptions, reporting);
    results.push(outcome.result);
    files.push(...outcome.files);
    writeCheckpoint('in-progress');
  }
  writeCheckpoint('complete');

  const failed = results.filter((result) => !['passed', 'skipped'].includes(result.status));
  const totalDurationMs = Date.now() - suiteStartedAt;
  console.log('\n[test:ci] summary');
  for (const result of results) {
    console.log(`- ${result.id.padEnd(22, ' ')} ${result.status.padEnd(8, ' ')} ${formatDurationMs(result.durationMs)}`);
  }
  console.log(`[test:ci] total: ${formatDurationMs(totalDurationMs)} across ${results.length} group(s)`);
  if (reportPath) {
    console.log(`[test:ci] report written to ${reportPath}`);
  }
  if (failed.length > 0) {
    console.error(`[test:ci] failed in: ${failed.map((result) => result.id).join(', ')}`);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(`[test:ci] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
