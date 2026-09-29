/**
 * Zavorth Package Manifest validator (Fase 27, U0.1).
 *
 * Hardened validation: unknown top-level fields warn (never silently pass),
 * vendor `x-*` fields are preserved verbatim with a warning per field, and
 * mixed kinds are legal — a package may carry several kinds at once. The
 * validator is the only place raw JSON becomes a ZavorthPackageManifest.
 */

import {
  ZAVORTH_PACKAGE_CONTRACT_VERSION,
  ZAVORTH_PACKAGE_KINDS,
  ZAVORTH_PACKAGE_PERMISSION_KINDS,
  ZAVORTH_PACKAGE_PERMISSION_SCOPES,
  ZAVORTH_PACKAGE_AUTH_TYPES,
  ZAVORTH_PACKAGE_TRUST_LEVELS,
  ZAVORTH_PACKAGE_SANDBOX_PROFILES,
  ZAVORTH_PACKAGE_SOURCE_KINDS,
  type ZavorthPackageManifest,
  type ZavorthPackageKind,
  type ZavorthPackagePermission,
  type ZavorthPackageSettingField,
  type ZavorthPackageAuthType,
  type ZavorthPackageTrustLevel,
  type ZavorthPackageSandboxProfile,
  type ZavorthPackageEntrypoint,
  type ZavorthPackageLifecycle,
  type ZavorthPackageCapabilitySection,
} from './ZavorthPackageManifest.js';

export type ZavorthPackageManifestValidationResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  manifest: ZavorthPackageManifest | null;
};

const KNOWN_TOP_LEVEL_FIELDS = new Set([
  'schemaVersion',
  'id',
  'version',
  'label',
  'summary',
  'description',
  'kind',
  'kinds',
  'tags',
  'author',
  'license',
  'homepage',
  'source',
  'compatibility',
  'capabilities',
  'permissions',
  'entrypoint',
  'lifecycle',
  'policy',
  'settingsSchema',
  'governance',
  'activation',
  'requirements',
  'provider',
  'channel',
  'skill',
  'capability',
]);

const KIND_SECTION_BY_KIND: Record<ZavorthPackageKind, string> = {
  skill: 'skill',
  capability: 'capability',
  provider: 'provider',
  channel: 'channel',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function readBoolean(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = record[key];
  return typeof value === 'boolean' ? value : fallback;
}

function readStringArray(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '');
}

function readKinds(raw: Record<string, unknown>, errors: string[]): ZavorthPackageKind[] {
  const kindValues = readStringArray(raw, 'kinds');
  const kinds: ZavorthPackageKind[] = [];
  for (const kind of kindValues) {
    if ((ZAVORTH_PACKAGE_KINDS as readonly string[]).includes(kind)) {
      const typed = kind as ZavorthPackageKind;
      if (!kinds.includes(typed)) {
        kinds.push(typed);
      }
    } else {
      errors.push(`Manifest "kinds" has unknown kind ${JSON.stringify(kind)}`);
    }
  }
  return kinds;
}

function readPermissions(raw: Record<string, unknown>, errors: string[]): ZavorthPackagePermission[] {
  const rawPermissions = raw.permissions;
  if (!Array.isArray(rawPermissions)) {
    if (rawPermissions !== undefined) {
      errors.push('Manifest "permissions" must be an array of ZavorthPackagePermission');
    }
    return [];
  }
  const permissions: ZavorthPackagePermission[] = [];
  rawPermissions.forEach((entry, index) => {
    if (!isRecord(entry)) {
      errors.push(`Manifest "permissions[${index}]" must be an object`);
      return;
    }
    const kind = typeof entry.kind === 'string' ? entry.kind : '';
    if (!(ZAVORTH_PACKAGE_PERMISSION_KINDS as readonly string[]).includes(kind)) {
      errors.push(
        `Manifest "permissions[${index}]" has unknown permission kind ${JSON.stringify(kind)}`,
      );
      return;
    }
    const scope = typeof entry.scope === 'string' ? entry.scope : '';
    if (!(ZAVORTH_PACKAGE_PERMISSION_SCOPES as readonly string[]).includes(scope)) {
      errors.push(
        `Manifest "permissions[${index}]" has unknown scope ${JSON.stringify(scope)}`,
      );
      return;
    }
    const reason = typeof entry.reason === 'string' ? entry.reason : '';
    if (!reason.trim()) {
      errors.push(`Manifest "permissions[${index}]" requires a non-empty "reason"`);
      return;
    }
    permissions.push({
      kind: kind as ZavorthPackagePermission['kind'],
      scope: scope as ZavorthPackagePermission['scope'],
      reason,
      required: readBoolean(entry, 'required', true),
    });
  });
  return permissions;
}

