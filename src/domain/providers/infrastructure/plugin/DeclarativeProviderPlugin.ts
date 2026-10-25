/**
 * Helper for built-in HTTP providers declared as metadata only.
 *
 * `createProvider` delegates to the shared universal builder, so the
 * declarative plugin path and `ProviderFactory.buildSingleProvider` construct
 * identical adapters (default-model chain, capabilities, prices, auth type).
 */

import { isProviderConfigured } from '../../catalog/UniversalProviderCatalog.js';
import { buildUniversalProvider } from '../adapters/UniversalProviderBuilder.js';
import type { ProviderPlugin, ProviderPluginMetadata } from './ProviderPluginSeam.js';

export function createDeclarativeProviderPlugin(metadata: ProviderPluginMetadata): ProviderPlugin {
  return {
    metadata,
    isAvailable: () => isProviderConfigured(metadata.id),
    createProvider: (ctx) =>
      buildUniversalProvider({
        providerId: metadata.id,
        protocol: metadata.protocol,
        baseUrl: ctx.baseUrl || metadata.baseUrl || '',
        apiKey: ctx.credentialEnv ? process.env[ctx.credentialEnv] || '' : '',
        requestedModelName: ctx.modelName ?? null,
        declaredDefaultModel: metadata.defaultModel,
        pluginCapabilities: metadata.capabilities,
      }),
  };
}
