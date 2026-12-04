#!/usr/bin/env node
/**
 * @file scripts/provenance-ratchet.mjs
 *
 * Provenance Ratchet — proves that the shared surfaces are our own work.
 *
 * The house rule is *analisar → aplicar da nossa própria forma → provar*. This
 * gate is the proof: it compares the surfaces we authored against the
 * reference repositories we learned from, and fails when a file carries a
 * block of a reference verbatim.
 *
 * The metric is a **contiguous run**, not a ratio of identical lines. Two
 * files that both declare `transform: translateY(0)` or both open a
 * `::-webkit-scrollbar-thumb` selector share language boilerplate, not
 * authorship. A copy leaves a *block*: the same lines, the same order, next
 * to each other. So the gate looks for runs and ignores scattered overlap.
 *
 * The comparison is inverted on purpose. The reference repositories hold
 * millions of lines, so indexing them would cost gigabytes; instead the
 * surfaces we authored are indexed, and every reference file is streamed
 * against that small index.
 *
 * The threshold only rises via --update-baseline (monotonic ratchet,
 * identical to agnostic-ratchet and env-boundary-ratchet).
 *
 * Exit codes:
 *   0 = every surface is an original rewrite
 *   1 = a surface carries a verbatim block of a reference
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'provenance-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.html'];
const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  'coverage',
  '.next',
  '__pycache__',
  'vendor',
  '.venv',
  'venv',
  '.tox',
  '.pytest_cache',
  '.mypy_cache',
]);

/** A line shorter than this carries no enough meaning to be evidence. */
const MIN_SIGNIFICANT_LENGTH = 24;

/** Reference files longer than this are generated artefacts, not authorship. */
const MAX_REFERENCE_FILE_LINES = 4000;

/** Consecutive significant lines that make a block count as copied. */
let windowSize = 8;

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing provenance ratchet configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

/** Resolves a reference root against the workspace that holds the siblings. */
function resolveReferenceRoot(referenceRoot) {
  if (path.isAbsolute(referenceRoot)) return referenceRoot;
  if (process.env.ZAVORTH_WORKSPACE_ROOT) {
    return path.resolve(process.env.ZAVORTH_WORKSPACE_ROOT, referenceRoot);
  }
  const defaultSibling = path.resolve(repoRoot, '..', referenceRoot);
  if (fs.existsSync(defaultSibling)) return defaultSibling;
  const worktreeSibling = path.resolve(repoRoot, '../../Projetos', referenceRoot);
  if (fs.existsSync(worktreeSibling)) return worktreeSibling;
  return defaultSibling;
}

function walk(dir, extensions, ignoredDirectories) {
  const files = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) continue;
      files.push(...walk(full, extensions, ignoredDirectories));
      continue;
    }
    if (!entry.isFile()) continue;
    if (!extensions.some((extension) => entry.name.endsWith(extension))) continue;
    if (/\.(test|spec|mock)\./.test(entry.name)) continue;
    files.push(full);
  }

  return files;
}

/** Decides whether a line carries enough meaning to be evidence. */
function isSignificant(line) {
  const trimmed = line.trim();
  if (trimmed.length < MIN_SIGNIFICANT_LENGTH) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('*')) return false;
  if (trimmed.startsWith('/*')) return false;
  if (trimmed.startsWith('<!--')) return false;
  if (!/[a-zA-Z]/.test(trimmed)) return false;
  return true;
}

/** The significant lines of a source file, in order. */
function significantLines(content) {
  const lines = [];
  for (const line of content.split(/\r?\n/)) {
    if (isSignificant(line)) lines.push(line.trim());
  }
  return lines;
}

/** FNV-1a over the bytes of a string, as an unsigned 32-bit integer. */
function hashLine(line) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < line.length; index += 1) {
    hash ^= line.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * The hash of a window of consecutive lines.
 *
 * The hash is a rolling polynomial over the per-line hashes, so a reference
 * file is hashed once per line instead of once per window. A collision is
 * possible, so every hit is verified against the actual lines.
 */
function windowHash(lineHashes, start) {
  let hash = 0;
  for (let offset = 0; offset < windowSize; offset += 1) {
    hash = (hash + Math.imul(lineHashes[start + offset], 0x9e3779b1)) >>> 0;
    hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  }
  return hash;
}

/** Indexes the surfaces we authored by the hash of every window they hold. */
function buildOwnIndex(config) {
  const index = new Map();
  const files = [];

  for (const scanRoot of config.scanDirs) {
    const absoluteRoot = path.join(repoRoot, scanRoot);
    if (!fs.existsSync(absoluteRoot)) continue;

    for (const file of walk(absoluteRoot, SOURCE_EXTENSIONS, IGNORED_DIRECTORIES)) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = significantLines(content);
      if (lines.length === 0) continue;

      const record = {
        file: toPosix(path.relative(repoRoot, file)),
        lines,
        longestRun: 0,
        match: null,
      };
      files.push(record);

      const lineHashes = lines.map(hashLine);
      for (let start = 0; start + windowSize <= lines.length; start += 1) {
        const key = windowHash(lineHashes, start);
        const bucket = index.get(key);
        if (bucket) bucket.push({ record, start });
        else index.set(key, [{ record, start }]);
      }
    }
  }

  return { index, files };
}

