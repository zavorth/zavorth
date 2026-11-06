/**
 * Package management tool and channel package facade.
 *
 * The agent operates installed packages through one meta-tool: list and
 * inspect expose the UPC view, configure applies settings conversationally
 * (secrets to the vault) and hot-reloads the registration with resolved
 * values, uninstall honors explicit confirmation, and verify proves the
 * manifest against the universal contract. The channel facade derives the
 * platform descriptor straight from a UPC manifest.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ZavorthPackageManagementTool } from '../../../../src/domain/ecosystem/tools/ZavorthPackageManagementTool.js';
import { PluginSdkRegistry } from '../../../../src/domain/ecosystem/plugin-sdk/registry.js';
import { type PluginContext } from '../../../../src/domain/ecosystem/plugin-sdk/types.js';
import { type ZavorthPlugin } from '../../../../src/domain/ecosystem/plugin-sdk/types.js';
import type { PluginManifest } from '../../../../src/domain/ecosystem/plugin-sdk/manifest.js';
import { ProviderSecretStore } from '../../../../src/domain/providers/application/services/ProviderSecretStore.js';
import { PackageSecretVault } from '../../../../src/domain/ecosystem/package-manifests/PackageSecretVault.js';
import { PackageSettingsService } from '../../../../src/domain/ecosystem/package-manifests/PackageSettingsService.js';
import { PackageSettingsSqliteStore } from '../../../../src/shared/infrastructure/storage/PackageSettingsSqliteStore.js';
import { ZAVORTH_PACKAGE_CONTRACT_VERSION, type ZavorthPackageManifest } from '../../../../src/domain/ecosystem/application/contracts/ZavorthPackageManifest.js';
import { registerChannelPackage } from '../../../../src/domain/providers/infrastructure/plugins/PluginLoader.js';
import type { ChannelGatewayRegistry } from '../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import type { ChannelDeliveryLedgerService } from '../../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';

class MemorySecretStore extends ProviderSecretStore {
  private readonly secrets = new Map<string, string>();

  public async saveSecret(namespace: string, rawKey: string) {
    const secretRef = randomUUID();
    this.secrets.set(secretRef, rawKey);
    return { secretRef, keyFingerprint: 'fixture-fingerprint', keySuffix: 'fixt', storeType: 'memory' };
  }

  public async getSecret(secretRef: string) {
    return this.secrets.get(secretRef) ?? null;
  }

  public async deleteSecret(secretRef: string) {
    return this.secrets.delete(secretRef);
  }

  public isAvailable() {
    return true;
  }
}

const FIXTURE_MANIFEST: PluginManifest = {
  name: 'fixture-connector',
  version: '1.0.0',
  description: 'Fixture connector for the management tool',
  main: 'index.js',
  capabilities: ['tools'],
  permissions: ['filesystem.read'],
  settingsSchema: {
    apiKey: { type: 'secret', label: 'API key', required: true },
    retries: { type: 'number', label: 'Retries', defaultValue: 3 },
  },
};

function makeFakePlugin(): { plugin: ZavorthPlugin; contexts: PluginContext[] } {
  const contexts: PluginContext[] = [];
  const plugin = {
    id: 'fixture-connector',
    manifest: FIXTURE_MANIFEST,
    initialize: async (context: PluginContext) => {
      contexts.push(context);
    },
  } as unknown as ZavorthPlugin;
  return { plugin, contexts };
}

function makeRegistryWithPlugin(): Promise<{ registry: PluginSdkRegistry; contexts: PluginContext[] }> {
  const { plugin, contexts } = makeFakePlugin();
  const registry = new PluginSdkRegistry();
  return registry.registerAndInitialize(plugin, {}).then(() => ({ registry, contexts }));
}

function makeSettingsService(): { service: PackageSettingsService; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'package-manage-settings-'));
  const store = new PackageSettingsSqliteStore({ dbPath: path.join(dir, 'settings.db') });
  const service = new PackageSettingsService({
    store,
    vault: new PackageSecretVault({ store: new MemorySecretStore() }),
    now: () => new Date('2026-09-28T12:00:00.000Z'),
  });
  return { service, cleanup: () => store.close() };
}

describe('ZavorthPackageManagementTool', () => {
  it('searches the unified catalog across package kinds', async () => {
    const tool = new ZavorthPackageManagementTool({
      registry: new PluginSdkRegistry(),
      settings: makeSettingsService().service,
      catalogSearch: {
        search: (query: string) => ({
          ok: true,
          query,
          rows: [
            { kind: 'channel', id: 'telegram', name: 'Telegram', source: 'gateway' },
            { kind: 'provider', id: 'openai', name: 'OpenAI', source: 'provider-catalog' },
          ],
          counts: { capability: 0, skill: 0, provider: 1, channel: 1 },
          findings: [],
        }),
      },
    });

    const result = JSON.parse(await tool.execute({ action: 'search', query: 'mess' })) as {
      ok: boolean;
      query: string;
      rows: Array<{ kind: string; id: string }>;
      counts: { provider: number; channel: number };
    };
    expect(result.ok).toBe(true);
    expect(result.query).toBe('mess');
    expect(result.rows.map((row) => row.kind)).toEqual(['channel', 'provider']);
    expect(result.counts.provider).toBe(1);
    expect(result.counts.channel).toBe(1);
  });

  it('requires a query for the search action', async () => {
    const tool = new ZavorthPackageManagementTool({ registry: new PluginSdkRegistry() });

    const result = JSON.parse(await tool.execute({ action: 'search' })) as { error: string };
    expect(result.error).toBe('The search action requires a query.');
  });

  it('lists installed packages with status and tools', async () => {
    const { registry } = await makeRegistryWithPlugin();
    const tool = new ZavorthPackageManagementTool({
      registry,
      settings: makeSettingsService().service,
    });

    const result = JSON.parse(await tool.execute({ action: 'list' })) as {
      count: number;
      packages: Array<{ id: string; status: string }>;
    };
    expect(result.count).toBe(1);
    expect(result.packages[0].id).toBe('fixture-connector');
    expect(result.packages[0].status).toBe('active');
  });

  it('inspects a package through the UPC lens', async () => {
    const { registry } = await makeRegistryWithPlugin();
    const tool = new ZavorthPackageManagementTool({
      registry,
      settings: makeSettingsService().service,
    });

    const result = JSON.parse(await tool.execute({ action: 'inspect', id: 'fixture-connector' })) as {
      id: string;
      manifest: { kinds: string[]; permissions: Array<{ kind: string }> };
    };
    expect(result.id).toBe('fixture-connector');
    expect(result.manifest.kinds).toContain('capability');
    expect(result.manifest.permissions[0].kind).toBe('filesystem.read');
  });

  it('configures settings with vault-backed secrets and hot-reloads the registration', async () => {
    const { registry, contexts } = await makeRegistryWithPlugin();
    const settings = makeSettingsService();
    try {
      const tool = new ZavorthPackageManagementTool({ registry, settings: settings.service });

      const result = JSON.parse(
        await tool.execute({
          action: 'configure',
          id: 'fixture-connector',
          values: { apiKey: 'plain-secret-value', retries: '4' },
        }),
      ) as { configured: string; stored: Record<string, unknown>; reloaded: boolean };

      expect(result.configured).toBe('fixture-connector');
      expect(result.reloaded).toBe(true);
      expect(String(result.stored.apiKey)).toMatch(/^vault:\/\//);
      expect(JSON.stringify(result.stored)).not.toContain('plain-secret-value');
      expect(contexts).toHaveLength(2);
      const reloadedConfig = contexts[1].config as Record<string, unknown>;
      expect(reloadedConfig.apiKey).toBe('plain-secret-value');
      expect(reloadedConfig.retries).toBe(4);
    } finally {
      settings.cleanup();
    }
  });

  it('blocks uninstall without explicit confirmation and completes with it', async () => {
    const { registry } = await makeRegistryWithPlugin();
    const tool = new ZavorthPackageManagementTool({
      registry,
      settings: makeSettingsService().service,
    });

    const blocked = JSON.parse(await tool.execute({ action: 'uninstall', id: 'fixture-connector' })) as {
      uninstalled: boolean;
    };
    expect(blocked.uninstalled).toBe(false);

    const done = JSON.parse(
      await tool.execute({ action: 'uninstall', id: 'fixture-connector', confirmed: true }),
    ) as { uninstalled: boolean };
    expect(done.uninstalled).toBe(true);
    expect(registry.listPlugins()).toHaveLength(0);
  });

  it('verifies the installed manifest against the universal contract', async () => {
    const { registry } = await makeRegistryWithPlugin();
    const tool = new ZavorthPackageManagementTool({
      registry,
      settings: makeSettingsService().service,
    });

    const result = JSON.parse(await tool.execute({ action: 'verify', id: 'fixture-connector' })) as {
      manifestValid: boolean;
      runtimeStatus: string;
    };
    expect(result.manifestValid).toBe(true);
    expect(result.runtimeStatus).toBe('active');
  });

  it('scaffolds a new package on create', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'package-create-'));
    const tool = new ZavorthPackageManagementTool({
      registry: new PluginSdkRegistry(),
      settings: makeSettingsService().service,
    });

    const result = JSON.parse(await tool.execute({ action: 'create', id: 'fresh-plugin', root })) as {
      created: string;
      files: string[];
    };
    expect(result.created).toBe('fresh-plugin');
    expect(fs.existsSync(path.join(root, 'plugins', 'fresh-plugin', 'zavorth.plugin.json'))).toBe(true);
    expect(result.files.length).toBeGreaterThan(0);
  });

  it('rejects unknown actions and missing ids', async () => {
    const tool = new ZavorthPackageManagementTool({
      registry: new PluginSdkRegistry(),
      settings: makeSettingsService().service,
    });

    const unknown = JSON.parse(await tool.execute({ action: 'teleport' })) as { error: string };
    expect(unknown.error).toContain('Unknown action');

    const missing = JSON.parse(await tool.execute({ action: 'inspect' })) as { error: string };
    expect(missing.error).toContain('requires a package id');
  });
});

describe('registerChannelPackage facade', () => {
  it('derives the platform descriptor from a UPC channel manifest', () => {
    const descriptors: unknown[] = [];
    const ledgerEntries: unknown[] = [];
    const registry = {
      registerPlatformDescriptor: (descriptor: unknown) => {
        descriptors.push(descriptor);
      },
    } as unknown as ChannelGatewayRegistry;
    const ledger = {
      record: (entry: unknown) => {
        ledgerEntries.push(entry);
      },
    } as unknown as ChannelDeliveryLedgerService;

    const upc: ZavorthPackageManifest = {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: 'acme-chat',
      version: '0.0.0',
      label: 'Acme Chat',
      summary: 'Acme chat channel',
      description: 'Acme chat channel',
      kind: 'channel',
      kinds: ['channel'],
      tags: [],
      author: null,
      license: null,
      homepage: null,
      source: { kind: 'local', locator: 'acme-chat', digest: null, trusted: false },
      compatibility: null,
      capabilities: [],
      permissions: [],
      entrypoint: null,
      lifecycle: null,
      policy: null,
      settingsSchema: null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: {
        maxMessageLength: 2048,
        supportsMedia: true,
        supportsInteractiveApprovals: true,
        isPublicSurface: false,
      },
      skill: null,
      capability: null,
      extensions: {},
    };

    registerChannelPackage(upc, { registry, ledger });

    expect(descriptors).toHaveLength(1);
    const descriptor = descriptors[0] as {
      id: string;
      label: string;
      category: string;
      maxMessageLength: number;
      supportsMedia: boolean;
      supportsInteractiveApprovals: boolean;
    };
    expect(descriptor.id).toBe('acme-chat');
    expect(descriptor.label).toBe('Acme Chat');
    expect(descriptor.category).toBe('channels');
    expect(descriptor.maxMessageLength).toBe(2048);
    expect(descriptor.supportsMedia).toBe(true);
    expect(descriptor.supportsInteractiveApprovals).toBe(true);
    expect(ledgerEntries).toHaveLength(1);
  });
});
