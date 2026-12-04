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

const projectRoot = process.cwd();
const jestBin = path.join(projectRoot, 'node_modules', 'jest', 'bin', 'jest.js');
const require = createRequire(import.meta.url);
const jestConfigPath = path.join(projectRoot, 'jest.config.js');
// Passing --testPathIgnorePatterns replaces the config array, so carry the
// canonical ignores (Vitest-only gateway suites, retired desktop shells) into
// every group invocation instead of silently dropping them.
const jestConfigIgnorePatterns = fs.existsSync(jestConfigPath)
  ? require(jestConfigPath).testPathIgnorePatterns ?? []
  : [];

const ARCHIVE_GROUPS = [];

export const GROUPS = [
  {
    id: 'security',
    label: 'Security, privacy and policy contracts',
    paths: ['tests/security', 'tests/cognitive-firewall', 'tests/privacy'],
  },
  {
    id: 'api',
    label: 'Public API and gateway contracts',
    paths: ['tests/api', 'tests/gateway'],
  },
  {
    id: 'zavorth-control',
    label: 'AI gateway and zavorthControl app contracts',
    // Desktop visual suite is owned separately; keep monorepo green without apps/zavorth-desktop WIP.
    // M12.4: tests/ai-gateway restored to this group (the test:ci:ai-gateway script maps here).
    // src/ai-gateway ships Vitest-only suites for the standalone Next.js app;
    // jest.config.js ignores them so they never run in the Jest harness.
    paths: ['tests/ai-gateway', 'tests/zavorth-control', 'tests/apps', 'src/ai-gateway'],
    exclude: ['tests/apps/zavorth-desktop'],
    timeoutMs: 900_000,
  },
  {
    id: 'domain-zavorthControl',
    label: 'Domain zavorthControl surface',
    paths: ['tests/domain/surface/presentation/zavorthControl'],
  },
  {
    id: 'domain-web',
    label: 'Domain web app surface',
    paths: ['tests/domain/surface/presentation/web-app'],
  },
  {
    id: 'domain-shared',
    label: 'Shared surface commands and domain services',
    paths: [
      'tests/domain/surface/application',
      'tests/domain/surface/SharedSurfaceCommandService.tasks.test.ts',
      'tests/domain/surface/SharedSurfaceCallbackCommandPolicy.test.ts',
    ],
  },
  {
    id: 'telegram',
    label: 'Telegram channel runtime',
    // M12.1: telegram transport suites mirrored under the canonical channels tree.
    paths: ['tests/domain/channels/infrastructure/plugins/telegram'],
  },
  {
    id: 'channels',
    label: 'Channel adapters and mesh',
    // M12.1: channel suites mirrored under tests/domain/channels (telegram transport owned by its own group).
    paths: ['tests/domain/channels'],
    exclude: ['tests/domain/channels/infrastructure/plugins/telegram'],
  },
  {
    id: 'services',
    label: 'Service layer',
    paths: ['tests/services'],
    // Soft-skipped product suites may leave zero runnable files after ignore patterns.
    jestArgs: ['--passWithNoTests'],
  },
  {
    id: 'domain-services',
    label: 'Mirrored domain suites (providers, execution, memory, surface residuals and domain umbrellas)',
    // M12.3: umbrella over the tests/domain mirrors that no dedicated group owns.
    // Excluded subtrees are owned by other groups that already run on every PR:
    // channels/** -> `channels` + `telegram`; surface/presentation/zavorthControl ->
    // `domain-zavorthControl`; surface/presentation/web-app -> `domain-web`;
    // surface/application -> `domain-shared`; ecosystem/{mcp,skills,tools} -> `platform`.
    timeoutMs: 3_000_000,
    paths: ['tests/domain', 'tests/application', 'tests/presentation', 'tests/surface', 'src/domain'],
    exclude: [
      'tests/domain/channels',
      'tests/domain/surface/application',
      'tests/domain/surface/SharedSurfaceCommandService.tasks.test.ts',
      'tests/domain/surface/SharedSurfaceCallbackCommandPolicy.test.ts',
      'tests/domain/surface/presentation/zavorthControl',
      'tests/domain/surface/presentation/web-app',
      'tests/domain/ecosystem/mcp',
      'tests/domain/ecosystem/skills',
      'tests/domain/ecosystem/tools',
    ],
  },
  {
    id: 'memory',
    label: 'Memory plane contracts (scope, anchor, relevance, doctor)',
    // The plane of memory owns the isolation between projects: its contracts
    // must run on every pull request, not only on the branches that carry the
    // whole monorepo suite.
    paths: ['tests/memory'],
  },
  {
    id: 'memory-bench',
    label: 'Memory plane scale benchmarks (a hundred thousand facts)',
    // The gate of scale: it proves that a recall of the operator does not
    // grow with the plane of the operator. It runs alone because the facts it
    // seeds live in memory.
    paths: ['tests/benchmarks/memory'],
    timeoutMs: 1_200_000,
  },
  {
    id: 'runtime-agent',
    label: 'Agent runtime contracts',
    paths: ['tests/runtime/agent'],
    // Large suite (~130 files) that spawns many in-process runtimes; observed
    // wall clock ranges from ~26m idle to >40m when the host is contending
    // with parallel workloads. 50m covers the contended case without masking
    // hangs (every test keeps its own timeout).
    timeoutMs: 3_000_000,
  },
  {
    id: 'runtime-sessions',
    label: 'Runtime sessions and swarm contracts',
    paths: ['tests/runtime/sessions'],
  },
  {
    id: 'runtime-other',
    label: 'Remaining runtime contracts',
    paths: ['tests/runtime'],
    exclude: ['tests/runtime/agent', 'tests/runtime/sessions'],
  },
  {
    id: 'integration',
    label: 'Integration contracts',
    paths: ['tests/integration', 'tests/qa'],
  },
  {
    id: 'e2e',
    label: 'End-to-end contracts (slow lane, pre-push/nightly)',
    paths: ['tests/e2e'],
  },
  {
    id: 'platform',
    label: 'Platform, adapters, CLI, SDK, tools and unit tests',
    // Broad umbrella group; 40m wall clock for slow hosts.
    timeoutMs: 2_400_000,
    paths: [
      'tests/adapters',
      'tests/agents',
      'tests/bootstrap',
      'tests/capabilities',
      'tests/cli',
      'tests/config',
      'tests/contracts',
      'tests/core',
      'tests/context-engine',
      'tests/echo',
      'tests/execution',
      'tests/helpers',
      'tests/hygiene',
      'tests/infrastructure',
      'tests/lib',
      'tests/domain/ecosystem/mcp',
      'tests/monitoring',
      'tests/nodes',
      'tests/ops',
      'tests/orchestrator',
      'tests/platform',
      'tests/project-workspace',
      'tests/providers',
      'tests/scripts',
      'tests/sdk',
      'tests/domain/ecosystem/skills',
      'tests/storage',
      'tests/domain/ecosystem/tools',
      'tests/unit',
      'tests/voice',
      'tests/ReasoningEffortGovernanceMirror.test.ts',
      'tests/host.test.ts',
      'tests/actions',
      'tests/agent',
      'tests/approval-leases',
      'tests/autonomy',
      'tests/beta',
      'tests/benchmarks',
      'tests/certification',
      'tests/compose',
      'tests/desktop',
      'tests/distribution',
      'tests/docs',
      'tests/dogfood',
      'tests/harness',
      'tests/i18n',
      'tests/loop',
      'tests/lsp',
      'tests/mascot',
      'tests/plugin-sdk',
      'tests/pricing',
      'tests/search',
      'tests/shared',
      'tests/system',
      'tests/tool-runtime',
      'tests/tools',
      'tests/utils',
      'tests/workflow',
      'devtools',
      'src',
    ],
    exclude: ['tests/benchmarks/memory', 'src/ai-gateway', 'src/domain'],
  },
];

