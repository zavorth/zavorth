import { resolveOperationSelection } from '../../application/services/ProviderOperationSelection.js';
import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';

/**
 * Neutral resolution seam for media analysis providers. Image and video
 * analysis both route through the 'image' operation of the central provider
 * system, so any multimodal-capable provider — cloud or local — serves them.
 */
export type ConfiguredVisionTarget = {
  readonly providerId: string;
  readonly modelId: string;
};

export type ConfiguredVisionProvider = ConfiguredVisionTarget & {
  readonly provider: ILlmProvider;
};

/**
 * Resolves the configured image-operation target without instantiating a
 * provider. Returns null when no provider can serve the operation — never
 * throws, so callers degrade to an explicit "unavailable" outcome.
 */
export function resolveConfiguredVisionTarget(): ConfiguredVisionTarget | null {
  try {
    const selection = resolveOperationSelection('image');
    return { providerId: selection.providerId, modelId: selection.modelId };
  } catch {
    return null;
  }
}

/**
 * Resolves the image-operation target together with its universal chat
 * provider. The factory is imported dynamically because the universal adapter
 * chains back into this module's folder through its image-describer fallback,
 * and a static import would close that cycle at module-initialization time.
 */
export async function resolveConfiguredVisionProvider(): Promise<ConfiguredVisionProvider | null> {
  const target = resolveConfiguredVisionTarget();
  if (!target) {
    return null;
  }
  try {
    const { ProviderFactory } = await import('../adapters/ProviderFactory.js');
    const provider = ProviderFactory.create(target.providerId);
    return { ...target, provider };
  } catch {
    return null;
  }
}