function readSettingFields(schema: Record<string, unknown>): Record<string, ZavorthPackageSettingField> {
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const fields: Record<string, ZavorthPackageSettingField> = {};
  for (const [key, rawField] of Object.entries(properties)) {
    if (!isRecord(rawField)) {
      continue;
    }
    const rawType = typeof rawField.type === 'string' ? rawField.type : 'string';
    const isSecret = rawField['x-secret'] === true;
    const hasOptions = Array.isArray(rawField.enum) && rawField.enum.length > 0;
    const type: ZavorthPackageSettingField['type'] = isSecret
      ? 'secret'
      : hasOptions
        ? 'select'
        : rawType === 'number'
          ? 'number'
          : rawType === 'boolean'
            ? 'boolean'
            : 'string';
    const options = hasOptions
      ? (rawField.enum as unknown[])
          .filter((option): option is string => typeof option === 'string')
          .map((option) => ({ label: option, value: option }))
      : [];
    fields[key] = {
      type,
      label: typeof rawField.title === 'string' ? rawField.title : key,
      description: typeof rawField.description === 'string' ? rawField.description : null,
      defaultValue: (rawField.default ?? null) as ZavorthPackageSettingField['defaultValue'],
      options,
      required: Array.isArray(schema.required) && schema.required.includes(key),
    };
  }
  return fields;
}

function readSettingsSchema(raw: Record<string, unknown>, warnings: string[]) {
  const value = raw.settingsSchema;
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    warnings.push('Manifest "settingsSchema" must be a JSON Schema object and was ignored');
    return null;
  }
  if (value.type !== 'object') {
    warnings.push('Manifest "settingsSchema" is not a JSON Schema of type "object" — surfaces may refuse to render it');
  }
  for (const key of Object.keys(value.properties ?? {})) {
    void key;
  }
  const secretKeys: string[] = [];
  const properties = isRecord(value.properties) ? value.properties : {};
  for (const [key, property] of Object.entries(properties)) {
    if (isRecord(property) && property['x-secret'] === true) {
      secretKeys.push(key);
    }
  }
  if (secretKeys.length > 0) {
    warnings.push(
      `Manifest "settingsSchema" declares secret fields (${secretKeys.join(', ')}) — values become vault references on write`,
    );
  }
  return {
    jsonSchema: value,
    fields: readSettingFields(value),
  };
}

function readProviderSection(raw: Record<string, unknown>, errors: string[]) {
  const value = raw.provider;
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    errors.push('Manifest "provider" section must be an object');
    return null;
  }
  const authType = typeof value.authType === 'string' ? value.authType : 'none';
  if (!(ZAVORTH_PACKAGE_AUTH_TYPES as readonly string[]).includes(authType)) {
    errors.push(`Manifest "provider.authType" has unknown value ${JSON.stringify(authType)}`);
    return null;
  }
  return {
    aliases: readStringArray(value, 'aliases'),
    envVars: readStringArray(value, 'envVars'),
    baseUrl: readString(value, 'baseUrl'),
    authType: authType as ZavorthPackageAuthType,
    defaultModel: readString(value, 'defaultModel'),
  };
}

