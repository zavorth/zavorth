#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * App/package test runner
 *
 * The monorepo has test runners beyond the root Jest groups: Vitest apps and a
 * Bun package. Their readiness varies (missing deps, broken config), so this
 * runner inspects each target before running and reports the ones that are not
 * runnable instead of failing the whole invocation.
 *
 * --list prints the inventory without executing any test (cheap, safe to run
 * anytime). --app=<id> restricts the run to a single target.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const APP_TEST_TARGETS = [
  {
    id: 'desktop',
    label: 'Desktop (Vitest renderer + contracts)',
    cwd: 'apps/zavorth-desktop',
    configFile: 'vitest.config.ts',
    testScript: 'test',
    runner: 'npm',
  },
  {
    id: 'desktop-legacy',
    label: 'Desktop legacy (archived; Vitest ui + electron projects)',
    cwd: 'apps/zavorth-desktop-legacy',
    configFile: 'vitest.config.ts',
    testScript: 'test',
    runner: 'npm',
    // The codebase is preserved for reference only; its suites still target
    // paths removed by the desktop migration, so it is opt-in via --app.
    archived: true,
  },
  {
    id: 'cockpit',
    label: 'Cockpit (Vitest project matrix)',
    cwd: 'apps/zavorth-cockpit',
    configFile: 'vitest.config.ts',
    testScript: 'test',
    runner: 'npm',
    // The Vitest root config re-exports ./test/vitest/vitest.config.ts; when that
    // directory is absent the matrix cannot load, so the target is reported as
    // not runnable instead of producing a confusing Vitest crash.
    requiredPaths: ['test/vitest'],
  },
  {
    id: 'code-cli',
    label: 'packages/code/cli (Bun test)',
    cwd: 'packages/code/cli',
    configFile: null,
    testScript: 'test',
    runner: 'bun',
  },
];

function argValue(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : null;
}

function hasArg(name) {
  return process.argv.includes(`--${name}`);
}

function readPackageScripts(root, cwd) {
  const packageJsonPath = path.join(root, cwd, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).scripts || {};
  } catch {
    return null;
  }
}

function hasLocalBinary(root, cwd, binary) {
  return fs.existsSync(path.join(root, cwd, 'node_modules', '.bin', binary));
}

export function inspectTarget(target, root = repoRoot) {
  const scripts = readPackageScripts(root, target.cwd);
  if (!scripts || !scripts[target.testScript]) {
    return { ...target, runnable: false, reason: `no "${target.testScript}" script in ${target.cwd}/package.json` };
  }
  if (target.configFile && !fs.existsSync(path.join(root, target.cwd, target.configFile))) {
    return { ...target, runnable: false, reason: `missing ${target.configFile}` };
  }
  for (const requiredPath of target.requiredPaths || []) {
    if (!fs.existsSync(path.join(root, target.cwd, requiredPath))) {
      return { ...target, runnable: false, reason: `missing ${requiredPath}/ (Vitest project matrix cannot load)` };
    }
  }
  if (target.runner === 'npm' && !hasLocalBinary(root, target.cwd, 'vitest') && !hasLocalBinary(root, '.', 'vitest')) {
    return { ...target, runnable: false, reason: 'vitest not installed (run npm install in this app)' };
  }
  return { ...target, runnable: true };
}

export function inspectTargets(targets, root = repoRoot) {
  return targets.map((target) => inspectTarget(target, root));
}

function listTargets(targets) {
  console.log('======================================================');
  console.log('   APP/PACKAGE TEST RUNNERS (outside root Jest groups)');
  console.log('======================================================');
  for (const target of targets) {
    const status = target.runnable ? '[ready]' : '[blocked]';
    console.log(`${status} ${target.id.padEnd(16, ' ')} ${target.label}`);
    console.log(`         ${target.cwd}`);
    if (!target.runnable) {
      console.log(`         reason: ${target.reason}`);
    }
  }
}

export function resolveTargetExecution(target) {
  return {
    command: target.runner === 'bun' ? 'bun' : 'npm',
    args: target.runner === 'bun' ? ['test'] : ['run', target.testScript],
    cwd: path.join(repoRoot, target.cwd),
  };
}

export function getSelectionError(selected, requestedApp, availableTargets = APP_TEST_TARGETS) {
  if (requestedApp && selected.length === 0) {
    return `Unknown app: ${requestedApp}. Available: ${availableTargets.map((target) => target.id).join(', ')}`;
  }
  if (requestedApp && selected.every((target) => !target.runnable)) {
    return `App "${requestedApp}" is not runnable: ${selected[0].reason}`;
  }
  return null;
}

function runTarget(target) {
  return new Promise((resolve) => {
    const { command, args, cwd } = resolveTargetExecution(target);
    console.log(`\n[test:apps:${target.id}] ${target.label}`);
    console.log(`[test:apps:${target.id}] ${command} ${args.join(' ')}`);
    const startedAt = Date.now();
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    child.on('error', (error) => {
      resolve({ id: target.id, status: 'failed', durationMs: Date.now() - startedAt, error: error.message });
    });
    child.on('exit', (code) => {
      resolve({
        id: target.id,
        status: code === 0 ? 'passed' : 'failed',
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

async function main() {
  const appArg = argValue('app');
  const inspected = inspectTargets(APP_TEST_TARGETS);
  const selected = appArg
    ? inspected.filter((target) => target.id === appArg)
    : inspected.filter((target) => !target.archived);
  const selectionError = getSelectionError(selected, appArg);
  if (selectionError && selected.length === 0) {
    console.error(selectionError);
    process.exitCode = 1;
    return;
  }

  if (hasArg('list')) {
    listTargets(selected);
    return;
  }

  if (selectionError) {
    console.error(selectionError);
    process.exitCode = 1;
    return;
  }

  const runnable = selected.filter((target) => target.runnable);
  const blocked = selected.filter((target) => !target.runnable);
  for (const target of blocked) {
    console.log(`[test:apps:${target.id}] SKIPPED - ${target.reason}`);
  }
  if (runnable.length === 0) {
    console.log('\n[test:apps] no runnable app tests (see --list for the inventory).');
    return;
  }

  const results = [];
  for (const target of runnable) {
    results.push(await runTarget(target));
  }

  console.log('\n[test:apps] summary');
  for (const result of results) {
    console.log(`- ${result.id.padEnd(16, ' ')} ${result.status} (${Math.round(result.durationMs / 1000)}s)`);
  }
  if (results.some((result) => result.status !== 'passed')) {
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(`[test:apps] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
