/**
 * Package settings behavior contracts.
 *
 * The golden flow proves the whole surface chain: the schema form renders
 * from the manifest, values apply with secrets going to the vault as
 * references, the raw store never sees a plaintext secret, resolved values
 * flow back for runtime registration, and every write notifies listeners so
 * registrations hot-reload with fresh config.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ZavorthPackageManifestValidator } from '../../../../src/contracts/package/ZavorthPackageManifestValidator.js';
import { type ZavorthPackageManifest } from '../../../../src/domain/ecosystem/application/contracts/ZavorthPackageManifest.js';
import { ProviderSecretStore } from '../../../../src/domain/providers/application/services/ProviderSecretStore.js';
import { PackageSecretVault } from '../../../../src/domain/ecosystem/package-manifests/PackageSecretVault.js';
import { PackageSettingsService, type PackageSettingsForm } from '../../../../src/domain/ecosystem/package-manifests/PackageSettingsService.js';
import { PackageSettingsSqliteStore } from '../../../../src/shared/infrastructure/storage/PackageSettingsSqliteStore.js';
import { handleZavorthPackageCliCommand } from '../../../../src/presentation/cli/commands/ZavorthPackageCliCommand.js';
import type { ZavorthCliFlags, CliWriter, CliExecutionResult } from '../../../../src/presentation/cli/ZavorthCliContract.js';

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

const RAW_MANIFEST = {
  id: 'acme-connector',
  version: '1.0.0',
  label: 'Acme Connector',
  summary: 'Fixture connector',
  description: 'Fixture connector',
  kind: 'provider',
  source: { kind: 'registry', locator: 'registry://acme-connector', trusted: true },
  settingsSchema: {
    type: 'object',
    properties: {
      apiKey: { type: 'string', title: 'API key', 'x-secret': true },
      retries: { type: 'number', title: 'Retries', default: 3 },
      region: { type: 'string', title: 'Region', enum: ['us', 'eu'] },
      note: { type: 'string', title: 'Note' },
    },
    required: ['apiKey', 'retries'],
  },
  provider: { aliases: [], envVars: [], baseUrl: null, authType: 'api_key', defaultModel: null },
};

function loadManifest(): ZavorthPackageManifest {
  const validation = ZavorthPackageManifestValidator.validate(RAW_MANIFEST);
  if (!validation.valid || !validation.manifest) {
    throw new Error(`Fixture manifest must validate: ${validation.errors.join('; ')}`);
  }
  return validation.manifest;
}

function makeService(): { service: PackageSettingsService; vault: PackageSecretVault; store: PackageSettingsSqliteStore; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'package-settings-'));
  const store = new PackageSettingsSqliteStore({ dbPath: path.join(dir, 'settings.db') });
  const memoryStore = new MemorySecretStore();
  const vault = new PackageSecretVault({ store: memoryStore });
  const service = new PackageSettingsService({
    store,
    vault,
    now: () => new Date('2026-09-28T12:00:00.000Z'),
  });
  return { service, vault, store, cleanup: () => store.close() };
}

describe('PackageSettingsService', () => {
  it('builds the settings form from the manifest schema', () => {
    const { service, cleanup } = makeService();
    try {
      const form: PackageSettingsForm = service.buildSettingsForm(loadManifest());
      expect(form.packageId).toBe('acme-connector');
      expect(form.fields.map((field) => field.id)).toEqual(['apiKey', 'retries', 'region', 'note']);
      expect(form.fields[0].type).toBe('secret');
      expect(form.fields[0].required).toBe(true);
      expect(form.fields[2].type).toBe('select');
      expect(form.fields[2].options.map((option) => option.value)).toEqual(['us', 'eu']);
    } finally {
      cleanup();
    }
  });

  it('stores secrets as vault references and never in plain form', async () => {
    const { service, store, cleanup } = makeService();
    try {
      const manifest = loadManifest();
      await service.applySettingsValues(manifest, {
        apiKey: 'super-secret-plaintext-value',
        retries: '5',
        region: 'us',
      });

      const stored = service.getStoredSettings('acme-connector');
      expect(String(stored.apiKey)).toMatch(/^vault:\/\//);
      expect(stored.retries).toBe(5);
      expect(stored.region).toBe('us');
      expect(JSON.stringify(stored)).not.toContain('super-secret-plaintext-value');
      expect(JSON.stringify(store.get('acme-connector'))).not.toContain('super-secret-plaintext-value');
    } finally {
      cleanup();
    }
  });

  it('resolves settings with the secret value for runtime registration', async () => {
    const { service, cleanup } = makeService();
    try {
      const manifest = loadManifest();
      await service.applySettingsValues(manifest, {
        apiKey: 'super-secret-plaintext-value',
        retries: '5',
        region: 'us',
      });

      const resolved = await service.resolveSettings('acme-connector');
      expect(resolved.apiKey).toBe('super-secret-plaintext-value');
      expect(resolved.retries).toBe(5);
      expect(resolved.region).toBe('us');
    } finally {
      cleanup();
    }
  });

  it('notifies listeners with resolved values on every write', async () => {
    const { service, cleanup } = makeService();
    try {
      const events: Array<[string, Record<string, string | number | boolean>]> = [];
      const unsubscribe = service.onChange((packageId, resolved) => {
        events.push([packageId, resolved]);
      });

      await service.applySettingsValues(loadManifest(), {
        apiKey: 'super-secret-plaintext-value',
        retries: '5',
        region: 'us',
      });

      expect(events).toHaveLength(1);
      expect(events[0][0]).toBe('acme-connector');
      expect(events[0][1].apiKey).toBe('super-secret-plaintext-value');
      unsubscribe();
    } finally {
      cleanup();
    }
  });

  it('merges partial applies into previously stored settings', async () => {
    const { service, cleanup } = makeService();
    try {
      const manifest = loadManifest();
      await service.applySettingsValues(manifest, {
        apiKey: 'first-secret',
        retries: '5',
        region: 'us',
      });
      await service.applySettingsValues(manifest, { note: 'hello' });

      const stored = service.getStoredSettings('acme-connector');
      expect(String(stored.apiKey)).toMatch(/^vault:\/\//);
      expect(stored.retries).toBe(5);
      expect(stored.note).toBe('hello');
    } finally {
      cleanup();
    }
  });

  it('rotates the vault reference when a secret is replaced', async () => {
    const { service, vault, cleanup } = makeService();
    try {
      const manifest = loadManifest();
      await service.applySettingsValues(manifest, {
        apiKey: 'first-secret',
        retries: '5',
        region: 'us',
      });
      const firstRef = String(service.getStoredSettings('acme-connector').apiKey);

      await service.applySettingsValues(manifest, { apiKey: 'second-secret' });
      const secondRef = String(service.getStoredSettings('acme-connector').apiKey);

      expect(secondRef).not.toBe(firstRef);
      expect(await vault.resolveSecret(firstRef)).toBeNull();
      expect(await vault.resolveSecret(secondRef)).toBe('second-secret');
    } finally {
      cleanup();
    }
  });

  it('rejects undeclared keys and missing required fields', async () => {
    const { service, cleanup } = makeService();
    try {
      await expect(
        service.applySettingsValues(loadManifest(), { bogus: 'x', apiKey: 's', retries: '1' }),
      ).rejects.toThrow('not declared');

      const { service: fresh } = (() => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'package-settings-required-'));
        const store = new PackageSettingsSqliteStore({ dbPath: path.join(dir, 'settings.db') });
        const memoryStore = new MemorySecretStore();
        const freshService = new PackageSettingsService({
          store,
          vault: new PackageSecretVault({ store: memoryStore }),
          now: () => new Date('2026-09-28T12:00:00.000Z'),
        });
        return { service: freshService };
      })();
      await expect(
        fresh.applySettingsValues(loadManifest(), { region: 'us' }),
      ).rejects.toThrow('required');
    } finally {
      cleanup();
    }
  });
});

describe('zavorth package config (CLI surface)', () => {
  const previousZavorthHome = process.env.ZAVORTH_HOME;

  beforeAll(() => {
    process.env.ZAVORTH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'package-cli-home-'));
  });

  afterAll(() => {
    if (previousZavorthHome === undefined) {
      delete process.env.ZAVORTH_HOME;
    } else {
      process.env.ZAVORTH_HOME = previousZavorthHome;
    }
  });

  function makeCliFlags(json: boolean): ZavorthCliFlags {
    return {
      command: 'package',
      repl: false,
      json,
      live: false,
      userId: 'tester',
      platform: 'web',
      chatId: 'chat-1',
      sessionId: 'session-1',
      workspaceHint: null,
      commandText: null,
      headless: true,
      approvalMode: null,
    };
  }

  function makeWriter(): { writer: CliWriter; lines: string[] } {
    const lines: string[] = [];
    return { writer: { line: (text) => lines.push(text), error: (text) => lines.push(text) }, lines };
  }

  function writeTempManifest(): string {
    const manifestPath = path.join(String(process.env.ZAVORTH_HOME), 'acme-manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(RAW_MANIFEST), 'utf8');
    return manifestPath;
  }

  function writeTempSecretFreeManifest(): string {
    const manifestPath = path.join(String(process.env.ZAVORTH_HOME), 'acme-manifest-secret-free.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        id: 'acme-connector',
        version: '1.0.0',
        label: 'Acme Connector',
        summary: 'Fixture connector',
        description: 'Fixture connector',
        kind: 'provider',
        source: { kind: 'registry', locator: 'registry://acme-connector', trusted: true },
        settingsSchema: {
          type: 'object',
          properties: {
            retries: { type: 'number', title: 'Retries', default: 3 },
            region: { type: 'string', title: 'Region', enum: ['us', 'eu'] },
          },
        },
        provider: { aliases: [], envVars: [], baseUrl: null, authType: 'api_key', defaultModel: null },
      }),
      'utf8',
    );
    return manifestPath;
  }

  it('renders the form and stored values without applying', async () => {
    const manifestPath = writeTempManifest();
    const { writer, lines } = makeWriter();
    const result: CliExecutionResult = await handleZavorthPackageCliCommand({
      args: ['config', 'acme-connector', '--manifest', manifestPath],
      flags: makeCliFlags(false),
      writer,
    });

    expect(result.ok).toBe(true);
    const out = lines.join('\n');
    expect(out).toContain('API key');
    expect(out).toContain('Retries');
    expect(out).toContain('required · secret');
  });

  it('applies non-secret values and shows the stored result', async () => {
    const manifestPath = writeTempSecretFreeManifest();
    const { writer, lines } = makeWriter();
    const result = await handleZavorthPackageCliCommand({
      args: [
        'config',
        'acme-connector',
        '--manifest',
        manifestPath,
        '--set',
        'retries=7',
        '--set',
        'region=eu',
      ],
      flags: makeCliFlags(false),
      writer,
    });

    expect(result.ok).toBe(true);
    expect(result.error).toBeNull();
    expect(lines.join('\n')).toContain('current: 7');
    expect(lines.join('\n')).toContain('current: eu');
  });

  it('rejects a config call without manifest path', async () => {
    const { writer } = makeWriter();
    const result = await handleZavorthPackageCliCommand({
      args: ['config', 'acme-connector'],
      flags: makeCliFlags(false),
      writer,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('--manifest');
  });
});
