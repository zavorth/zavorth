/**
 * Zavorth Plugin SDK - Manifest Specification.
 * Defines the standard declarative schema, permissions, capabilities, and validator for Zavorth plugins.
 * Strictly typed (Zero any) and EN-First.
 */

export const PLUGIN_PERMISSIONS = [
  'filesystem.read',
  'filesystem.write',
  'network.http',
  'network.websocket',
  'shell.exec',
  'audio.capture',
  'audio.playback',
  'screen.capture',
  'memory.read',
  'memory.write',
  'session.read',
  'middleware.intercept',
] as const;

export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];

export const PLUGIN_CAPABILITIES = [
  'tools',
  'llm_provider',
  'speech_stt',
  'speech_tts',
  'channel_adapter',
  'memory_adapter',
  'media_generation',
  'lifecycle_hook',
] as const;

export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];

export interface PluginSettingField {
  type: 'string' | 'number' | 'boolean' | 'select' | 'secret';
  label: string;
  description?: string;
  defaultValue?: string | number | boolean;
  options?: Array<{ label: string; value: string }>;
  required?: boolean;
}

export interface PluginManifest {
  name: string;
  version: string;
  displayName?: string;
  description: string;
  author?: string;
  license?: string;
  homepage?: string;
  main: string;
  capabilities: PluginCapability[];
  permissions: PluginPermission[];
  /**
   * Canonical module kind (F4-3a): `plugin` is a full package, `channel`
   * declares a channel/surface adapter, `tool` declares a governed tool
   * surface, `rail` declares a value rail adapter plugin. Absent is
   * treated as `plugin` (legacy manifests stay valid).
   */
  moduleKind?: 'plugin' | 'channel' | 'tool' | 'rail';
  /**
   * Execution trust tier: `first_party` runs in-process with the host;
   * `third_party` runs brokered through the sandbox worker. Absent is
   * treated as `third_party`.
   */
  trust?: 'first_party' | 'third_party';
  settingsSchema?: Record<string, PluginSettingField>;
  minZavorthVersion?: string;
  /** Vendor extensions (`x-*` fields), preserved verbatim. */
  extensions?: Record<string, unknown>;
}

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
  /** Non-blocking notices (unknown fields, preserved extensions). */
  warnings: string[];
  manifest?: PluginManifest;
}

const PLUGIN_MODULE_KINDS = ['plugin', 'channel', 'tool', 'rail'] as const;
export type PluginModuleKind = (typeof PLUGIN_MODULE_KINDS)[number];

const KNOWN_MANIFEST_FIELDS = new Set([
  'name',
  'version',
  'displayName',
  'description',
  'author',
  'license',
  'homepage',
  'main',
  'capabilities',
  'permissions',
  'moduleKind',
  'trust',
  'settingsSchema',
  'minZavorthVersion',
]);

export class PluginManifestValidator {
  /**
   * Validates a raw JSON object against the standard PluginManifest contract.
   */
  static validate(raw: Record<string, unknown>): ManifestValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!raw || typeof raw !== 'object') {
      return { valid: false, errors: ['Manifest must be a non-null JSON object'], warnings };
    }

    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      errors.push('Manifest "name" is required and must be a non-empty string');
    } else if (!/^[a-z0-9-_@/]+$/.test(raw.name)) {
      errors.push('Manifest "name" can only contain lowercase alphanumeric characters, dashes, and underscores');
    }

    if (typeof raw.version !== 'string' || !raw.version.trim()) {
      errors.push('Manifest "version" is required (semver format)');
    }

    if (typeof raw.description !== 'string') {
      errors.push('Manifest "description" is required and must be a string');
    }

    if (typeof raw.main !== 'string' || !raw.main.trim()) {
      errors.push('Manifest "main" entrypoint file is required (e.g. "index.js" or "dist/index.js")');
    }

    if (!Array.isArray(raw.capabilities)) {
      errors.push('Manifest "capabilities" must be an array of PluginCapability');
    } else {
      raw.capabilities.forEach((capability, index) => {
        if (
          typeof capability !== 'string' ||
          !(PLUGIN_CAPABILITIES as readonly string[]).includes(capability)
        ) {
          errors.push(
            `Manifest "capabilities[${index}]" has unknown capability ${JSON.stringify(capability)}`,
          );
        }
      });
    }

    if (!Array.isArray(raw.permissions)) {
      errors.push('Manifest "permissions" must be an array of PluginPermission');
    } else {
      raw.permissions.forEach((permission, index) => {
        if (
          typeof permission !== 'string' ||
          !(PLUGIN_PERMISSIONS as readonly string[]).includes(permission)
        ) {
          errors.push(
            `Manifest "permissions[${index}]" has unknown permission ${JSON.stringify(permission)}`,
          );
        }
      });
    }

    if (raw.moduleKind !== undefined && !(PLUGIN_MODULE_KINDS as readonly string[]).includes(String(raw.moduleKind))) {
      errors.push(
        `Manifest "moduleKind" must be one of plugin | channel | tool | rail (received ${JSON.stringify(raw.moduleKind)})`,
      );
    }

    if (raw.trust !== undefined && raw.trust !== 'first_party' && raw.trust !== 'third_party') {
      errors.push('Manifest "trust" must be "first_party" or "third_party"');
    }

    const extensions: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      if (KNOWN_MANIFEST_FIELDS.has(key)) continue;
      if (key.startsWith('x-')) {
        extensions[key] = raw[key];
        warnings.push(`Manifest field "${key}" preserved as vendor extension`);
      } else {
        warnings.push(`Manifest field "${key}" is unknown and was ignored`);
      }
    }

    if (errors.length > 0) {
      return { valid: false, errors, warnings };
    }

    const manifest: PluginManifest = {
      name: String(raw.name).trim(),
      version: String(raw.version).trim(),
      displayName: typeof raw.displayName === 'string' ? raw.displayName : undefined,
      description: String(raw.description).trim(),
      author: typeof raw.author === 'string' ? raw.author : undefined,
      license: typeof raw.license === 'string' ? raw.license : undefined,
      homepage: typeof raw.homepage === 'string' ? raw.homepage : undefined,
      main: String(raw.main).trim(),
      capabilities: (raw.capabilities as PluginCapability[]) || [],
      permissions: (raw.permissions as PluginPermission[]) || [],
      moduleKind: (PLUGIN_MODULE_KINDS as readonly string[]).includes(String(raw.moduleKind))
        ? (raw.moduleKind as PluginModuleKind)
        : undefined,
      trust: raw.trust === 'first_party' || raw.trust === 'third_party' ? raw.trust : undefined,
      settingsSchema: typeof raw.settingsSchema === 'object' && raw.settingsSchema !== null
        ? (raw.settingsSchema as Record<string, PluginSettingField>)
        : undefined,
      minZavorthVersion: typeof raw.minZavorthVersion === 'string' ? raw.minZavorthVersion : undefined,
    };
    if (Object.keys(extensions).length > 0) {
      manifest.extensions = extensions;
    }

    return { valid: true, errors: [], warnings, manifest };
  }
}
