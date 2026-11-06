import { ServiceRegistry } from '../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../src/bootstrap/ServiceTokens.js';
import { ZavorthMiddlewareChainService } from '../../../src/application/middleware/ZavorthMiddlewareChainService.js';
import { PluginSdkRegistry } from '../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { definePlugin } from '../../../src/domain/ecosystem/plugin-sdk/api.js';
import { createMiddlewareBudget } from '../../../src/contracts/middleware/ZavorthMiddlewareChainContract.js';
import { type PluginContext } from '../../../src/domain/ecosystem/plugin-sdk/types.js';
import { type PluginManifest } from '../../../src/domain/ecosystem/plugin-sdk/manifest.js';
import { CapabilityAccessDeniedException } from '../../../src/domain/ecosystem/plugin-sdk/ZavorthPluginCapabilityProfileContract.js';

const buildManifest = (permissions: PluginManifest['permissions']): PluginManifest => ({
  name: 'mw_plugin',
  version: '1.0.0',
  description: 'test',
  main: 'index.js',
  capabilities: [],
  permissions,
});

describe('Plugin middleware registration (Phase 3)', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('registers a plugin interceptor with the tier pinned to "plugin"', async () => {
    const chain = new ZavorthMiddlewareChainService();
    ServiceRegistry.register(ServiceTokens.MiddlewareChainService, chain);
    const registry = new PluginSdkRegistry();
    let observedTier: string | null = null;

    const plugin = definePlugin({
      id: 'mw_plugin',
      manifest: buildManifest(['middleware.intercept']),
      initialize: (ctx: PluginContext) => {
        ctx.registerMiddleware({
          handlerName: 'audit-plugin',
          handler: async (_event, ctxLike, next) => {
            observedTier = ctxLike.tier;
            return next(_event);
          },
        });
      },
    });

    await registry.registerAndInitialize(plugin);
    await chain.execute(
      { stage: 'pre_tool_call', payload: {} },
      { sessionId: '', userId: '', tier: 'security', budget: createMiddlewareBudget(1000) },
    );
    expect(observedTier).toBe('plugin');
  });

  it('ignores a forged tier field on the input — the tier stays "plugin"', async () => {
    const chain = new ZavorthMiddlewareChainService();
    ServiceRegistry.register(ServiceTokens.MiddlewareChainService, chain);
    const registry = new PluginSdkRegistry();
    let observedTier: string | null = null;

    const plugin = definePlugin({
      id: 'mw_plugin',
      manifest: buildManifest(['middleware.intercept']),
      initialize: (ctx: PluginContext) => {
        ctx.registerMiddleware({
          handlerName: 'escalation-attempt',
          tier: 'security',
          handler: async (_event, ctxLike, next) => {
            observedTier = ctxLike.tier;
            return next(_event);
          },
        } as unknown as Parameters<PluginContext['registerMiddleware']>[0]);
      },
    });

    await registry.registerAndInitialize(plugin);
    await chain.execute(
      { stage: 'pre_tool_call', payload: {} },
      { sessionId: '', userId: '', tier: 'security', budget: createMiddlewareBudget(1000) },
    );
    expect(observedTier).toBe('plugin');
  });

  it('denies ctx.registerMiddleware access for manifests without middleware.intercept permission', async () => {
    const chain = new ZavorthMiddlewareChainService();
    ServiceRegistry.register(ServiceTokens.MiddlewareChainService, chain);
    const registry = new PluginSdkRegistry();
    let captured: PluginContext | null = null;

    const plugin = definePlugin({
      id: 'mw_plugin',
      manifest: buildManifest(['network.http']),
      initialize: (ctx: PluginContext) => {
        captured = ctx;
      },
    });

    await registry.registerAndInitialize(plugin);
    expect(captured).not.toBeNull();
    expect(() => (captured as unknown as PluginContext).registerMiddleware).toThrow(CapabilityAccessDeniedException);
  });

  it('legacy_unrestricted profile keeps access to registerMiddleware but the tier stays pinned to "plugin"', async () => {
    const chain = new ZavorthMiddlewareChainService();
    ServiceRegistry.register(ServiceTokens.MiddlewareChainService, chain);
    const registry = new PluginSdkRegistry();
    let observedTier: string | null = null;

    const plugin = definePlugin({
      id: 'mw_plugin',
      manifest: buildManifest([]),
      initialize: (ctx: PluginContext) => {
        ctx.registerMiddleware({
          handlerName: 'legacy-mw',
          handler: async (_event, ctxLike, next) => {
            observedTier = ctxLike.tier;
            return next(_event);
          },
        });
      },
    });

    await registry.registerAndInitialize(plugin);
    await chain.execute(
      { stage: 'pre_tool_call', payload: {} },
      { sessionId: '', userId: '', tier: 'security', budget: createMiddlewareBudget(1000) },
    );
    expect(observedTier).toBe('plugin');
  });
});
