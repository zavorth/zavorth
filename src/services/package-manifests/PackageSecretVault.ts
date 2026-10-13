import { LocalEncryptedProviderSecretStore, type ProviderSecretStore } from '../../domain/providers/application/services/ProviderSecretStore.js';

export const VAULT_REF_PREFIX = 'vault://';

export function isVaultRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(VAULT_REF_PREFIX);
}

export function parseVaultRef(ref: string): string {
  return ref.slice(VAULT_REF_PREFIX.length);
}

export interface PackageSecretVaultOptions {
  readonly store?: ProviderSecretStore;
}

/**
 * Package settings secret vault.
 *
 * Secrets declared in a package settings schema never reach the settings
 * store in plain form: the value is encrypted through the local provider
 * secret store and only the `vault://<ref>` identifier is persisted.
 */
export class PackageSecretVault {
  private readonly store: ProviderSecretStore;

  constructor(options: PackageSecretVaultOptions = {}) {
    this.store = options.store ?? LocalEncryptedProviderSecretStore.getInstance();
  }

  public async storeSecret(packageId: string, key: string, value: string): Promise<string> {
    if (!value || typeof value !== 'string') {
      throw new Error('Secret value must be a non-empty string');
    }
    const saved = await this.store.saveSecret(`package-settings/${packageId}/${key}`, value);
    return `${VAULT_REF_PREFIX}${saved.secretRef}`;
  }

  public async resolveSecret(ref: string): Promise<string | null> {
    if (!isVaultRef(ref)) {
      throw new Error('Value is not a vault reference');
    }
    return this.store.getSecret(parseVaultRef(ref));
  }

  public async removeSecret(ref: string): Promise<boolean> {
    if (!isVaultRef(ref)) {
      return false;
    }
    return this.store.deleteSecret(parseVaultRef(ref));
  }
}
