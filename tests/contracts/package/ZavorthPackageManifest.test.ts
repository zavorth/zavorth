/**
 * The validator is hardened: mixed kinds are legal, vendor x-* fields are
 * preserved verbatim with one warning each, unknown fields warn and are
 * ignored, and a permission without a reason is an error. Every extension
 * dialect must roundtrip into UPC without losing a single field.
 */

import { ZavorthPackageManifestValidator } from '../../../src/contracts/package/ZavorthPackageManifestValidator.js';
import { PackageManifestAdapterService } from '../../../src/domain/ecosystem/package-manifests/PackageManifestAdapterService.js';
import { ZAVORTH_PACKAGE_CONTRACT_VERSION, type ZavorthPackageManifest } from '../../../src/domain/ecosystem/application/contracts/ZavorthPackageManifest.js';
import type { PluginManifest } from '../../../src/domain/ecosystem/plugin-sdk/manifest.js';
import {
  ZAVORTH_PLUGIN_OS_API_VERSION,
  type ZavorthPluginManifest,
} from '../../../src/contracts/core/PluginManifestContract.js';
import type { ProviderPluginDeclaration } from '../../../src/domain/providers/infrastructure/plugins/ProviderPlugin.js';
import type { CapabilityImportManifest } from '../../../src/contracts/capability/CapabilityImportContract.js';

const SDK_MANIFEST: PluginManifest = {
  name: 'example-plugin',
  version: '1.2.0',
  displayName: 'Example Plugin',
  description: 'Fixture plugin for parity',
  author: 'Zavorth',
  license: 'Apache-2.0',
  main: 'index.js',
  capabilities: ['tools', 'llm_provider'],
  permissions: ['filesystem.read', 'network.http', 'shell.exec'],
  settingsSchema: {
    apiKey: { type: 'secret', label: 'API key', required: true },
    retries: { type: 'number', label: 'Retries', defaultValue: 3 },
  },
};

const PLUGIN_OS_MANIFEST: ZavorthPluginManifest = {
  schemaVersion: ZAVORTH_PLUGIN_OS_API_VERSION,
  id: 'ops-plugin',
  label: 'Ops Plugin',
  version: '0.4.1',
  moduleKind: 'tool',
  summary: 'Fixture',
  description: 'Fixture plugin-os manifest',
  tags: ['ops'],
  source: { kind: 'registry', locator: 'registry://ops-plugin', digest: 'abc', trusted: true },
  compatibility: { zavorthVersion: '1.0.0', pluginApiVersion: ZAVORTH_PLUGIN_OS_API_VERSION },
  capabilities: [
    {
      id: 'run-ops',
      intent: 'ops',
      label: 'Run ops',
      summary: 'Runs an op',
      artifactKinds: ['report'],
      command: { name: '/ops', aliases: ['/o'], usage: '/ops <id>' },
    },
  ],
  permissions: [
    { kind: 'filesystem.read', scope: 'workspace', reason: 'Read reports', required: true },
    { kind: 'secret.read', scope: 'local', reason: 'Load credentials', required: false },
  ],
  entrypoint: { module: 'dist/index.js', exportName: 'plugin', runtime: 'node' },
  lifecycle: { actions: ['install', 'enable', 'disable'], defaultAction: 'install' },
  policy: {
    defaultTrust: 'review',
    requiresApproval: true,
    allowNetworkByDefault: false,
    allowFilesystemWriteByDefault: false,
    allowProcessSpawnByDefault: false,
    sandboxProfile: 'restricted',
  },
  artifactKinds: ['report'],
  receiptKinds: ['install'],
};

const PROVIDER_MANIFEST: ProviderPluginDeclaration = {
  name: 'acme',
  aliases: ['acme-ai'],
  description: 'Acme provider',
  envVars: ['ACME_API_KEY'],
  baseUrl: 'https://api.acme.test/v1',
  authType: 'api_key',
  defaultModel: 'acme-large',
};

const CHANNEL_PACKAGE: ZavorthPackageManifest = {
  schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
  id: 'acme-chat',
  version: '0.0.0',
  label: 'Acme Chat',
  summary: 'Acme channel',
  description: 'Acme channel',
  kind: 'channel',
  kinds: ['channel'],
  tags: [],
  author: null,
  license: null,
  homepage: null,
  source: { kind: 'local', locator: 'dist/channel.js', digest: null, trusted: false },
  compatibility: null,
  capabilities: [],
  permissions: [],
  entrypoint: { module: 'dist/channel.js', exportName: 'default', runtime: 'node' },
  lifecycle: null,
  policy: null,
  settingsSchema: null,
  governance: null,
  activation: null,
  requirements: null,
  provider: null,
  channel: {
    maxMessageLength: 4096,
    supportsMedia: true,
    supportsInteractiveApprovals: true,
    isPublicSurface: false,
  },
  skill: null,
  capability: null,
  extensions: {},
};

