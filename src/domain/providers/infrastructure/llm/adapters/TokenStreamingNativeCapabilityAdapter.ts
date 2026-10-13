import {
  PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
  type ProviderNativeCapability,
  type ProviderNativeCapabilityEntry,
  type ProviderNativeCapabilityPolicy,
  type ProviderNativeExecutionMode,
} from '../../../../../contracts/provider/ProviderNativeCapabilityContract.js';
import type { IProviderNativeCapabilityAdapter } from './ProviderNativeCapabilityAdapter.js';

const GOVERNED_PROVIDER_OUTPUT_POLICY: ProviderNativeCapabilityPolicy = {
  risk: 'governed_observation',
  approvalRequired: false,
  receiptRequired: true,
  allowWithoutApproval: true,
  outputTrust: 'untrusted_provider_output',
};

export class TokenStreamingNativeCapabilityAdapter implements IProviderNativeCapabilityAdapter {
  public readonly adapterName = 'TokenStreamingNativeCapabilityAdapter';
  public readonly providerFamilies = ['gemini', 'openai', 'openrouter', 'anthropic', 'aigateway'] as const;

  public supports(capability: ProviderNativeCapability): boolean {
    return capability === 'native_token_streaming';
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    _executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null {
    if (capability === 'native_token_streaming') {
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'native_enabled',
        providerToolName: null,
        fallbackToolName: null,
        requiredEvidence: 'none',
        policy: GOVERNED_PROVIDER_OUTPUT_POLICY,
        notes: [
          'This adapter can forward provider-native response deltas before the final model response is complete.',
          'Streamed text remains untrusted provider output until Zavorth finalizes the governed run.',
        ],
      };
    }
    return null;
  }
}
