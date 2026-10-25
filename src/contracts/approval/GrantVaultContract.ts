import type { ApprovalChoice, GrantScope } from './UnifiedApprovalContract.js';
import type { ApprovalLease } from '../../domain/governance/approval-leases/ApprovalLeaseTypes.js';

export interface PersistedGrantRecord {
  readonly grantId: string;
  readonly namespace: string;
  readonly actionName: string;
  readonly scope: GrantScope;
  readonly choice: ApprovalChoice;
  readonly sessionId: string | null;
  readonly profileId: string;
  readonly workspaceId: string | null;
  readonly subjectId: string | null;
  readonly sourceId: string | null;
  readonly riskTier: string | null;
  readonly grantedBy: string;
  readonly grantedAt: string;
  readonly expiresAt: string | null;
  readonly revokedAt: string | null;
  readonly revokeReason: string | null;
  readonly receiptId: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface SaveGrantInput {
  readonly grantId?: string;
  readonly namespace?: string;
  readonly actionName: string;
  readonly scope: GrantScope;
  readonly choice?: ApprovalChoice;
  readonly sessionId?: string | null;
  readonly profileId?: string;
  readonly workspaceId?: string | null;
  readonly subjectId?: string | null;
  readonly sourceId?: string | null;
  readonly riskTier?: string | null;
  readonly grantedBy: string;
  readonly grantedAt?: string;
  readonly expiresAt?: string | null;
  readonly receiptId?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface FindActiveGrantQuery {
  readonly actionName: string;
  readonly sessionId?: string | null;
  readonly profileId?: string;
  readonly requireSessionMatch?: boolean;
  readonly strictProfileMatch?: boolean;
  readonly nowIso?: string;
}

export interface ListGrantsFilter {
  readonly namespacePrefix?: string;
  readonly sessionId?: string;
  readonly profileId?: string;
  readonly nowIso?: string;
}

export interface RevokeNamespaceResult {
  readonly namespacePattern: string;
  readonly revokedGrantIds: readonly string[];
  readonly revokedLeaseIds: readonly string[];
  readonly totalRevoked: number;
  readonly revokedAtIso: string;
}

export interface IGrantVaultStore {
  saveGrant(input: SaveGrantInput): PersistedGrantRecord;
  getGrant(grantId: string): PersistedGrantRecord | null;
  findActiveGrant(query: FindActiveGrantQuery): PersistedGrantRecord | null;
  listActiveGrants(filter?: ListGrantsFilter): PersistedGrantRecord[];
  listAllGrants(filter?: ListGrantsFilter): PersistedGrantRecord[];
  revokeGrant(grantId: string, reason?: string, revokedAtIso?: string): boolean;
  revokeNamespace(namespacePattern: string, reason?: string, revokedAtIso?: string): RevokeNamespaceResult;

  createLease(lease: ApprovalLease): void;
  getLease(leaseId: string): ApprovalLease | undefined;
  revokeLease(leaseId: string, revokedAt: string): void;
  findLeaseForSubjectToolWorkspace(
    subjectId: string,
    toolQualifiedName: string,
    workspaceId: string,
  ): ApprovalLease[];
  listActiveLeases(nowIso?: string): ApprovalLease[];
  findLeasesForTool(toolQualifiedName: string): ApprovalLease[];

  clearForTests?(): void;
  close?(): void;
}
