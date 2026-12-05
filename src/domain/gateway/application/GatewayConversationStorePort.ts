import type {
  Channel,
  ClientId,
  ConversationAuditEvent,
  ConversationCategory,
  ConversationId,
  ConversationMember,
  ConversationMemberType,
  ConversationSpace,
  OrgId,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  SpaceInvite,
  SpaceMember,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  ApprovalAuditEntry,
  ConversationApprovalRecord,
} from './GatewayConversationApprovalService.js';
import type { ConversationRealtimePersistence } from './GatewayConversationRealtimeService.js';
import type { ThreadPinFollowPersistencePort } from './GatewayThreadPinFollowService.js';

/** Durable delivery record used to replay or reconcile client submissions. */
export interface HostStoredSubmission {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly clientId: ClientId;
  readonly fingerprint: string;
  readonly state: 'in_flight' | 'completed' | 'indeterminate';
  readonly result?: unknown;
  readonly errorMessage?: string | null;
  readonly updatedAt: number;
}

/**
 * Persistence port required by the conversation application services. The
 * SQLite adapter is the production implementation; tests may inject any
 * conforming store without coupling the application layer to node:sqlite.
 */
export interface GatewayConversationStorePort
  extends ConversationRealtimePersistence, ThreadPinFollowPersistencePort {
  getChannel(orgId: OrgId, id: ConversationId): Channel | null;
  getChannelByDmKey(orgId: OrgId, dmKey: string): Channel | null;
  listChannelsByOrg(orgId: OrgId): readonly Channel[];
  saveChannel(channel: Channel): void;

  listCategoriesByOrg?(orgId: OrgId): readonly ConversationCategory[];
  getCategory?(orgId: OrgId, id: string): ConversationCategory | null;
  saveCategory?(category: ConversationCategory): void;
  deleteCategory?(orgId: OrgId, id: string): boolean;

  listPermissionOverrides?(
    orgId: OrgId,
    scopeType: PermissionScopeType,
    scopeId: string,
  ): readonly PermissionOverride[];
  savePermissionOverride?(override: PermissionOverride): void;
  deletePermissionOverride?(
    orgId: OrgId,
    scopeType: PermissionScopeType,
    scopeId: string,
    targetType: PermissionTargetType,
    targetId: string,
  ): boolean;

  listSpaces?(): readonly ConversationSpace[];
  getSpace?(spaceId: OrgId): ConversationSpace | null;
  saveSpace?(space: ConversationSpace): void;
  deleteSpace?(spaceId: OrgId): boolean;
  listInvitesBySpace?(spaceId: OrgId): readonly SpaceInvite[];
  getInvite?(code: string): SpaceInvite | null;
  saveInvite?(invite: SpaceInvite): void;
  listSpaceMembers?(spaceId: OrgId): readonly SpaceMember[];
  saveSpaceMember?(member: SpaceMember): void;
  deleteSpaceMember?(spaceId: OrgId, memberType: 'person' | 'zavorth_peer', memberId: string): boolean;
  findChannelOrgId?(channelId: ConversationId): OrgId | null;

  getMember(
    orgId: OrgId,
    conversationId: ConversationId,
    memberType: ConversationMemberType,
    memberId: string,
  ): ConversationMember | null;
  listMembers(orgId: OrgId, conversationId: ConversationId): readonly ConversationMember[];
  saveMember(member: ConversationMember): void;

  getSubmission(orgId: OrgId, userId: UserId, clientId: ClientId): HostStoredSubmission | null;
  saveSubmission(record: HostStoredSubmission): void;

  appendAudit(event: ConversationAuditEvent): void;
  listAudit(orgId: OrgId, conversationId: ConversationId): readonly ConversationAuditEvent[];

  saveApproval(record: ConversationApprovalRecord): void;
  appendApprovalAudit(entry: ApprovalAuditEntry): void;
  listApprovalAudit(approvalId: string): readonly ApprovalAuditEntry[];
  exportApprovalsSnapshot(): {
    readonly approvals: readonly ConversationApprovalRecord[];
    readonly audit: readonly ApprovalAuditEntry[];
  };
}
