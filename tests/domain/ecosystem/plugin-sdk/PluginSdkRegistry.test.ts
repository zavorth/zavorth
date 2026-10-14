import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PluginSdkRegistry } from '../../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { CapabilityAccessDeniedException } from '../../../../src/domain/ecosystem/plugin-sdk/ZavorthPluginCapabilityProfileContract.js';
import { definePlugin } from '../../../../src/domain/ecosystem/plugin-sdk/api.js';
import type { PluginContext } from '../../../../src/domain/ecosystem/plugin-sdk/types.js';
import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';

class MockPluginTool extends BaseTool {
  readonly name = 'mock_plugin_tool';
  readonly description = 'Tool registered dynamically by plugin';
  readonly parameters = { type: 'object' as const, properties: {} };
  public async execute(): Promise<string> {
    return 'mock result';
  }
}

describe('PluginSdkRegistry', () => {
  let registry: PluginSdkRegistry;

  beforeEach(() => {
    registry = new PluginSdkRegistry();
  });

  it('should initialize plugin, register dynamic tools, and unregister on unload', async () => {
    const plugin = definePlugin({
      id: 'custom_calc_plugin',
      manifest: {
        name: 'custom_calc_plugin',
        version: '1.0.0',
        description: 'Test calc plugin',
        main: 'index.js',
        capabilities: ['tools'],
        permissions: ['filesystem.read'],
      },
      initialize: (ctx) => {
        ctx.registerTool(new MockPluginTool());
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(record.status).toBe('active');
    expect(record.registeredTools.has('mock_plugin_tool')).toBe(true);

    const tools = registry.getAllTools();
    expect(tools.some((t) => t.name === 'mock_plugin_tool')).toBe(true);

    const unconfirmed = await registry.unload('custom_calc_plugin');
    expect(unconfirmed).toBe(false);
    expect(registry.getPlugin('custom_calc_plugin')).toBeDefined();

    const unloaded = await registry.unload('custom_calc_plugin', { confirmed: true });
    expect(unloaded).toBe(true);
    expect(registry.getPlugin('custom_calc_plugin')).toBeUndefined();
    expect(registry.getAllTools().some((t) => t.name === 'mock_plugin_tool')).toBe(false);
  });

  it('exposes sandbox guards on the plugin context (F6)', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f6-home-'));
    process.env.ZAVORTH_HOME = home;
    try {
      const rootDir = path.join(home, '.zavorth', 'plugins', 'guard_plugin');
      fs.mkdirSync(rootDir, { recursive: true });
      fs.writeFileSync(path.join(rootDir, 'note.txt'), 'guarded', 'utf8');

      let caught: PluginContext | null = null;
      const plugin = definePlugin({
        id: 'guard_plugin',
        manifest: {
          name: 'guard_plugin',
          version: '1.0.0',
          description: 'Sandbox guard exposure test',
          main: 'index.js',
          capabilities: ['tools'],
          permissions: ['filesystem.read'],
        },
        initialize: (ctx) => {
          caught = ctx;
        },
      });

      await registry.registerAndInitialize(plugin);
      expect(caught).not.toBeNull();
      const ctx = caught as unknown as PluginContext;

      expect(typeof ctx.fs.readFile).toBe('function');
      expect(typeof ctx.fs.writeFile).toBe('function');
      // Attenuated capability boundary: manifest only grants filesystem.read,
      // so exec/assertWebSocket/fetch gateway keys throw CapabilityAccessDeniedException
      // at access time (runtime proxy), not a late sandbox rejection.
      expect(() => ctx.exec).toThrow(CapabilityAccessDeniedException);
      expect(() => ctx.assertWebSocket).toThrow(CapabilityAccessDeniedException);
      expect(() => ctx.fetch).toThrow(CapabilityAccessDeniedException);

      await expect(ctx.fs.readFile('note.txt')).resolves.toBe('guarded');
      await expect(ctx.fs.writeFile('x.txt', 'no')).rejects.toThrow(/filesystem\.write/);
      expect(ctx.hasPermission('filesystem.read')).toBe(true);
    } finally {
      delete process.env.ZAVORTH_HOME;
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});
