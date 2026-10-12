import { PluginSdkRegistry } from '../../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { definePlugin } from '../../../../src/domain/ecosystem/plugin-sdk/api.js';
import type { PluginManifest } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';
import {
  PermissivePluginGovernanceAdapter,
  PolicyBasedPluginGovernanceAdapter,
  type PluginGovernancePort,
} from '../../../../src/domain/ecosystem/plugin-sdk/PluginGovernanceContract.js';

const buildManifest = (overrides: Partial<PluginManifest> = {}): PluginManifest => ({
  name: 'governed_plugin',
  version: '1.0.0',
  description: 'governance admission test',
  main: 'index.js',
  capabilities: [],
  permissions: [],
  ...overrides,
});

describe('Plugin admission governance (PluginGovernancePort)', () => {
  it('permissive default adapter allows the plugin to load and initialize', async () => {
    const registry = new PluginSdkRegistry();
    let initialized = false;

    const plugin = definePlugin({
      id: 'governed_plugin',
      manifest: buildManifest(),
      initialize: () => {
        initialized = true;
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(initialized).toBe(true);
    expect(record.status).toBe('active');
    expect(record.context).not.toBeNull();
  });

  it('denied plugin never runs initialize() and is recorded as blocked with typed reason', async () => {
    const denyingPort: PluginGovernancePort = {
      authorize: async () => ({
        allowed: false,
        reason: 'plugin is on the governance denylist',
        code: 'PLUGIN_DENYLISTED',
      }),
    };
    const registry = new PluginSdkRegistry(denyingPort);
    let initialized = false;

    const plugin = definePlugin({
      id: 'governed_plugin',
      manifest: buildManifest(),
      initialize: () => {
        initialized = true;
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(initialized).toBe(false);
    expect(record.status).toBe('blocked');
    expect(record.context).toBeNull();
    expect(record.error).toContain('PLUGIN_DENYLISTED');
    expect(record.error).toContain('denylist');
    expect(registry.getPlugin('governed_plugin')?.status).toBe('blocked');
  });

  it('policy adapter rejects an untrusted plugin requesting shell.exec', async () => {
    const registry = new PluginSdkRegistry(
      new PolicyBasedPluginGovernanceAdapter({ deniedPluginIds: [], sensitivePermissions: ['shell.exec'] }),
    );
    let initialized = false;

    const plugin = definePlugin({
      id: 'governed_plugin',
      // trust absent: treated as third_party
      manifest: buildManifest({ permissions: ['shell.exec'] }),
      initialize: () => {
        initialized = true;
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(initialized).toBe(false);
    expect(record.status).toBe('blocked');
    expect(record.error).toContain('UNTRUSTED_SENSITIVE_PERMISSION');
  });

  it('policy adapter allows a first_party plugin requesting shell.exec', async () => {
    const registry = new PluginSdkRegistry(
      new PolicyBasedPluginGovernanceAdapter({ deniedPluginIds: [], sensitivePermissions: ['shell.exec'] }),
    );
    let initialized = false;

    const plugin = definePlugin({
      id: 'governed_plugin',
      manifest: buildManifest({ permissions: ['shell.exec'], trust: 'first_party' }),
      initialize: () => {
        initialized = true;
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(initialized).toBe(true);
    expect(record.status).toBe('active');
  });

  it('policy adapter blocks a denylisted plugin id regardless of trust', async () => {
    const registry = new PluginSdkRegistry(
      new PolicyBasedPluginGovernanceAdapter({ deniedPluginIds: ['governed_plugin'], sensitivePermissions: [] }),
    );
    let initialized = false;

    const plugin = definePlugin({
      id: 'governed_plugin',
      manifest: buildManifest({ trust: 'first_party' }),
      initialize: () => {
        initialized = true;
      },
    });

    const record = await registry.registerAndInitialize(plugin);
    expect(initialized).toBe(false);
    expect(record.status).toBe('blocked');
    expect(record.error).toContain('PLUGIN_DENYLISTED');
  });

  it('policy adapter defaults sensitive permissions to shell.exec and middleware.intercept', async () => {
    const adapter = new PolicyBasedPluginGovernanceAdapter({ deniedPluginIds: [], sensitivePermissions: [] });
    const denied = await adapter.authorize(buildManifest({ permissions: ['middleware.intercept'] }));
    expect(denied.allowed).toBe(false);
    const allowed = await adapter.authorize(buildManifest({ permissions: ['filesystem.read'], trust: 'first_party' }));
    expect(allowed.allowed).toBe(true);
  });

  it('permissive adapter authorizes everything, including sensitive permissions', async () => {
    const adapter = new PermissivePluginGovernanceAdapter();
    const result = await adapter.authorize(buildManifest({ permissions: ['shell.exec'] }));
    expect(result.allowed).toBe(true);
  });
});
