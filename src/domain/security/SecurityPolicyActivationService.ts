import {
  digestSecurityPolicyContent,
  formatSecurityPolicyValidationError,
  type SecurityPolicy,
  type SecurityPolicyActiveSnapshot,
  type SecurityPolicySnapshot,
  type SecurityPolicySnapshotStore,
} from './SecurityPolicySnapshotStore.js';
import {
  SecurityPolicyActivationAuditLedger,
  type SecurityPolicyActivationAuditEntry,
  type SecurityPolicyActivationOrigin,
} from './SecurityPolicyActivationAuditLedger.js';
import { redactSecretText } from './SecretRedactionService.js';

export interface SecurityPolicyActivationApprovalProof {
  reference: string;
  digest?: string;
}

export interface SecurityPolicyActivationAuthorityRequest {
  actorId: string;
  origin: SecurityPolicyActivationOrigin;
  candidateVersion: string | null;
  candidateDigest: string;
  currentVersion: string | null;
  currentDigest: string | null;
  approvalProof: SecurityPolicyActivationApprovalProof | null;
}

export interface SecurityPolicyActivationAuthorityDecision {
  approved: boolean;
  reason?: string | null;
  verifiedNonAgentApproval?: boolean;
  approvalReference?: string | null;
  approvalProof?: {
    reference: string;
    digest?: string;
    verifiedNonAgent?: boolean;
  } | null;
}

export interface SecurityPolicyActivationAuthorityPort {
  authorize(
    request: SecurityPolicyActivationAuthorityRequest,
  ): SecurityPolicyActivationAuthorityDecision | Promise<SecurityPolicyActivationAuthorityDecision>;
}

export interface SecurityPolicyActivationInput {
  candidate: unknown;
  actorId: string;
  origin: SecurityPolicyActivationOrigin;
  reason?: string | null;
  approvalProof?: SecurityPolicyActivationApprovalProof | null;
}

export type SecurityPolicyActivationFailureCode =
  | 'INVALID_POLICY'
  | 'INVALID_ACTOR'
  | 'INVALID_ORIGIN'
  | 'VERSION_CONFLICT'
  | 'AGENT_APPROVAL_REQUIRED'
  | 'AGENT_APPROVAL_NOT_VERIFIED'
  | 'APPROVAL_REFERENCE_MISMATCH'
  | 'APPROVAL_DIGEST_MISMATCH'
  | 'AUTHORITY_DENIED'
  | 'AUTHORITY_UNAVAILABLE'
  | 'ACTIVE_POLICY_UNAVAILABLE'
  | 'SNAPSHOT_PUBLICATION_FAILED'
  | 'AUDIT_PUBLICATION_FAILED'
  | 'COMPLETION_AUDIT_PUBLICATION_FAILED'
  | 'ACTIVE_POINTER_PUBLICATION_FAILED'
  | 'ACTIVE_POINTER_ROLLBACK_FAILED';

export type SecurityPolicyActivationResultCode =
  | SecurityPolicyActivationFailureCode
  | 'ACTIVATED'
  | 'ACTIVATED_LIVE_RELOAD_FAILED';

export type SecurityPolicyDurableActivePointerState =
  | 'unchanged'
  | 'candidate-active'
  | 'previous-restored'
  | 'unknown';

export type SecurityPolicyLivePolicyReloadStatus =
  | 'not-configured'
  | 'not-attempted'
  | 'completed'
  | 'failed';

export interface SecurityPolicyActivationDurablePointerResult {
  /** Whether the candidate pointer was durably published during this operation. */
  candidatePublished: boolean;

  /** The best-known final durable pointer state. */
  state: SecurityPolicyDurableActivePointerState;
}

export interface SecurityPolicyActivationLiveReloadResult {
  status: SecurityPolicyLivePolicyReloadStatus;
  error?: string;
}

export interface SecurityPolicyActivationResult {
  accepted: boolean;
  status: 'accepted' | 'rejected';
  code: SecurityPolicyActivationResultCode;
  reason: string;
  candidateVersion: string | null;
  currentVersion: string | null;
  candidateDigest: string;
  currentDigest: string | null;
  snapshot?: SecurityPolicySnapshot;
  active?: SecurityPolicyActiveSnapshot;
  auditEntry?: SecurityPolicyActivationAuditEntry;
  completionAuditEntry?: SecurityPolicyActivationAuditEntry;
  auditPublicationFailed?: boolean;
  durableActivePointer: SecurityPolicyActivationDurablePointerResult;
  livePolicyReload: SecurityPolicyActivationLiveReloadResult;
}

