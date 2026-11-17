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

export class NamespaceScopedPolicyEvaluator implements TrustPolicyEvaluator {
  public readonly kind = 'namespace-scoped' as const;

  public async evaluate(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    _sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision> {
    const trustedPrefixes = policy.trustedNamespaces ?? [];
    const isAuthorized = trustedPrefixes.some((prefix) => candidate.id.startsWith(prefix));
    const i18n = getI18nService();

    if (!isAuthorized) {
      const fallback = `Candidate ID "${candidate.id}" does not belong to any allowed namespace.`;
      return {
        allowed: false,
        code: 'NAMESPACE_UNAUTHORIZED',
        reason: i18n.t('trust.reason.NAMESPACE_UNAUTHORIZED', { fallback, vars: { id: candidate.id } }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
      };
    }

    const fallback = 'Candidate belongs to trusted namespace scope.';
    return {
      allowed: true,
      code: 'APPROVED',
      reason: i18n.t('trust.reason.APPROVED', { fallback }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
    };
  }
}
