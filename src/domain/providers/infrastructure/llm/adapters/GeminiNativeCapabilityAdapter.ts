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

const GOVERNED_PROVIDER_OUTPUT_POLICY: ProviderNativeCapabilityPolicy = {
  risk: 'governed_observation',
  approvalRequired: false,
  receiptRequired: true,
  allowWithoutApproval: true,
  outputTrust: 'untrusted_provider_output',
};

export class GeminiNativeCapabilityAdapter implements IProviderNativeCapabilityAdapter {
  public readonly adapterName = 'GeminiNativeCapabilityAdapter';
  public readonly providerFamilies = ['gemini'] as const;
  public readonly aliases = ['google', 'google-genai', 'gemini-interactions'] as const;

  public supports(capability: ProviderNativeCapability): boolean {
    return [
      'native_search',
      'native_code_execution',
      'native_vision',
      'native_audio',
      'native_media_generation',
    ].includes(capability);
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry | null {
    const fallbackCodeTool = executionMode === 'agent_pipeline' ? 'agent_code_mode' : 'run_sandbox_code';

    if (capability === 'native_search') {
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'native_enabled',
        providerToolName: 'google_search',
        fallbackToolName: 'web_search',
        requiredEvidence: 'grounding_metadata',
        policy: SAFE_PUBLIC_SEARCH_POLICY,
        notes: [
          'Gemini can use provider-native Google Search/Grounding when enabled in the request.',
          'Zavorth requires grounding metadata, citations or source URLs before treating it as verified web evidence.',
        ],
      };
    }

    if (capability === 'native_code_execution') {
      const notes = executionMode === 'agent_pipeline'
        ? [
            'Gemini code execution is provider-native for direct Python snippets.',
            'Multi-turn tool orchestration in code mode falls back to governed agent_code_mode.',
          ]
        : [
            'Gemini code execution is provider-native and stays separate from host shell execution.',
            'Local or persistent code effects still require Zavorth sandbox/effect boundary via run_sandbox_code.',
          ];
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'native_enabled',
        providerToolName: 'code_execution',
        fallbackToolName: fallbackCodeTool,
        requiredEvidence: 'execution_result',
        policy: GOVERNED_PROVIDER_OUTPUT_POLICY,
        notes,
      };
    }

    if (capability === 'native_vision' || capability === 'native_audio' || capability === 'native_media_generation') {
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'native_enabled',
        providerToolName: capability === 'native_media_generation' ? 'provider_media_generation' : capability === 'native_audio' ? 'provider_audio' : 'provider_vision',
        fallbackToolName: null,
        requiredEvidence: 'none',
        policy: GOVERNED_PROVIDER_OUTPUT_POLICY,
        notes: [
          'Gemini multimodal input/output can be used through provider payload support when configured by the caller.',
        ],
      };
    }

    return null;
  }
}
