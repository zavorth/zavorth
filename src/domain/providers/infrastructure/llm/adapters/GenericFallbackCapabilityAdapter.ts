import {
  PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
  type ProviderNativeCapability,
  type ProviderNativeCapabilityEntry,
  type ProviderNativeCapabilityPolicy,
  type ProviderNativeExecutionMode,
} from '../../../../../contracts/provider/ProviderNativeCapabilityContract.js';
import type { IProviderNativeCapabilityAdapter } from './ProviderNativeCapabilityAdapter.js';

const APPROVAL_REQUIRED_POLICY: ProviderNativeCapabilityPolicy = {
  risk: 'approval_required',
  approvalRequired: true,
  receiptRequired: true,
  allowWithoutApproval: false,
  outputTrust: 'local_governed_artifact',
};

const UNSUPPORTED_POLICY: ProviderNativeCapabilityPolicy = {
  risk: 'unsupported',
  approvalRequired: false,
  receiptRequired: false,
  allowWithoutApproval: false,
  outputTrust: 'untrusted_provider_output',
};

export class GenericFallbackCapabilityAdapter implements IProviderNativeCapabilityAdapter {
  public readonly adapterName = 'GenericFallbackCapabilityAdapter';
  public readonly providerFamilies = ['*'] as const;

  public supports(_capability: ProviderNativeCapability): boolean {
    return true;
  }

  public resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry {
    const fallbackCodeTool = executionMode === 'agent_pipeline' ? 'agent_code_mode' : 'run_sandbox_code';

    if (capability === 'native_code_execution' || capability === 'native_browser' || capability === 'native_connector') {
      const notes = capability === 'native_code_execution' && executionMode === 'agent_pipeline'
        ? ['Provider does not support native code execution; falling back to governed agent_code_mode pipeline.']
        : ['No provider-native adapter is registered for this capability yet.'];
      return {
        version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
        providerFamily,
        capability,
        status: 'unsupported',
        providerToolName: null,
        fallbackToolName: capability === 'native_code_execution' ? fallbackCodeTool : null,
        requiredEvidence: capability === 'native_code_execution' ? 'execution_result' : 'none',
        policy: capability === 'native_code_execution' ? APPROVAL_REQUIRED_POLICY : UNSUPPORTED_POLICY,
        notes,
      };
    }

    return {
      version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
      providerFamily,
      capability,
      status: 'unsupported',
      providerToolName: null,
      fallbackToolName: null,
      requiredEvidence: 'none',
      policy: UNSUPPORTED_POLICY,
      notes: ['No provider-native adapter is registered for this capability yet.'],
    };
  }
}
