import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveUserIsolationPreference } from '../../../../src/domain/workspace/isolation/userIsolationPreference.js';
import { IsolationPlane } from '../../../../src/domain/workspace/isolation/isolationPlane.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeCliConfig(root: string, value: unknown): string {
  fs.mkdirSync(path.join(root, '.zavorth'), { recursive: true });
  const file = path.join(root, '.zavorth', 'cli-config.json');
  fs.writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

describe('userIsolationPreference', () => {
  it('returns null without a config file', () => {
    const root = makeTempRoot('zavorth-uip-none-');
    try {
      const preference = resolveUserIsolationPreference(root);
      expect(preference.mode).toBeNull();
      expect(preference.source).toBe('none');
      expect(preference.file).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reads trust.sandboxDefault persisted by zavorth config set', () => {
    const root = makeTempRoot('zavorth-uip-file-');
    try {
      writeCliConfig(root, {
        version: 2,
        trust: { approvalMode: 'balanced', sandboxDefault: 'worktree', redactSecrets: true },
      });
      const preference = resolveUserIsolationPreference(root);
      expect(preference.mode).toBe('worktree');
      expect(preference.source).toBe('cli-config');
      expect(preference.file).toContain('cli-config.json');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects invalid values and unrelated fields', () => {
    const root = makeTempRoot('zavorth-uip-bad-');
    try {
      writeCliConfig(root, { trust: { sandboxDefault: 'yolo' } });
      expect(resolveUserIsolationPreference(root).mode).toBeNull();
      writeCliConfig(root, { sandboxDefault: 'worktree' });
      expect(resolveUserIsolationPreference(root).mode).toBeNull();
      writeCliConfig(root, { trust: { sandboxDefault: 42 } });
      expect(resolveUserIsolationPreference(root).mode).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('IsolationPlane consumes the user preference', () => {
  it('prefers an explicit option over the user config', async () => {
    const source = makeTempRoot('zavorth-uip-src-');
    const runRoot = makeTempRoot('zavorth-uip-runs-');
    try {
      writeCliConfig(source, { trust: { sandboxDefault: 'worktree' } });
      const plane = new IsolationPlane({ mode: 'copy', projectRoot: source, runRoot });
      expect(plane.resolveMode()).toBe('copy');
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
      fs.rmSync(runRoot, { recursive: true, force: true });
    }
  });

  it('resolves worktree from the user config when no explicit mode is given', () => {
    const source = makeTempRoot('zavorth-uip-wt-');
    try {
      writeCliConfig(source, { trust: { sandboxDefault: 'worktree' } });
      const plane = new IsolationPlane({ projectRoot: source });
      expect(plane.resolveMode()).toBe('worktree');
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
    }
  });

  it('keeps copy as the default without any preference', () => {
    const source = makeTempRoot('zavorth-uip-def-');
    try {
      const plane = new IsolationPlane({ projectRoot: source });
      expect(plane.resolveMode()).toBe('copy');
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
    }
  });
});
