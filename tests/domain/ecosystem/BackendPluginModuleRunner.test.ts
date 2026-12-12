import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  mountValidatedDiskPluginAsync,
  reloadDiskPluginFromDiskAsync,
} from '../../../src/domain/ecosystem/plugins/BackendPluginModuleRunner.js';
import { mountDiskPluginsOnKernel } from '../../../src/domain/ecosystem/plugins/DiskPluginKernelLoader.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-frente2-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Frente 2: Real Backend Disk Plugin Runner, Capability Isolation & Hot-Reload', () => {
  it('executes real backend.entry ESM apply(ctx), runs disposer on disable, and hot-reloads updated code', async () => {
    const root = createTempDir();
    const pluginDir = path.join(root, 'plugins', 'greeter-backend');
    fs.mkdirSync(pluginDir, { recursive: true });

    const markerFile = path.join(pluginDir, 'disposed.txt');
    fs.writeFileSync(
      path.join(pluginDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'greeter-backend',
        name: 'Greeter Backend',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
        backend: { entry: 'index.mjs' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      [
        "import fs from 'node:fs';",
        "import path from 'node:path';",
        'export function apply(ctx) {',
        "  ctx.provide('greeter.service', { version: 'v1', greet: (n) => 'hello-v1-' + n });",
        '  return () => {',
        `    fs.writeFileSync(${JSON.stringify(markerFile)}, 'disposed-v1', 'utf8');`,
        '  };',
        '}',
      ].join('\n'),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const mounted = await mountValidatedDiskPluginAsync(pluginDir, kernel);
    expect(mounted.ok).toBe(true);

    const svc1 = kernel.getService<{ version: string; greet: (n: string) => string }>('greeter.service');
    expect(svc1?.version).toBe('v1');
    expect(svc1?.greet('zavorth')).toBe('hello-v1-zavorth');

    // Update index.mjs on disk and hot-reload via reloadDiskPluginFromDiskAsync
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      [
        'export function apply(ctx) {',
        "  ctx.provide('greeter.service', { version: 'v2', greet: (n) => 'hello-v2-' + n });",
        '}',
      ].join('\n'),
      'utf8',
    );

    const reloaded = await reloadDiskPluginFromDiskAsync(pluginDir, kernel);
    expect(reloaded.ok).toBe(true);
    // Disposer from v1 must have executed during reload teardown
    expect(fs.readFileSync(markerFile, 'utf8')).toBe('disposed-v1');

    const svc2 = kernel.getService<{ version: string; greet: (n: string) => string }>('greeter.service');
    expect(svc2?.version).toBe('v2');
    expect(svc2?.greet('zavorth')).toBe('hello-v2-zavorth');

    kernel.disable('zavorth.plugin.greeter-backend');
    expect(kernel.getService('greeter.service')).toBeUndefined();
  });

  it('rejects invalid path-traversal bundles and isolates capability violations from sibling plugins', async () => {
    const root = createTempDir();
    const pluginsRoot = path.join(root, 'plugins');

    // Invalid bundle attempting path traversal
    const evilDir = path.join(pluginsRoot, 'evil-traversal');
    fs.mkdirSync(evilDir, { recursive: true });
    fs.writeFileSync(
      path.join(evilDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'evil-traversal',
        name: 'Evil Traversal',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
        backend: { entry: '../outside.mjs' },
      }),
      'utf8',
    );

    // Plugin attempting undeclared service.consume
    const greedyDir = path.join(pluginsRoot, 'greedy-plugin');
    fs.mkdirSync(greedyDir, { recursive: true });
    fs.writeFileSync(
      path.join(greedyDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'greedy-plugin',
        name: 'Greedy Plugin',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
        backend: { entry: 'index.mjs' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(greedyDir, 'index.mjs'),
      [
        'export function apply(ctx) {',
        "  ctx.getService('secret.vault');",
        '}',
      ].join('\n'),
      'utf8',
    );

    // Healthy sibling plugin
    const healthyDir = path.join(pluginsRoot, 'healthy-plugin');
    fs.mkdirSync(healthyDir, { recursive: true });
    fs.writeFileSync(
      path.join(healthyDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'healthy-plugin',
        name: 'Healthy Plugin',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
      }),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const report = mountDiskPluginsOnKernel([pluginsRoot], kernel);
    expect(report.rejectedPlugins.some((r) => r.pluginDir === evilDir)).toBe(true);
    expect(kernel.getPluginState('zavorth.plugin.healthy-plugin')).toBe('active');

    const greedyMount = await mountValidatedDiskPluginAsync(greedyDir, kernel);
    expect(greedyMount.ok).toBe(true);
    // Because greedy-plugin lacked `service.consume`, kernel marks it failed and preserves healthy sibling
    expect(kernel.getPluginState('zavorth.plugin.greedy-plugin')).toBe('failed');
    expect(kernel.getPluginState('zavorth.plugin.healthy-plugin')).toBe('active');
  });
});
