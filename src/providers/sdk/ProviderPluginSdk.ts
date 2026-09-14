/**
 * Provider Plugin SDK (Door 2 of Universal Provider Engine).
 *
 * Allows third-party, private, or local providers to be authored as
 * typed, standalone plugins and loaded from disk or built-in registry
 * with zero core modifications.
 */

import type { ILlmProvider } from '../ILlmProvider.js';
import type { ProviderProtocol, ToolCallingMode } from '../../contracts/runtime/model/index.js';
import type {
  ProviderPluginCapabilities,
  ProviderPluginContext,
  ProviderPluginMetadata,
} from '../plugin/ProviderPluginSeam.js';

export type {
  ProviderPluginCapabilities,
  ProviderPluginContext,
  ProviderPluginMetadata,
};

export interface ProviderPluginManifestDefinition {
  /** Unique provider ID (lowercase). */
  id: string;
  label: string;
  protocol?: ProviderProtocol;
  baseUrl?: string | null;
  credentialEnv?: string | null;
  defaultModel: string;
  aliases?: string[];
  description?: string;
  capabilities?: ProviderPluginCapabilities;
  toolCalling?: ToolCallingMode;
  streamingMode?: 'native' | 'unsupported';
}

export interface ProviderPluginSdkInstance {
  metadata: ProviderPluginMetadata;
  createProvider: (context: ProviderPluginContext) => ILlmProvider;
  isAvailable?: () => boolean;
  probeCatalog?: (context: ProviderPluginContext) => Promise<string[]>;
}

/**
 * Type-safe builder to define a provider plugin adhering to the Zavorth Provider SDK.
 */
export function defineProviderPlugin(definition: {
  manifest: ProviderPluginManifestDefinition;
  createProvider: (context: ProviderPluginContext) => ILlmProvider;
  isAvailable?: () => boolean;
  probeCatalog?: (context: ProviderPluginContext) => Promise<string[]>;
}): ProviderPluginSdkInstance {
  const normalizedId = String(definition.manifest.id || '').trim().toLowerCase();
  if (!normalizedId) {
    throw new Error('ProviderPlugin requires a valid manifest.id');
  }

  const metadata: ProviderPluginMetadata = {
    id: normalizedId,
    label: definition.manifest.label || normalizedId,
    protocol: definition.manifest.protocol || 'openai_compatible',
    baseUrl: definition.manifest.baseUrl ?? null,
    credentialEnv: definition.manifest.credentialEnv ?? null,
    defaultModel: definition.manifest.defaultModel || 'default',
    capabilities: definition.manifest.capabilities,
    toolCalling: definition.manifest.toolCalling,
    streamingMode: definition.manifest.streamingMode,
  };

  return {
    metadata,
    createProvider: definition.createProvider,
    isAvailable: definition.isAvailable,
    probeCatalog: definition.probeCatalog,
  };
}