function readChannelSection(raw: Record<string, unknown>, errors: string[]) {
  const value = raw.channel;
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    errors.push('Manifest "channel" section must be an object');
    return null;
  }
  const maxMessageLength =
    typeof value.maxMessageLength === 'number' && Number.isFinite(value.maxMessageLength)
      ? value.maxMessageLength
      : null;
  return {
    maxMessageLength,
    supportsMedia: readBoolean(value, 'supportsMedia', false),
    supportsInteractiveApprovals: readBoolean(value, 'supportsInteractiveApprovals', false),
    isPublicSurface: readBoolean(value, 'isPublicSurface', false),
  };
}

function readSource(raw: Record<string, unknown>, errors: string[]) {
  const value = raw.source;
  if (!isRecord(value)) {
    errors.push('Manifest "source" descriptor is required');
    return null;
  }
  const kind = typeof value.kind === 'string' ? value.kind : '';
  if (!(ZAVORTH_PACKAGE_SOURCE_KINDS as readonly string[]).includes(kind)) {
    errors.push(`Manifest "source.kind" has unknown value ${JSON.stringify(kind)}`);
    return null;
  }
  const locator = readString(value, 'locator');
  if (!locator) {
    errors.push('Manifest "source.locator" is required');
    return null;
  }
  return {
    kind: kind as ZavorthPackageManifest['source']['kind'],
    locator,
    digest: readString(value, 'digest'),
    trusted: readBoolean(value, 'trusted', false),
  };
}

function readPolicy(raw: Record<string, unknown>, errors: string[]) {
  const value = raw.policy;
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    errors.push('Manifest "policy" must be an object');
    return null;
  }
  const defaultTrust = typeof value.defaultTrust === 'string' ? value.defaultTrust : '';
  if (!(ZAVORTH_PACKAGE_TRUST_LEVELS as readonly string[]).includes(defaultTrust)) {
    errors.push(`Manifest "policy.defaultTrust" has unknown value ${JSON.stringify(defaultTrust)}`);
    return null;
  }
  const sandboxProfile = typeof value.sandboxProfile === 'string' ? value.sandboxProfile : '';
  if (!(ZAVORTH_PACKAGE_SANDBOX_PROFILES as readonly string[]).includes(sandboxProfile)) {
    errors.push(`Manifest "policy.sandboxProfile" has unknown value ${JSON.stringify(sandboxProfile)}`);
    return null;
  }
  return {
    defaultTrust: defaultTrust as ZavorthPackageTrustLevel,
    requiresApproval: readBoolean(value, 'requiresApproval', true),
    allowNetworkByDefault: readBoolean(value, 'allowNetworkByDefault', false),
    allowFilesystemWriteByDefault: readBoolean(value, 'allowFilesystemWriteByDefault', false),
    allowProcessSpawnByDefault: readBoolean(value, 'allowProcessSpawnByDefault', false),
    sandboxProfile: sandboxProfile as ZavorthPackageSandboxProfile,
  };
}