export interface SecurityPolicyActivationServiceOptions {
  store: SecurityPolicySnapshotStore;
  authority: SecurityPolicyActivationAuthorityPort;
  auditLedger?: SecurityPolicyActivationAuditLedger;
  livePolicyReloader?: { reload(): void };
  now?: () => Date;
}

function extractCandidateVersion(candidate: unknown): string | null {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  const version = (candidate as Record<string, unknown>).version;
  return typeof version === 'string' && version.trim().length > 0 ? version : null;
}

function parseSemanticVersion(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isVersionConflict(candidateVersion: string, currentVersion: string): boolean {
  if (candidateVersion === currentVersion) return true;
  const candidate = parseSemanticVersion(candidateVersion);
  const current = parseSemanticVersion(currentVersion);
  if (!candidate || !current) return false;
  for (let index = 0; index < candidate.length; index += 1) {
    if (candidate[index] !== current[index]) return candidate[index] < current[index];
  }
  return false;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function safeErrorMessage(error: unknown): string {
  const message = redactSecretText(errorMessage(error)).trim();
  return message.length > 0 ? message : 'Unknown error.';
}

function unchangedDurablePointer(): SecurityPolicyActivationDurablePointerResult {
  return {
    candidatePublished: false,
    state: 'unchanged',
  };
}

function notAttemptedLivePolicyReload(): SecurityPolicyActivationLiveReloadResult {
  return {
    status: 'not-attempted',
  };
}

export class SecurityPolicyActivationService {
  private readonly store: SecurityPolicySnapshotStore;
  private readonly authority: SecurityPolicyActivationAuthorityPort;
  private readonly auditLedger: SecurityPolicyActivationAuditLedger;
  private readonly livePolicyReloader?: { reload(): void };

  public constructor(options: SecurityPolicyActivationServiceOptions) {
    if (!options?.store) {
      throw new Error('[SecurityPolicyActivationService] A snapshot store is required.');
    }
    if (!options?.authority) {
      throw new Error('[SecurityPolicyActivationService] A trusted authority port is required.');
    }
    this.store = options.store;
    this.authority = options.authority;
    this.livePolicyReloader = options.livePolicyReloader;
    this.auditLedger = options.auditLedger || new SecurityPolicyActivationAuditLedger({
      rootDir: this.store.getRootDir(),
      now: options.now,
    });
  }

  public async activate(input: SecurityPolicyActivationInput): Promise<SecurityPolicyActivationResult> {
    const candidate = input?.candidate;
    const candidateVersion = extractCandidateVersion(candidate);
    const candidateDigest = digestSecurityPolicyContent(candidate);
    const actorId = String(input?.actorId || '').trim();
    const origin = input?.origin;

    let current: SecurityPolicyActiveSnapshot | null = null;
    try {
      current = this.store.readActive();
    } catch (error: unknown) {
      return this.reject(input, {
        code: 'ACTIVE_POLICY_UNAVAILABLE',
        reason: `The current active policy is unavailable: ${errorMessage(error)}`,
        candidateVersion,
        candidateDigest,
        current: null,
      });
    }

    let policy: SecurityPolicy;
    try {
      policy = this.store.validatePolicy(candidate);
    } catch (error: unknown) {
      return this.reject(input, {
        code: 'INVALID_POLICY',
        reason: formatSecurityPolicyValidationError(error),
        candidateVersion,
        candidateDigest,
        current,
      });
    }

    if (!actorId) {
      return this.reject(input, {
        code: 'INVALID_ACTOR',
        reason: 'Activation requires a non-empty actor identifier.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }
    if (origin !== 'operator' && origin !== 'agent' && origin !== 'system') {
      return this.reject(input, {
        code: 'INVALID_ORIGIN',
        reason: 'Activation origin must be operator, agent, or system.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }
    if (current && isVersionConflict(policy.version, current.snapshot.version)) {
      return this.reject(input, {
        code: 'VERSION_CONFLICT',
        reason: `Policy version '${policy.version}' conflicts with active version '${current.snapshot.version}'.`,
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    const suppliedProof = this.normalizeApprovalProof(input?.approvalProof);
    if (origin === 'agent' && !suppliedProof) {
      return this.reject(input, {
        code: 'AGENT_APPROVAL_REQUIRED',
        reason: 'Agent-origin activation requires a verified non-agent approval proof.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }
    if (suppliedProof?.digest && suppliedProof.digest !== candidateDigest) {
      return this.reject(input, {
        code: 'APPROVAL_DIGEST_MISMATCH',
        reason: 'The supplied approval proof is not bound to the candidate policy digest.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    let decision: SecurityPolicyActivationAuthorityDecision;
    try {
      decision = await this.authority.authorize({
        actorId,
        origin,
        candidateVersion: policy.version,
        candidateDigest,
        currentVersion: current?.snapshot.version ?? null,
        currentDigest: current?.snapshot.digest ?? null,
        approvalProof: suppliedProof,
      });
    } catch (error: unknown) {
      return this.reject(input, {
        code: 'AUTHORITY_UNAVAILABLE',
        reason: `The trusted activation authority was unavailable: ${errorMessage(error)}`,
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    if (!decision?.approved) {
      return this.reject(input, {
        code: 'AUTHORITY_DENIED',
        reason: decision?.reason || 'The trusted activation authority denied the update.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    const authorityProof = decision.approvalProof ?? null;
    const verifiedNonAgentApproval = decision.verifiedNonAgentApproval === true
      || authorityProof?.verifiedNonAgent === true;
    const authorityReference = authorityProof?.reference ?? decision.approvalReference ?? null;

    if (origin === 'agent') {
      if (!verifiedNonAgentApproval || !authorityReference) {
        return this.reject(input, {
          code: 'AGENT_APPROVAL_NOT_VERIFIED',
          reason: 'The trusted authority did not verify a non-agent approval for this activation.',
          candidateVersion: policy.version,
          candidateDigest,
          current,
        });
      }
      if (authorityReference !== suppliedProof?.reference) {
        return this.reject(input, {
          code: 'APPROVAL_REFERENCE_MISMATCH',
          reason: 'The verified approval reference does not match the supplied approval reference.',
          candidateVersion: policy.version,
          candidateDigest,
          current,
        });
      }
    } else if (authorityReference && suppliedProof && authorityReference !== suppliedProof.reference) {
      return this.reject(input, {
        code: 'APPROVAL_REFERENCE_MISMATCH',
        reason: 'The verified approval reference does not match the supplied approval reference.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    const authorityProofDigest = authorityProof?.digest ?? null;
    if (authorityProofDigest && authorityProofDigest !== candidateDigest) {
      return this.reject(input, {
        code: 'APPROVAL_DIGEST_MISMATCH',
        reason: 'The verified approval proof is not bound to the candidate policy digest.',
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    let snapshot: SecurityPolicySnapshot;
    try {
      snapshot = this.store.publishSnapshot(policy);
    } catch (error: unknown) {
      return this.reject(input, {
        code: 'SNAPSHOT_PUBLICATION_FAILED',
        reason: `The immutable policy snapshot could not be published: ${errorMessage(error)}`,
        candidateVersion: policy.version,
        candidateDigest,
        current,
      });
    }

    let acceptedAuditEntry: SecurityPolicyActivationAuditEntry;
    try {
      acceptedAuditEntry = this.auditLedger.append({
        eventType: 'activation.accepted',
        actorId,
        origin,
        reason: input.reason || 'Policy activation accepted by the trusted authority.',
        candidateVersion: policy.version,
        currentVersion: current?.snapshot.version ?? null,
        candidateDigest,
        currentDigest: current?.snapshot.digest ?? null,
        previousActiveDigest: current?.manifestDigest ?? null,
        approvalReference: authorityReference,
        approvalProofDigest: authorityProofDigest ?? suppliedProof?.digest ?? null,
      });
    } catch (error: unknown) {
      return {
        accepted: false,
        status: 'rejected',
        code: 'AUDIT_PUBLICATION_FAILED',
        reason: `Activation audit could not be published; the active pointer was not changed: ${errorMessage(error)}`,
        candidateVersion: policy.version,
        currentVersion: current?.snapshot.version ?? null,
        candidateDigest,
        currentDigest: current?.snapshot.digest ?? null,
        auditPublicationFailed: true,
        durableActivePointer: unchangedDurablePointer(),
        livePolicyReload: notAttemptedLivePolicyReload(),
      };
    }

    let active: SecurityPolicyActiveSnapshot;
    try {
      active = this.store.publishActiveSnapshot(snapshot, {
        expectedActiveDigest: current?.manifestDigest ?? null,
      });
    } catch (error: unknown) {
      const pointerFailure = errorMessage(error);
      let rejectionAuditEntry: SecurityPolicyActivationAuditEntry | undefined;
      let auditPublicationFailed = false;
      try {
        rejectionAuditEntry = this.auditLedger.append({
          eventType: 'activation.rejected',
          actorId,
          origin,
          reason: `Active pointer publication failed: ${pointerFailure}`,
          candidateVersion: policy.version,
          currentVersion: current?.snapshot.version ?? null,
          candidateDigest,
          currentDigest: current?.snapshot.digest ?? null,
          previousActiveDigest: current?.manifestDigest ?? null,
          approvalReference: authorityReference,
          approvalProofDigest: authorityProofDigest ?? suppliedProof?.digest ?? null,
        });
      } catch {
        auditPublicationFailed = true;
      }

      return {
        accepted: false,
        status: 'rejected',
        code: 'ACTIVE_POINTER_PUBLICATION_FAILED',
        reason: `The active pointer was not changed: ${pointerFailure}`,
        candidateVersion: policy.version,
        currentVersion: current?.snapshot.version ?? null,
        candidateDigest,
        currentDigest: current?.snapshot.digest ?? null,
        snapshot,
        auditEntry: rejectionAuditEntry,
        auditPublicationFailed,
        durableActivePointer: unchangedDurablePointer(),
        livePolicyReload: notAttemptedLivePolicyReload(),
      };
    }

    let completionAuditEntry: SecurityPolicyActivationAuditEntry;
    try {
      completionAuditEntry = this.auditLedger.append({
        eventType: 'activation.completed',
        actorId,
        origin,
        reason: input.reason || 'Policy activation completed.',
        candidateVersion: policy.version,
        currentVersion: current?.snapshot.version ?? null,
        candidateDigest: snapshot.digest,
        currentDigest: current?.snapshot.digest ?? null,
        previousActiveDigest: current?.manifestDigest ?? null,
        approvalReference: authorityReference,
        approvalProofDigest: authorityProofDigest ?? suppliedProof?.digest ?? null,
      });
    } catch (error: unknown) {
      const completionAuditFailure = errorMessage(error);
      try {
        this.store.restoreActiveSnapshot(current, {
          expectedActiveDigest: active.manifestDigest,
        });
      } catch (rollbackError: unknown) {
        const livePolicyReload = this.reloadLivePolicy();
        const liveReloadFailure = livePolicyReload.status === 'failed'
          ? ` The live policy reload also failed: ${livePolicyReload.error ?? 'Unknown error.'}.`
          : '';
        return {
          accepted: false,
          status: 'rejected',
          code: 'ACTIVE_POINTER_ROLLBACK_FAILED',
          reason: `The completion audit could not be published and the previous active policy could not be restored: ${completionAuditFailure}; ${errorMessage(rollbackError)}${liveReloadFailure}`,
          candidateVersion: policy.version,
          currentVersion: current?.snapshot.version ?? null,
          candidateDigest,
          currentDigest: current?.snapshot.digest ?? null,
          snapshot,
          active,
          auditEntry: acceptedAuditEntry,
          auditPublicationFailed: true,
          durableActivePointer: {
            candidatePublished: true,
            state: 'unknown',
          },
          livePolicyReload,
        };
      }

      const livePolicyReload = this.reloadLivePolicy();
      const liveReloadFailure = livePolicyReload.status === 'failed'
        ? ` The live policy reload also failed: ${livePolicyReload.error ?? 'Unknown error.'}.`
        : '';
      return {
        accepted: false,
        status: 'rejected',
        code: 'COMPLETION_AUDIT_PUBLICATION_FAILED',
        reason: `The completion audit could not be published, so the previous active policy was restored: ${completionAuditFailure}${liveReloadFailure}`,
        candidateVersion: policy.version,
        currentVersion: current?.snapshot.version ?? null,
        candidateDigest,
        currentDigest: current?.snapshot.digest ?? null,
        snapshot,
        active: current ?? undefined,
        auditEntry: acceptedAuditEntry,
        auditPublicationFailed: true,
        durableActivePointer: {
          candidatePublished: true,
          state: 'previous-restored',
        },
        livePolicyReload,
      };
    }

    const livePolicyReload = this.reloadLivePolicy();
    const liveReloadFailed = livePolicyReload.status === 'failed';
    return {
      accepted: true,
      status: 'accepted',
      code: liveReloadFailed ? 'ACTIVATED_LIVE_RELOAD_FAILED' : 'ACTIVATED',
      reason: liveReloadFailed
        ? `The active policy pointer was durably published and the completion audit was committed, but the live policy reload failed: ${livePolicyReload.error ?? 'Unknown error.'}. The previous active pointer was not restored.`
        : input.reason || 'Policy activation completed.',
      candidateVersion: policy.version,
      currentVersion: current?.snapshot.version ?? null,
      candidateDigest,
      currentDigest: current?.snapshot.digest ?? null,
      snapshot,
      active,
      auditEntry: acceptedAuditEntry,
      completionAuditEntry,
      durableActivePointer: {
        candidatePublished: true,
        state: 'candidate-active',
      },
      livePolicyReload,
    };
  }

  public async activatePolicy(input: SecurityPolicyActivationInput): Promise<SecurityPolicyActivationResult> {
    return this.activate(input);
  }

  private reloadLivePolicy(): SecurityPolicyActivationLiveReloadResult {
    if (!this.livePolicyReloader) {
      return { status: 'not-configured' };
    }

    try {
      this.livePolicyReloader.reload();
      return { status: 'completed' };
    } catch (error: unknown) {
      return {
        status: 'failed',
        error: safeErrorMessage(error),
      };
    }
  }

  private normalizeApprovalProof(
    proof: SecurityPolicyActivationApprovalProof | null | undefined,
  ): SecurityPolicyActivationApprovalProof | null {
    if (!proof) return null;
    const reference = String(proof.reference || '').trim();
    if (!reference) return null;
    return {
      reference,
      digest: proof.digest ? String(proof.digest).trim() : undefined,
    };
  }

  private reject(
    input: SecurityPolicyActivationInput,
    context: {
      code: SecurityPolicyActivationFailureCode;
      reason: string;
      candidateVersion: string | null;
      candidateDigest: string;
      current: SecurityPolicyActiveSnapshot | null;
    },
  ): SecurityPolicyActivationResult {
    let auditEntry: SecurityPolicyActivationAuditEntry | undefined;
    let auditPublicationFailed = false;
    try {
      auditEntry = this.auditLedger.append({
        eventType: 'activation.rejected',
        actorId: input?.actorId ?? null,
        origin: input?.origin ?? 'system',
        reason: context.reason,
        candidateVersion: context.candidateVersion,
        currentVersion: context.current?.snapshot.version ?? null,
        candidateDigest: context.candidateDigest,
        currentDigest: context.current?.snapshot.digest ?? null,
        previousActiveDigest: context.current?.manifestDigest ?? null,
        approvalReference: input?.approvalProof?.reference ?? null,
        approvalProofDigest: input?.approvalProof?.digest ?? null,
      });
    } catch {
      auditPublicationFailed = true;
    }

    return {
      accepted: false,
      status: 'rejected',
      code: context.code,
      reason: context.reason,
      candidateVersion: context.candidateVersion,
      currentVersion: context.current?.snapshot.version ?? null,
      candidateDigest: context.candidateDigest,
      currentDigest: context.current?.snapshot.digest ?? null,
      auditEntry,
      auditPublicationFailed,
      durableActivePointer: unchangedDurablePointer(),
      livePolicyReload: notAttemptedLivePolicyReload(),
    };
  }
}
