/**
 * Package manifest adapters (Fase 27, U0.1 — migration by facade, rule 9).
 *
 * Each legacy dialect becomes a ZavorthPackageManifest through a pure
 * adapter; the reverse facades (as*) let existing loaders consume UPC
 * manifests without touching their call sites. Nothing here mutates inputs —
 * adapters translate, callers migrate, and the final sweep deletes the
 * dialects once every caller speaks UPC.
 */

import type { PluginManifest, PluginSettingField } from '../../plugin-sdk/manifest.js';
import type {
  ZavorthPluginManifest,
} from '../../contracts/core/PluginManifestContract.js';
import type {
  ProviderPluginManifest,
  ChannelPluginManifest,
} from '../../providers/plugins/ProviderPluginManifest.js';
import type { CapabilityImportManifest } from '../../contracts/capability/CapabilityImportContract.js';
import {
  ZAVORTH_PACKAGE_CONTRACT_VERSION,
  type ZavorthPackageManifest,
  type ZavorthPackageKind,
  type ZavorthPackagePermission,
  type ZavorthPackagePermissionKind,
  type ZavorthPackageSettingsSchema,
  type ZavorthPackageSettingField,
} from '../../contracts/package/ZavorthPackageManifest.js';

const FLAT_PERMISSION_SCOPE_BY_KIND: Record<string, ZavorthPackagePermission['scope']> = {
  'filesystem.read': 'workspace',
  'filesystem.write': 'workspace',
  'network.http': 'external',
  'network.websocket': 'external',
  'shell.exec': 'system',
  'process.spawn': 'system',
};

const DEFAULT_FLAT_PERMISSION_SCOPE: ZavorthPackagePermission['scope'] = 'local';

const SDK_CAPABILITY_KIND_BY_PLUGIN_CAPABILITY: Record<string, ZavorthPackageKind> = {
  llm_provider: 'provider',
  channel_adapter: 'channel',
};

function inferKindsFromCapabilities(capabilities: ReadonlyArray<string>): ZavorthPackageKind[] {
  const kinds: ZavorthPackageKind[] = [];
  for (const capability of capabilities) {
    const mapped = SDK_CAPABILITY_KIND_BY_PLUGIN_CAPABILITY[capability];
    if (mapped && !kinds.includes(mapped)) {
      kinds.push(mapped);
    }
  }
  if (!kinds.includes('capability')) {
    kinds.push('capability');
  }
  return kinds;
}

function richPermissionFromFlat(kind: string): ZavorthPackagePermission {
  return {
    kind: kind as ZavorthPackagePermissionKind,
    scope: FLAT_PERMISSION_SCOPE_BY_KIND[kind] ?? DEFAULT_FLAT_PERMISSION_SCOPE,
    reason: 'Inherited from the plugin-sdk manifest during UPC migration',
    required: true,
  };
}

function settingFieldToJsonSchemaProperty(field: PluginSettingField): Record<string, unknown> {
  if (field.type === 'select') {
    return {
      type: 'string',
      title: field.label,
      description: field.description ?? undefined,
      enum: (field.options ?? []).map((option) => option.value),
      default: field.defaultValue ?? undefined,
    };
  }
  if (field.type === 'secret') {
    return {
      type: 'string',
      title: field.label,
      description: field.description ?? undefined,
      'x-secret': true,
    };
  }
  return {
    type: field.type,
    title: field.label,
    description: field.description ?? undefined,
    default: field.defaultValue ?? undefined,
  };
}

function typedFieldsToJsonSchema(fields: Record<string, PluginSettingField>): ZavorthPackageSettingsSchema {
  const properties: Record<string, unknown> = {};
  const requiredKeys: string[] = [];
  for (const [key, field] of Object.entries(fields)) {
    properties[key] = settingFieldToJsonSchemaProperty(field);
    if (field.required) {
      requiredKeys.push(key);
    }
  }
  const jsonSchema: Record<string, unknown> = {
    type: 'object',
    properties,
  };
  if (requiredKeys.length > 0) {
    jsonSchema.required = requiredKeys;
  }
  return {
    jsonSchema,
    fields: fields as unknown as Record<string, ZavorthPackageSettingField>,
  };
}

