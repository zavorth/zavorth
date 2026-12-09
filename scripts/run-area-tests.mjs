#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS } from './test-governance/groups.mjs';
import { resolveJestBinary } from './test-governance/jest-bin.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jestBin = resolveJestBinary(repoRoot);

/**
 * Granular slices extracted from the broad `platform` and `domain-services`
 * Jest buckets so developers can test a single domain without saturating CPU/RAM.
 */
const JEST_AREA_SLICES = [
  { id: 'cli', label: 'CLI command surface and parser tests', paths: ['tests/cli'] },
  { id: 'i18n', label: 'Localization and i18n service tests', paths: ['tests/i18n'] },
  { id: 'sdk', label: 'SDK and plugin-sdk contract tests', paths: ['tests/sdk', 'tests/plugin-sdk'] },
  { id: 'ecosystem', label: 'Ecosystem kernel, MCP, skills and tools', paths: ['tests/domain/ecosystem'] },
  { id: 'adapters', label: 'External adapters tests', paths: ['tests/adapters'] },
  { id: 'agents', label: 'Agent definitions and swarm specs', paths: ['tests/agents', 'tests/agent'] },
  { id: 'voice', label: 'Voice and audio pipeline tests', paths: ['tests/voice'] },
  { id: 'workflow', label: 'Workflow orchestration tests', paths: ['tests/workflow'] },
  { id: 'providers', label: 'LLM provider adapter tests', paths: ['tests/providers'] },
  { id: 'execution', label: 'Execution loop and runtime tools', paths: ['tests/execution'] },
  { id: 'storage', label: 'Storage and persistence tests', paths: ['tests/storage'] },
  { id: 'governance', label: 'Governance, approvals and policy', paths: ['tests/domain/governance'] },
];

const WORKSPACE_AREAS = [
  {
    id: 'core',
    label: 'Shared core package (@zavorth/core via Vitest)',
    runner: 'vitest',
    cwd: 'packages/zavorth-core',
    extraArgs: [],
  },
  {
    id: 'ui',
    label: 'Shared UI package (@zavorth/ui via Vitest)',
    runner: 'vitest',
    cwd: 'packages/zavorth-ui',
    extraArgs: ['--configLoader', 'runner'],
  },
  {
    id: 'desktop',
    label: 'Desktop application (apps/zavorth-desktop via Vitest)',
    runner: 'vitest',
    cwd: 'apps/zavorth-desktop',
    extraArgs: [],
  },
  {
    id: 'code-cli',
    label: 'Code CLI package (packages/code/cli via Bun)',
    runner: 'bun',
    cwd: 'packages/code/cli',
    extraArgs: [],
  },
];

function buildAreaCatalog() {
  const entries = new Map();
  for (const group of GROUPS) {
    entries.set(group.id, {
      id: group.id,
      label: group.label,
      kind: 'jest-group',
      lane: group.lane || 'fast',
    });
  }
  for (const slice of JEST_AREA_SLICES) {
    entries.set(slice.id, {
      id: slice.id,
      label: slice.label,
      kind: 'jest-slice',
      lane: 'fast',
      paths: slice.paths,
    });
  }
  for (const workspace of WORKSPACE_AREAS) {
    entries.set(workspace.id, {
      ...workspace,
      kind: workspace.runner,
      lane: workspace.id === 'desktop' ? 'medium' : 'fast',
    });
  }
  return entries;
}

function parseOptions(argv) {
  let list = false;
  let lite = process.env.ZAVORTH_LOW_MEM === '1';
  let changed = false;
  const requestedAreas = [];

  for (const arg of argv) {
    if (arg === '--list' || arg === '-l') {
      list = true;
    } else if (arg === '--lite') {
      lite = true;
    } else if (arg === '--changed') {
      changed = true;
    } else if (arg.startsWith('--area=')) {
      requestedAreas.push(...arg.slice('--area='.length).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (!arg.startsWith('-')) {
      requestedAreas.push(...arg.split(',').map((s) => s.trim()).filter(Boolean));
    }
  }

  return { list, lite, changed, requestedAreas };
}

function runCommand(command, args, cwd, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32' && !command.endsWith('node.exe'),
      windowsHide: true,
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

async function runArea(entry, options) {
  const env = { ...process.env };
  if (options.lite) {
    env.ZAVORTH_LOW_MEM = '1';
    env.ZAVORTH_TEST_WORKERS = '1';
    env.NODE_OPTIONS = env.NODE_OPTIONS?.includes('max-old-space-size')
      ? env.NODE_OPTIONS
      : [env.NODE_OPTIONS, '--max-old-space-size=2048'].filter(Boolean).join(' ');
  }

  console.log(`\n[test:area:${entry.id}] (${entry.kind}${options.lite ? ', lite' : ''}) ${entry.label}`);

  if (entry.kind === 'jest-group') {
    const args = [path.join(repoRoot, 'scripts', 'run-jest-ci-groups.mjs'), `--group=${entry.id}`];
    if (options.lite) args.push('--lite');
    if (options.changed) args.push('--onlyChanged', '--passWithNoTests');
    return runCommand(process.execPath, args, repoRoot, env);
  }

  if (entry.kind === 'jest-slice') {
    const validPaths = entry.paths.filter((p) => fs.existsSync(path.join(repoRoot, p)));
    if (validPaths.length === 0) {
      console.log(`[test:area:${entry.id}] SKIPPED (no matching paths).`);
      return 0;
    }
    const args = [
      '--experimental-vm-modules',
      jestBin,
      ...validPaths,
      options.lite ? '--runInBand' : '--maxWorkers=50%',
      '--bail=1',
      '--passWithNoTests',
    ];
    if (options.lite) {
      args.push('--workerIdleMemoryLimit=512MB');
    }
    if (options.changed) {
      args.push('--onlyChanged');
    }
    return runCommand(process.execPath, args, repoRoot, env);
  }

  if (entry.kind === 'vitest') {
    const targetDir = path.join(repoRoot, entry.cwd);
    const vitestBin = path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');
    const args = [vitestBin, 'run', ...entry.extraArgs];
    if (options.lite) {
      args.push('--maxWorkers=1', '--no-file-parallelism');
    }
    if (options.changed) {
      args.push('--changed');
    }
    return runCommand(process.execPath, args, targetDir, env);
  }

  if (entry.kind === 'bun') {
    const targetDir = path.join(repoRoot, entry.cwd);
    return runCommand('bun', ['test'], targetDir, env);
  }

  return 1;
}

async function main() {
  const catalog = buildAreaCatalog();
  const options = parseOptions(process.argv.slice(2));

  if (options.list || options.requestedAreas.length === 0) {
    console.log('Available test areas (run with `npm run test:area -- <area> [--lite] [--changed]`):\n');
    for (const entry of catalog.values()) {
      console.log(`  ${entry.id.padEnd(22, ' ')} [${entry.kind.padEnd(10, ' ')}] ${entry.label}`);
    }
    if (!options.list && options.requestedAreas.length === 0) {
      process.exitCode = 1;
    }
    return;
  }

  for (const areaId of options.requestedAreas) {
    const entry = catalog.get(areaId);
    if (!entry) {
      console.error(`[test:area] Unknown area "${areaId}". Run \`npm run test:area:list\` to see valid areas.`);
      process.exitCode = 1;
      return;
    }
    const exitCode = await runArea(entry, options);
    if (exitCode !== 0) {
      process.exitCode = exitCode;
      return;
    }
  }
}

void main();