const CAPABILITY_MANIFEST: CapabilityImportManifest = {
  packId: 'office-pack',
  label: 'Office',
  summary: 'Mail and calendar',
  items: [
    {
      id: 'mailbox',
      kind: 'runtime-capability',
      label: 'Mailbox',
      summary: 'Universal mailbox',
      governance: { requiresApproval: true, risk: 'attention' },
    },
  ],
};

describe('ZavorthPackageManifestValidator', () => {
  it('accepts a crazy manifest with mixed kinds, x-* extensions, and unknown fields', () => {
    const result = ZavorthPackageManifestValidator.validate({
      id: 'mixed-thing',
      version: '2.0.0',
      label: 'Mixed Thing',
      summary: 'Carries several kinds at once',
      description: 'Fixture with mixed kinds',
      kind: 'skill',
      kinds: ['skill', 'provider'],
      source: { kind: 'workspace', locator: 'workspace://mixed', trusted: true },
      permissions: [
        { kind: 'filesystem.read', scope: 'workspace', reason: 'Read docs', required: true },
      ],
      'x-vendor-theme': 'dark',
      'x-vendor-tier': 3,
      totallyUnknown: 'ignored',
    });

    expect(result.valid).toBe(true);
    expect(result.manifest?.kinds).toEqual(['skill', 'provider']);
    expect(result.manifest?.extensions).toEqual({ 'x-vendor-theme': 'dark', 'x-vendor-tier': 3 });
    expect(result.warnings).toEqual([
      'Manifest kind "skill" has no "skill" section — defaults apply',
      'Manifest kind "provider" has no "provider" section — defaults apply',
      'Manifest field "x-vendor-theme" preserved as vendor extension',
      'Manifest field "x-vendor-tier" preserved as vendor extension',
      'Manifest field "totallyUnknown" is unknown and was ignored',
    ]);
  });

  it('rejects missing id, unknown kind, unknown permission kind, and reasonless permission', () => {
    const missingId = ZavorthPackageManifestValidator.validate({
      version: '1.0.0',
      kind: 'skill',
      source: { kind: 'local', locator: 'x' },
    });
    expect(missingId.valid).toBe(false);
    expect(missingId.errors.some((error) => error.includes('"id"'))).toBe(true);

    const unknownKind = ZavorthPackageManifestValidator.validate({
      id: 'bad-kind',
      version: '1.0.0',
      kind: 'quantum',
      source: { kind: 'local', locator: 'x' },
    });
    expect(unknownKind.valid).toBe(false);
    expect(unknownKind.errors.some((error) => error.includes('unknown value'))).toBe(true);

    const badPermission = ZavorthPackageManifestValidator.validate({
      id: 'bad-perm',
      version: '1.0.0',
      kind: 'capability',
      source: { kind: 'local', locator: 'x' },
      permissions: [
        { kind: 'teleport.anywhere', scope: 'workspace', reason: 'why not', required: true },
      ],
    });
    expect(badPermission.valid).toBe(false);
    expect(badPermission.errors.some((error) => error.includes('unknown permission kind'))).toBe(true);

    const reasonless = ZavorthPackageManifestValidator.validate({
      id: 'no-reason',
      version: '1.0.0',
      kind: 'capability',
      source: { kind: 'local', locator: 'x' },
      permissions: [
        { kind: 'filesystem.read', scope: 'workspace', reason: '', required: true },
      ],
    });
    expect(reasonless.valid).toBe(false);
    expect(reasonless.errors.some((error) => error.includes('non-empty "reason"'))).toBe(true);
  });

  it('warns about secret settings fields and keeps them out of plain values', () => {
    const result = ZavorthPackageManifestValidator.validate({
      id: 'with-secrets',
      version: '1.0.0',
      kind: 'provider',
      source: { kind: 'registry', locator: 'r' },
      settingsSchema: {
        type: 'object',
        properties: {
          apiKey: { type: 'string', 'x-secret': true, title: 'API key' },
        },
        required: ['apiKey'],
      },
    });

    expect(result.valid).toBe(true);
    expect(result.warnings).toContain(
      'Manifest "settingsSchema" declares secret fields (apiKey) — values become vault references on write',
    );
    expect(result.manifest?.settingsSchema?.fields.apiKey.type).toBe('secret');
    expect(result.manifest?.settingsSchema?.fields.apiKey.required).toBe(true);
  });
});

