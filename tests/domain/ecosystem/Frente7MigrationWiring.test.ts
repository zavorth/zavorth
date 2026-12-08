import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ZavorthPluginKernel,
  getSharedZavorthPluginKernel,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { mountValidatedDiskPluginAsync } from '../../../src/domain/ecosystem/plugins/BackendPluginModuleRunner.js';
import { CORE_SUBSYSTEM_PLUGIN_IDS, registerCoreSubsystemPluginsOnKernel } from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { KernelSubsystemDisabledError } from '../../../src/domain/ecosystem/plugins/KernelServiceResolver.js';
import { registerMigratedSlashCommandPlugin } from '../../../src/domain/ecosystem/plugins/SlashCommandKernelPlugins.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';
import { GraphRuntimeService } from '../../../src/domain/memory/graph/GraphRuntimeService.ts';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-frente7-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  getSharedZavorthPluginKernel().reset();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Frente 7: Worker Isolation Routing, GraphRuntimeService Kernel IoC & Migrated Slash Commands', () => {
  it('routes backend.isolation="worker" through IsolatedBackendPluginSandbox via mountValidatedDiskPluginAsync', async () => {
    const root = createTempDir();
    const pluginDir = path.join(root, 'plugins', 'worker-routed');
    fs.mkdirSync(pluginDir, { recursive: true });

    fs.writeFileSync(
      path.join(pluginDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'worker-routed',
        name: 'Worker Routed Plugin',
        version: '1.0.0',
        kind: 'backend',
        permissions: [],
        backend: { entry: 'index.mjs', isolation: 'worker' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(pluginDir, 'index.mjs'),
      "export function apply(ctx) { ctx.provide('worker.echo', true); }",
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const result = await mountValidatedDiskPluginAsync(pluginDir, kernel);
    expect(result.ok).toBe(true);
    expect(kernel.getPluginState('zavorth.plugin.worker-routed')).toBe('active');
    expect(
      kernel.getService<{ isolated: boolean; providedServices: readonly string[] }>(
        'plugin.worker.worker-routed',
      ),
    ).toEqual({
      isolated: true,
      providedServices: ['worker.echo'],
    });
  });

  it('resolves GraphRuntimeService active llmRuntime from ZavorthPluginKernel and fails closed when disabled', () => {
    const sharedKernel = getSharedZavorthPluginKernel();
    const fallbackLlm = {
      getPreferredProviderName: () => 'fallback-provider',
      isProviderAvailable: () => true,
    } as never;
    const kernelLlm = {
      getPreferredProviderName: () => 'kernel-provider',
      isProviderAvailable: () => true,
    } as never;

    const dispose = registerCoreSubsystemPluginsOnKernel(sharedKernel, {
      llmRuntime: kernelLlm,
    });

    const graph = new GraphRuntimeService({
      llmRuntime: fallbackLlm,
      providerStrategyService: { resolve: () => ({}) } as never,
    });
    const internal = graph as unknown as { getPreferredProviderName: () => string };
    expect(internal.getPreferredProviderName()).toBe('kernel-provider');

    sharedKernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(() => internal.getPreferredProviderName()).toThrow(KernelSubsystemDisabledError);

    sharedKernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(internal.getPreferredProviderName()).toBe('kernel-provider');

    dispose();
  });

  it('registers migrated slash command plugins on ZavorthPluginKernel and unregisters cleanly', () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const dispose = registerMigratedSlashCommandPlugin(
      {
        id: 'plugin.models',
        name: 'Models',
        toolName: 'plugin_models',
        description: 'Migrated models command',
        slashAliases: ['models-plug'],
        group: 'general',
        riskLevel: 'read_only',
        requiresApproval: false,
        execute: async () => ({ success: true, message: 'models-ok', formattedOutput: 'models-ok' }),
      },
      kernel,
      registry,
    );

    expect(registry.hasAlias('models-plug')).toBe(true);
    expect(kernel.getPluginState('zavorth.commands.migrated.plugin.models')).toBe('active');

    dispose();
    expect(registry.hasAlias('models-plug')).toBe(false);
  });
});
