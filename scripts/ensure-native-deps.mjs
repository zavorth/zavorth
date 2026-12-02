/**
 * ensure-native-deps — the install's self-repair step.
 *
 * A native module (better-sqlite3) needs a compiled binary, and npm's
 * install-script governance can skip compiling it on fresh installs. This
 * script is the smart, idempotent heal: when the binding is present it does
 * nothing (a no-op costs a few milliseconds); when it is missing it rebuilds
 * the module, so a non-technical user never sees a broken tree after
 * `npm install`. Wired as the root `postinstall`.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const NATIVE_MODULES = [
  {
    package: 'better-sqlite3',
    bindings: [
      'node_modules/better-sqlite3/build/Release/better_sqlite3.node',
      'node_modules/better-sqlite3/build/Debug/better_sqlite3.node',
    ],
  },
  {
    package: 'node-pty',
    bindings: [
      'node_modules/node-pty/build/Release/pty.node',
      'node_modules/node-pty/build/Debug/pty.node',
      `node_modules/node-pty/prebuilds/${process.platform}-${process.arch}/pty.node`,
    ],
  },
];

function hasBinding(relativePaths) {
  return relativePaths.some((relative) => existsSync(join(repoRoot, relative)));
}

function npmCliPath() {
  return process.platform === 'win32'
    ? join(repoRoot, 'node_modules', 'npm', 'bin', 'npm-cli.js')
    : 'npm';
}

let healed = 0;
for (const module of NATIVE_MODULES) {
  if (hasBinding(module.bindings)) {
    continue;
  }
  console.log(`[ensure-native-deps] ${module.package}: compiled binding missing - rebuilding.`);
  const args = process.platform === 'win32' ? [npmCliPath(), 'rebuild', module.package] : ['rebuild', module.package];
  const result = process.platform === 'win32'
    ? spawnSync(process.execPath, args, { stdio: 'inherit', cwd: repoRoot })
    : spawnSync('npm', args, { stdio: 'inherit', cwd: repoRoot, shell: true });
  if (result.status !== 0) {
    console.error(
      `[ensure-native-deps] ${module.package}: rebuild failed (exit ${result.status}). ` +
        `Run "npm rebuild ${module.package}" once the build tools are available.`,
    );
    process.exitCode = 1;
    continue;
  }
  if (!hasBinding(module.bindings)) {
    console.error(`[ensure-native-deps] ${module.package}: rebuild finished without producing the binding.`);
    process.exitCode = 1;
    continue;
  }
  healed += 1;
  console.log(`[ensure-native-deps] ${module.package}: binding restored.`);
}

if (healed === 0 && !process.exitCode) {
  console.log('[ensure-native-deps] all native bindings present - nothing to do.');
}
