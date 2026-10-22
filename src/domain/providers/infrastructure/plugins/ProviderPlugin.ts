/**
 * Provider plugin declaration: the catalog metadata of a provider plugin.
 *
 * The sandbox surface reuses the vocabulary the platform already owns for
 * every package (`ZavorthPackageSandboxProfile` and the package permission
 * kinds/scopes), so a provider plugin declares its capabilities exactly like
 * any other package does. No parallel vocabulary is introduced.
 */

import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import type { ProviderFactoryRuntimeTarget } from '../adapters/ProviderFactory.js';
import type {
  ZavorthPackagePermission,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';

export interface ProviderPluginDeclaration {
  name: string;
  aliases?: string[];
  description?: string;
  envVars?: string[];
  /**
   * Vault reference of the plugin credential. It is the durable pointer; the
   * env var names stay as the fallback for externally provisioned secrets.
   */
  secretRef?: string;
  baseUrl?: string;
  authType?: 'api_key' | 'oauth' | 'aws_credentials' | 'none';
  defaultModel?: string;
  /**
   * The sandbox profile the plugin asks to run under. The platform resolves
   * the runtime from the profile and the available backends; the plugin never
   * names a runtime.
   */
  sandboxProfile?: ZavorthPackageSandboxProfile;
  /** The capabilities the plugin declares. */
  permissions?: ZavorthPackagePermission[];
}

export type ProviderPluginFactory = (target: ProviderFactoryRuntimeTarget) => ILlmProvider;

export interface ProviderPlugin {
  manifest: ProviderPluginDeclaration;
  create: ProviderPluginFactory;
}
