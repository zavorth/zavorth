import {
  PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
  type ProviderNativeCapability,
  type ProviderNativeCapabilityEntry,
  type ProviderNativeCapabilityPolicy,
  type ProviderNativeExecutionMode,
} from '../../../../../contracts/provider/ProviderNativeCapabilityContract.js';
import type { IProviderNativeCapabilityAdapter } from './ProviderNativeCapabilityAdapter.js';

const SAFE_PUBLIC_SEARCH_POLICY: ProviderNativeCapabilityPolicy = {
  risk: 'safe_observation',
  approvalRequired: false,
  receiptRequired: true,
  allowWithoutApproval: true,
  outputTrust: 'verified_public_observation',
};

export class ZavorthFallbackSearchAdapter implements IProviderNativeCapabilityAdapter {
  public readonly adapterName = 'ZavorthFallbackSearchAdapter';
  public readonly providerFamilies = [
    'openrouter',
    'minimax',
    'openai',
    'anthropic',
    'deepseek',
    'groq',
    'mistral',
    'cohere',
    'sambanova',
    'together',
    'cerebras',
    'huggingface',
  ] as const;

  public supports(capability: ProviderNativeCapability): boolean {
    return capability === 'native_search';
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    _executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null {
    if (capability === 'native_search') {
      const isRouteSpecific = ['openrouter', 'minimax'].includes(providerFamily);
      const notes = isRouteSpecific
        ? [
            'Provider routes may expose native search per model, but this adapter does not claim universal native search.',
            'Zavorth uses governed web_search until route-specific proof exists.',
          ]
        : [
            'This chat adapter does not enable provider-native search directly.',
            'Zavorth can still provide governed public web search through its own tool runtime.',
          ];
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'zavorth_fallback',
        providerToolName: null,
        fallbackToolName: 'web_search',
        requiredEvidence: 'citations',
        policy: SAFE_PUBLIC_SEARCH_POLICY,
        notes,
      };
    }
    return null;
  }
}
