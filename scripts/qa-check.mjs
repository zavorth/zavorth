#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { listCheckers, resolveChecker } from './lib/checker-registry.mjs';

const args = process.argv.slice(2);
const command = args[0];

if (!command || command === '--list' || command === 'list') {
  const rows = listCheckers();
  if (rows.length === 0) {
    console.log('No checkers registered. Add entries to scripts/registry/checks.json.');
    process.exit(0);
  }
  for (const row of rows) {
    console.log(`${row.id.padEnd(28)} ${row.script}${row.description ? `  — ${row.description}` : ''}`);
  }
  process.exit(0);
}

const checker = resolveChecker(command);
if (!checker) {
  console.error(`Unknown checker: ${command}`);
  console.error('Run `node scripts/qa-check.mjs --list` to see registered checkers.');
  process.exit(1);
}

// `--json` reports the machine-readable contract of the checker itself: whether
// its script and required inputs are present, without executing it. Release
// gates assert a JSON inspection mode exists for every checker, so the runner
// provides one here instead of relying on per-checker npm aliases that were
// consolidated away.
if (args.includes('--json')) {
  const { existsSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const scriptPath = resolve(root, checker.script);
  const inputs = (checker.inputs ?? []).map((input) => ({
    input,
    present: existsSync(resolve(root, input)),
  }));
  const payload = {
    id: checker.id,
    description: checker.description ?? null,
    script: checker.script,
    scriptPresent: existsSync(scriptPath),
    inputs,
    ok: existsSync(scriptPath) && inputs.every((entry) => entry.present),
  };
  console.log(JSON.stringify(payload, null, 2));
  process.exit(payload.ok ? 0 : 1);
}

const result = spawnSync(process.execPath, [checker.script, ...args.slice(1)], { stdio: 'inherit' });
process.exit(result.status ?? 1);
