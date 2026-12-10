#!/usr/bin/env node
/**
 * Wave-2 hygiene ratchet (ADR-056 companion, ledger B1).
 *
 * Counts debt categories over first-party TypeScript and fails when any
 * category grows past its committed baseline. Categories are frozen from
 * the WS0/B1 counting method: tracked-style scopes (src + desktop src,
 * excluding node_modules/dist/.next, test files, and generated output).
 * Baselines only move down; lowering a category means updating its number
 * here in the same commit as the cleanup.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scanBase = process.argv[2]
  ? (path.isAbsolute(process.argv[2]) ? process.argv[2] : path.join(repoRoot, process.argv[2]))
  : repoRoot;
const scanRoots = [path.join(scanBase, 'src'), path.join(scanBase, 'apps/zavorth-desktop/src')];

const BASELINE = {
  anyType: 216,
  anyAssert: 49,
  emptyCatch: 0,
  commentOnlyCatch: 201,
  consoleProd: 260,
  phaseWave: 0,
  ptCommentLines: 127,
  mockSuccess: 0,
};

const PATTERNS = {
  anyType: /:\s*any\b/g,
  anyAssert: /\bas\s+any\b/g,
  emptyCatch: /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g,
  commentOnlyCatch: /catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*\n\s*)+\}/g,
  consoleProd: /console\.(log|warn|error)\s*\(/g,
  phaseWave: /\b(?:Phase|Wave)\s+\d+/g,
  // Fake-success claims only. Kind identifiers of the env-gated rehearsal
  // transport (mock-jsonrpc) are not success claims and stay uncounted.
  mockSuccess: /mock-access-token|availableBalance:\s*1000000|FTS5 not implemented|Mock token count|Claude SDK Stub/g,
};

const PT_ACCENT = /[ãõçáéíóúâêôàÃÕÇÁÉÍÓÚÂÊÔÀ]/;

function isExcluded(relPath) {
  const posix = relPath.split(path.sep).join('/');
  if (posix.includes('/node_modules/') || posix.includes('/dist/') || posix.includes('/.next/')) return true;
  if (/\.(test|spec)\.(ts|tsx)$/.test(posix)) return true;
  if (posix.endsWith('.d.ts')) return true;
  return false;
}

function isCliSurface(relPath) {
  const posix = relPath.split(path.sep).join('/');
  return posix.includes('/cli/') || /(?:Cli|cli)\.(ts|tsx)$/.test(posix);
}

function isI18nSurface(relPath) {
  const posix = relPath.split(path.sep).join('/');
  return posix.includes('/i18n/') || posix.includes('/dictionaries/') || posix.includes('/catalogs/');
}

function countInFile(file, counts) {
  let content;
  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  const rel = path.relative(repoRoot, file);
  for (const [kind, pattern] of Object.entries(PATTERNS)) {
    if (kind === 'consoleProd' && isCliSurface(rel)) continue;
    const matches = content.match(pattern);
    counts[kind] += matches ? matches.length : 0;
  }
  if (!isI18nSurface(rel)) {
    for (const line of content.split(/\r?\n/)) {
      if (/^\s*(?:\/\/|\*|\/\*)/.test(line) && PT_ACCENT.test(line)) {
        counts.ptCommentLines += 1;
      }
    }
  }
}

function walk(dir, counts) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.next') continue;
      walk(full, counts);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !isExcluded(full)) {
      countInFile(full, counts);
    }
  }
}

const counts = Object.fromEntries(Object.keys(BASELINE).map((key) => [key, 0]));
for (const root of scanRoots) {
  walk(root, counts);
}

let failed = false;
console.log('[wave2-hygiene] counts vs baseline:');
for (const [kind, baseline] of Object.entries(BASELINE)) {
  const actual = counts[kind];
  const ok = actual <= baseline;
  if (!ok) failed = true;
  console.log(`  [${ok ? 'OK' : 'EXCEEDED'}] ${kind}: ${actual} / baseline ${baseline}`);
}

if (failed) {
  console.error('[wave2-hygiene] FAIL: a debt category grew past its baseline. Fix the regression or (with justification) raise the baseline in this script.');
  process.exit(1);
}
console.log('[wave2-hygiene] PASS');
