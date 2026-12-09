import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { executeBackendPluginInWorkerSandbox } from '../../../src/domain/ecosystem/plugins/IsolatedBackendPluginSandbox.js';
import {
  buildCoreCliDomainCommandDescriptors,
  registerCoreCliDomainCommandPlugins,
} from '../../../src/domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onda6-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Onda 6: Worker Event Subscriptions (ctx.on) & Full CLI Domain Command Coverage', () => {
  it('delivers host kernel events to ctx.on inside worker_threads and forwards worker replies', async () => {
    const root = createTempDir();
    const entry = path.join(root, 'sub-worker.mjs');
    fs.writeFileSync(
      entry,
      [
        'export async function apply(ctx) {',
        '  await new Promise((resolve) => {',
        "    const unsub = ctx.on('host.tick', async (payload) => {",
        '      unsub();',
        "      await ctx.emit('worker.pong', { doubled: payload.n * 2 });",
        '      resolve();',
        '    });',
        "    void ctx.emit('worker.subscribed', { ready: true });",
        '  });',
        '}',
      ].join('\n'),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const pongPayloads: unknown[] = [];

    kernel.register({
      id: 'host.bridge',
      name: 'Host Bridge',
      permissions: ['event.emit'],
      apply: (ctx) => {
        ctx.on('worker.subscribed', () => {
          kernel.emit('host.tick', { n: 21 });
        });
        ctx.on('worker.pong', (payload) => {
          pongPayloads.push(payload);
        });
      },
    });

    const result = await executeBackendPluginInWorkerSandbox({
      entryFilePath: entry,
      pluginId: 'sub-worker',
      permissions: ['event.emit'],
      kernel,
      timeoutMs: 3_000,
    });

    expect(result.ok).toBe(true);
    expect(pongPayloads).toEqual([{ doubled: 42 }]);
  });

  it('registers all 22 core CLI command plugins on ZavorthPluginKernel and UniversalCommandRegistry', async () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const descriptors = buildCoreCliDomainCommandDescriptors();
    expect(descriptors.length).toBe(22);

    const dispose = registerCoreCliDomainCommandPlugins(kernel, registry);
    for (const alias of [
      'think',
      'variants',
      'resume',
      'fork',
      'undo',
      'checkpoint',
      'find',
      'workflow',
      'swarm',
      'brief',
      'clear',
      'lsp',
    ]) {
      expect(registry.hasAlias(alias)).toBe(true);
      const res = await registry.executeByAlias(alias, {}, { isCliDirect: true });
      expect(res.success).toBe(true);
    }

    kernel.disable('zavorth.commands.migrated.plugin.swarm');
    expect(registry.hasAlias('swarm')).toBe(false);
    expect(registry.hasAlias('teamwork')).toBe(false);
    expect(registry.hasAlias('lsp')).toBe(true);

    dispose();
  });
});
