import fs from 'node:fs';
import path from 'node:path';

export type PluginSchemaFieldType = 'string' | 'number' | 'boolean' | 'select';

export interface PluginConfigFieldSchema {
  readonly key: string;
  readonly label: string;
  readonly type: PluginSchemaFieldType;
  readonly description?: string;
  readonly defaultValue?: string | number | boolean;
  readonly options?: readonly string[];
  readonly secret?: boolean;
}

export interface PluginConfigSchemaDescriptor {
  readonly pluginId: string;
  readonly pluginName: string;
  readonly version: string;
  readonly fields: readonly PluginConfigFieldSchema[];
  readonly values: Readonly<Record<string, string | number | boolean>>;
}

export interface PluginCompatibilityCheckInput {
  readonly pluginId: string;
  readonly requiredEngineRange?: string;
  readonly currentRuntimeVersion: string;
  readonly installScripts?: readonly string[];
  readonly allowBuilds?: readonly string[];
}

export interface PluginCompatibilityCheckResult {
  readonly compatible: boolean;
  readonly requiresScriptApproval: boolean;
  readonly pendingScripts: readonly string[];
  readonly reason?: string;
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

/**
 * Projects plugin manifests (`zavorth.plugin.json` `configSchema` entries) into
 * typed form descriptors and persists validated per-plugin values.
 */
export class PluginConfigSchemaService {
  private readonly workspaceRoot: string;
  private readonly stateDir: string;

  constructor(workspaceRoot: string, dataDir: string) {
    this.workspaceRoot = workspaceRoot;
    this.stateDir = path.join(dataDir, 'desktop-state');
  }

  private getValuesFile(): string {
    return path.join(this.stateDir, 'plugin-config-values.json');
  }

  public listConfigSchemas(): readonly PluginConfigSchemaDescriptor[] {
    const pluginsDir = path.join(this.workspaceRoot, 'plugins');
    if (!fs.existsSync(pluginsDir)) return [];

    const storedAll = readJsonSafe<Record<string, Record<string, string | number | boolean>>>(
      this.getValuesFile(),
      {},
    );
    const results: PluginConfigSchemaDescriptor[] = [];

    for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pluginId = entry.name;
      const manifestPath = path.join(pluginsDir, pluginId, 'zavorth.plugin.json');
      if (!fs.existsSync(manifestPath)) continue;

      const manifest = readJsonSafe<Record<string, unknown>>(manifestPath, {});
      const pluginName =
        typeof manifest.name === 'string' && manifest.name.trim() ? manifest.name.trim() : pluginId;
      const version = typeof manifest.version === 'string' ? manifest.version : '1.0.0';
      const rawSchema = Array.isArray(manifest.configSchema) ? manifest.configSchema : [];

      const fields: PluginConfigFieldSchema[] = [];
      for (const rawField of rawSchema) {
        if (!rawField || typeof rawField !== 'object') continue;
        const rec = rawField as Record<string, unknown>;
        if (typeof rec.key !== 'string' || !rec.key.trim()) continue;
        const type: PluginSchemaFieldType =
          rec.type === 'number' || rec.type === 'boolean' || rec.type === 'select'
            ? rec.type
            : 'string';
        fields.push({
          key: rec.key.trim(),
          label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : rec.key.trim(),
          type,
          description: typeof rec.description === 'string' ? rec.description : undefined,
          defaultValue:
            typeof rec.defaultValue === 'string' ||
            typeof rec.defaultValue === 'number' ||
            typeof rec.defaultValue === 'boolean'
              ? rec.defaultValue
              : undefined,
          options: Array.isArray(rec.options)
            ? rec.options.filter((v): v is string => typeof v === 'string')
            : undefined,
          secret: Boolean(rec.secret),
        });
      }

      if (fields.length > 0) {
        results.push({
          pluginId,
          pluginName,
          version,
          fields,
          values: storedAll[pluginId] ?? {},
        });
      }
    }

    return results;
  }

  public saveConfigValues(
    pluginId: string,
    values: Readonly<Record<string, string | number | boolean>>,
  ): Readonly<Record<string, string | number | boolean>> {
    const file = this.getValuesFile();
    const all = readJsonSafe<Record<string, Record<string, string | number | boolean>>>(file, {});
    const merged = { ...(all[pluginId] ?? {}), ...values };
    writeJsonAtomic(file, { ...all, [pluginId]: merged });
    return merged;
  }
}

/**
 * Evaluates semver engine compatibility and pnpm `allowBuilds` install-script
 * approval before activating an external plugin package.
 */
export function evaluatePluginCompatibility(
  input: PluginCompatibilityCheckInput,
): PluginCompatibilityCheckResult {
  const allowSet = new Set((input.allowBuilds ?? []).map((s) => s.trim().toLowerCase()));
  const pendingScripts = (input.installScripts ?? []).filter(
    (pkg) => !allowSet.has(pkg.trim().toLowerCase()),
  );

  if (input.requiredEngineRange) {
    const reqMajor = Number.parseInt(input.requiredEngineRange.replace(/[^0-9].*$/, ''), 10);
    const curMajor = Number.parseInt(input.currentRuntimeVersion.replace(/[^0-9].*$/, ''), 10);
    if (Number.isFinite(reqMajor) && Number.isFinite(curMajor) && curMajor < reqMajor) {
      return {
        compatible: false,
        requiresScriptApproval: pendingScripts.length > 0,
        pendingScripts,
        reason: `Requires Zavorth runtime >= ${reqMajor}.x (current ${input.currentRuntimeVersion}).`,
      };
    }
  }

  return {
    compatible: true,
    requiresScriptApproval: pendingScripts.length > 0,
    pendingScripts,
  };
}
