import type {
  CapabilityFabricSourceKind,
} from '../../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type {
  CapabilityIntakeCandidate,
  TrustDecision,
  TrustPolicy,
} from '../../../../contracts/capability/CapabilityIntakePort.js';
import type { SignatureVerifierPort } from '../../../../contracts/capability/source/SourceTransportContract.js';
import type { TrustPolicyEvaluator } from '../TrustPolicyEvaluator.js';
import { getI18nService } from '../../../../i18n/ZavorthI18nService.js';

export class TrustedPublisherPolicyEvaluator implements TrustPolicyEvaluator {
  public readonly kind = 'trusted-publisher' as const;

  constructor(private readonly signatureVerifier?: SignatureVerifierPort) {}

  public evaluate(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    _sourceKind?: CapabilityFabricSourceKind
  ): TrustDecision {
    const publisher = candidate.metadata?.publisher?.trim();
    const allowedList = policy.allowedPublishers ?? [];
    const i18n = getI18nService();

    if (!publisher || !allowedList.includes(publisher)) {
      const fallback = `Publisher "${publisher || 'unspecified'}" is not in the trusted publishers allowlist.`;
      return {
        allowed: false,
        code: 'PUBLISHER_NOT_IN_ALLOWLIST',
        reason: i18n.t('trust.reason.PUBLISHER_NOT_IN_ALLOWLIST', { fallback, vars: { publisher: publisher || 'unspecified' } }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
      };
    }

    if (policy.requireSignature) {
      const sigDecision = this.verifySignature(candidate);
      if (!sigDecision.allowed) return sigDecision;
    }

    const fallback = `Candidate approved by verified publisher "${publisher}".`;
    return {
      allowed: true,
      code: 'APPROVED',
      reason: i18n.t('trust.reason.APPROVED', { fallback, vars: { publisher } }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
    };
  }

  private verifySignature(candidate: CapabilityIntakeCandidate): TrustDecision {
    const i18n = getI18nService();

    // If metadata already carries a verified signature status
    if (candidate.metadata?.signatureValid === true) {
      return {
        allowed: true,
        code: 'APPROVED',
        reason: 'Signature verified successfully.',
        policyKind: this.kind,
        riskLevel: candidate.risk,
      };
    }

    const fallback = `Candidate from publisher "${candidate.metadata?.publisher}" lacks a valid cryptographic signature.`;
    return {
      allowed: false,
      code: 'SIGNATURE_VERIFICATION_FAILED',
      reason: i18n.t('trust.reason.SIGNATURE_VERIFICATION_FAILED', {
        fallback,
        vars: { publisher: candidate.metadata?.publisher || 'unknown' },
      }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
    };
  }
}
