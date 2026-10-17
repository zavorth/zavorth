import fs from 'fs';
import path from 'path';

/**
 * Dist freshness gate: fails when compiled output under dist/ is missing or
 * older than the newest source file under src/.
 *
 * Rationale: the shipped CLI loads runtime code from dist/. A stale dist
 * resurrects modules that were already deleted from src (for example a
 * removed optional-SDK import), crashing commands that current source has
 * fixed. A false positive (a checkout rewriting files without semantic
 * change) only costs one rebuild, so the check deliberately fails closed.
 */
const root = process.cwd();
const SOURCE_ROOT = path.join(root, 'src');
const DIST_ROOT = path.join(root, 'dist');
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const DIST_EXTENSIONS = new Set(['.js', '.d.ts']);
// Filesystem mtime granularity slack: identical timestamps count as fresh.
const MTIME_SLACK_MS = 1000;

function listFiles(dir, extensions) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') {
        continue;
      }
      files.push(...listFiles(absolute, extensions));
      continue;
    }
    if (entry.isFile() && extensions.has(path.extname(entry.name))) {
      files.push(absolute);
    }
  }
  return files;
}

function newestFile(files) {
  let newest = null;
  for (const file of files) {
    const mtimeMs = fs.statSync(file).mtimeMs;
    if (!newest || mtimeMs > newest.mtimeMs) {
      newest = { file, mtimeMs };
    }
  }
  return newest;
}

function fail(message) {
  console.error(`[dist-freshness] FAIL: ${message}`);
  process.exit(1);
}

if (process.env.ZAVORTH_DIST_FRESHNESS === 'off') {
  console.log('[dist-freshness] skipped (ZAVORTH_DIST_FRESHNESS=off)');
  process.exit(0);
}

const newestArtifact = newestFile(listFiles(DIST_ROOT, DIST_EXTENSIONS));
if (!newestArtifact) {
  fail('dist/ has no build output. Run `npm run runtime:build` before shipping or gating.');
}

const newestSource = newestFile(listFiles(SOURCE_ROOT, SOURCE_EXTENSIONS));
if (!newestSource) {
  fail(`no sources found under ${SOURCE_ROOT}; nothing to compare against dist/.`);
}

if (newestSource.mtimeMs > newestArtifact.mtimeMs + MTIME_SLACK_MS) {
  fail(
    `dist/ is stale: newest source ${path.relative(root, newestSource.file)}` +
      ` (${new Date(newestSource.mtimeMs).toISOString()}) is newer than newest dist artifact` +
      ` ${path.relative(root, newestArtifact.file)} (${new Date(newestArtifact.mtimeMs).toISOString()}).` +
      ' Run `npm run runtime:build`.',
  );
}

console.log(
  `[dist-freshness] OK: ${path.relative(root, newestArtifact.file)} is at least as new as the newest source file.`,
);
