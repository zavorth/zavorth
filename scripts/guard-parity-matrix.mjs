#!/usr/bin/env node
/**
 * Parity matrix ratchet (ADR-058, Fase 0).
 *
 * Validates docs/migration/parity-matrix.json schema and fails when the
 * number of surfaces without a verified successor (missing) or without an
 * evidence test (partial) grows past the committed baselines. Lowering a
 * category means regenerating the matrix (scripts/generate-parity-matrix.mjs)
 * and updating the baseline here in the same commit as the cleanup.
 *
 * 2026-12-14 (deep audit §5.1): the matrix now enumerates the legacy electron
 * functional prefixes, the flat lib/store/components groups, and the cockpit
 * ui/src internals that were previously invisible. Those groups are `partial`
 * by design until they receive item-by-item evidence; the partial baseline
 * moved from 1 to 55 with that justification. MIN_ROWS is a coverage floor so
 * a future regeneration cannot delete internal rows to make the counts green.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scanBase = process.argv[2]
  ? (path.isAbsolute(process.argv[2]) ? process.argv[2] : path.join(repoRoot, process.argv[2]))
  : repoRoot;
const matrixPath = path.join(scanBase, 'docs/migration/parity-matrix.json');

const BASELINE = {
  missing: 0,
  // Deep audit §5.1: internal clusters are explicit and honestly partial.
  partial: 55,
};
const MIN_ROWS = 233;

const VALID_STATES = new Set(['ported', 'partial', 'missing', 'not-applicable']);

let matrix;
try {
  matrix = JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
} catch (error) {
  console.error(`[parity-matrix] FAIL: cannot read ${matrixPath}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const problems = [];
if (!Array.isArray(matrix.rows)) {
  problems.push('matrix.rows is not an array');
}
const rows = Array.isArray(matrix.rows) ? matrix.rows : [];
const seen = new Set();
const counts = { ported: 0, partial: 0, missing: 0, 'not-applicable': 0 };
for (const row of rows) {
  if (!row || typeof row !== 'object') {
    problems.push('row is not an object');
    continue;
  }
  if (typeof row.id !== 'string' || !row.id) problems.push(`row missing id: ${JSON.stringify(row).slice(0, 80)}`);
  if (seen.has(row.id)) problems.push(`duplicate row id: ${row.id}`);
  seen.add(row.id);
  if (typeof row.predecessor !== 'string' || !row.predecessor) problems.push(`row ${row.id} missing predecessor`);
  if (!VALID_STATES.has(row.state)) problems.push(`row ${row.id} has invalid state: ${String(row.state)}`);
  else counts[row.state] += 1;
  if ((row.state === 'ported' || row.state === 'partial') && (typeof row.successor !== 'string' || !row.successor)) {
    problems.push(`row ${row.id} is ${row.state} but has no successor`);
  }
}

let failed = problems.length > 0;
const enforceCoverageFloor = !process.argv[2];
if (enforceCoverageFloor && rows.length < MIN_ROWS) {
  failed = true;
  console.log(`  [FLOOR] total rows: ${rows.length} / minimum ${MIN_ROWS}`);
}
console.log('[parity-matrix] counts vs baseline:');
for (const [kind, baseline] of Object.entries(BASELINE)) {
  const actual = counts[kind];
  const ok = actual <= baseline;
  if (!ok) failed = true;
  console.log(`  [${ok ? 'OK' : 'EXCEEDED'}] ${kind}: ${actual} / baseline ${baseline}`);
}
console.log(`  [INFO] ported: ${counts.ported}, not-applicable: ${counts['not-applicable']}, total rows: ${rows.length}`);

for (const problem of problems) {
  console.log(`  [SCHEMA] ${problem}`);
}

if (failed) {
  console.error('[parity-matrix] FAIL: parity debt grew past baseline or matrix schema is invalid. Regenerate with scripts/generate-parity-matrix.mjs after fixing the predecessor tree.');
  process.exit(1);
}
console.log('[parity-matrix] PASS');
