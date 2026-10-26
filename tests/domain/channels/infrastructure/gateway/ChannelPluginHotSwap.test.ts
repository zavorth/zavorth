import type { RuntimeCapabilityStatePublication } from '../../../../../src/contracts/runtime/RuntimeCapabilityDescriptor.js';
import { ChannelPluginHotSwapService, type ChannelSwapPorts } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginHotSwapService.js';
import {
  ChannelPluginRegistry,
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import type { ChannelPluginModule } from '../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';

function makeModule(overrides: Partial<ChannelPluginModule> = {}): ChannelPluginModule {
  return {
    createGateway: () => ({}),
    isConfigured: () => true,
    ...overrides,
  };
}

function makePlugin(id: string, overrides: Partial<ChannelPluginModule> = {}) {
  return defineChannelPlugin({
    manifest: {
      id,
      label: id.toUpperCase(),
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        editMessages: false,
        reactToMessages: false,
        interactiveApprovals: false,
        mediaAttachments: false,
        webhookIngress: false,
        sessionManagement: false,
      },
    },
    module: makeModule(overrides),
  });
}

describe('ChannelPluginHotSwapService (P8/S4 — ligar/desligar/recarregar em runtime)', () => {
  let registry: ChannelPluginRegistry;
  let service: ChannelPluginHotSwapService;
  let harness: ReturnType<typeof makePorts>['harness'];

  const seed = (plugins: Array<{ id: string; enabled: boolean; primary: boolean }>) => {
    for (const entry of plugins) {
      registry.registerChannelPlugin(makePlugin(entry.id));
    }
    harness.catalog.plugins = plugins.map((entry) => ({ ...entry }));
    registry.loadChannelPluginCatalog({ version: 1, plugins: plugins.map((entry) => ({ ...entry })) });
  };

  beforeEach(() => {
    resetChannelPluginRegistry();
    harness = {
      catalog: { version: 1, plugins: [] as Array<Record<string, unknown>> },
      started: [],
      stopped: [],
      publications: [],
      loadUntilRegistered: jest.fn(async () => false),
      reloadModuleFor: jest.fn(async (id: string) => `file://plugins/${id}/registerChannelGateway.ts?hotswap-1`),
    };
    registry = getChannelPluginRegistry();
    // Ports bound to the process-wide singleton — the same instance the
    // service reads internally (production composition uses the identical
    // singleton through the unified factory and the boot wiring).
    const ports: ChannelSwapPorts = {
      async loadUntilRegistered(id) {
        return harness.loadUntilRegistered(id);
      },
      async reloadModuleFor(id) {
        return harness.reloadModuleFor(id);
      },
      persistCatalog(mutate) {
        mutate(harness.catalog);
        return harness.catalog;
      },
      reloadRegistryCatalog(rawCatalog) {
        registry.loadChannelPluginCatalog(rawCatalog);
      },
      async startGateway(id) {
        harness.started.push(id);
      },
      async stopGateway(id) {
        harness.stopped.push(id);
      },
      isGatewayRunning(id) {
        return harness.started.includes(id) && !harness.stopped.includes(id);
      },
      publishState(publication) {
        harness.publications.push(publication);
      },
    };
    service = new ChannelPluginHotSwapService(ports);
  });

  describe('enable (ligar)', () => {
    it('flips the catalog on disk first, revalidates the registry, starts and publishes active', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      const result = await service.enableChannelPlugin('beta', { requestedBy: 'dono' });
      expect(result.state).toBe('active');
      expect(harness.started).toEqual(['beta']);
      expect(harness.catalog.plugins.find((entry) => entry.id === 'beta')?.enabled).toBe(true);
      expect(registry.isChannelPluginEnabled('beta')).toBe(true);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'active' });
      expect(result.message).toContain('dono');
    });

    it('is an idempotent no-op when the plugin is enabled and running', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ]);
      harness.started.push('beta');
      const before = harness.started.length;
      const result = await service.enableChannelPlugin('beta');
      expect(result.state).toBe('active');
      expect(result.message).toContain('no-op');
      expect(harness.started).toHaveLength(before);
      expect(harness.publications).toHaveLength(0);
    });

    it('hot-loads the plugin module when the process has not registered it yet', async () => {
      seed([{ id: 'primary-ch', enabled: true, primary: true }]);
      harness.loadUntilRegistered = jest.fn(async () => {
        registry.registerChannelPlugin(makePlugin('late'));
        return true;
      });
      const result = await service.enableChannelPlugin('late');
      expect(result.state).toBe('active');
      expect(harness.loadUntilRegistered).toHaveBeenCalledWith('late');
      expect(registry.isChannelPluginEnabled('late')).toBe(true);
    });

    it('fails closed with a precise error when no plugin folder declares the id', async () => {
      seed([{ id: 'primary-ch', enabled: true, primary: true }]);
      await expect(service.enableChannelPlugin('ghost')).rejects.toThrow(/no plugin folder declares it/);
      expect(harness.publications).toHaveLength(0);
    });

    it('propagates the catalog single-primary invariant with the load error, leaving the disk write in place', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'other-primary', enabled: false, primary: true },
      ]);
      await expect(service.enableChannelPlugin('other-primary')).rejects.toThrow(/may be primary/);
      // Honest state: the catalog write happened (crash-safe replay), the
      // registry load refused, and the transport never started.
      expect(harness.started).toHaveLength(0);
      expect(harness.catalog.plugins.find((entry) => entry.id === 'other-primary')?.enabled).toBe(true);
    });

    it('reports degraded and throws when the transport fails to start after a successful enable', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      harness.started = [];
      const failingPorts = { ...undefined } as never;
      void failingPorts;
      // Replace the start behavior through the same harness.
      (service as unknown as { ports: ChannelSwapPorts }).ports.startGateway = async (id) => {
        throw new Error('webhook port already bound');
      };
      await expect(service.enableChannelPlugin('beta')).rejects.toThrow(/failed to start/);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'degraded' });
    });
  });

  describe('disable (desligar)', () => {
    it('stops the transport FIRST, then flips the catalog and publishes dormant', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ]);
      harness.started.push('beta');
      const result = await service.disableChannelPlugin('beta', { requestedBy: 'dono' });
      expect(result.state).toBe('dormant');
      expect(harness.stopped).toEqual(['beta']);
      expect(harness.catalog.plugins.find((entry) => entry.id === 'beta')?.enabled).toBe(false);
      expect(registry.isChannelPluginEnabled('beta')).toBe(false);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'dormant' });
    });

    it('refuses to disable the enabled primary (fail-closed, catalog untouched)', async () => {
      seed([{ id: 'primary-ch', enabled: true, primary: true }]);
      await expect(service.disableChannelPlugin('primary-ch')).rejects.toThrow(/re-point primary/);
      expect(harness.stopped).toHaveLength(0);
      expect(harness.catalog.plugins.find((entry) => entry.id === 'primary-ch')?.enabled).toBe(true);
    });

    it('aborts the disable when the transport fails to stop (catalog NOT changed)', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ]);
      (service as unknown as { ports: ChannelSwapPorts }).ports.stopGateway = async () => {
        throw new Error('bridge socket busy');
      };
      await expect(service.disableChannelPlugin('beta')).rejects.toThrow(/catalog was NOT changed/);
      expect(harness.catalog.plugins.find((entry) => entry.id === 'beta')?.enabled).toBe(true);
      expect(registry.isChannelPluginEnabled('beta')).toBe(true);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'degraded' });
    });

    it('is an idempotent no-op for an already-disabled plugin', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      const result = await service.disableChannelPlugin('beta');
      expect(result.message).toContain('no-op');
      expect(harness.stopped).toHaveLength(0);
    });
  });

  describe('reload (recarregar)', () => {
    it('swaps the module inside a session and restarts the running transport', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ]);
      harness.started.push('beta');
      const result = await service.reloadChannelPlugin('beta', { requestedBy: 'dono' });
      expect(result.state).toBe('active');
      expect(result.moduleUrl).toContain('hotswap-1');
      // The transport was stopped before the swap and restarted after it.
      expect(harness.stopped).toEqual(['beta']);
      expect(harness.started.filter((id) => id === 'beta')).toHaveLength(2);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'active' });
      expect(result.message).toContain('dono');
    });

    it('rolls the registry back and restarts the old transport when the re-import fails', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: true, primary: false },
      ]);
      harness.started.push('beta');
      const originalModule = registry.resolveChannelPlugin('beta')?.module;
      harness.reloadModuleFor = jest.fn(async () => {
        throw new Error('syntax error in edited plugin file');
      });
      await expect(service.reloadChannelPlugin('beta')).rejects.toThrow(/rolled back/);
      expect(registry.resolveChannelPlugin('beta')?.module).toBe(originalModule);
      // The old transport was restarted after the rollback (the channel stays live).
      expect(harness.started.filter((id) => id === 'beta')).toHaveLength(2);
      expect(harness.publications.at(-1)).toMatchObject({ capabilityId: 'beta', state: 'degraded' });
    });

    it('reloads a NOT-running plugin without starting anything (activates on next enable)', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      const result = await service.reloadChannelPlugin('beta');
      expect(result.state).toBe('dormant');
      expect(harness.started).toHaveLength(0);
      expect(harness.stopped).toHaveLength(0);
    });

    it('refuses to reload an unregistered plugin with a precise error', async () => {
      seed([{ id: 'primary-ch', enabled: true, primary: true }]);
      await expect(service.reloadChannelPlugin('ghost')).rejects.toThrow(/not registered; enable it first/);
    });
  });

  describe('listSwappablePlugins', () => {
    it('merges catalog state with live-transport state', async () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      harness.started.push('primary-ch');
      const view = service.listSwappablePlugins();
      expect(view.find((entry) => entry.id === 'primary-ch')).toMatchObject({ enabled: true, primary: true, running: true, label: 'PRIMARY-CH' });
      expect(view.find((entry) => entry.id === 'beta')).toMatchObject({ enabled: false, primary: false, running: false });
    });
  });

  describe('factory integration (P8/S4 — disabled plugins serve nothing)', () => {
    it('ChannelGatewayFactory refuses to construct a disabled plugin and constructs an enabled one', () => {
      seed([
        { id: 'primary-ch', enabled: true, primary: true },
        { id: 'beta', enabled: false, primary: false },
      ]);
      const { ChannelGatewayFactory } = require('../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory') as typeof import('../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory');
      expect(ChannelGatewayFactory.createGateway('beta')).toBeNull();
      expect(ChannelGatewayFactory.createGateway('primary-ch')).not.toBeNull();
    });
  });
});
