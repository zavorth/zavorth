import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { executeBackendPluginInWorkerSandbox } from '../../../src/domain/ecosystem/plugins/IsolatedBackendPluginSandbox.js';
import { bootDeclarativePluginKernel } from '../../../src/domain/ecosystem/plugins/DeclarativePluginCatalog.js';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-frente6-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Frente 6: Isolated Worker Sandbox & Declarative Boot Watcher', () => {
  it('executes a clean plugin module inside worker_threads and terminates runaway plugins by timeout', async () => {
    const root = createTempDir();

    const cleanEntry = path.join(root, 'clean.mjs');
    fs.writeFileSync(
      cleanEntry,
      "export function apply(ctx) { ctx.provide('sandbox.hello', { ok: true }); }",
      'utf8',
    );

    const okResult = await executeBackendPluginInWorkerSandbox({
      entryFilePath: cleanEntry,
      pluginId: 'clean-worker-plugin',
      permissions: [],
      timeoutMs: 2_000,
    });

    expect(okResult.ok).toBe(true);
    expect(okResult.providedServices).toEqual(['sandbox.hello']);

    const hungEntry = path.join(root, 'hung.mjs');
    fs.writeFileSync(
      hungEntry,
      'export async function apply() { await new Promise(() => {}); }',
      'utf8',
    );

    const timeoutResult = await executeBackendPluginInWorkerSandbox({
      entryFilePath: hungEntry,
      pluginId: 'hung-worker-plugin',
      permissions: [],
      timeoutMs: 120,
    });

    expect(timeoutResult.ok).toBe(false);
    expect(timeoutResult.error).toContain('WORKER_TIMEOUT_EXCEEDED');
  });

  it('supports watch: true in bootDeclarativePluginKernel and tears down watcher cleanly on dispose()', () => {
    const root = createTempDir();
    const pluginsDir = path.join(root, 'plugins');
    fs.mkdirSync(pluginsDir, { recursive: true });

    const kernel = new ZavorthPluginKernel();
    const boot = bootDeclarativePluginKernel({
      kernel,
      projectRoot: root,
      profilePath: path.join(root, 'backend-plugin-profile.json'),
      watch: true,
    });

    expect(boot.snapshot.activeCount).toBeGreaterThan(0);
    boot.dispose();
    expect(kernel.getService('llm.runtime')).toBeUndefined();
  });
});
