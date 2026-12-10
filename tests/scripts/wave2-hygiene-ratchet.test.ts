/**
 * Behavioural tests for the Wave-2 hygiene ratchet.
 *
 * The guard must go red on injected debt in a fixture tree and green on the
 * real tree at or below baseline — a guard that cannot fail is decoration.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from '@jest/globals';

const SCRIPT = path.resolve('scripts/guard-wave2-hygiene.mjs');

function runGuard(root: string): { stdout: string; exitCode: number } {
  try {
    const stdout = execFileSync('node', [SCRIPT, root], { encoding: 'utf8' });
    return { stdout, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout?: string; status?: number };
    return { stdout: e.stdout ?? '', exitCode: e.status ?? 1 };
  }
}

let fixtureRoot: string | null = null;

function freshFixture(): string {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wave2-hygiene-'));
  fs.mkdirSync(path.join(fixtureRoot, 'src'), { recursive: true });
  return fixtureRoot;
}

function write(rel: string, content: string): void {
  const abs = path.join(fixtureRoot!, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

afterEach(() => {
  if (fixtureRoot) {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
    fixtureRoot = null;
  }
});

describe('guard-wave2-hygiene', () => {
  it('goes red when a fixture injects debt past baseline', () => {
    const root = freshFixture();
    // 400 typed-any occurrences in one file blows the anyType baseline (340).
    write('src/debt.ts', Array.from({ length: 400 }, (_, i) => `export const v${i}: any = ${i};`).join('\n'));

    const result = runGuard(root);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('anyType');
    expect(result.stdout).toContain('EXCEEDED');
  });

  it('goes red on an empty catch and a mock-success string', () => {
    const root = freshFixture();
    // 13 mock-success hits exceed the mockSuccess baseline (12).
    const lines = [
      'export function f() { try { return 1; } catch {} }',
      "export const token = 'mock-access-token';",
      ...Array.from({ length: 12 }, (_, i) => `export const label${i} = "mock-jsonrpc";`),
    ];
    write('src/debt.ts', lines.join('\n'));

    const result = runGuard(root);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('mockSuccess');
  });

  it('stays green on a clean fixture tree', () => {
    const root = freshFixture();
    write('src/clean.ts', 'export const value: number = 1;\nexport function ok() { return value; }\n');

    const result = runGuard(root);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('PASS');
  });

  it('keeps the real tree at or below baseline', () => {
    const result = runGuard(path.resolve('.'));
    expect(result.stdout).toContain('PASS');
    expect(result.exitCode).toBe(0);
  });
});
