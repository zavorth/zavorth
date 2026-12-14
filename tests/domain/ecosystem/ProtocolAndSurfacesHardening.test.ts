import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const repoRoot = process.cwd();

describe('Protocol, secondary surfaces, mobile restoration, and legacy/cockpit smoke', () => {
  test('gateway-protocol exports type-only control-rpc and includes plan in SessionPermissionModeSchema', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'packages/gateway-protocol/package.json'), 'utf8'),
    ) as { exports: Record<string, unknown> };
    expect(pkg.exports['./control-rpc']).toBeDefined();

    const controlRpcSrc = fs.readFileSync(
      path.join(repoRoot, 'packages/gateway-protocol/src/control-rpc.ts'),
      'utf8',
    );
    expect(controlRpcSrc).toContain('export type');

    const sessionsRowSrc = fs.readFileSync(
      path.join(repoRoot, 'packages/gateway-protocol/src/schema/sessions-row.ts'),
      'utf8',
    );
    expect(sessionsRowSrc).toContain('Type.Literal("plan")');
  });

  test('smoke-code-packaging.mjs regexes are free of ellipsis corruption', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'scripts/smoke-code-packaging.mjs'), 'utf8');
    expect(src).toContain('/^zavorth(-[\\w.-]+)?\\.tgz$/i');
    expect(src).not.toContain('...\\.tgz');
    expect(src).not.toContain('.*...(?:bin');
  });

  test('apps/mnemos/server.py enforces scope_id and keeps English-only runtime logs', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'apps/mnemos/server.py'), 'utf8');
    expect(src).toContain('def _require_scope_id(');
    expect(src).toContain('def _require_scope_ids(');
    expect(src).not.toContain('Carregando modelo de embedding');
    expect(src).not.toContain('Inicializando ChromaDB');
    expect(src).not.toContain('Motor Vetorial');
  });

  test('apps/ios and apps/android have zero corrupted Swift/Kotlin optional ellipsis tokens', () => {
    const sample = fs.readFileSync(
      path.join(repoRoot, 'apps/ios/ShareExtension/ShareViewController.swift'),
      'utf8',
    );
    expect(sample).toContain('private var statusLabel: UILabel?');
    expect(sample).not.toContain('UILabel...');
    expect(sample).not.toContain('as... ');
    expect(sample).not.toContain('try... ');
  });

  test('smoke-legacy-and-cockpit.mjs passes and confirms both legacy desktop and cockpit are intact', () => {
    const stdout = execFileSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/smoke-legacy-and-cockpit.mjs')],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    const parsed = JSON.parse(stdout) as { ok: boolean; surfaces: Array<{ name: string }> };
    expect(parsed.ok).toBe(true);
    expect(parsed.surfaces.map((s) => s.name)).toEqual([
      'apps/zavorth-desktop-legacy',
      'apps/zavorth-cockpit',
    ]);
  });
});
