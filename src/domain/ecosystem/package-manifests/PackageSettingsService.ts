import type { ZavorthPackageManifest, ZavorthPackageSettingField } from '../../../contracts/package/ZavorthPackageManifest.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { PackageSecretVault, isVaultRef } from './PackageSecretVault.js';
import {
  PackageSettingsSqliteStore,
  type PackageSettingsValues,
} from '../../../shared/infrastructure/storage/PackageSettingsSqliteStore.js';

export type PackageSettingsFieldKind = 'string' | 'number' | 'boolean' | 'select' | 'secret';

export type PackageSettingsFormField = {
  id: string;
  label: string;
  description: string | null;
  type: PackageSettingsFieldKind;
  required: boolean;
  options: Array<{ label: string; value: string }>;
};

export type PackageSettingsForm = {
  packageId: string;
  fields: PackageSettingsFormField[];
};

export type SettingsChangeListener = (
  packageId: string,
  resolved: Record<string, string | number | boolean>,
) => void | Promise<void>;

export interface PackageSettingsServiceOptions {
  readonly store?: PackageSettingsSqliteStore;
  readonly vault?: PackageSecretVault;
  readonly now?: () => Date;
}

/**
 * Package settings service.
 *
 * One facade for every surface that reads or writes package settings: the
 * CLI renders the schema form, the agent configures by conversation, the
 * desktop renders the same form, and the runtime consumes resolved values
 * at registration. Secret-typed fields are encrypted on write and only a
 * vault reference is stored; every successful write notifies listeners so
 * registrations re-initialize with the fresh values.
 */
export class PackageSettingsService {
  private static defaultService: PackageSettingsService | null = null;

  private readonly store: PackageSettingsSqliteStore;
  private readonly vault: PackageSecretVault;
  private readonly now: () => Date;
  private readonly listeners = new Set<SettingsChangeListener>();

  constructor(options: PackageSettingsServiceOptions = {}) {
    this.store = options.store ?? PackageSettingsSqliteStore.getDefault();
    this.vault = options.vault ?? new PackageSecretVault();
    this.now = options.now ?? (() => new Date());
  }

  public static getDefault(): PackageSettingsService {
    if (!this.defaultService) {
      this.defaultService = new PackageSettingsService();
    }
    return this.defaultService;
  }

  public onChange(listener: SettingsChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public buildSettingsForm(manifest: ZavorthPackageManifest): PackageSettingsForm {
    const fields = manifest.settingsSchema
      ? Object.entries(manifest.settingsSchema.fields).map(([id, field]) => toFormField(id, field))
      : [];
    return { packageId: manifest.id, fields };
  }

  public getStoredSettings(packageId: string): PackageSettingsValues {
    return this.store.get(packageId) ?? {};
  }

  public async applySettingsValues(
    manifest: ZavorthPackageManifest,
    values: Record<string, unknown>,
  ): Promise<PackageSettingsValues> {
    const schemaFields = manifest.settingsSchema?.fields ?? {};
    const stored = { ...this.getStoredSettings(manifest.id) };
    const secretsToStore: Array<[string, string]> = [];

    for (const [key, rawValue] of Object.entries(values)) {
      const field = schemaFields[key];
      if (!field) {
        throw new Error(`Setting "${key}" is not declared in the settings schema of "${manifest.id}"`);
      }
      const normalized = normalizeFieldValue(key, field, rawValue);
      if (field.type === 'secret') {
        if (typeof normalized !== 'string' || !normalized) {
          throw new Error(`Setting "${key}" must be a non-empty secret string`);
        }
        secretsToStore.push([key, normalized]);
        continue;
      }
      if (field.type === 'string' && isVaultRef(normalized)) {
        continue;
      }
      stored[key] = normalized;
    }

    for (const [key, secretValue] of secretsToStore) {
      const previousRef = stored[key];
      const ref = await this.vault.storeSecret(manifest.id, key, secretValue);
      stored[key] = ref;
      if (typeof previousRef === 'string' && isVaultRef(previousRef) && previousRef !== ref) {
        await this.vault.removeSecret(previousRef);
      }
    }

    for (const [key, field] of Object.entries(schemaFields)) {
      if (field.required && !(key in stored)) {
        throw new Error(`Setting "${key}" is required for "${manifest.id}"`);
      }
    }

    this.store.upsert(manifest.id, stored, this.now().toISOString());
    const resolved = await this.resolveSettings(manifest.id);
    for (const listener of this.listeners) {
      try {
        await listener(manifest.id, resolved);
      } catch (err: unknown) {
        logger.warn('Package settings listener error', {
          packageId: manifest.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return stored;
  }

  public async resolveSettings(packageId: string): Promise<Record<string, string | number | boolean>> {
    const stored = this.getStoredSettings(packageId);
    const resolved: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(stored)) {
      if (isVaultRef(value)) {
        const secret = await this.vault.resolveSecret(value);
        resolved[key] = secret ?? '';
        continue;
      }
      resolved[key] = value;
    }
    return resolved;
  }

  public async deleteSettings(packageId: string): Promise<boolean> {
    const stored = this.getStoredSettings(packageId);
    for (const value of Object.values(stored)) {
      if (isVaultRef(value)) {
        await this.vault.removeSecret(value);
      }
    }
    return this.store.delete(packageId);
  }
}

function toFormField(id: string, field: ZavorthPackageSettingField): PackageSettingsFormField {
  return {
    id,
    label: field.label,
    description: field.description,
    type: field.type,
    required: field.required,
    options: field.options.map((option) => ({ ...option })),
  };
}

function normalizeFieldValue(
  key: string,
  field: ZavorthPackageSettingField,
  rawValue: unknown,
): string | number | boolean {
  if (field.type === 'boolean') {
    if (typeof rawValue === 'boolean') return rawValue;
    if (rawValue === 'true') return true;
    if (rawValue === 'false') return false;
    throw new Error(`Setting "${key}" must be a boolean`);
  }
  if (field.type === 'number') {
    const parsed = typeof rawValue === 'number' ? rawValue : Number(rawValue);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Setting "${key}" must be a finite number`);
    }
    return parsed;
  }
  if (field.type === 'select') {
    const value = String(rawValue ?? '');
    if (!field.options.some((option) => option.value === value)) {
      throw new Error(`Setting "${key}" must be one of: ${field.options.map((option) => option.value).join(', ')}`);
    }
    return value;
  }
  if (typeof rawValue !== 'string' || !rawValue) {
    throw new Error(`Setting "${key}" must be a non-empty string`);
  }
  return rawValue;
}
