/**
 * Single decoration path for every provider client the runtime hands out:
 * egress guard first, then the emulated-tool-calling decorator, and finally
 * the content negotiation interceptor for native vs streaming text document
 * reasoning with optimistic HTTP 400 rollback. Both ProviderFactory and
 * EnhancedProviderFactory route through this helper so no creation path can
 * skip these guarantees.
 */

import { wrapLlmProviderWithEgressGuard } from '../../../../domain/security/LlmEgressGuard.js';
import { EmulatedToolCallingProviderDecorator } from './EmulatedToolCallingProviderDecorator.js';
import { ContentNegotiationInterceptor } from '../../application/interceptors/ContentNegotiationInterceptor.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { providerCatalogRegistry } from '../../catalog/ProviderCatalogRegistry.js';
import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import { config } from '../../../../shared/config/index.js';

export type LlmProviderDecorationOptions = {
  providerType: string;
  /** Overrides the catalog lookup when the caller knows the protocol family. */
  protocolFamily?: string | null;
  compressContext?: boolean;
  debugToolLoop?: boolean;
};

export function decorateLlmProvider(
  provider: ILlmProvider,
  options: LlmProviderDecorationOptions,
): ILlmProvider {
  const guarded = wrapLlmProviderWithEgressGuard(provider);
  const emulated = new EmulatedToolCallingProviderDecorator(guarded, {
    providerType: options.providerType,
    protocolFamily: options.protocolFamily ?? providerCatalogRegistry.get(options.providerType)?.protocol,
    compressContext: options.compressContext ?? config.compressContext,
    debugToolLoop: options.debugToolLoop ?? config.debugToolLoop,
    modelResolver: (modelName?: string) => {
      try {
        return DynamicModelCatalogService.getModel(modelName || '', options.providerType);
      } catch {
        return null;
      }
    },
  });
  return new ContentNegotiationInterceptor(emulated, {
    providerType: options.providerType,
  });
}
