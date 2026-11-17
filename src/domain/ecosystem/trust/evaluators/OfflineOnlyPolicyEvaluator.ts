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

export class OfflineOnlyPolicyEvaluator implements TrustPolicyEvaluator {
  public readonly kind = 'offline-only' as const;

  public async evaluate(
    candidate: CapabilityIntakeCandidate,
    _policy: TrustPolicy,
    sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision> {
    const i18n = getI18nService();

    if (sourceKind === 'https-url' || sourceKind === 'git-url') {
      const fallback = `Offline-only policy strictly forbids remote source transport: ${sourceKind}.`;
      return {
        allowed: false,
        code: 'OFFLINE_TRANSPORT_FORBIDDEN',
        reason: i18n.t('trust.reason.OFFLINE_TRANSPORT_FORBIDDEN', {
          fallback,
          vars: { transport: sourceKind },
        }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
      };
    }

    const fallback = 'Local source verified under offline-only policy.';
    return {
      allowed: true,
      code: 'APPROVED',
      reason: i18n.t('trust.reason.APPROVED', { fallback }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
    };
  }
}
