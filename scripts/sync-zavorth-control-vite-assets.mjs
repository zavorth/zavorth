#!/usr/bin/env node
/**
 * Canonical Control shell asset sync.
 *
 * Source of truth: assets/zavorth-control
 *                  (the single operator surface served by the native HTTP asset service)
 * Mirror:          assets/command-center
 *
 * The retired `src/zavorth-control` and `src/ai-gateway/public` trees no longer
 * exist. This script must never recreate them: the served dashboard is the one
 * operator surface, and `assets/command-center` is a copy of it.
 *
 * `src/presentation/zavorth-control/public/zavorth-control-vite-shell` is NOT a
 * mirror: it carries no GENERATED.md, it is not byte-identical to the served
 * dashboard, and it has diverged (it still renders panels the served dashboard
 * dropped). Syncing it would silently change that presentation surface, so it
 * is deliberately left out of the mirror list.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sourceRoot = path.join(root, 'assets', 'zavorth-control');
const mirrorRoots = [
  path.join(root, 'assets', 'command-center'),
];

const requiredSourceFiles = [
  'index.html',
  'scripts/app.js',
  'scripts/pages.js',
  'scripts/runtime-bridge.js',
];

const generatedStamp = [
  '# Generated control shell',
  '',
  'This directory is a mirror of `assets/zavorth-control`, the dashboard served by',
  'the native HTTP asset service. Do not edit it by hand.',
  '',
  'Regenerate with: `node scripts/sync-zavorth-control-vite-assets.mjs`.',
  '',
].join('\n');

function assertSourceExists() {
  const missing = requiredSourceFiles.filter((file) => !fs.existsSync(path.join(sourceRoot, file)));
  if (missing.length) {
    console.error('[zavorth-control-vite-sync] missing source files');
    for (const file of missing) console.error(`- ${file}`);
    process.exit(1);
  }
}

/**
 * Copies one asset verbatim.
 *
 * Byte-for-byte, on purpose: a mirror that re-encodes line endings is no
 * longer a mirror, and the diff noise hides the dashboard changes that matter.
 */
function copyFile(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

function copyDirectory(source, target) {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath);
      continue;
    }
    if (entry.isFile()) copyFile(sourcePath, targetPath);
  }
}

function emptyDirectory(target) {
  if (!fs.existsSync(target)) return;
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const entryPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      fs.rmSync(entryPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(entryPath);
    }
  }
}

/**
 * Mirrors the served dashboard into every copy of it.
 *
 * A mirror is replaced wholesale: a stale bundle sitting next to a fresh one
 * is exactly the drift this script exists to prevent. The source is never a
 * target, so a sync cannot damage the dashboard that is actually served.
 */
function mirrorDashboardToMirrorRoots() {
  for (const mirrorRoot of mirrorRoots) {
    fs.mkdirSync(mirrorRoot, { recursive: true });
    emptyDirectory(mirrorRoot);
    copyDirectory(sourceRoot, mirrorRoot);
    fs.writeFileSync(path.join(mirrorRoot, 'GENERATED.md'), generatedStamp, 'utf8');
    console.log(`[zavorth-control-vite-sync] mirrored dashboard -> ${path.relative(root, mirrorRoot)}`);
  }
}

assertSourceExists();
mirrorDashboardToMirrorRoots();

console.log('[zavorth-control-vite-sync] source of truth: assets/zavorth-control');
console.log('[zavorth-control-vite-sync] served dashboard: assets/zavorth-control');
