import type {
  CapabilityFabricSourceKind,
} from '../../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type {
  CapabilityIntakeCandidate,
  TrustDecision,
  TrustPolicy,
} from '../../../../contracts/capability/CapabilityIntakePort.js';
import type { TrustPolicyEvaluator } from '../TrustPolicyEvaluator.js';
import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';

export class StrictPolicyEvaluator implements TrustPolicyEvaluator {
  public readonly kind = 'strict' as const;

  public async evaluate(
    candidate: CapabilityIntakeCandidate,
    _policy: TrustPolicy,
    _sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision> {
    const fallback = 'Strict policy requires manual interactive preview and approval before ingestion.';
    return {
      allowed: false,
      code: 'STRICT_POLICY_PREVIEW_ONLY',
      reason: getI18nService().t('trust.reason.STRICT_POLICY_PREVIEW_ONLY', { fallback }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
    };
  }
}
