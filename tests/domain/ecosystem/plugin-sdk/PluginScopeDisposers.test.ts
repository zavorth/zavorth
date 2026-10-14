import { PluginSdkRegistry } from '../../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { definePlugin } from '../../../../src/domain/ecosystem/plugin-sdk/api.js';
import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';
import type { PluginContext } from '../../../../src/domain/ecosystem/plugin-sdk/types.js';

class ProbeTool extends BaseTool {
  readonly name = 'probe_scope_tool';
  readonly description = 'Scope probe tool';
  readonly parameters = { type: 'object' as const, properties: {} };

  public async execute(): Promise<string> {
    return 'probe';
  }
}

function manifestFor(name: string) {
  return {
    name,
    version: '1.0.0',
    description: `${name} scope probe`,
    main: 'index.js',
    capabilities: ['tools' as const, 'lifecycle_hook' as const],
    permissions: [],
  };
}

describe('PluginSdkRegistry scoped disposers', () => {
  let registry: PluginSdkRegistry;

  beforeEach(() => {
    registry = new PluginSdkRegistry();
  });

  it('unload removes 100% of tools, hooks, and event listeners (no zombie listeners)', async () => {
    const received: unknown[] = [];
    let emitterContext: PluginContext | undefined;

    await registry.registerAndInitialize(definePlugin({
      id: 'scope_probe',
      manifest: manifestFor('scope_probe'),
      initialize: (ctx) => {
        ctx.registerTool(new ProbeTool());
        ctx.registerHook({
          onTurnStart: async () => {
            received.push('turn-start');
          },
        });
        ctx.events.on('scope:event', (payload) => {
          received.push(payload);
        });
      },
    }));
    await registry.registerAndInitialize(definePlugin({
      id: 'emitter_probe',
      manifest: manifestFor('emitter_probe'),
      initialize: (ctx) => {
        emitterContext = ctx;
      },
    }));

    expect(registry.getAllTools().some((tool) => tool.name === 'probe_scope_tool')).toBe(true);
    expect(registry.getAllHooks()).toHaveLength(1);

    emitterContext?.events.emit('scope:event', 'while-loaded');
    expect(received).toContain('while-loaded');
    received.length = 0;

    await registry.unload('scope_probe', { confirmed: true });

    expect(registry.getAllTools().some((tool) => tool.name === 'probe_scope_tool')).toBe(false);
    expect(registry.getAllHooks()).toHaveLength(0);

    emitterContext?.events.emit('scope:event', 'after-unload');
    expect(received).toEqual([]);
  });

  it('registerTool disposer removes the contribution without unloading the plugin', async () => {
    let context: PluginContext | undefined;
    await registry.registerAndInitialize(definePlugin({
      id: 'disposer_probe',
      manifest: manifestFor('disposer_probe'),
      initialize: (ctx) => {
        context = ctx;
      },
    }));

    const disposeTool = context?.registerTool(new ProbeTool());
    expect(registry.getAllTools()).toHaveLength(1);

    disposeTool?.();
    expect(registry.getAllTools()).toHaveLength(0);
    expect(registry.getPlugin('disposer_probe')?.status).toBe('active');
  });

  it('a failed replacement keeps the previous version active (surgical rollback)', async () => {
    await registry.registerAndInitialize(definePlugin({
      id: 'replace_probe',
      manifest: { ...manifestFor('replace_probe'), version: '1.0.0' },
      initialize: (ctx) => {
        ctx.registerTool(new ProbeTool());
      },
    }));

    const failed = await registry.registerAndInitialize(definePlugin({
      id: 'replace_probe',
      manifest: { ...manifestFor('replace_probe'), version: '2.0.0' },
      initialize: () => {
        throw new Error('v2 exploded during initialize');
      },
    }));

    expect(failed.status).toBe('error');
    const active = registry.getPlugin('replace_probe');
    expect(active?.status).toBe('active');
    expect(active?.plugin.manifest.version).toBe('1.0.0');
    expect(registry.getAllTools().some((tool) => tool.name === 'probe_scope_tool')).toBe(true);
  });

  it('a successful replacement disposes the previous version listeners and shutdown', async () => {
    const received: unknown[] = [];
    const shutdown = jest.fn();
    let successorContext: PluginContext | undefined;

    await registry.registerAndInitialize(definePlugin({
      id: 'swap_probe',
      manifest: { ...manifestFor('swap_probe'), version: '1.0.0' },
      shutdown,
      initialize: (ctx) => {
        ctx.events.on('swap:event', (payload) => {
          received.push(payload);
        });
      },
    }));

    const replacement = await registry.registerAndInitialize(definePlugin({
      id: 'swap_probe',
      manifest: { ...manifestFor('swap_probe'), version: '2.0.0' },
      initialize: (ctx) => {
        successorContext = ctx;
      },
    }));

    expect(replacement.status).toBe('active');
    expect(replacement.plugin.manifest.version).toBe('2.0.0');
    expect(shutdown).toHaveBeenCalledTimes(1);

    successorContext?.events.emit('swap:event', 'from-v2');
    expect(received).toEqual([]);
  });
});
