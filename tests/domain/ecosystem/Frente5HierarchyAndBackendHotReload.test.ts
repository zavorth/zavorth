import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { mountValidatedDiskPluginAsync } from '../../../src/domain/ecosystem/plugins/BackendPluginModuleRunner.js';
import { watchBackendPluginsDirectory } from '../../../src/domain/ecosystem/plugins/DiskPluginHotReloadWatcher.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-frente5-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Frente 5: Hierarchical Plugin Contexts (extend) & Backend HMR Watcher', () => {
  it('enforces permission intersection on ctx.extend and cascades teardown when parent disables', () => {
    const kernel = new ZavorthPluginKernel();
    let childDisposed = false;

    kernel.register({
      id: 'parent.suite',
      name: 'Parent Suite',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide('parent.ready', true);

        // Allowed child within parent permissions
        ctx.extend({
          id: 'widget',
          permissions: ['service.provide', 'event.emit'], // event.emit must be stripped because parent lacks it
          apply: (childCtx) => {
            expect(childCtx.permissions.has('service.provide')).toBe(true);
            expect(childCtx.permissions.has('event.emit')).toBe(false);
            childCtx.provide('child.widget', { ok: true });
            childCtx.effect(() => {
              childDisposed = true;
            });
          },
        });

        // Child attempting to use stripped permission fails isolated without crashing parent
        ctx.extend({
          id: 'escalator',
          permissions: ['event.emit'],
          apply: (childCtx) => {
            childCtx.emit('forbidden.event', {});
          },
        });
      },
    });

    expect(kernel.getPluginState('parent.suite')).toBe('active');
    expect(kernel.getPluginState('parent.suite:widget')).toBe('active');
    expect(kernel.getPluginState('parent.suite:escalator')).toBe('failed');
    expect(kernel.getService('child.widget')).toEqual({ ok: true });

    // Disabling parent cascades teardown to child
    kernel.disable('parent.suite');
    expect(childDisposed).toBe(true);
    expect(kernel.getService('child.widget')).toBeUndefined();
    expect(kernel.getPluginState('parent.suite:widget')).toBeNull();
  });

  it('watches backend plugins directory and triggers hot-reload on disk change', async () => {
    const root = createTempDir();
    const pluginsRoot = path.join(root, 'plugins');
    const pluginDir = path.join(pluginsRoot, 'watch-plugin');
    fs.mkdirSync(pluginDir, { recursive: true });

    fs.writeFileSync(
      path.join(pluginDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'watch-plugin',
        name: 'Watch Plugin',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
        backend: { entry: 'index.mjs' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      "export function apply(ctx) { ctx.provide('watch.val', 'v1'); }",
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    await mountValidatedDiskPluginAsync(pluginDir, kernel);
    expect(kernel.getService('watch.val')).toBe('v1');

    let reloadedId: string | null = null;
    const stopWatching = watchBackendPluginsDirectory([pluginsRoot], kernel, {
      debounceMs: 40,
      onReloaded: (_dir, kernelId) => {
        reloadedId = kernelId;
      },
    });

    // Modify index.mjs on disk and wait for debounced HMR reload
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      "export function apply(ctx) { ctx.provide('watch.val', 'v2'); }",
      'utf8',
    );

    await new Promise<void>((resolve) => {
      const deadline = Date.now() + 3000;
      const poll = () => {
        if (reloadedId === 'zavorth.plugin.watch-plugin' || Date.now() > deadline) {
          resolve();
          return;
        }
        setTimeout(poll, 30);
      };
      poll();
    });

    stopWatching();
    expect(reloadedId).toBe('zavorth.plugin.watch-plugin');
    expect(kernel.getService('watch.val')).toBe('v2');
  });
});