describe('PackageManifestAdapterService parity', () => {
  it('adapts the plugin-sdk dialect preserving permissions, kinds, and secret settings', () => {
    const upc = PackageManifestAdapterService.fromPluginManifest(SDK_MANIFEST);
    expect(upc.schemaVersion).toBe(ZAVORTH_PACKAGE_CONTRACT_VERSION);
    expect(upc.id).toBe('example-plugin');
    expect(upc.kinds).toContain('provider');
    expect(upc.kinds).toContain('capability');
    expect(upc.permissions.map((permission) => permission.kind)).toEqual([
      'filesystem.read',
      'network.http',
      'shell.exec',
    ]);
    expect(upc.permissions[0].scope).toBe('workspace');
    expect(upc.permissions[1].scope).toBe('external');
    expect(upc.permissions[2].scope).toBe('system');
    const jsonSchema = upc.settingsSchema?.jsonSchema as { properties: Record<string, { type: string; 'x-secret'?: boolean }> };
    expect(jsonSchema.properties.apiKey['x-secret']).toBe(true);
    expect(jsonSchema.properties.retries.type).toBe('number');
  });

  it('adapts the plugin-os dialect preserving the rich permission and policy', () => {
    const upc = PackageManifestAdapterService.fromZavorthPluginManifest(PLUGIN_OS_MANIFEST);
    expect(upc.kind).toBe('capability');
    expect(upc.permissions).toEqual(PLUGIN_OS_MANIFEST.permissions);
    expect(upc.policy?.defaultTrust).toBe('review');
    expect(upc.policy?.sandboxProfile).toBe('restricted');
    expect(upc.source.trusted).toBe(true);
    expect(upc.source.digest).toBe('abc');
    expect(upc.entrypoint?.exportName).toBe('plugin');
    expect(upc.capabilities[0].command?.name).toBe('/ops');
  });

  it('roundtrips the provider declaration without losing a single field', () => {
    const upc = PackageManifestAdapterService.fromProviderPluginDeclaration(PROVIDER_MANIFEST);
    const back = PackageManifestAdapterService.asProviderPlugin(upc);

    expect(back.name).toBe(PROVIDER_MANIFEST.name);
    expect(back.aliases).toEqual(PROVIDER_MANIFEST.aliases);
    expect(back.description).toBe(PROVIDER_MANIFEST.description);
    expect(back.envVars).toEqual(PROVIDER_MANIFEST.envVars);
    expect(back.baseUrl).toBe(PROVIDER_MANIFEST.baseUrl);
    expect(back.authType).toBe(PROVIDER_MANIFEST.authType);
    expect(back.defaultModel).toBe(PROVIDER_MANIFEST.defaultModel);
  });

  it('carries the channel section through validation without losing a field', () => {
    const result = ZavorthPackageManifestValidator.validate(CHANNEL_PACKAGE);

    expect(result.valid).toBe(true);
    expect(result.manifest?.kind).toBe('channel');
    expect(result.manifest?.label).toBe('Acme Chat');
    expect(result.manifest?.entrypoint?.module).toBe('dist/channel.js');
    expect(result.manifest?.channel).toEqual({
      maxMessageLength: 4096,
      supportsMedia: true,
      supportsInteractiveApprovals: true,
      isPublicSurface: false,
    });
  });

  it('adapts the capability pack preserving items and approval governance', () => {
    const upc = PackageManifestAdapterService.fromCapabilityImportManifest(CAPABILITY_MANIFEST);
    expect(upc.kind).toBe('capability');
    expect(upc.capability?.items).toEqual(CAPABILITY_MANIFEST.items);
    expect(upc.policy?.requiresApproval).toBe(true);
  });

  it('produces valid UPC manifests from every dialect', () => {
    const candidates = [
      PackageManifestAdapterService.fromPluginManifest(SDK_MANIFEST),
      PackageManifestAdapterService.fromZavorthPluginManifest(PLUGIN_OS_MANIFEST),
      PackageManifestAdapterService.fromProviderPluginDeclaration(PROVIDER_MANIFEST),
      PackageManifestAdapterService.fromCapabilityImportManifest(CAPABILITY_MANIFEST),
    ];
    for (const candidate of candidates) {
      const result = ZavorthPackageManifestValidator.validate(candidate);
      expect(result.valid).toBe(true);
      expect(result.manifest?.schemaVersion).toBe(ZAVORTH_PACKAGE_CONTRACT_VERSION);
    }
  });
});
