import type { ApprovalLease, ApprovalLeaseRiskClass } from './ApprovalLeaseTypes.js';
import { parseApprovalLeaseEndpoint } from './ApprovalLeaseTypes.js';
import type { IGrantVaultStore } from '../../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from '../../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { ApprovalLeasePolicy, type ApprovalLeaseQuery, type ApprovalLeasePolicyConfig } from './ApprovalLeasePolicy.js';
import { type ApprovalLeaseAuditSink, validateNoSecrets } from './ApprovalLeaseAudit.js';

export type ApprovalLeaseEvaluation = {
  valid: boolean;
  reason: string;
  leaseId?: string;
};

export class ApprovalLeaseService {
  private readonly auditSink: ApprovalLeaseAuditSink;
  private readonly policy: ApprovalLeasePolicy;
  private readonly policyConfig: ApprovalLeasePolicyConfig;
  private resolvedStore?: IGrantVaultStore;

  private get store(): IGrantVaultStore {
    if (!this.resolvedStore) {
      this.resolvedStore = (this.policyConfig as { grantStore?: IGrantVaultStore })?.grantStore ?? GrantVaultSqliteStore.getDefaultStore();
    }
    return this.resolvedStore;
  }

  constructor(
    auditSink: ApprovalLeaseAuditSink,
    policyConfig?: ApprovalLeasePolicyConfig & { grantStore?: IGrantVaultStore },
  ) {
    if (!auditSink) {
      throw new Error('Audit sink is required for ApprovalLeaseService.');
    }
    this.auditSink = auditSink;
    this.policyConfig = policyConfig || {};
    this.policy = new ApprovalLeasePolicy(this.policyConfig);
    if (policyConfig?.grantStore) {
      this.resolvedStore = policyConfig.grantStore;
    }
  }

  public grantLease(params: {
    subjectId: string;
    workspaceId: string;
    channelId?: string;
    toolQualifiedName: string;
    toolFingerprint: string;
    riskClass: ApprovalLeaseRiskClass;
    allowedOperations: string[];
    durationMs: number;
    grantReason: string;
    grantSource: 'user_confirmed' | 'admin_confirmed' | 'test_only';
    auditCorrelationId: string;
    currentTime?: string;
    /**
     * Optional endpoint scope (security audit fix): the exact destination
     * (for example an external URL) the operator approved. Absent keeps
     * today's tool+workspace scope. A provided value MUST conform to
     * the boundary schema — an invalid endpoint fails closed instead of
     * silently granting a vaguer or wider scope.
     */
    endpoint?: string;
  }): ApprovalLease {
    if (!params.subjectId || params.subjectId.trim() === '') {
      throw new Error('subjectId is required');
    }
    if (!params.workspaceId || params.workspaceId.trim() === '') {
      throw new Error('workspaceId is required');
    }
    if (!params.toolQualifiedName || params.toolQualifiedName.trim() === '') {
      throw new Error('toolQualifiedName is required');
    }
    if (!params.toolFingerprint || params.toolFingerprint.trim() === '') {
      throw new Error('toolFingerprint is required');
    }
    if (!params.riskClass) {
      throw new Error('riskClass is required');
    }
    if (!params.allowedOperations || params.allowedOperations.length === 0) {
      throw new Error('allowedOperations is required');
    }
    if (!params.auditCorrelationId || params.auditCorrelationId.trim() === '') {
      throw new Error('auditCorrelationId is required');
    }

    // Fail-closed endpoint scope validation (security audit fix): the
    // operator-approved destination must conform to the boundary schema
    // before it is recorded on the lease.
    const endpointScope = params.endpoint !== undefined
      ? parseApprovalLeaseEndpoint(params.endpoint)
      : null;
    if (params.endpoint !== undefined && endpointScope === null) {
      throw new Error('Invalid lease endpoint scope: expected a non-empty string of at most 1024 characters.');
    }

    validateNoSecrets(params);

    const risk = params.riskClass;
    if (risk === 'critical' || risk === 'unknown') {
      throw new Error(`Lease activation is prohibited for "${risk}" risk class.`);
    }

    if (risk === 'high' && !this.policyConfig.highRiskAllowed) {
      throw new Error('Lease activation is prohibited for "high" risk class under current policy.');
    }

    const durationMs = params.durationMs;
    const maxSafeLowMs = 24 * 60 * 60 * 1000;
    const maxMediumMs = 2 * 60 * 60 * 1000;
    const maxHighMs = 15 * 60 * 1000;

    if (risk === 'safe' || risk === 'low') {
      if (durationMs > maxSafeLowMs) {
        throw new Error('Requested duration exceeds the maximum 24h cap for safe/low risk leases.');
      }
    } else if (risk === 'medium') {
      if (durationMs > maxMediumMs) {
        throw new Error('Requested duration exceeds the maximum 2h cap for medium risk leases.');
      }
    } else if (risk === 'high') {
      if (durationMs > maxHighMs) {
        throw new Error('Requested duration exceeds the maximum 15m cap for high risk leases.');
      }
    }

    const nowIso = params.currentTime ? new Date(params.currentTime).toISOString() : new Date().toISOString();
    const expiresIso = new Date(new Date(nowIso).getTime() + durationMs).toISOString();
    const leaseId = `lease-${Math.random().toString(36).substring(2, 11)}`;

    const lease: ApprovalLease = {
      leaseId,
      subjectId: params.subjectId,
      workspaceId: params.workspaceId,
      channelId: params.channelId,
      toolQualifiedName: params.toolQualifiedName,
      toolFingerprint: params.toolFingerprint,
      riskClassAtGrant: params.riskClass,
      allowedOperations: params.allowedOperations,
      createdAt: nowIso,
      expiresAt: expiresIso,
      grantReason: params.grantReason,
      grantSource: params.grantSource,
      auditCorrelationId: params.auditCorrelationId,
      ...(endpointScope ? { endpoint: endpointScope } : {}),
    };

    this.store.createLease(lease);

    this.auditSink.logApprovalLeaseEvent({
      eventType: 'lease_granted',
      leaseId: lease.leaseId,
      subjectId: lease.subjectId,
      workspaceId: lease.workspaceId,
      channelId: lease.channelId,
      toolQualifiedName: lease.toolQualifiedName,
      toolFingerprint: lease.toolFingerprint,
      riskClassAtGrant: lease.riskClassAtGrant,
      allowedOperations: lease.allowedOperations,
      status: 'granted',
      reason: params.grantReason,
      auditCorrelationId: lease.auditCorrelationId,
      timestamp: nowIso,
    });

    return lease;
  }