export class PackageManifestAdapterService {
  /** plugin-sdk PluginManifest (dialect 1) -> UPC. */
  public static fromPluginManifest(manifest: PluginManifest): ZavorthPackageManifest {
    const kinds = inferKindsFromCapabilities(manifest.capabilities);
    return {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: manifest.name,
      version: manifest.version,
      label: manifest.displayName ?? manifest.name,
      summary: manifest.description,
      description: manifest.description,
      kind: kinds[0],
      kinds,
      tags: [],
      author: manifest.author ?? null,
      license: manifest.license ?? null,
      homepage: manifest.homepage ?? null,
      source: {
        kind: 'local',
        locator: manifest.main,
        digest: null,
        trusted: false,
      },
      compatibility: manifest.minZavorthVersion
        ? { zavorthVersion: manifest.minZavorthVersion, minimumNodeVersion: null }
        : null,
      capabilities: manifest.capabilities.map((capability) => ({
        id: capability,
        intent: capability,
        label: capability,
        summary: `plugin-sdk capability ${capability}`,
        artifactKinds: [],
        command: null,
      })),
      permissions: manifest.permissions.map(richPermissionFromFlat),
      entrypoint: {
        module: manifest.main,
        exportName: 'default',
        runtime: 'node',
      },
      lifecycle: null,
      policy: null,
      settingsSchema: manifest.settingsSchema ? typedFieldsToJsonSchema(manifest.settingsSchema) : null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: null,
      skill: null,
      capability: null,
      extensions: { ...(manifest.extensions ?? {}) },
    };
  }

  /** ZavorthPluginManifest, Plugin OS (dialect 2 — the richest) -> UPC. */
  public static fromZavorthPluginManifest(manifest: ZavorthPluginManifest): ZavorthPackageManifest {
    const kind: ZavorthPackageKind = manifest.moduleKind === 'provider'
      ? 'provider'
      : manifest.moduleKind === 'channel'
        ? 'channel'
        : 'capability';
    return {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: manifest.id,
      version: manifest.version,
      label: manifest.label,
      summary: manifest.summary,
      description: manifest.description,
      kind,
      kinds: [kind],
      tags: [...manifest.tags],
      author: null,
      license: null,
      homepage: null,
      source: {
        kind: manifest.source.kind,
        locator: manifest.source.locator,
        digest: manifest.source.digest ?? null,
        trusted: manifest.source.trusted,
      },
      compatibility: {
        zavorthVersion: manifest.compatibility.zavorthVersion,
        minimumNodeVersion: manifest.compatibility.minimumNodeVersion ?? null,
      },
      capabilities: manifest.capabilities.map((binding) => ({
        id: binding.id,
        intent: binding.intent,
        label: binding.label,
        summary: binding.summary,
        artifactKinds: [...(binding.artifactKinds ?? [])],
        command: binding.command
          ? {
              name: binding.command.name,
              aliases: [...(binding.command.aliases ?? [])],
              usage: binding.command.usage ?? null,
            }
          : null,
      })),
      permissions: manifest.permissions.map((permission) => ({
        kind: permission.kind as ZavorthPackagePermissionKind,
        scope: permission.scope,
        reason: permission.reason,
        required: permission.required,
      })),
      entrypoint: {
        module: manifest.entrypoint.module,
        exportName: manifest.entrypoint.exportName,
        runtime: manifest.entrypoint.runtime,
      },
      lifecycle: {
        actions: [...manifest.lifecycle.actions],
        defaultAction: manifest.lifecycle.defaultAction,
      },
      policy: {
        defaultTrust: manifest.policy.defaultTrust,
        requiresApproval: manifest.policy.requiresApproval,
        allowNetworkByDefault: manifest.policy.allowNetworkByDefault,
        allowFilesystemWriteByDefault: manifest.policy.allowFilesystemWriteByDefault,
        allowProcessSpawnByDefault: manifest.policy.allowProcessSpawnByDefault,
        sandboxProfile: manifest.policy.sandboxProfile,
      },
      settingsSchema: null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: null,
      skill: null,
      capability: null,
      extensions: {},
    };
  }

  /** ProviderPluginManifest (dialect 3) -> UPC. */
  public static fromProviderPluginManifest(manifest: ProviderPluginManifest): ZavorthPackageManifest {
    return {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: manifest.name,
      version: '0.0.0',
      label: manifest.name,
      summary: manifest.description ?? `${manifest.name} provider plugin`,
      description: manifest.description ?? `${manifest.name} provider plugin`,
      kind: 'provider',
      kinds: ['provider'],
      tags: [],
      author: null,
      license: null,
      homepage: null,
      source: {
        kind: 'registry',
        locator: manifest.name,
        digest: null,
        trusted: false,
      },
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
      provider: {
        aliases: [...(manifest.aliases ?? [])],
        envVars: [...(manifest.envVars ?? [])],
        baseUrl: manifest.baseUrl ?? null,
        authType: manifest.authType ?? 'none',
        defaultModel: manifest.defaultModel ?? null,
      },
      channel: null,
      skill: null,
      capability: null,
      extensions: {},
    };
  }

