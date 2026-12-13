/**
 * Desktop dependency-direction guard (ADR-058 Fase 5): the real tree passes
 * at baseline, and a fixture that adds a presentation -> node: import fails.
 */
import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const guardSource = path.join(repoRoot, 'scripts/guard-desktop-boundaries.mjs');

function runGuard(): { status: number; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [guardSource], { cwd: repoRoot, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function freshFixture(presentationSource: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-boundaries-fixture-'));
  const scriptsDir = path.join(root, 'scripts');
  const srcDir = path.join(root, 'apps/zavorth-desktop/src/presentation');
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(srcDir, { recursive: true });
  fs.copyFileSync(guardSource, path.join(scriptsDir, 'guard-desktop-boundaries.mjs'));
  fs.writeFileSync(path.join(srcDir, 'Panel.tsx'), presentationSource, 'utf8');
  return root;
}

function runFixtureGuard(root: string): { status: number } {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/guard-desktop-boundaries.mjs')], {
    cwd: root,
    encoding: 'utf8',
  });
  return { status: result.status ?? 1 };
}

describe('guard-desktop-boundaries', () => {
  it('stays green on the real tree at baseline', () => {
    const result = runGuard();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('[desktop-boundaries] PASS');
  });

  it('passes a clean fixture', () => {
    const root = freshFixture("import { useTranslator } from '@zavorth/ui';\nexport const x = useTranslator;\n");
    expect(runFixtureGuard(root).status).toBe(0);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('fails when presentation imports a node builtin', () => {
    const root = freshFixture("import fs from 'node:fs';\nexport const read = fs.readFileSync;\n");
    expect(runFixtureGuard(root).status).toBe(1);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
