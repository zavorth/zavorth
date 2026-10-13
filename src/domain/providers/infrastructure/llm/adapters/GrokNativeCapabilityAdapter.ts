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

export class GrokNativeCapabilityAdapter implements IProviderNativeCapabilityAdapter {
  public readonly adapterName = 'GrokNativeCapabilityAdapter';
  public readonly providerFamilies = ['grok', 'xai', 'kimi', 'moonshot', 'perplexity'] as const;
  public readonly aliases = ['x.ai'] as const;

  public supports(capability: ProviderNativeCapability): boolean {
    return capability === 'native_search';
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    _executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null {
    if (capability === 'native_search') {
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'native_enabled',
        providerToolName: 'provider_web_search',
        fallbackToolName: 'web_search',
        requiredEvidence: 'citations',
        policy: SAFE_PUBLIC_SEARCH_POLICY,
        notes: [
          'Provider supports a native web/search mode when enabled by the adapter.',
          'Zavorth falls back to governed web_search if citations are not returned.',
        ],
      };
    }
    return null;
  }
}
