/**
 * Behavioural tests for the parity matrix ratchet (ADR-058, Fase 0).
 *
 * The guard must go red on injected debt/schema violations in a fixture tree
 * and green on the real tree — and the committed matrix must not drift from
 * what the generator produces from the current tree.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from '@jest/globals';

const GUARD = path.resolve('scripts/guard-parity-matrix.mjs');
const GENERATOR = path.resolve('scripts/generate-parity-matrix.mjs');
const MATRIX = path.resolve('docs/migration/parity-matrix.json');

function runGuard(root: string): { stdout: string; exitCode: number } {
  try {
    const stdout = execFileSync('node', [GUARD, root], { encoding: 'utf8' });
    return { stdout, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout?: string; status?: number };
    return { stdout: e.stdout ?? '', exitCode: e.status ?? 1 };
  }
}

let fixtureRoot: string | null = null;

function freshFixture(rows: unknown[]): string {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-matrix-'));
  const dir = path.join(fixtureRoot, 'docs/migration');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'parity-matrix.json'), JSON.stringify({ rows }, null, 2), 'utf8');
  return fixtureRoot;
}

function row(id: string, state: string, successor: string | null = 'apps/zavorth-desktop/src/app/codex') {
  return { id, predecessor: `apps/zavorth-desktop-legacy/src/app/${id}`, successor, state, evidenceTest: null, note: '' };
}

afterEach(() => {
  if (fixtureRoot) {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
    fixtureRoot = null;
  }
});

describe('guard-parity-matrix', () => {
  it('goes red when missing debt exceeds baseline', () => {
    const root = freshFixture([row('a', 'missing', null), row('b', 'missing', null), row('c', 'ported')]);
    const result = runGuard(root);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('missing');
    expect(result.stdout).toContain('EXCEEDED');
  });

  it('goes red on a ported row without successor (schema)', () => {
    const root = freshFixture([row('a', 'ported', null)]);
    const result = runGuard(root);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('SCHEMA');
  });

  it('stays green on a clean fixture at baseline', () => {
    const root = freshFixture([row('a', 'missing', null), row('b', 'partial'), row('c', 'ported')]);
    const result = runGuard(root);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('PASS');
  });

  it('keeps the real tree at or below baseline', () => {
    const result = runGuard(path.resolve('.'));
    expect(result.stdout).toContain('PASS');
    expect(result.exitCode).toBe(0);
  });

  it('committed matrix matches generator output (no drift)', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-regen-'));
    try {
      const out = path.join(tmp, 'parity-matrix.json');
      execFileSync('node', [GENERATOR, '--root', path.resolve('.'), '--out', out], { encoding: 'utf8' });
      const committed = JSON.parse(fs.readFileSync(MATRIX, 'utf8')) as unknown;
      const regenerated = JSON.parse(fs.readFileSync(out, 'utf8')) as unknown;
      expect(regenerated).toEqual(committed);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