/** Extends a verified window backwards and forwards to find the whole block. */
function extendRun(ownLines, ownStart, referenceLines, referenceStart, size) {
  let before = 0;
  while (
    ownStart - before - 1 >= 0 &&
    referenceStart - before - 1 >= 0 &&
    ownLines[ownStart - before - 1] === referenceLines[referenceStart - before - 1]
  ) {
    before += 1;
  }

  let after = 0;
  while (
    ownStart + size + after < ownLines.length &&
    referenceStart + size + after < referenceLines.length &&
    ownLines[ownStart + size + after] === referenceLines[referenceStart + size + after]
  ) {
    after += 1;
  }

  return size + before + after;
}

/** Streams every reference file against the small index of our own surfaces. */
function compareReferences(config, ownIndex) {
  let scannedFiles = 0;
  let skippedFiles = 0;

  for (const reference of config.references) {
    const root = resolveReferenceRoot(reference.root);
    if (!fs.existsSync(root)) {
      console.error(`[provenance] Reference repository is missing: ${toPosix(root)}`);
      console.error('[provenance] Set ZAVORTH_WORKSPACE_ROOT to the folder that holds the sibling repositories.');
      process.exit(1);
    }

    for (const file of walk(root, SOURCE_EXTENSIONS, IGNORED_DIRECTORIES)) {
      let content;
      try {
        content = fs.readFileSync(file, 'utf8');
      } catch {
        continue;
      }

      const lines = significantLines(content);
      if (lines.length > MAX_REFERENCE_FILE_LINES) {
        skippedFiles += 1;
        continue;
      }
      if (lines.length < windowSize) continue;
      scannedFiles += 1;

      const lineHashes = lines.map(hashLine);
      for (let start = 0; start + windowSize <= lines.length; start += 1) {
        const bucket = ownIndex.get(windowHash(lineHashes, start));
        if (!bucket) continue;

        for (const candidate of bucket) {
          const ownLines = candidate.record.lines;
          let matches = true;
          for (let offset = 0; offset < windowSize; offset += 1) {
            if (ownLines[candidate.start + offset] !== lines[start + offset]) {
              matches = false;
              break;
            }
          }
          if (!matches) continue;

          const run = extendRun(ownLines, candidate.start, lines, start, windowSize);
          if (run > candidate.record.longestRun) {
            candidate.record.longestRun = run;
            candidate.record.match = {
              referenceId: reference.id,
              referenceFile: toPosix(path.relative(root, file)),
            };
          }
        }
      }
    }
  }

  return { scannedFiles, skippedFiles };
}

function run() {
  const config = loadConfig();
  windowSize = config.minContiguousRun;

  if (!Number.isInteger(windowSize) || windowSize < 2) {
    console.error('[provenance] minContiguousRun must be an integer of at least 2.');
    process.exit(1);
  }

  const { index, files } = buildOwnIndex(config);
  const { scannedFiles, skippedFiles } = compareReferences(config, index);

  const offenders = files
    .filter((record) => record.longestRun > 0)
    .sort((a, b) => b.longestRun - a.longestRun);
  const failures = offenders.filter((record) => record.longestRun >= windowSize);

  if (updateBaseline) {
    if (failures.length > 0) {
      console.error('[provenance] REFUSING baseline update: the tree still carries verbatim blocks.');
      for (const failure of failures) {
        console.error(`  - ${failure.file}: ${failure.longestRun} consecutive lines match ${failure.match.referenceId}`);
      }
      console.error('Rewrite the offending surface, then run --update-baseline again.');
      process.exit(1);
    }

    const longest = offenders.length === 0 ? 0 : offenders[0].longestRun;
    const nextThreshold = Math.max(windowSize, longest + 1);
    config.minContiguousRun = nextThreshold;
    config.updatedAt = new Date().toISOString();
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    console.log(`[provenance] Threshold raised to ${nextThreshold} consecutive lines.`);
    console.log('[provenance] The ratchet never lowers the bar.');
    process.exit(0);
  }

  if (jsonOutput) {
    console.log(
      JSON.stringify(
        { passed: failures.length === 0, threshold: windowSize, scannedFiles, skippedFiles, failures, files },
        null,
        2,
      ),
    );
    process.exit(failures.length === 0 ? 0 : 1);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI PROVENANCE RATCHET');
  console.log('======================================================\n');

  console.log(`Surfaces compared: ${files.length}`);
  console.log(`Reference files streamed: ${scannedFiles} (${skippedFiles} generated files skipped)`);
  console.log(`Verbatim block threshold: ${windowSize} consecutive significant lines`);
  console.log('');

  for (const offender of offenders.slice(0, 10)) {
    const state = offender.longestRun >= windowSize ? 'FAIL' : 'OK';
    console.log(
      `  [${state}] run ${String(offender.longestRun).padStart(3)} lines  ${offender.file}` +
        (offender.match ? ` -> ${offender.match.referenceId}` : ''),
    );
  }

  if (failures.length > 0) {
    console.error('\n[provenance] CI FAILURE: a surface carries a verbatim block of a reference.');
    console.error('Invariant: every surface is analysed, rewritten in our own form, and then proven.\n');
    for (const failure of failures) {
      console.error(
        `  - ${failure.file}: ${failure.longestRun} consecutive lines match ${failure.match.referenceId}`,
      );
      console.error(`    reference: ${failure.match.referenceFile}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('\n[provenance] PASS: every surface is an original rewrite.\n');
  process.exit(0);
}

run();
