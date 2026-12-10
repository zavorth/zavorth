/**
 * Provider credential custody.
 *
 * One rule for every provider credential in the domain tier: the vault
 * reference is the durable pointer, and the environment variable is an
 * explicit fallback for operators who provision secrets outside Zavorth.
 * Resolution order is vault first, environment second — never the reverse,
 * so a stale ambient variable can never shadow a credential the operator
 * stored in the vault.
 *
 * The vault primitive itself lives in `ProviderSecretStore`; this module owns
 * the *policy* (which source wins) and the per-reference cache that keeps the
 * PBKDF2 derivation off the hot path.
 */

import { LocalEncryptedProviderSecretStore } from './ProviderSecretStore.js';
import { logger } from '../../../../logger.js';

export type ProviderCredentialSource = {
  /** Vault reference of the credential (the durable pointer). */
  secretRef?: string | null;
  /** Environment variable holding the credential (the fallback). */
  envKey?: string | null;
};

export class ProviderCredentialResolver {
  /**
   * Resolved credentials per vault reference. References are immutable (a
   * rotated credential mints a new reference), so a per-reference cache never
   * goes stale during the process lifetime.
   */
  private static readonly resolvedByRef = new Map<string, string>();

  public static resolve(source: ProviderCredentialSource): string {
    const fromVault = this.resolveSecretRef(source.secretRef);
    if (fromVault) {
      return fromVault;
    }
    return this.resolveEnvKey(source.envKey);
  }

  public static resolveSecretRef(secretRef: string | null | undefined): string {
    const cleanRef = String(secretRef || '').trim();
    if (!cleanRef) {
      return '';
    }
    const cached = this.resolvedByRef.get(cleanRef);
    if (cached !== undefined) {
      return cached;
    }
    try {
      const resolved = LocalEncryptedProviderSecretStore.getInstance().getSecretSync(cleanRef) || '';
      this.resolvedByRef.set(cleanRef, resolved);
      return resolved;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      // Fail-closed: an unresolvable reference yields no credential and the
      // runtime reports the provider as missing its key. The failure is
      // logged, never swallowed.
      logger.warn(`[ProviderCredentialResolver] Failed to resolve vault reference: ${message}`);
      return '';
    }
  }

  public static resolveEnvKey(envKey: string | null | undefined): string {
    const cleanKey = String(envKey || '').trim();
    if (!cleanKey) {
      return '';
    }
    return String(process.env[cleanKey] || '').trim();
  }

  /**
   * Stores a credential in the vault and returns its reference. The plaintext
   * never leaves this call: callers persist the reference, not the key.
   */
  public static async storeSecret(providerId: string, apiKey: string): Promise<string> {
    const saved = await LocalEncryptedProviderSecretStore.getInstance().saveSecret(providerId, apiKey);
    return saved.secretRef;
  }

  /**
   * Removes a superseded vault entry. Called when a credential is rotated so
   * the vault does not accumulate orphans.
   */
  public static async deleteSecret(secretRef: string | null | undefined): Promise<boolean> {
    const cleanRef = String(secretRef || '').trim();
    if (!cleanRef) {
      return false;
    }
    this.resolvedByRef.delete(cleanRef);
    try {
      return await LocalEncryptedProviderSecretStore.getInstance().deleteSecret(cleanRef);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[ProviderCredentialResolver] Failed to delete vault reference: ${message}`);
      return false;
    }
  }
}
