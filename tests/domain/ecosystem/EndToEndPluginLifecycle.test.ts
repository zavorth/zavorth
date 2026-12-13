import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { bootDeclarativePluginKernel } from '../../../src/domain/ecosystem/plugins/DeclarativePluginCatalog.js';
import { ZavorthForgeTool } from '../../../src/domain/ecosystem/tools/ZavorthForgeTool.js';
import { mountValidatedDiskPluginAsync } from '../../../src/domain/ecosystem/plugins/BackendPluginModuleRunner.js';
import { handleBackendKernelHttpRequest } from '../../../src/domain/ecosystem/plugins/BackendKernelHttpHandler.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onda3-e2e-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('E2E Plugin Lifecycle: Declarative Boot -> Forge -> Edit -> Worker RPC -> Governance -> Restart -> Rollback', () => {
  it('completes full backend plugin lifecycle end-to-end with persisted governance across restarts', async () => {
    const root = createTempDir();
    const profilePath = path.join(root, 'backend-plugin-profile.json');
    const forge = new ZavorthForgeTool({ projectRoot: root });

    // 1. Forge a UI + capability plugin
    const forged = JSON.parse(
      await forge.execute({
        action: 'forge_plugin',
        slug: 'e2e-inspector',
        description: 'E2E Inspector V1',
        slot: 'titlebar-right',
        tabTitle: 'E2E Inspector',
        permissions: ['theme.read', 'ui.toast'],
        uiHtml: '<main>V1</main>',
      }),
    ) as { ok: boolean; receiptId: string };
    expect(forged.ok).toBe(true);

    // 2. Edit the forged plugin and confirm V2 is on disk
    const edited = JSON.parse(
      await forge.execute({
        action: 'edit_plugin',
        slug: 'e2e-inspector',
        description: 'E2E Inspector V2',
        permissions: ['theme.read', 'ui.toast', 'storage'],
        uiHtml: '<main>V2</main>',
      }),
    ) as { ok: boolean; receiptId: string };
    expect(edited.ok).toBe(true);
    expect(
      fs.readFileSync(path.join(root, 'plugins', 'e2e-inspector', 'ui.html'), 'utf8'),
    ).toBe('<main>V2</main>');

    // 3. Add a worker-isolated backend plugin in the same workspace
    const workerDir = path.join(root, 'plugins', 'e2e-worker');
    fs.mkdirSync(workerDir, { recursive: true });
    fs.writeFileSync(
      path.join(workerDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'e2e-worker',
        name: 'E2E Worker',
        version: '1.0.0',
        kind: 'backend',
        permissions: ['service.consume', 'event.emit'],
        backend: { entry: 'index.mjs', isolation: 'worker' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(workerDir, 'index.mjs'),
      [
        'export async function apply(ctx) {',
        "  const cfg = await ctx.getService('host.e2e');",
        "  await ctx.emit('e2e.worker.booted', { tag: cfg.tag });",
        "  ctx.provide('e2e.worker.ok', true);",
        '}',
      ].join('\n'),
      'utf8',
    );

    // 4. Boot declarative kernel #1 and verify worker RPC + HTTP governance toggle
    const kernel1 = new ZavorthPluginKernel();
    const events: unknown[] = [];
    kernel1.register({
      id: 'host.e2e.provider',
      name: 'Host E2E Provider',
      permissions: ['service.provide'],
      apply: (ctx) => {
        ctx.provide('host.e2e', { tag: 'onda3-live' });
        ctx.on('e2e.worker.booted', (payload) => events.push(payload));
      },
    });

    const boot1 = bootDeclarativePluginKernel({
      kernel: kernel1,
      projectRoot: root,
      profilePath,
      watch: false,
    });
    const workerMount = await mountValidatedDiskPluginAsync(workerDir, kernel1);
    expect(workerMount.ok).toBe(true);
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0]).toEqual({ tag: 'onda3-live' });

    // Toggle plugin disabled via HTTP governance adapter
    const toggleRes = handleBackendKernelHttpRequest(
      'POST',
      '/api/plugins/kernel/toggle',
      { pluginId: 'zavorth.plugin.e2e-inspector', enabled: false },
      kernel1,
      profilePath,
    );
    expect(toggleRes.status).toBe(200);
    expect(kernel1.getPluginState('zavorth.plugin.e2e-inspector')).toBe('disabled');
    boot1.dispose();

    // 5. Simulate fresh backend boot #2 and verify disabled state persisted from disk
    const kernel2 = new ZavorthPluginKernel();
    const boot2 = bootDeclarativePluginKernel({
      kernel: kernel2,
      projectRoot: root,
      profilePath,
      watch: false,
    });
    expect(kernel2.getPluginState('zavorth.plugin.e2e-inspector')).toBe('disabled');
    boot2.dispose();

    // 6. Roll back edit_plugin receipt and verify V1 HTML is restored
    const rolledBack = JSON.parse(
      await forge.execute({ action: 'rollback', receiptId: edited.receiptId }),
    ) as { ok: boolean };
    expect(rolledBack.ok).toBe(true);
    expect(
      fs.readFileSync(path.join(root, 'plugins', 'e2e-inspector', 'ui.html'), 'utf8'),
    ).toBe('<main>V1</main>');

    await forge.execute({ action: 'rollback', receiptId: forged.receiptId });
  });
});
