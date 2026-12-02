/**
 * Behavioural tests for the import-integrity gate.
 *
 * The point is detection: a gate that passes on a broken tree is decoration.
 * These tests build real files in a temporary directory and assert the gate
 * resolves the ones that exist and reports the ones that do not.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT = path.resolve('scripts/check-import-integrity.mjs');

let root: string;

function run(): { stdout: string; exitCode: number } {
  try {
    const stdout = execFileSync('node', [SCRIPT, root], { encoding: 'utf8' });
    return { stdout, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout?: string };
    return { stdout: e.stdout ?? '', exitCode: 1 };
  }
}

/** A fresh tree per case, so one test's broken import cannot fail the next. */
function freshTree(): void {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'import-gate-'));
}

function write(rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

beforeAll(() => {
  freshTree();
});

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('import integrity gate', () => {
  it('reports a .js specifier whose .ts sibling is missing', () => {
    freshTree();
    write('src/a.ts', "import { x } from './missing.js';\n");
    const { stdout, exitCode } = run();
    expect(exitCode).toBe(1);
    expect(stdout).toContain('src/a.ts');
    expect(stdout).toContain('./missing.js');
  });

  it('accepts a .js specifier that maps to an existing .ts file', () => {
    freshTree();
    write('src/b.ts', "import { y } from './target.js';\n");
    write('src/target.ts', 'export const y = 1;\n');
    const { stdout, exitCode } = run();
    expect(exitCode).toBe(0);
    expect(stdout).not.toContain('./target.js');
  });

  it('accepts a specifier that already carries a real extension', () => {
    freshTree();
    write('src/c.ts', "import { z } from './d.ts';\n");
    write('src/d.ts', 'export const z = 2;\n');
    const { exitCode } = run();
    expect(exitCode).toBe(0);
  });

  it('resolves a directory import through its index', () => {
    freshTree();
    write('src/e.ts', "import { q } from './dir/index.js';\n");
    write('src/dir/index.ts', 'export const q = 3;\n');
    const { exitCode } = run();
    expect(exitCode).toBe(0);
  });

  it('detects a broken dynamic import', () => {
    freshTree();
    write('src/f.ts', "const m = await import('./gone.js');\n");
    const { stdout, exitCode } = run();
    expect(exitCode).toBe(1);
    expect(stdout).toContain('./gone.js');
  });

  it('ignores package specifiers rather than reporting them broken', () => {
    freshTree();
    write('src/g.ts', "import OpenAI from 'openai';\nimport { h } from '@zavorth/config/index.js';\n");
    const { exitCode } = run();
    expect(exitCode).toBe(0);
  });

  it('does not scan directories the root tsconfig excludes', () => {
    freshTree();
    write('src/ai-gateway/broken.ts', "import { n } from './nowhere.js';\n");
    const { stdout, exitCode } = run();
    expect(exitCode).toBe(0);
    expect(stdout).not.toContain('src/ai-gateway/broken.ts');
  });
});