const ALL_GROUPS = [...GROUPS, ...ARCHIVE_GROUPS];

// Heavy groups run in-band with a larger heap because they boot real HTTP/SQLite
// infrastructure; e2e is the explicit pre-push/nightly slow lane. Everything else
// is a fast group suitable for a tight local feedback loop.
const HEAVY_GROUP_IDS = new Set(['runtime-agent', 'platform', 'zavorth-control', 'domain-services', 'memory-bench']);
const SLOW_LANE_GROUP_IDS = new Set(['e2e']);

export function isFastGroup(group) {
  return !HEAVY_GROUP_IDS.has(group.id) && !SLOW_LANE_GROUP_IDS.has(group.id);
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
  const requested = new Set(
    groupArg
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  );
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

function runGroup(group, timeoutMs, passThroughArgs, executionOptions) {
  const paths = existingPaths(group.paths);
  if (paths.length === 0) {
    console.log(`\n[test:ci:${group.id}] SKIPPED - no test path exists.`);
    return Promise.resolve({ id: group.id, status: 'skipped', code: 0, durationMs: 0 });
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
  const memoryRecycledGroupIds = new Set(['platform', 'domain-services']);
  const isHeavy = HEAVY_GROUP_IDS.has(group.id);
  const concurrencyArgs = isHeavy
    ? memoryRecycledGroupIds.has(group.id)
      ? ['--maxWorkers=1', '--workerIdleMemoryLimit=2048MB']
      : ['--runInBand']
    : ['--maxWorkers=50%'];
  const args = [
    jestBin,
    ...paths,
    ...ignorePatterns,
    ...(group.jestArgs || []),
    ...concurrencyArgs,
    ...buildJestExecutionArgs(executionOptions),
    '--bail=1',
    '--forceExit',
    ...passThroughArgs,
  ];
  // Services suite is large; default GitHub runners OOM under the default ~2GB heap.
  // Keep any existing NODE_OPTIONS and only add a higher heap floor when missing.
  const existingNodeOptions = String(process.env.NODE_OPTIONS || '').trim();
  const heapFloor = '--max-old-space-size=8192';
  const nodeOptions = existingNodeOptions.includes('max-old-space-size')
    ? existingNodeOptions
    : [existingNodeOptions, heapFloor].filter(Boolean).join(' ');

  const child = spawn(process.execPath, ['--experimental-vm-modules', ...args], {
    cwd: projectRoot,
    env: {
      ...process.env,
      ZAVORTH_JEST_CI_GROUP: group.id,
      NODE_OPTIONS: nodeOptions,
    },
    stdio: 'inherit',
    windowsHide: true,
  });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    // Windows ignores SIGTERM for jest worker trees; taskkill /T /F is the
    // only reliable way to stop an over-budget group before the next one.
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
  }, timeoutMs);

  return new Promise((resolve) => {
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({
        id: group.id,
        status: 'failed',
        code: 1,
        durationMs: Date.now() - startedAt,
        error: error.message,
      });
    });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      if (timedOut) {
        console.error(`[test:ci:${group.id}] TIMEOUT after ${formatDurationMs(durationMs)}.`);
        resolve({ id: group.id, status: 'timeout', code: 124, durationMs, signal });
        return;
      }
      const status = code === 0 ? 'passed' : 'failed';
      console.log(`[test:ci:${group.id}] ${status.toUpperCase()} in ${formatDurationMs(durationMs)}.`);
      resolve({ id: group.id, status, code: code ?? 1, durationMs, signal });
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
  const suiteStartedAt = Date.now();

  console.log(`\n[test:ci] running ${groups.length} group(s): ${groups.map((group) => group.id).join(', ')}`);
  if (executionOptions.changedSince) {
    console.log(`[test:ci] affected tests since merge base ${executionOptions.changedSince}`);
  }

  for (const group of groups) {
    const groupTimeout = Math.max(timeoutMs, Number(group.timeoutMs || 0) || 0);
    results.push(await runGroup(group, groupTimeout, passThroughArgs, executionOptions));
  }

  const failed = results.filter((result) => !['passed', 'skipped'].includes(result.status));
  const totalDurationMs = Date.now() - suiteStartedAt;
  console.log('\n[test:ci] summary');
  for (const result of results) {
    console.log(`- ${result.id.padEnd(22, ' ')} ${result.status.padEnd(8, ' ')} ${formatDurationMs(result.durationMs)}`);
  }
  console.log(`[test:ci] total: ${formatDurationMs(totalDurationMs)} across ${results.length} group(s)`);

  const reportPath = resolveReportPath({
    explicitPath: argValue('report'),
    reportDirectory: process.env.ZAVORTH_JEST_REPORT_DIR,
    groups: results,
    selection: executionOptions.selection,
  });
  if (reportPath) {
    const report = {
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      context: {
        workflow: process.env.GITHUB_WORKFLOW || null,
        runId: process.env.GITHUB_RUN_ID || null,
        runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
        job: process.env.GITHUB_JOB || null,
        eventName: process.env.GITHUB_EVENT_NAME || null,
        sha: process.env.GITHUB_SHA || null,
      },
      totalDurationMs,
      selection: executionOptions.selection,
      groups: results.map((result) => ({
        id: result.id,
        lane: isFastGroup(result) ? 'fast' : 'slow',
        status: result.status,
        durationMs: result.durationMs,
      })),
    };
    const absoluteReportPath = path.resolve(projectRoot, reportPath);
    fs.mkdirSync(path.dirname(absoluteReportPath), { recursive: true });
    fs.writeFileSync(absoluteReportPath, `${JSON.stringify(report, null, 2)}\n`);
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