  /** ChannelPluginManifest (dialect 4) -> UPC. */
  public static fromChannelPluginManifest(manifest: ChannelPluginManifest): ZavorthPackageManifest {
    return {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: manifest.id ?? manifest.name,
      version: '0.0.0',
      label: manifest.label ?? manifest.name,
      summary: manifest.description ?? `${manifest.name} channel plugin`,
      description: manifest.description ?? `${manifest.name} channel plugin`,
      kind: 'channel',
      kinds: ['channel'],
      tags: [],
      author: null,
      license: null,
      homepage: null,
      source: {
        kind: 'local',
        locator: manifest.main ?? manifest.name,
        digest: null,
        trusted: false,
      },
      compatibility: null,
      capabilities: [],
      permissions: [],
      entrypoint: manifest.main
        ? { module: manifest.main, exportName: 'default', runtime: 'node' }
        : null,
      lifecycle: null,
      policy: null,
      settingsSchema: null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: {
        maxMessageLength: manifest.maxMessageLength ?? null,
        supportsMedia: manifest.supportsMedia ?? false,
        supportsInteractiveApprovals: manifest.supportsInteractiveApprovals ?? false,
        isPublicSurface: manifest.isPublicSurface ?? false,
      },
      skill: null,
      capability: null,
      extensions: {},
    };
  }

  /** CapabilityImportManifest (F26.0 pack, the lineage UPC extends) -> UPC. */
  public static fromCapabilityImportManifest(manifest: CapabilityImportManifest): ZavorthPackageManifest {
    const requiresApproval = manifest.items.some((item) => item.governance?.requiresApproval === true);
    return {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id: manifest.packId,
      version: '0.0.0',
      label: manifest.label,
      summary: manifest.summary ?? `${manifest.label} capability pack`,
      description: manifest.summary ?? `${manifest.label} capability pack`,
      kind: 'capability',
      kinds: ['capability'],
      tags: [],
      author: null,
      license: null,
      homepage: null,
      source: {
        kind: 'registry',
        locator: manifest.source?.label ?? manifest.packId,
        digest: null,
        trusted: false,
      },
      compatibility: null,
      capabilities: manifest.items.map((item) => ({
        id: item.id,
        intent: item.kind,
        label: item.label,
        summary: item.summary,
        artifactKinds: [...(item.tags ?? [])],
        command: null,
      })),
      permissions: [],
      entrypoint: null,
      lifecycle: null,
      policy: requiresApproval
        ? {
            defaultTrust: 'review',
            requiresApproval: true,
            allowNetworkByDefault: false,
            allowFilesystemWriteByDefault: false,
            allowProcessSpawnByDefault: false,
            sandboxProfile: 'restricted',
          }
        : null,
      settingsSchema: null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: null,
      skill: null,
      capability: {
        items: [...manifest.items],
      },
      extensions: {},
    };
  }

  /** Reverse facade: a UPC package speaks the ProviderPluginManifest shape. */
  public static asProviderPlugin(manifest: ZavorthPackageManifest): ProviderPluginManifest {
    return {
      name: manifest.id,
      aliases: manifest.provider?.aliases ?? [],
      description: manifest.summary,
      envVars: manifest.provider?.envVars ?? [],
      baseUrl: manifest.provider?.baseUrl ?? undefined,
      authType: manifest.provider?.authType ?? 'none',
      defaultModel: manifest.provider?.defaultModel ?? undefined,
    };
  }

  /** Reverse facade: a UPC package speaks the ChannelPluginManifest shape. */
  public static asChannelPlugin(manifest: ZavorthPackageManifest): ChannelPluginManifest {
    return {
      name: manifest.id,
      type: 'channel',
      id: manifest.id,
      label: manifest.label,
      description: manifest.summary,
      main: manifest.entrypoint?.module ?? undefined,
      maxMessageLength: manifest.channel?.maxMessageLength ?? undefined,
      supportsMedia: manifest.channel?.supportsMedia ?? false,
      supportsInteractiveApprovals: manifest.channel?.supportsInteractiveApprovals ?? false,
      isPublicSurface: manifest.channel?.isPublicSurface ?? false,
    };
  }
}