export class ZavorthPackageManifestValidator {
  public static validate(raw: unknown): ZavorthPackageManifestValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!isRecord(raw)) {
      return {
        valid: false,
        errors: ['Manifest must be a non-null JSON object'],
        warnings,
        manifest: null,
      };
    }

    const id = readString(raw, 'id');
    if (!id) {
      errors.push('Manifest "id" is required and must be a non-empty string');
    } else if (!/^[a-z0-9][a-z0-9-_./@]*$/.test(id)) {
      errors.push('Manifest "id" must be a lowercase slug (letters, digits, -, _, ., /, @)');
    }

    const version = readString(raw, 'version');
    if (!version) {
      errors.push('Manifest "version" is required');
    }

    const label = readString(raw, 'label') ?? id ?? '';
    const summary = readString(raw, 'summary') ?? '';
    const description = readString(raw, 'description') ?? '';

    const kind = readString(raw, 'kind');
    if (!kind) {
      errors.push('Manifest "kind" is required');
    } else if (!(ZAVORTH_PACKAGE_KINDS as readonly string[]).includes(kind)) {
      errors.push(`Manifest "kind" has unknown value ${JSON.stringify(kind)}`);
    }

    const kinds = readKinds(raw, errors);
    if (kinds.length === 0 && kind && (ZAVORTH_PACKAGE_KINDS as readonly string[]).includes(kind)) {
      kinds.push(kind as ZavorthPackageKind);
    }
    if (kind && kinds.length > 0 && !kinds.includes(kind as ZavorthPackageKind)) {
      kinds.unshift(kind as ZavorthPackageKind);
    }
    for (const entry of kinds) {
      const section = KIND_SECTION_BY_KIND[entry];
      if (raw[section] === undefined) {
        warnings.push(`Manifest kind "${entry}" has no "${section}" section — defaults apply`);
      }
    }

    const permissions = readPermissions(raw, errors);
    const source = readSource(raw, errors);
    const settingsSchema = readSettingsSchema(raw, warnings);
    const provider = readProviderSection(raw, errors);
    const channel = readChannelSection(raw, errors);
    const policy = readPolicy(raw, errors);

    const extensions: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      if (KNOWN_TOP_LEVEL_FIELDS.has(key)) continue;
      if (key.startsWith('x-')) {
        extensions[key] = raw[key];
        warnings.push(`Manifest field "${key}" preserved as vendor extension`);
      } else {
        warnings.push(`Manifest field "${key}" is unknown and was ignored`);
      }
    }

    if (errors.length > 0 || !id || !version || !kind || !source) {
      return { valid: false, errors, warnings, manifest: null };
    }

    const manifest: ZavorthPackageManifest = {
      schemaVersion: ZAVORTH_PACKAGE_CONTRACT_VERSION,
      id,
      version,
      label,
      summary,
      description,
      kind: kind as ZavorthPackageKind,
      kinds,
      tags: readStringArray(raw, 'tags'),
      author: readString(raw, 'author'),
      license: readString(raw, 'license'),
      homepage: readString(raw, 'homepage'),
      source,
      compatibility: isRecord(raw.compatibility)
        ? {
            zavorthVersion: readString(raw.compatibility, 'zavorthVersion') ?? '',
            minimumNodeVersion: readString(raw.compatibility, 'minimumNodeVersion'),
          }
        : null,
      capabilities: Array.isArray(raw.capabilities)
        ? (raw.capabilities as ZavorthPackageManifest['capabilities'])
        : [],
      permissions,
      entrypoint: isRecord(raw.entrypoint)
        ? {
            module: readString(raw.entrypoint, 'module') ?? '',
            exportName: readString(raw.entrypoint, 'exportName') ?? '',
            runtime: (readString(raw.entrypoint, 'runtime') ?? 'node') as ZavorthPackageEntrypoint['runtime'],
          }
        : null,
      lifecycle: isRecord(raw.lifecycle) && Array.isArray(raw.lifecycle.actions)
        ? {
            actions: raw.lifecycle.actions as ZavorthPackageLifecycle['actions'],
            defaultAction: (readString(raw.lifecycle, 'defaultAction') ?? 'install') as ZavorthPackageLifecycle['defaultAction'],
          }
        : null,
      policy,
      settingsSchema,
      governance: (raw.governance ?? null) as ZavorthPackageManifest['governance'],
      activation: (raw.activation ?? null) as ZavorthPackageManifest['activation'],
      requirements: (raw.requirements ?? null) as ZavorthPackageManifest['requirements'],
      provider,
      channel,
      skill: isRecord(raw.skill)
        ? { document: readString(raw.skill, 'document') ?? '' }
        : null,
      capability: isRecord(raw.capability) && Array.isArray(raw.capability.items)
        ? { items: raw.capability.items as ZavorthPackageCapabilitySection['items'] }
        : null,
      extensions,
    };

    return { valid: true, errors: [], warnings, manifest };
  }
}
