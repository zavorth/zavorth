import { PluginSdkRegistry } from '../../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { definePlugin } from '../../../../src/domain/ecosystem/plugin-sdk/api.js';

describe('PluginWaterfallHooks', () => {
  let registry: PluginSdkRegistry;

  beforeEach(() => {
    registry = PluginSdkRegistry.getInstance();
    registry.clear();
  });

  afterEach(() => {
    registry.clear();
  });

  it('executes transformation hooks in sequential waterfall pipeline mode', async () => {
    const pluginA = definePlugin({
      id: 'plugin_a',
      manifest: {
        name: 'plugin_a',
        version: '1.0.0',
        description: 'First transform stage',
        main: 'index.js',
        capabilities: ['hooks'],
        permissions: [],
      },
      initialize: (ctx) => {
        ctx.registerHook({
          onTransformPrompt: (p) => `[A:${p}]`,
        });
      },
    });

    const pluginB = definePlugin({
      id: 'plugin_b',
      manifest: {
        name: 'plugin_b',
        version: '1.0.0',
        description: 'Second transform stage',
        main: 'index.js',
        capabilities: ['hooks'],
        permissions: [],
      },
      initialize: (ctx) => {
        ctx.registerHook({
          onTransformPrompt: (p) => `[B:${p}]`,
        });
      },
    });

    await registry.registerAndInitialize(pluginA);
    await registry.registerAndInitialize(pluginB);

    const transformed = await registry.executeWaterfall<string>(
      async (hook, current) => {
        if (hook.onTransformPrompt) {
          return await hook.onTransformPrompt(current);
        }
        return current;
      },
      'hello',
    );

    expect(transformed).toBe('[B:[A:hello]]');
  });

  it('executes broadcast notification hooks in parallel', async () => {
    const executed: string[] = [];

    const pluginA = definePlugin({
      id: 'broadcast_a',
      manifest: {
        name: 'broadcast_a',
        version: '1.0.0',
        description: 'Broadcast A',
        main: 'index.js',
        capabilities: ['hooks'],
        permissions: [],
      },
      initialize: (ctx) => {
        ctx.registerHook({
          onTurnStart: async () => {
            executed.push('a');
          },
        });
      },
    });

    const pluginB = definePlugin({
      id: 'broadcast_b',
      manifest: {
        name: 'broadcast_b',
        version: '1.0.0',
        description: 'Broadcast B',
        main: 'index.js',
        capabilities: ['hooks'],
        permissions: [],
      },
      initialize: (ctx) => {
        ctx.registerHook({
          onTurnStart: async () => {
            executed.push('b');
          },
        });
      },
    });

    await registry.registerAndInitialize(pluginA);
    await registry.registerAndInitialize(pluginB);

    await registry.executeBroadcast(async (hook) => {
      if (hook.onTurnStart) {
        await hook.onTurnStart({ sessionId: 's1', prompt: 'test' });
      }
    });

    expect(executed).toContain('a');
    expect(executed).toContain('b');
  });
});
