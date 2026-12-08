import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.ts';
import {
  registerKernelCommand,
  registerKernelTool,
  syncChannelPluginsToKernel,
  syncDynamicModToKernel,
} from '../../../src/domain/ecosystem/plugins/BackendPluginKernelBridges.ts';
import { mountDiskPluginsOnKernel } from '../../../src/domain/ecosystem/plugins/DiskPluginKernelLoader.ts';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';

describe('Pillar B — Backend Kernel Unification (Tools, Commands, Channels, Mods & Disk Plugins)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('registers and automatically unregisters tools inside reversible kernel fibers', () => {
    const tools = new Map<string, { readonly name: string }>();
    const orchestrator = {
      registerTool: (tool: { readonly name: string }) => {
        tools.set(tool.name, tool);
      },
      unregisterTool: (name: string) => tools.delete(name),
    };

    const kernel = new ZavorthPluginKernel();
    kernel.register({
      id: 'acme.tools',
      permissions: ['tool.register'],
      apply: (ctx) => {
        registerKernelTool(ctx, orchestrator, { name: 'acme_ping' });
      },
    });

    expect(tools.has('acme_ping')).toBe(true);
    kernel.disable('acme.tools');
    expect(tools.has('acme_ping')).toBe(false);
    kernel.enable('acme.tools');
    expect(tools.has('acme_ping')).toBe(true);

    // Without tool.register capability -> fail-closed
    kernel.register({
      id: 'untrusted.tools',
      permissions: [],
      apply: (ctx) => {
        registerKernelTool(ctx, orchestrator, { name: 'forbidden_tool' });
      },
    });
    expect(tools.has('forbidden_tool')).toBe(false);
    expect(kernel.snapshot().plugins.find((p) => p.id === 'untrusted.tools')?.state).toBe('failed');
  });

  it('registers and automatically unregisters slash commands and aliases via UniversalCommandRegistry', () => {
    const registry = new UniversalCommandRegistry();
    const kernel = new ZavorthPluginKernel();

    kernel.register({
      id: 'acme.commands',
      permissions: ['command.register'],
      apply: (ctx) => {
        registerKernelCommand(ctx, registry, {
          id: 'acme.deploy',
          toolName: 'acme_deploy_tool',
          description: 'Trigger deploy',
          slashAliases: ['/deploy', '/ship'],
          group: 'workspace' as never,
          riskLevel: 'low' as never,
          requiresApproval: false,
          inputSchema: { type: 'object', properties: {} } as never,
          execute: async () => ({ ok: true, output: 'deployed' }),
        });
      },
    });

    expect(registry.hasAlias('/deploy')).toBe(true);
    expect(registry.hasAlias('/ship')).toBe(true);

    kernel.disable('acme.commands');
    expect(registry.hasAlias('/deploy')).toBe(false);
    expect(registry.hasAlias('/ship')).toBe(false);
  });

  it('bridges ChannelPluginRegistry and Dynamic Mods onto ZavorthPluginKernel', () => {
    const channels = new Map<string, { readonly id: string; readonly label?: string }>();
    channels.set('telegram', { id: 'telegram', label: 'Telegram' });
    channels.set('discord', { id: 'discord', label: 'Discord' });

    const kernel = new ZavorthPluginKernel();
    const ids = syncChannelPluginsToKernel(
      {
        listChannelPlugins: () =>
          Array.from(channels.values()).map((plugin) => ({ id: plugin.id, plugin })),
        registerChannelPlugin: (plugin) => {
          channels.set(plugin.id, plugin);
        },
        unregisterChannelPlugin: (id) => {
          channels.delete(id);
        },
      },
      kernel,
    );

    expect(ids).toEqual(['zavorth.channel.telegram', 'zavorth.channel.discord']);
    expect(kernel.getService('channel.telegram')).toBeDefined();

    kernel.disable('zavorth.channel.discord');
    expect(channels.has('discord')).toBe(false);
    expect(channels.has('telegram')).toBe(true);

    const modEvents: string[] = [];
    syncDynamicModToKernel(
      { id: 'strict-guard', name: 'Strict Guard', enabled: true },
      kernel,
      {
        onActivate: (id) => modEvents.push(`on:${id}`),
        onDeactivate: (id) => modEvents.push(`off:${id}`),
      },
    );
    expect(modEvents).toEqual(['on:strict-guard']);
    kernel.disable('zavorth.mod.strict-guard');
    expect(modEvents).toEqual(['on:strict-guard', 'off:strict-guard']);
  });

  it('discovers and mounts disk plugins from plugins/*/ onto ZavorthPluginKernel', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-disk-plugins-'));
    tempDirs.push(tmpRoot);

    const legacyDir = path.join(tmpRoot, 'weather-check');
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(
      path.join(legacyDir, 'manifest.json'),
      JSON.stringify({ name: 'weather-check', version: '1.2.0', description: 'Weather tool' }),
      'utf8',
    );

    const unifiedDir = path.join(tmpRoot, 'release-radar');
    fs.mkdirSync(unifiedDir, { recursive: true });
    fs.writeFileSync(
      path.join(unifiedDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'release-radar',
        name: 'Release Radar',
        version: '2.0.0',
        permissions: ['tool.register'],
      }),
      'utf8',
    );

    const kernel = new ZavorthPluginKernel();
    const report = mountDiskPluginsOnKernel([tmpRoot], kernel);

    expect(report.discoveredCount).toBe(2);
    expect(report.mountedIds.sort()).toEqual([
      'zavorth.plugin.release-radar',
      'zavorth.plugin.weather-check',
    ]);
    expect(kernel.getService('plugin.manifest.release-radar')).toBeDefined();
    expect(kernel.getService('plugin.manifest.weather-check')).toBeDefined();
  });
});
