import type {
  ApprovalPostureActiveLease,
  ApprovalPostureRiskLevel,
} from '../../domain/governance/posture/ApprovalPostureContract.js';
import type { IGrantVaultStore } from '../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { ApprovalLeaseService } from '../../domain/governance/approval-leases/ApprovalLeaseService.js';
import type { ApprovalLeaseAuditSink } from '../../domain/governance/approval-leases/ApprovalLeaseAudit.js';

export type SessionLeaseGrantInput = {
  subjectId: string;
  workspaceId: string;
  toolQualifiedName: string;
  durationMinutes: number;
  reason: string;
  riskClass?: ApprovalPostureRiskLevel;
  auditCorrelationId?: string;
  currentTimeIso?: string;
  /** Optional endpoint scope the operator approved (security audit fix). */
  endpoint?: string;
};

const defaultAuditSink: ApprovalLeaseAuditSink = {
  logApprovalLeaseEvent: () => {},
};

export class SessionApprovalLeaseCoordinator {
  private readonly leaseService: ApprovalLeaseService;
  private readonly store: IGrantVaultStore;

  constructor(auditSink: ApprovalLeaseAuditSink = defaultAuditSink, grantStore?: IGrantVaultStore) {
    this.store = grantStore ?? (typeof GrantVaultSqliteStore !== 'undefined' && GrantVaultSqliteStore ? GrantVaultSqliteStore.getDefaultStore() : undefined as unknown as IGrantVaultStore);
    this.leaseService = new ApprovalLeaseService(auditSink, { highRiskAllowed: true, grantStore: this.store });
  }

  public grantSessionLease(input: SessionLeaseGrantInput): ApprovalPostureActiveLease {
    const durationMinutes = Math.max(1, Math.min(input.durationMinutes || 30, 1440));
    const durationMs = durationMinutes * 60 * 1000;
    const correlationId = input.auditCorrelationId || `corr-session-lease-${Date.now().toString(36)}`;
    const riskClass = (input.riskClass === 'critical' ? 'high' : input.riskClass) || 'low';

    const lease = this.leaseService.grantLease({
      subjectId: input.subjectId,
      workspaceId: input.workspaceId,
      toolQualifiedName: input.toolQualifiedName,
      toolFingerprint: `fp-${input.toolQualifiedName}`,
      riskClass: riskClass as 'safe' | 'low' | 'medium' | 'high',
      allowedOperations: ['execute'],
      durationMs,
      grantReason: input.reason || 'Granted by session approval lease coordinator.',
      grantSource: 'user_confirmed',
      auditCorrelationId: correlationId,
      currentTime: input.currentTimeIso,
      ...(input.endpoint !== undefined ? { endpoint: input.endpoint } : {}),
    });

    return {
      leaseId: lease.leaseId,
      subjectId: lease.subjectId,
      workspaceId: lease.workspaceId,
      toolQualifiedName: lease.toolQualifiedName,
      durationMs,
      expiresAt: lease.expiresAt,
      revokedAt: lease.revokedAt,
      riskClass: input.riskClass || 'low',
    };
  }

  public findActiveLease(
    subjectId: string,
    workspaceId: string,
    toolName: string,
    currentTimeIso: string = new Date().toISOString(),
  ): ApprovalPostureActiveLease | null {
    const active = this.store.findLeaseForSubjectToolWorkspace(
      subjectId,
      toolName,
      workspaceId,
    );

    const valid = active.find((entry) => {
      if (entry.revokedAt) return false;
      if (entry.expiresAt && entry.expiresAt <= currentTimeIso) return false;
      return true;
    });

    if (!valid) {
      return null;
    }

    const durationMs = valid.expiresAt && valid.createdAt
      ? Math.max(0, new Date(valid.expiresAt).getTime() - new Date(valid.createdAt).getTime())
      : 0;

    return {
      leaseId: valid.leaseId,
      subjectId: valid.subjectId,
      workspaceId: valid.workspaceId,
      toolQualifiedName: valid.toolQualifiedName,
      durationMs,
      expiresAt: valid.expiresAt,
      revokedAt: valid.revokedAt,
      riskClass: (valid.riskClassAtGrant as ApprovalPostureRiskLevel) || 'low',
    };
  }

  public countActiveLeases(currentTimeIso: string = new Date().toISOString()): number {
    // The grant vault's listActiveLeases already enforces the same validity
    // rule used for execution leases: not revoked and not expired.
    return this.store.listActiveLeases(currentTimeIso).length;
  }

  public revokeLease(leaseId: string, _reason: string): boolean {
    const found = this.store.getLease(leaseId);
    if (!found) {
      return false;
    }
    this.store.revokeLease(leaseId, new Date().toISOString());
    return true;
  }
}