  public revokeLease(leaseId: string, reason: string, currentTime?: string): void {
    const lease = this.store.getLease(leaseId);
    if (!lease) {
      throw new Error(`Lease "${leaseId}" not found for revocation.`);
    }

    const nowIso = currentTime ? new Date(currentTime).toISOString() : new Date().toISOString();
    this.store.revokeLease(leaseId, nowIso);

    this.auditSink.logApprovalLeaseEvent({
      eventType: 'lease_revoked',
      leaseId: lease.leaseId,
      subjectId: lease.subjectId,
      workspaceId: lease.workspaceId,
      channelId: lease.channelId,
      toolQualifiedName: lease.toolQualifiedName,
      toolFingerprint: lease.toolFingerprint,
      riskClassAtGrant: lease.riskClassAtGrant,
      allowedOperations: lease.allowedOperations,
      status: 'revoked',
      reason,
      auditCorrelationId: lease.auditCorrelationId,
      timestamp: nowIso,
    });
  }

  public evaluateLease(query: ApprovalLeaseQuery): ApprovalLeaseEvaluation {
    const leases = this.store.findLeaseForSubjectToolWorkspace(
      query.subjectId,
      query.toolQualifiedName,
      query.workspaceId
    );

    const nowIso = query.currentTime ? new Date(query.currentTime).toISOString() : new Date().toISOString();

    if (leases.length === 0) {
      this.auditSink.logApprovalLeaseEvent({
        eventType: 'lease_evaluated',
        leaseId: 'none',
        subjectId: query.subjectId,
        workspaceId: query.workspaceId,
        channelId: query.channelId,
        toolQualifiedName: query.toolQualifiedName,
        toolFingerprint: query.toolFingerprint,
        riskClassAtGrant: query.riskClass,
        allowedOperations: [],
        status: 'invalid',
        reason: 'missing lease',
        auditCorrelationId: 'none',
        timestamp: nowIso,
      });

      return { valid: false, reason: 'missing lease' };
    }

    let lastReason = 'no valid lease found';
    for (const lease of leases) {
      const evaluation = this.policy.evaluateLease(lease, query);
      if (evaluation.valid) {
        this.auditSink.logApprovalLeaseEvent({
          eventType: 'lease_evaluated',
          leaseId: lease.leaseId,
          subjectId: lease.subjectId,
          workspaceId: lease.workspaceId,
          channelId: lease.channelId,
          toolQualifiedName: lease.toolQualifiedName,
          toolFingerprint: lease.toolFingerprint,
          riskClassAtGrant: lease.riskClassAtGrant,
          allowedOperations: lease.allowedOperations,
          status: 'valid',
          reason: 'lease is valid',
          auditCorrelationId: lease.auditCorrelationId,
          timestamp: nowIso,
        });

        return { valid: true, reason: 'lease is valid', leaseId: lease.leaseId };
      }
      lastReason = evaluation.reason;
    }

    // If we evaluated leases but none were valid, log the failure
    const representativeLease = leases[leases.length - 1];
    this.auditSink.logApprovalLeaseEvent({
      eventType: 'lease_evaluated',
      leaseId: representativeLease.leaseId,
      subjectId: query.subjectId,
      workspaceId: query.workspaceId,
      channelId: query.channelId,
      toolQualifiedName: query.toolQualifiedName,
      toolFingerprint: query.toolFingerprint,
      riskClassAtGrant: query.riskClass,
      allowedOperations: [],
      status: 'invalid',
      reason: lastReason,
      auditCorrelationId: representativeLease.auditCorrelationId,
      timestamp: nowIso,
    });

    return { valid: false, reason: lastReason };
  }
}
