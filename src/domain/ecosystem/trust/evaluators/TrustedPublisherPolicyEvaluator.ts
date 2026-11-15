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

  public async evaluate(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    _sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision> {
    const publisher = candidate.metadata?.publisher?.trim();
    const allowedList = policy.allowedPublishers ?? [];
    const i18n = getI18nService();

    if (!publisher || !allowedList.includes(publisher)) {
      const fallback = `Publisher "${publisher || 'unspecified'}" is not in the trusted publishers allowlist.`;
      return {
        allowed: false,
        code: 'PUBLISHER_NOT_IN_ALLOWLIST',
        reason: i18n.t('trust.reason.PUBLISHER_NOT_IN_ALLOWLIST', {
          fallback,
          vars: { publisher: publisher || 'unspecified' },
        }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
        signatureStatus: policy.requireSignature ? 'unverified' : 'not_required',
      };
    }

    if (policy.requireSignature) {
      const sigDecision = await this.verifySignature(candidate, policy);
      if (!sigDecision.allowed) return sigDecision;
    }

    const fallback = `Candidate approved by verified publisher "${publisher}".`;
    return {
      allowed: true,
      code: 'APPROVED',
      reason: i18n.t('trust.reason.APPROVED', { fallback, vars: { publisher } }),
      policyKind: this.kind,
      riskLevel: candidate.risk,
      signatureStatus: policy.requireSignature ? 'verified' : 'not_required',
    };
  }

  private async verifySignature(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy
  ): Promise<TrustDecision> {
    const i18n = getI18nService();
    const publisher = candidate.metadata?.publisher || 'unknown';

    if (!this.signatureVerifier) {
      const fallback = `No signature verifier configured to verify candidate from publisher "${publisher}".`;
      return {
        allowed: false,
        code: 'SIGNATURE_VERIFICATION_FAILED',
        reason: i18n.t('trust.reason.SIGNATURE_VERIFICATION_FAILED', {
          fallback,
          vars: { publisher },
        }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
        signatureStatus: 'no_verifier',
      };
    }

    const packageDir = candidate.metadata?.packageDir;
    if (!packageDir) {
      const fallback = `Candidate from publisher "${publisher}" lacks a valid package directory for signature verification.`;
      return {
        allowed: false,
        code: 'SIGNATURE_VERIFICATION_FAILED',
        reason: i18n.t('trust.reason.SIGNATURE_VERIFICATION_FAILED', {
          fallback,
          vars: { publisher },
        }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
        signatureStatus: 'unverified',
      };
    }

    try {
      const result = await this.signatureVerifier.verify(packageDir, {
        requireSignature: true,
        publicKeyPem: policy.publicKeyPem,
        hmacSecret: policy.hmacSecret,
      });

      if (result.ok && result.status === 'verified') {
        return {
          allowed: true,
          code: 'APPROVED',
          reason: 'Cryptographic signature verified successfully.',
          policyKind: this.kind,
          riskLevel: candidate.risk,
          signatureStatus: 'verified',
        };
      }

      const findings = result.findings.length > 0 ? ` (${result.findings.join(', ')})` : '';
      const fallback = `Candidate from publisher "${publisher}" failed signature verification: status=${result.status}${findings}.`;
      return {
        allowed: false,
        code: 'SIGNATURE_VERIFICATION_FAILED',
        reason: i18n.t('trust.reason.SIGNATURE_VERIFICATION_FAILED', {
          fallback,
          vars: { publisher },
        }),
        policyKind: this.kind,
        riskLevel: candidate.risk,
        signatureStatus: result.status === 'unsigned' ? 'unsigned' : 'failed',
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        allowed: false,
        code: 'SIGNATURE_VERIFICATION_FAILED',
        reason: `Signature verification threw an error: ${message}`,
        policyKind: this.kind,
        riskLevel: candidate.risk,
        signatureStatus: 'failed',
      };
    }
  }
}
