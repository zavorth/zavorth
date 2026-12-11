import crypto from 'node:crypto';
import { isOwnerRole } from '../../governance/domain/actors/OwnerAuthority.js';
import { evaluateChannelPermissionOverride } from './RoomReplyPolicyEvaluator.js';
import type {
  Channel,
  ChannelViewMode,
  ChannelVisibility,
  ClientId,
  ConversationAuditAction,
  ConversationAuditEvent,
  ConversationCategory,
  ConversationId,
  ConversationMember,
  ConversationMemberRole,
  ConversationMemberType,
  ConversationSpace,
  HostEndpointCandidate,
  HostSubmissionReconciliationResult,
  HostTransportAdapterKind,
  OrgId,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  SessionId,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import { NodePairingService } from '../../../application/services/NodePairingService.js';
import {
  defaultHostEndpointRegistry,
  validateCustomHostEndpoint,
} from './HostEndpointTransportRegistry.js';
import {
  defaultRemotePeerBridge,
  type FederatedPeerPingResult,
} from './RemotePeerFederationBridge.js';
import type { GatewayConversationStorePort } from './GatewayConversationStorePort.js';
import { logger } from '../../../logger.js';

export type GatewayConversationErrorCode =
  | 'invalid_params'
  | 'not_found'
  | 'forbidden'
  | 'conflict'
  | 'pending';

export class GatewayConversationError extends Error {
  readonly code: GatewayConversationErrorCode;

  constructor(code: GatewayConversationErrorCode, message: string) {
    super(message);
    this.name = 'GatewayConversationError';
    this.code = code;
  }
}

/**
 * Authenticated host-derived identity. Client-supplied orgId/userId values are
 * never trusted as proof of identity.
 */
export interface ConversationAuthContext {
  readonly userId: UserId;
  readonly orgId: OrgId;
  readonly orgRole: ConversationMemberRole;
  readonly roles: readonly string[];
}

export interface DmParticipant {
  readonly type: ConversationMemberType;
  readonly id: string;
}

export interface CreateChannelInput {
  readonly id?: ConversationId;
  readonly name: string;
  readonly visibility: ChannelVisibility;
  readonly topic?: string;
  readonly audienceRoleIds?: readonly string[];
  readonly categoryId?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly defaultView?: ChannelViewMode;
  readonly position?: number;
  readonly syncPermissions?: boolean;
  readonly slowmodeSeconds?: number;
  readonly members?: readonly {
    readonly memberType: ConversationMemberType;
    readonly memberId: string;
    readonly role?: ConversationMemberRole;
    readonly autoReply?: boolean;
  }[];
}

export interface CreateCategoryInput {
  readonly id?: string;
  readonly name: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly position?: number;
  readonly defaultVisibility?: ChannelVisibility;
  readonly defaultAudienceRoleIds?: readonly string[];
  readonly collapsedDefault?: boolean;
}

export interface UpdateCategoryPatch {
  readonly name?: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly position?: number;
  readonly defaultVisibility?: ChannelVisibility;
  readonly defaultAudienceRoleIds?: readonly string[];
  readonly collapsedDefault?: boolean;
}

export interface CreateDmInput {
  readonly id?: ConversationId;
  readonly participants: readonly DmParticipant[];
  readonly name?: string;
}

export interface AddMemberInput {
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role?: ConversationMemberRole;
  readonly autoReply?: boolean;
}

export interface SendAuthorizedMessageInput {
  readonly conversationId: ConversationId;
  readonly clientId: ClientId;
  readonly body: string;
  readonly threadId?: string | null;
  readonly claimedOrgId?: OrgId;
}

export interface ConversationSendReceipt<Result = unknown> {
  readonly conversationId: ConversationId;
  readonly orgId: OrgId;
  readonly clientId: ClientId;
  readonly replayed: boolean;
  readonly result: Result;
}

export function requireChannelVisibility(value: unknown): ChannelVisibility {
  if (value !== 'public' && value !== 'private' && value !== 'role_restricted' && value !== 'user_only') {
    throw new GatewayConversationError('invalid_params', `Unsupported channel visibility: ${String(value)}.`);
  }
  return value;
}

export function requireChannelViewMode(value: unknown): ChannelViewMode {
  if (value !== 'stream' && value !== 'gallery' && value !== 'topics') {
    throw new GatewayConversationError('invalid_params', `Unsupported channel view mode: ${String(value)}.`);
  }
  return value;
}

export function requireConversationMemberType(value: unknown): ConversationMemberType {
  if (value !== 'person' && value !== 'agent') {
    throw new GatewayConversationError('invalid_params', `Unsupported conversation member type: ${String(value)}.`);
  }
  return value;
}

export function requireConversationMemberRole(value: unknown): ConversationMemberRole {
  if (value !== 'owner' && value !== 'admin' && value !== 'member') {
    throw new GatewayConversationError('invalid_params', `Unsupported conversation member role: ${String(value)}.`);
  }
  return value;
}

export function buildDmKey(participants: readonly DmParticipant[]): string {
  const tokens = new Set<string>();
  for (const participant of participants) {
    const id = participant.id.trim();
    if (!id) {
      throw new GatewayConversationError('invalid_params', 'DM participant id must not be empty.');
    }
    const prefix = requireConversationMemberType(participant.type) === 'agent' ? 'a' : 'u';
    tokens.add(`${prefix}:${id}`);
  }
  if (tokens.size < 2) {
    throw new GatewayConversationError(
      'invalid_params',
      'A direct message requires at least two distinct participants.',
    );
  }
  return [...tokens].sort().join('|');
}

/**
 * Server-side multi-tenant conversation, membership, authorization, audit,
 * and durable idempotency service. Persistence is injected through
 * GatewayConversationStorePort so the application layer does not depend on a
 * concrete database adapter.
 */
export class GatewayConversationService {
  readonly #store: GatewayConversationStorePort;
  readonly #now: () => number;
  readonly #fallbackCategories = new Map<string, ConversationCategory>();
  readonly #fallbackPermissions = new Map<string, PermissionOverride>();
  readonly #fallbackSpaces = new Map<string, ConversationSpace>();
  readonly #fallbackInvites = new Map<string, SpaceInvite>();
  readonly #fallbackSpaceMembers = new Map<string, SpaceMember>();
  #nodePairingService: NodePairingService | null = null;

  constructor(options: {
    readonly store: GatewayConversationStorePort;
    readonly now?: () => number;
    readonly nodePairingService?: NodePairingService;
  }) {
    this.#now = options.now ?? (() => Date.now());
    this.#store = options.store;
    this.#nodePairingService = options.nodePairingService ?? null;
  }

  #getNodePairingService(): NodePairingService {
    if (!this.#nodePairingService) {
      this.#nodePairingService = new NodePairingService();
    }
    return this.#nodePairingService;
  }

  get store(): GatewayConversationStorePort {
    return this.#store;
  }

  createChannel(ctx: ConversationAuthContext, input: CreateChannelInput): Channel {
    const name = input.name.trim();
    if (!name) {
      throw new GatewayConversationError('invalid_params', 'Channel name must not be empty.');
    }
    const visibility = requireChannelVisibility(input.visibility);
    const now = this.#now();
    const id = (input.id?.trim() || `chan-${crypto.randomUUID()}`) as ConversationId;
    if (this.#store.getChannel(ctx.orgId, id)) {
      throw new GatewayConversationError('conflict', `Channel ${id} already exists.`);
    }

    const audienceRoleIds = visibility === 'role_restricted'
      ? [...new Set((input.audienceRoleIds ?? []).map((r) => r.trim()).filter(Boolean))]
      : [];
    if (visibility === 'role_restricted' && audienceRoleIds.length === 0) {
      throw new GatewayConversationError(
        'invalid_params',
        'A role-restricted channel requires at least one audience role.',
      );
    }

    const members: ConversationMember[] = [{
      conversationId: id,
      orgId: ctx.orgId,
      memberType: 'person',
      memberId: ctx.userId,
      role: 'owner',
      joinedAt: now,
      leftAt: null,
    }];
    const seen = new Set<string>([`person:${ctx.userId}`]);

    for (const member of input.members ?? []) {
      const mId = member.memberId.trim();
      if (!mId) continue;
      const memberType = requireConversationMemberType(member.memberType);
      const role = member.role === undefined ? 'member' : requireConversationMemberRole(member.role);
      if (memberType !== 'agent' && member.autoReply !== undefined) {
        throw new GatewayConversationError(
          'invalid_params',
          'autoReply is only valid for agent members.',
        );
      }
      if (visibility === 'user_only' && (memberType !== 'person' || mId !== ctx.userId)) {
        throw new GatewayConversationError(
          'invalid_params',
          'A user_only conversation cannot include other members.',
        );
      }
      const mKey = `${memberType}:${mId}`;
      if (seen.has(mKey)) continue;
      seen.add(mKey);
      members.push({
        conversationId: id,
        orgId: ctx.orgId,
        memberType,
        memberId: mId,
        role,
        ...(memberType === 'agent' ? { autoReply: member.autoReply ?? true } : {}),
        joinedAt: now,
        leftAt: null,
      });
    }

    const channel: Channel = {
      id,
      orgId: ctx.orgId,
      backend: 'gateway',
      kind: 'channel',
      name,
      visibility,
      audienceRoleIds,
      memberSessionIds: members
        .filter((m) => m.memberType === 'agent')
        .map((m) => m.memberId as SessionId),
      createdByUserId: ctx.userId,
      createdAt: now,
      updatedAt: now,
      ...(input.topic?.trim() ? { topic: input.topic.trim() } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId?.trim() || null } : {}),
      ...(input.icon !== undefined ? { icon: input.icon?.trim() || null } : {}),
      ...(input.color !== undefined ? { color: input.color?.trim() || null } : {}),
      ...(input.defaultView !== undefined ? { defaultView: requireChannelViewMode(input.defaultView) } : {}),
      ...(input.position !== undefined && Number.isFinite(input.position) ? { position: Math.trunc(input.position) } : {}),
      ...(input.syncPermissions !== undefined ? { syncPermissions: Boolean(input.syncPermissions) } : {}),
      ...(input.slowmodeSeconds !== undefined && Number.isFinite(input.slowmodeSeconds)
        ? { slowmodeSeconds: Math.max(0, Math.trunc(input.slowmodeSeconds)) }
        : {}),
    };

    this.#store.saveChannel(channel);
    for (const member of members) {
      this.#store.saveMember(member);
    }
    this.#recordAudit(ctx.orgId, id, ctx.userId, 'conversation.created', {
      kind: 'channel',
      visibility,
      name,
    });
    return channel;
  }

  createOrGetDm(ctx: ConversationAuthContext, input: CreateDmInput): Channel {
    const participants = input.participants.map((participant) => ({
      type: requireConversationMemberType(participant.type),
      id: participant.id,
    }));
    const includesActor = participants.some(
      (p) => p.type === 'person' && p.id.trim() === ctx.userId,
    );
    if (!includesActor) {
      throw new GatewayConversationError(
        'forbidden',
        'A user can only open direct messages in which they are a participant.',
      );
    }

    const dmKey = buildDmKey(participants);
    const existing = this.#store.getChannelByDmKey(ctx.orgId, dmKey);
    if (existing) return existing;

    const now = this.#now();
    const id = (input.id?.trim() || `dm-${crypto.randomUUID()}`) as ConversationId;
    const members: ConversationMember[] = [];
    const seen = new Set<string>();
    for (const participant of participants) {
      const mId = participant.id.trim();
      const mKey = `${participant.type}:${mId}`;
      if (seen.has(mKey)) continue;
      seen.add(mKey);
      members.push({
        conversationId: id,
        orgId: ctx.orgId,
        memberType: participant.type,
        memberId: mId,
        role: 'member',
        ...(participant.type === 'agent' ? { autoReply: true } : {}),
        joinedAt: now,
        leftAt: null,
      });
    }

    const channel: Channel = {
      id,
      orgId: ctx.orgId,
      backend: 'gateway',
      kind: 'dm',
      name: input.name?.trim() || dmKey,
      visibility: 'private',
      audienceRoleIds: [],
      dmKey,
      memberSessionIds: members
        .filter((m) => m.memberType === 'agent')
        .map((m) => m.memberId as SessionId),
      createdByUserId: ctx.userId,
      createdAt: now,
      updatedAt: now,
    };

    this.#store.saveChannel(channel);
    for (const member of members) {
      this.#store.saveMember(member);
    }
    this.#recordAudit(ctx.orgId, id, ctx.userId, 'conversation.created', {
      kind: 'dm',
      dmKey,
    });
    return channel;
  }

  listConversations(ctx: ConversationAuthContext): readonly Channel[] {
    return this.#store
      .listChannelsByOrg(ctx.orgId)
      .filter((channel) => this.#canRead(ctx, channel));
  }

  getConversation(ctx: ConversationAuthContext, conversationId: ConversationId): Channel {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    if (!this.#canRead(ctx, channel)) {
      throw new GatewayConversationError('forbidden', 'Access to this conversation is denied.');
    }
    return channel;
  }

  /** Readable conversation that also accepts new content from the actor. */
  assertCanWriteConversation(ctx: ConversationAuthContext, conversationId: ConversationId): Channel {
    const channel = this.getConversation(ctx, conversationId);
    if (!this.#canWrite(ctx, channel)) {
      throw new GatewayConversationError('forbidden', 'Write access to this conversation is denied.');
    }
    return channel;
  }

  /** Whether the actor may moderate the conversation (org or channel owner/admin). */
  canManageConversation(ctx: ConversationAuthContext, conversationId: ConversationId): boolean {
    const channel = this.getConversation(ctx, conversationId);
    try {
      this.#requireManageAccess(ctx, channel);
      return true;
    } catch (error: unknown) {
      if (error instanceof GatewayConversationError && error.code === 'forbidden') {
        return false;
      }
      throw error;
    }
  }

  updateChannel(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    patch: {
      readonly name?: string;
      readonly topic?: string;
      readonly visibility?: ChannelVisibility;
      readonly categoryId?: string | null;
      readonly icon?: string | null;
      readonly color?: string | null;
      readonly defaultView?: ChannelViewMode;
      readonly position?: number;
      readonly syncPermissions?: boolean;
      readonly slowmodeSeconds?: number;
      readonly archivedAt?: number | null;
    },
  ): Channel {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    if (channel.kind !== 'channel') {
      throw new GatewayConversationError('invalid_params', 'Only channels can be updated.');
    }
    this.#requireManageAccess(ctx, channel);
    const nextName = patch.name !== undefined ? patch.name.trim() : channel.name;
    if (!nextName) {
      throw new GatewayConversationError('invalid_params', 'Channel name must not be empty.');
    }
    const nextTopic = patch.topic !== undefined ? patch.topic.trim() : channel.topic;
    const nextVisibility = patch.visibility !== undefined ? requireChannelVisibility(patch.visibility) : channel.visibility;
    const nextCategoryId = patch.categoryId !== undefined ? (patch.categoryId?.trim() || null) : channel.categoryId;
    const nextIcon = patch.icon !== undefined ? (patch.icon?.trim() || null) : channel.icon;
    const nextColor = patch.color !== undefined ? (patch.color?.trim() || null) : channel.color;
    const nextDefaultView = patch.defaultView !== undefined ? requireChannelViewMode(patch.defaultView) : channel.defaultView;
    const nextPosition = patch.position !== undefined && Number.isFinite(patch.position)
      ? Math.trunc(patch.position)
      : channel.position;
    const nextSyncPermissions = patch.syncPermissions !== undefined ? Boolean(patch.syncPermissions) : channel.syncPermissions;
    const nextSlowmodeSeconds = patch.slowmodeSeconds !== undefined && Number.isFinite(patch.slowmodeSeconds)
      ? Math.max(0, Math.trunc(patch.slowmodeSeconds))
      : channel.slowmodeSeconds;
    const nextArchivedAt = patch.archivedAt !== undefined
      ? (patch.archivedAt === null ? null : Math.trunc(patch.archivedAt))
      : channel.archivedAt;

    const updated: Channel = {
      ...channel,
      name: nextName,
      ...(nextTopic ? { topic: nextTopic } : { topic: undefined }),
      visibility: nextVisibility,
      ...(nextCategoryId !== undefined ? { categoryId: nextCategoryId } : {}),
      ...(nextIcon !== undefined ? { icon: nextIcon } : {}),
      ...(nextColor !== undefined ? { color: nextColor } : {}),
      ...(nextDefaultView !== undefined ? { defaultView: nextDefaultView } : {}),
      ...(nextPosition !== undefined ? { position: nextPosition } : {}),
      ...(nextSyncPermissions !== undefined ? { syncPermissions: nextSyncPermissions } : {}),
      ...(nextSlowmodeSeconds !== undefined ? { slowmodeSeconds: nextSlowmodeSeconds } : {}),
      ...(nextArchivedAt !== undefined ? { archivedAt: nextArchivedAt } : {}),
      updatedAt: this.#now(),
    };
    this.#store.saveChannel(updated);
    return updated;
  }

  listCategories(ctx: ConversationAuthContext): readonly ConversationCategory[] {
    if (this.#store.listCategoriesByOrg) {
      return this.#store.listCategoriesByOrg(ctx.orgId);
    }
    return [...this.#fallbackCategories.values()]
      .filter((c) => c.orgId === ctx.orgId)
      .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt);
  }

  createCategory(ctx: ConversationAuthContext, input: CreateCategoryInput): ConversationCategory {
    const name = input.name.trim();
    if (!name) {
      throw new GatewayConversationError('invalid_params', 'Category name must not be empty.');
    }
    const now = this.#now();
    const id = input.id?.trim() || `cat-${crypto.randomUUID()}`;
    const existing = this.#store.getCategory
      ? this.#store.getCategory(ctx.orgId, id)
      : this.#fallbackCategories.get(`${ctx.orgId}:${id}`);
    if (existing) {
      throw new GatewayConversationError('conflict', `Category ${id} already exists.`);
    }
    const existingList = this.listCategories(ctx);
    const defaultVisibility = input.defaultVisibility !== undefined
      ? requireChannelVisibility(input.defaultVisibility)
      : 'public';
    const defaultAudienceRoleIds = defaultVisibility === 'role_restricted'
      ? [...new Set((input.defaultAudienceRoleIds ?? []).map((r) => r.trim()).filter(Boolean))]
      : [];
    const category: ConversationCategory = {
      id,
      orgId: ctx.orgId,
      name,
      icon: input.icon?.trim() || null,
      color: input.color?.trim() || null,
      position: input.position !== undefined && Number.isFinite(input.position)
        ? Math.trunc(input.position)
        : existingList.length,
      defaultVisibility,
      defaultAudienceRoleIds,
      collapsedDefault: Boolean(input.collapsedDefault),
      createdByUserId: ctx.userId,
      createdAt: now,
      updatedAt: now,
    };
    if (this.#store.saveCategory) {
      this.#store.saveCategory(category);
    } else {
      this.#fallbackCategories.set(`${ctx.orgId}:${id}`, category);
    }
    return category;
  }

  updateCategory(
    ctx: ConversationAuthContext,
    categoryId: string,
    patch: UpdateCategoryPatch,
  ): ConversationCategory {
    const id = categoryId.trim();
    const existing = this.#store.getCategory
      ? this.#store.getCategory(ctx.orgId, id)
      : this.#fallbackCategories.get(`${ctx.orgId}:${id}`);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Category ${id} was not found.`);
    }
    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!nextName) {
      throw new GatewayConversationError('invalid_params', 'Category name must not be empty.');
    }
    const nextVisibility = patch.defaultVisibility !== undefined
      ? requireChannelVisibility(patch.defaultVisibility)
      : existing.defaultVisibility;
    const nextAudienceRoles = patch.defaultAudienceRoleIds !== undefined
      ? [...new Set(patch.defaultAudienceRoleIds.map((r) => r.trim()).filter(Boolean))]
      : existing.defaultAudienceRoleIds;
    const updated: ConversationCategory = {
      ...existing,
      name: nextName,
      icon: patch.icon !== undefined ? (patch.icon?.trim() || null) : existing.icon,
      color: patch.color !== undefined ? (patch.color?.trim() || null) : existing.color,
      position: patch.position !== undefined && Number.isFinite(patch.position)
        ? Math.trunc(patch.position)
        : existing.position,
      defaultVisibility: nextVisibility,
      defaultAudienceRoleIds: nextVisibility === 'role_restricted' ? nextAudienceRoles : [],
      collapsedDefault: patch.collapsedDefault !== undefined ? Boolean(patch.collapsedDefault) : existing.collapsedDefault,
      updatedAt: this.#now(),
    };
    if (this.#store.saveCategory) {
      this.#store.saveCategory(updated);
    } else {
      this.#fallbackCategories.set(`${ctx.orgId}:${id}`, updated);
    }
    return updated;
  }

  deleteCategory(ctx: ConversationAuthContext, categoryId: string): boolean {
    const id = categoryId.trim();
    const existing = this.#store.getCategory
      ? this.#store.getCategory(ctx.orgId, id)
      : this.#fallbackCategories.get(`${ctx.orgId}:${id}`);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Category ${id} was not found.`);
    }
    if (this.#store.deleteCategory) {
      return this.#store.deleteCategory(ctx.orgId, id);
    }
    const deleted = this.#fallbackCategories.delete(`${ctx.orgId}:${id}`);
    if (deleted) {
      for (const ch of this.#store.listChannelsByOrg(ctx.orgId)) {
        if (ch.categoryId === id) {
          this.#store.saveChannel({ ...ch, categoryId: null, updatedAt: this.#now() });
        }
      }
    }
    return deleted;
  }

  listPermissionOverrides(
    ctx: ConversationAuthContext,
    scopeType: PermissionScopeType,
    scopeId: string,
  ): readonly PermissionOverride[] {
    const cleanScopeId = scopeId.trim();
    const readScope = (sType: PermissionScopeType, sId: string): readonly PermissionOverride[] => {
      if (this.#store.listPermissionOverrides) {
        return this.#store.listPermissionOverrides(ctx.orgId, sType, sId);
      }
      return [...this.#fallbackPermissions.values()].filter(
        (item) => item.orgId === ctx.orgId && item.scopeType === sType && item.scopeId === sId,
      );
    };

    const direct = readScope(scopeType, cleanScopeId);
    if (scopeType === 'channel') {
      const channel = this.#store.getChannel(ctx.orgId, cleanScopeId as ConversationId);
      if (channel && channel.categoryId && channel.syncPermissions !== false) {
        const directKeys = new Set(direct.map((o) => `${o.targetType}:${o.targetId}`));
        const inherited = readScope('category', channel.categoryId)
          .filter((o) => !directKeys.has(`${o.targetType}:${o.targetId}`))
          .map((o) => ({ ...o, inheritedFromCategoryId: channel.categoryId }));
        return [...inherited, ...direct];
      }
    }
    return direct;
  }

  setPermissionOverride(
    ctx: ConversationAuthContext,
    input: {
      readonly scopeType: PermissionScopeType;
      readonly scopeId: string;
      readonly targetType: PermissionTargetType;
      readonly targetId: string;
      readonly allow: readonly PermissionFlag[];
      readonly deny: readonly PermissionFlag[];
    },
  ): PermissionOverride {
    const scopeId = input.scopeId.trim();
    const targetId = input.targetId.trim();
    if (!scopeId || !targetId) {
      throw new GatewayConversationError('invalid_params', 'scopeId and targetId are required.');
    }
    if (input.scopeType === 'channel') {
      const channel = this.#requireChannel(ctx.orgId, scopeId as ConversationId);
      this.#requireManageAccess(ctx, channel);
    } else if (ctx.orgRole !== 'admin' && !isOwnerRole(ctx.orgRole, 'actor')) {
      throw new GatewayConversationError('forbidden', 'Insufficient permissions to manage category overrides.');
    }
    const allow = [...new Set(input.allow)];
    const deny = [...new Set(input.deny.filter((f) => !allow.includes(f)))];
    const override: PermissionOverride = {
      id: `perm-${crypto.randomUUID()}`,
      orgId: ctx.orgId,
      scopeType: input.scopeType,
      scopeId,
      targetType: input.targetType,
      targetId,
      allow,
      deny,
      updatedAt: this.#now(),
    };
    if (this.#store.savePermissionOverride) {
      this.#store.savePermissionOverride(override);
    } else {
      this.#fallbackPermissions.set(
        `${ctx.orgId}:${input.scopeType}:${scopeId}:${input.targetType}:${targetId}`,
        override,
      );
    }
    return override;
  }

  deletePermissionOverride(
    ctx: ConversationAuthContext,
    scopeType: PermissionScopeType,
    scopeId: string,
    targetType: PermissionTargetType,
    targetId: string,
  ): boolean {
    const sId = scopeId.trim();
    const tId = targetId.trim();
    if (this.#store.deletePermissionOverride) {
      return this.#store.deletePermissionOverride(ctx.orgId, scopeType, sId, targetType, tId);
    }
    return this.#fallbackPermissions.delete(`${ctx.orgId}:${scopeType}:${sId}:${targetType}:${tId}`);
  }

  listSpaces(ctx: ConversationAuthContext): readonly ConversationSpace[] {
    const existing = this.#store.listSpaces
      ? [...this.#store.listSpaces()]
      : [...this.#fallbackSpaces.values()];
    if (!existing.some((s) => s.id === ctx.orgId)) {
      const now = this.#now();
      const defaultSpace: ConversationSpace = {
        id: ctx.orgId,
        name: 'Workspace',
        description: null,
        icon: 'home',
        color: null,
        allowExternalZavorthPeers: true,
        createdByUserId: ctx.userId,
        createdAt: now,
        updatedAt: now,
      };
      if (this.#store.saveSpace) this.#store.saveSpace(defaultSpace);
      else this.#fallbackSpaces.set(defaultSpace.id, defaultSpace);
      return [defaultSpace, ...existing];
    }
    return existing;
  }

  createSpace(
    ctx: ConversationAuthContext,
    input: {
      readonly id?: string;
      readonly name: string;
      readonly description?: string | null;
      readonly icon?: string | null;
      readonly color?: string | null;
      readonly allowExternalZavorthPeers?: boolean;
    },
  ): ConversationSpace {
    const name = input.name.trim();
    if (!name) {
      throw new GatewayConversationError('invalid_params', 'Space name must not be empty.');
    }
    const now = this.#now();
    const id = (input.id?.trim() || `space-${crypto.randomUUID().slice(0, 8)}`) as OrgId;
    const space: ConversationSpace = {
      id,
      name,
      description: input.description?.trim() || null,
      icon: input.icon?.trim() || null,
      color: input.color?.trim() || null,
      allowExternalZavorthPeers: input.allowExternalZavorthPeers !== false,
      createdByUserId: ctx.userId,
      createdAt: now,
      updatedAt: now,
    };
    if (this.#store.saveSpace) this.#store.saveSpace(space);
    else this.#fallbackSpaces.set(space.id, space);

    const ownerMember: SpaceMember = {
      spaceId: space.id,
      memberType: 'person',
      memberId: ctx.userId,
      role: 'owner',
      joinedAt: now,
    };
    if (this.#store.saveSpaceMember) this.#store.saveSpaceMember(ownerMember);
    else this.#fallbackSpaceMembers.set(`${space.id}:person:${ctx.userId}`, ownerMember);

    // Seed a clean default #geral channel inside every newly created Space.
    this.createChannel({ ...ctx, orgId: space.id }, {
      name: 'geral',
      visibility: 'public',
      topic: space.description ?? undefined,
    });
    return space;
  }

  updateSpace(
    ctx: ConversationAuthContext,
    spaceId: string,
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly icon?: string | null;
      readonly color?: string | null;
      readonly allowExternalZavorthPeers?: boolean;
      readonly transportAdapter?: HostTransportAdapterKind | null;
      readonly hostEndpoint?: string | null;
    },
  ): ConversationSpace {
    const id = spaceId.trim() as OrgId;
    const existing = this.#store.getSpace
      ? this.#store.getSpace(id)
      : (this.#fallbackSpaces.get(id) ?? null);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Space ${id} was not found.`);
    }
    this.#requireSpaceManageAccess(ctx, id);
    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!nextName) {
      throw new GatewayConversationError('invalid_params', 'Space name must not be empty.');
    }
    let validatedEndpoint: string | null | undefined = existing.hostEndpoint ?? null;
    if (patch.hostEndpoint !== undefined) {
      try {
        validatedEndpoint = patch.hostEndpoint ? validateCustomHostEndpoint(patch.hostEndpoint) : null;
      } catch (err: unknown) {
        throw new GatewayConversationError(
          'invalid_params',
          err instanceof Error ? err.message : 'Invalid hostEndpoint URL.',
        );
      }
    }
    const updated: ConversationSpace = {
      ...existing,
      name: nextName,
      description: patch.description !== undefined ? (patch.description?.trim() || null) : existing.description,
      icon: patch.icon !== undefined ? (patch.icon?.trim() || null) : existing.icon,
      color: patch.color !== undefined ? (patch.color?.trim() || null) : existing.color,
      allowExternalZavorthPeers:
        patch.allowExternalZavorthPeers !== undefined
          ? Boolean(patch.allowExternalZavorthPeers)
          : existing.allowExternalZavorthPeers,
      transportAdapter:
        patch.transportAdapter !== undefined ? patch.transportAdapter : (existing.transportAdapter ?? null),
      hostEndpoint: validatedEndpoint ?? null,
      updatedAt: this.#now(),
    };
    if (this.#store.saveSpace) this.#store.saveSpace(updated);
    else this.#fallbackSpaces.set(updated.id, updated);
    return updated;
  }

  deleteSpace(ctx: ConversationAuthContext, spaceId: string): boolean {
    const id = spaceId.trim() as OrgId;
    if (!id) {
      throw new GatewayConversationError('invalid_params', 'spaceId is required.');
    }
    if (id === ctx.orgId) {
      throw new GatewayConversationError('forbidden', 'Cannot delete the primary default Space.');
    }
    const existing = this.#store.getSpace
      ? this.#store.getSpace(id)
      : (this.#fallbackSpaces.get(id) ?? null);
    if (!existing) {
      throw new GatewayConversationError('not_found', `Space ${id} was not found.`);
    }
    this.#requireSpaceManageAccess(ctx, id);
    if (this.#store.deleteSpace) {
      return this.#store.deleteSpace(id);
    }
    return this.#fallbackSpaces.delete(id);
  }

  listTransportEndpoints(
    ctx: ConversationAuthContext,
    input?: {
      readonly spaceId?: string;
      readonly port?: number;
      readonly customEndpoint?: string | null;
    },
  ): readonly HostEndpointCandidate[] {
    const targetSpaceId = (input?.spaceId?.trim() || ctx.orgId) as OrgId;
    this.#requireSpaceAccess(ctx, targetSpaceId);
    const space = this.#store.getSpace
      ? this.#store.getSpace(targetSpaceId)
      : (this.#fallbackSpaces.get(targetSpaceId) ?? null);
    const port = input?.port && Number.isFinite(input.port) ? Math.trunc(input.port) : 18789;
    const customEndpoint =
      input?.customEndpoint !== undefined ? input.customEndpoint : (space?.hostEndpoint ?? null);
    return defaultHostEndpointRegistry.listEndpoints({ port, customEndpoint });
  }

  listSpaceMembers(ctx: ConversationAuthContext, spaceId?: string): readonly SpaceMember[] {
    const targetSpaceId = (spaceId?.trim() || ctx.orgId) as OrgId;
    const list = this.#requireSpaceAccess(ctx, targetSpaceId);
    if (list.length === 0) {
      return [
        {
          spaceId: targetSpaceId,
          memberType: 'person',
          memberId: ctx.userId,
          role: 'owner',
          joinedAt: this.#now(),
        },
      ];
    }
    return list;
  }

  updateSpaceMemberRole(
    ctx: ConversationAuthContext,
    spaceId: string,
    memberType: 'person' | 'zavorth_peer',
    memberId: string,
    role: ConversationMemberRole,
  ): SpaceMember {
    const targetSpaceId = (spaceId?.trim() || ctx.orgId) as OrgId;
    const members = this.#requireSpaceManageAccess(ctx, targetSpaceId);
    const existing = members.find((m) => m.memberType === memberType && m.memberId === memberId);
    if (!existing) {
      throw new GatewayConversationError('not_found', 'Space member not found.');
    }
    if (isOwnerRole(existing.role, 'actor')) {
      throw new GatewayConversationError('forbidden', 'Cannot change the role of the Space owner.');
    }
    const nextRole = requireConversationMemberRole(role);
    const updated: SpaceMember = { ...existing, role: nextRole };
    if (this.#store.saveSpaceMember) this.#store.saveSpaceMember(updated);
    else this.#fallbackSpaceMembers.set(`${targetSpaceId}:${memberType}:${memberId}`, updated);
    return updated;
  }

  removeSpaceMember(
    ctx: ConversationAuthContext,
    spaceId: string,
    memberType: 'person' | 'zavorth_peer',
    memberId: string,
  ): boolean {
    const targetSpaceId = (spaceId?.trim() || ctx.orgId) as OrgId;
    const members = this.#requireSpaceManageAccess(ctx, targetSpaceId);
    const existing = members.find((m) => m.memberType === memberType && m.memberId === memberId);
    if (!existing) {
      throw new GatewayConversationError('not_found', 'Space member not found.');
    }
    if (isOwnerRole(existing.role, 'actor')) {
      throw new GatewayConversationError('forbidden', 'Cannot remove the Space owner.');
    }
    if (existing.memberType === 'zavorth_peer' && existing.nodeId) {
      try {
        this.#getNodePairingService().revokePairing(existing.nodeId, 'Removed from Space');
      } catch (error) { logger.debug('Ignore if already revoked in NodeRegistry.', error); }
    }
    if (this.#store.deleteSpaceMember) {
      return this.#store.deleteSpaceMember(targetSpaceId, memberType, memberId);
    }
    return this.#fallbackSpaceMembers.delete(`${targetSpaceId}:${memberType}:${memberId}`);
  }

  async pingSpacePeer(
    ctx: ConversationAuthContext,
    spaceId: string,
    memberId: string,
  ): Promise<FederatedPeerPingResult> {
    const targetSpaceId = (spaceId?.trim() || ctx.orgId) as OrgId;
    const members = this.#requireSpaceAccess(ctx, targetSpaceId);
    const existing = members.find((m) => m.memberType === 'zavorth_peer' && m.memberId === memberId);
    if (!existing) {
      throw new GatewayConversationError('not_found', 'Federated Zavorth peer not found in this Space.');
    }
    return defaultRemotePeerBridge.pingPeer(existing);
  }

  async dispatchFederatedMentions(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    body: string,
    resolveSharedSecret: (nodeId: string) => string | null,
  ): Promise<readonly { readonly nodeId: string; readonly ok: boolean; readonly detail: string }[]> {
    const members = this.listSpaceMembers(ctx, ctx.orgId).filter(
      (m) => m.memberType === 'zavorth_peer' && Boolean(m.peerEndpoint),
    );
    if (members.length === 0) return [];
    const lowerBody = body.toLowerCase();
    const results: { readonly nodeId: string; readonly ok: boolean; readonly detail: string }[] = [];
    for (const peer of members) {
      const nodeId = peer.nodeId ?? peer.memberId;
      const labelHandle = peer.peerLabel ? `@${peer.peerLabel.toLowerCase()}` : null;
      const nodeHandle = `@${nodeId.toLowerCase()}`;
      if (!lowerBody.includes(nodeHandle) && (!labelHandle || !lowerBody.includes(labelHandle))) {
        continue;
      }
      const secret = resolveSharedSecret(nodeId);
      if (!secret) {
        results.push({ nodeId, ok: false, detail: 'Missing sharedSecret for peer.' });
        continue;
      }
      const res = await defaultRemotePeerBridge.dispatchMention(
        peer,
        {
          spaceId: ctx.orgId,
          conversationId,
          nodeId,
          senderUserId: ctx.userId,
          body,
          timestamp: this.#now(),
        },
        secret,
      );
      results.push({ nodeId, ok: res.ok, detail: res.detail });
    }
    return results;
  }

  listSpaceInvites(ctx: ConversationAuthContext, spaceId?: string): readonly SpaceInvite[] {
    const targetSpaceId = (spaceId?.trim() || ctx.orgId) as OrgId;
    this.#requireSpaceAccess(ctx, targetSpaceId);
    if (this.#store.listInvitesBySpace) {
      return this.#store.listInvitesBySpace(targetSpaceId);
    }
    return [...this.#fallbackInvites.values()].filter((i) => i.spaceId === targetSpaceId);
  }

  createSpaceInvite(
    ctx: ConversationAuthContext,
    input: {
      readonly spaceId?: string;
      readonly kind: SpaceInviteKind;
      readonly role?: ConversationMemberRole;
      readonly label?: string | null;
      readonly hostEndpoint?: string | null;
      readonly maxUses?: number | null;
      readonly expiresInHours?: number | null;
    },
  ): SpaceInvite {
    const spaceId = (input.spaceId?.trim() || ctx.orgId) as OrgId;
    this.#requireSpaceManageAccess(ctx, spaceId);
    const now = this.#now();
    const kind: SpaceInviteKind = input.kind === 'zavorth_peer' ? 'zavorth_peer' : 'person';

    let code = `INV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    let nodeId: string | null = null;
    if (kind === 'zavorth_peer') {
      try {
        const draft = this.#getNodePairingService().createPairingDraft({
          label: input.label?.trim() || `Zavorth Peer (${spaceId})`,
          requestedBy: ctx.userId,
          notes: [`Federated Space peer invite for ${spaceId}`],
        });
        code = draft.pairingCode;
        nodeId = draft.entry.id;
      } catch {
        code = `ZAV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      }
    }

    const parentSpace = this.#store.getSpace
      ? this.#store.getSpace(spaceId)
      : (this.#fallbackSpaces.get(spaceId) ?? null);
    const resolvedEndpoint = input.hostEndpoint?.trim() || parentSpace?.hostEndpoint || null;

    const invite: SpaceInvite = {
      code,
      spaceId,
      kind,
      role: input.role ? requireConversationMemberRole(input.role) : 'member',
      label: input.label?.trim() || null,
      nodeId,
      hostEndpoint: resolvedEndpoint,
      maxUses: input.maxUses !== undefined && input.maxUses !== null && Number.isFinite(input.maxUses)
        ? Math.max(1, Math.trunc(input.maxUses))
        : null,
      uses: 0,
      expiresAt: input.expiresInHours !== undefined && input.expiresInHours !== null && Number.isFinite(input.expiresInHours)
        ? now + Math.max(1, input.expiresInHours) * 3600 * 1000
        : null,
      revokedAt: null,
      createdByUserId: ctx.userId,
      createdAt: now,
    };
    if (this.#store.saveInvite) this.#store.saveInvite(invite);
    else this.#fallbackInvites.set(invite.code, invite);
    return invite;
  }

  revokeSpaceInvite(ctx: ConversationAuthContext, code: string): boolean {
    const clean = code.trim();
    const existing = this.#store.getInvite ? this.#store.getInvite(clean) : (this.#fallbackInvites.get(clean) ?? null);
    if (!existing) return false;
    this.#requireSpaceManageAccess(ctx, existing.spaceId);
    if (existing.nodeId) {
      try {
        this.#getNodePairingService().revokePairing(existing.nodeId, 'Space invite revoked');
      } catch (error) { logger.debug('Ignore if node was already cleaned up.', error); }
    }
    const updated: SpaceInvite = { ...existing, revokedAt: this.#now() };
    if (this.#store.saveInvite) this.#store.saveInvite(updated);
    else this.#fallbackInvites.set(updated.code, updated);
    return true;
  }

  acceptSpaceInvite(
    ctx: ConversationAuthContext,
    rawCode: string,
    peerLabel?: string,
  ): {
    readonly space: ConversationSpace;
    readonly invite: SpaceInvite;
    readonly member: SpaceMember;
    readonly pairingClaim: { readonly nodeId: string; readonly sharedSecret: string; readonly claimedAt: string } | null;
  } {
    const cleaned = rawCode
      .trim()
      .replace(/^zavorth:\/\/(?:join|pair)\/?\??/i, '')
      .replace(/^.*(?:code=)/i, '')
      .split('&')[0]
      .trim();
    const existing = this.#store.getInvite
      ? this.#store.getInvite(cleaned)
      : (this.#fallbackInvites.get(cleaned) ?? null);
    if (!existing) {
      throw new GatewayConversationError('not_found', 'Invite code not found.');
    }
    if (existing.revokedAt) {
      throw new GatewayConversationError('forbidden', 'Invite has been revoked.');
    }
    const now = this.#now();
    if (existing.expiresAt && now > existing.expiresAt) {
      throw new GatewayConversationError('forbidden', 'Invite has expired.');
    }
    if (existing.maxUses !== null && existing.uses >= existing.maxUses) {
      throw new GatewayConversationError('forbidden', 'Invite usage limit reached.');
    }

    let pairingClaim: { readonly nodeId: string; readonly sharedSecret: string; readonly claimedAt: string } | null = null;
    if (existing.kind === 'zavorth_peer' && existing.nodeId) {
      try {
        const claimed = this.#getNodePairingService().claimPairing(existing.nodeId, {
          pairingCode: existing.code,
          operatorSummary: `Paired Zavorth peer (${peerLabel?.trim() || ctx.userId}) into Space ${existing.spaceId}`,
        });
        if (claimed) {
          pairingClaim = {
            nodeId: claimed.node.id,
            sharedSecret: claimed.sharedSecret,
            claimedAt: claimed.claimedAt,
          };
        }
      } catch (error) { logger.debug('Non-fatal if pairing code was already claimed on a multi-use peer invite.', error); }
    }

    const updatedInvite: SpaceInvite = { ...existing, uses: existing.uses + 1 };
    if (this.#store.saveInvite) this.#store.saveInvite(updatedInvite);
    else this.#fallbackInvites.set(updatedInvite.code, updatedInvite);

    const member: SpaceMember = {
      spaceId: existing.spaceId,
      memberType: existing.kind === 'zavorth_peer' ? 'zavorth_peer' : 'person',
      memberId: existing.kind === 'zavorth_peer' ? (existing.nodeId ?? `peer-${ctx.userId}`) : ctx.userId,
      role: existing.role,
      nodeId: existing.nodeId ?? null,
      peerLabel: peerLabel?.trim() || existing.label || (existing.kind === 'zavorth_peer' ? `Zavorth (${ctx.userId})` : null),
      peerEndpoint: existing.hostEndpoint ?? null,
      joinedAt: now,
    };
    if (this.#store.saveSpaceMember) this.#store.saveSpaceMember(member);
    else this.#fallbackSpaceMembers.set(`${member.spaceId}:${member.memberType}:${member.memberId}`, member);

    // Auto-enroll accepted member/peer into the Space's public channels.
    const publicChannels = this.#store
      .listChannelsByOrg(existing.spaceId)
      .filter((ch) => ch.kind === 'channel' && ch.visibility === 'public' && !ch.archivedAt);
    for (const ch of publicChannels) {
      this.#store.saveMember({
        conversationId: ch.id,
        orgId: existing.spaceId,
        memberType: existing.kind === 'zavorth_peer' ? 'agent' : 'person',
        memberId: member.memberId,
        role: existing.role,
        ...(existing.kind === 'zavorth_peer' ? { autoReply: false } : {}),
        joinedAt: now,
        leftAt: null,
      });
    }

    const space = (this.#store.getSpace ? this.#store.getSpace(existing.spaceId) : this.#fallbackSpaces.get(existing.spaceId)) ?? {
      id: existing.spaceId,
      name: existing.spaceId,
      description: null,
      icon: null,
      color: null,
      allowExternalZavorthPeers: true,
      createdByUserId: existing.createdByUserId,
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    return { space, invite: updatedInvite, member, pairingClaim };
  }

  listMembers(ctx: ConversationAuthContext, conversationId: ConversationId): readonly ConversationMember[] {
    const channel = this.getConversation(ctx, conversationId);
    return this.#store.listMembers(channel.orgId, channel.id);
  }

  joinConversation(ctx: ConversationAuthContext, conversationId: ConversationId): ConversationMember {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    if (channel.kind === 'dm') {
      throw new GatewayConversationError('forbidden', 'Cannot join a direct message.');
    }
    if (channel.visibility === 'private' || channel.visibility === 'user_only') {
      throw new GatewayConversationError('forbidden', 'Cannot self-join a private or user-only channel.');
    }
    if (channel.visibility === 'role_restricted' && !this.#hasAllowedRole(ctx, channel)) {
      throw new GatewayConversationError('forbidden', 'Missing required role to join this channel.');
    }

    const existing = this.#store.getMember(ctx.orgId, conversationId, 'person', ctx.userId);
    if (existing && !existing.leftAt) return existing;

    const joined: ConversationMember = {
      conversationId,
      orgId: ctx.orgId,
      memberType: 'person',
      memberId: ctx.userId,
      role: 'member',
      joinedAt: this.#now(),
      leftAt: null,
    };
    this.#store.saveMember(joined);
    this.#recordAudit(ctx.orgId, conversationId, ctx.userId, 'conversation.joined', {
      memberType: 'person',
      memberId: ctx.userId,
    });
    return joined;
  }

  leaveConversation(ctx: ConversationAuthContext, conversationId: ConversationId): void {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    if (channel.kind === 'dm') {
      throw new GatewayConversationError('forbidden', 'Cannot leave a direct message.');
    }
    const existing = this.#store.getMember(ctx.orgId, conversationId, 'person', ctx.userId);
    if (!existing || existing.leftAt) {
      throw new GatewayConversationError('not_found', 'Actor is not an active member of this channel.');
    }
    this.#store.saveMember({ ...existing, leftAt: this.#now() });
    this.#recordAudit(ctx.orgId, conversationId, ctx.userId, 'conversation.left', {
      memberType: 'person',
      memberId: ctx.userId,
    });
  }

  addMember(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    input: AddMemberInput,
  ): ConversationMember {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    this.#requireManageAccess(ctx, channel);
    if (channel.kind === 'dm' || channel.visibility === 'user_only') {
      throw new GatewayConversationError(
        'forbidden',
        'Membership cannot be modified for direct messages or user-only conversations.',
      );
    }
    const memberId = input.memberId.trim();
    if (!memberId) {
      throw new GatewayConversationError('invalid_params', 'memberId must not be empty.');
    }

    const memberType = requireConversationMemberType(input.memberType);
    const role = input.role === undefined ? 'member' : requireConversationMemberRole(input.role);
    if (memberType !== 'agent' && input.autoReply !== undefined) {
      throw new GatewayConversationError(
        'invalid_params',
        'autoReply is only valid for agent members.',
      );
    }
    const now = this.#now();
    const member: ConversationMember = {
      conversationId,
      orgId: ctx.orgId,
      memberType,
      memberId,
      role,
      ...(memberType === 'agent' ? { autoReply: input.autoReply ?? true } : {}),
      joinedAt: now,
      leftAt: null,
    };
    this.#store.saveMember(member);
    this.#syncChannelAgentSessions(channel, now);
    this.#recordAudit(ctx.orgId, conversationId, ctx.userId, 'conversation.member_added', {
      memberType,
      memberId,
      role: member.role,
      ...(member.autoReply !== undefined ? { autoReply: member.autoReply } : {}),
    });
    return member;
  }

  removeMember(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    memberType: ConversationMemberType,
    memberId: string,
  ): void {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    this.#requireManageAccess(ctx, channel);
    if (channel.kind === 'dm') {
      throw new GatewayConversationError('forbidden', 'Cannot remove participants from a direct message.');
    }
    const existing = this.#store.getMember(ctx.orgId, conversationId, memberType, memberId.trim());
    if (!existing || existing.leftAt) {
      throw new GatewayConversationError('not_found', 'Member not found in this channel.');
    }
    if (memberType === 'person' && existing.memberId === ctx.userId) {
      throw new GatewayConversationError(
        'forbidden',
        'Members cannot remove themselves; use conversation.leave.',
      );
    }
    if (isOwnerRole(existing.role, 'actor')) {
      const activeOwners = this.#store
        .listMembers(ctx.orgId, conversationId)
        .filter((member) => !member.leftAt && isOwnerRole(member.role, 'actor'));
      if (activeOwners.length <= 1) {
        throw new GatewayConversationError(
          'forbidden',
          'Cannot remove the last owner of this conversation.',
        );
      }
    }
    const now = this.#now();
    this.#store.saveMember({ ...existing, leftAt: now });
    this.#syncChannelAgentSessions(channel, now);
    this.#recordAudit(ctx.orgId, conversationId, ctx.userId, 'conversation.member_removed', {
      memberType,
      memberId: existing.memberId,
    });
  }

  updateAgentAutoReply(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    agentId: string,
    autoReply: boolean,
  ): ConversationMember {
    const channel = this.#requireChannel(ctx.orgId, conversationId);
    this.#requireManageAccess(ctx, channel);
    if (channel.kind === 'dm' || channel.visibility === 'user_only') {
      throw new GatewayConversationError(
        'forbidden',
        'Membership cannot be modified for direct messages or user-only conversations.',
      );
    }
    const existing = this.#store.getMember(ctx.orgId, conversationId, 'agent', agentId.trim());
    if (!existing || existing.leftAt) {
      throw new GatewayConversationError('not_found', 'Agent is not an active member of this conversation.');
    }
    const updated: ConversationMember = { ...existing, autoReply };
    this.#store.saveMember(updated);
    this.#recordAudit(ctx.orgId, conversationId, ctx.userId, 'conversation.member_updated', {
      memberType: 'agent',
      memberId: existing.memberId,
      autoReply,
    });
    return updated;
  }

  eligibleAutoReplyAgents(orgId: OrgId, conversationId: ConversationId): readonly string[] {
    return this.#store
      .listMembers(orgId, conversationId)
      .filter((m) => m.memberType === 'agent' && !m.leftAt && m.autoReply !== false)
      .map((m) => m.memberId);
  }

  async sendMessage<Result>(
    ctx: ConversationAuthContext,
    input: SendAuthorizedMessageInput,
    deliver: () => Promise<Result>,
  ): Promise<ConversationSendReceipt<Result>> {
    if (input.claimedOrgId && input.claimedOrgId !== ctx.orgId) {
      throw new GatewayConversationError(
        'forbidden',
        'Claimed organization does not match authenticated organization context.',
      );
    }
    const clientId = input.clientId.trim() as ClientId;
    if (!clientId) {
      throw new GatewayConversationError('invalid_params', 'clientId is required.');
    }
    const body = input.body.trim();
    if (!body) {
      throw new GatewayConversationError('invalid_params', 'Message body must not be empty.');
    }

    const channel = this.#requireChannel(ctx.orgId, input.conversationId);
    if (!this.#canWrite(ctx, channel)) {
      throw new GatewayConversationError('forbidden', 'Write access to this conversation is denied.');
    }

    const fingerprint = JSON.stringify({
      conversationId: input.conversationId,
      body,
      threadId: input.threadId ?? null,
    });

    const outcome = await this.executeIdempotent(ctx, { clientId, fingerprint }, deliver);
    this.#recordAudit(
      ctx.orgId,
      input.conversationId,
      ctx.userId,
      outcome.replayed ? 'message.replayed' : 'message.sent',
      { clientId, ...(outcome.replayed ? {} : { threadId: input.threadId ?? null }) },
    );
    return {
      conversationId: input.conversationId,
      orgId: ctx.orgId,
      clientId,
      replayed: outcome.replayed,
      result: outcome.result,
    };
  }

  reconcileSubmission(
    ctx: ConversationAuthContext,
    clientId: ClientId,
  ): HostSubmissionReconciliationResult {
    const trimmed = clientId.trim() as ClientId;
    if (!trimmed) {
      throw new GatewayConversationError('invalid_params', 'clientId is required.');
    }
    try {
      const existing = this.#store.getSubmission(ctx.orgId, ctx.userId, trimmed);
      if (!existing) {
        return { status: 'definitely_absent' };
      }
      if (existing.state === 'in_flight') {
        return { status: 'indeterminate', reason: 'Submission is currently in flight on host.' };
      }
      if (existing.state === 'indeterminate') {
        return {
          status: 'indeterminate',
          reason: existing.errorMessage || 'Previous delivery ended with an ambiguous error.',
        };
      }
      return { status: 'found_completed', result: existing.result };
    } catch (error: unknown) {
      return {
        status: 'indeterminate',
        reason: error instanceof Error ? error.message : 'Host submission store unavailable.',
      };
    }
  }

  async executeIdempotent<Result>(
    ctx: ConversationAuthContext,
    input: {
      readonly clientId: ClientId;
      readonly fingerprint: string;
    },
    run: () => Promise<Result>,
  ): Promise<{ readonly replayed: boolean; readonly result: Result }> {
    const clientId = input.clientId.trim() as ClientId;
    if (!clientId) {
      throw new GatewayConversationError('invalid_params', 'clientId must not be empty.');
    }
    const existing = this.#store.getSubmission(ctx.orgId, ctx.userId, clientId);
    if (existing) {
      if (existing.fingerprint !== input.fingerprint) {
        throw new GatewayConversationError(
          'conflict',
          'The clientId was already used with a different message payload.',
        );
      }
      if (existing.state === 'in_flight' || existing.state === 'indeterminate') {
        throw new GatewayConversationError(
          'pending',
          existing.state === 'indeterminate'
            ? 'Previous delivery ended ambiguously and requires reconciliation rather than blind re-execution.'
            : 'A submission with this clientId is currently in flight.',
        );
      }
      return { replayed: true, result: existing.result as Result };
    }

    this.#store.saveSubmission({
      orgId: ctx.orgId,
      userId: ctx.userId,
      clientId,
      fingerprint: input.fingerprint,
      state: 'in_flight',
      updatedAt: this.#now(),
    });
    try {
      const result = await run();
      this.#store.saveSubmission({
        orgId: ctx.orgId,
        userId: ctx.userId,
        clientId,
        fingerprint: input.fingerprint,
        state: 'completed',
        result,
        updatedAt: this.#now(),
      });
      return { replayed: false, result };
    } catch (error: unknown) {
      // Never delete the submission after entering delivery: an error may have occurred
      // after a side effect, so future reconciliation must treat it as indeterminate.
      this.#store.saveSubmission({
        orgId: ctx.orgId,
        userId: ctx.userId,
        clientId,
        fingerprint: input.fingerprint,
        state: 'indeterminate',
        errorMessage: error instanceof Error ? error.message : String(error),
        updatedAt: this.#now(),
      });
      throw error;
    }
  }

  listAuditEvents(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly ConversationAuditEvent[] {
    const channel = this.getConversation(ctx, conversationId);
    return this.#store.listAudit(channel.orgId, channel.id);
  }

  #requireChannel(orgId: OrgId, conversationId: ConversationId): Channel {
    const channel = this.#store.getChannel(orgId, conversationId);
    if (!channel) {
      throw new GatewayConversationError('not_found', `Conversation ${conversationId} not found.`);
    }
    return channel;
  }

  #canRead(ctx: ConversationAuthContext, channel: Channel): boolean {
    if (channel.orgId !== ctx.orgId) return false;
    const isActiveMember = this.#isActivePersonMember(channel, ctx.userId);

    // Critical privacy rule: DMs and user_only conversations are NEVER readable by admins
    // unless the admin is an actual participant / owner.
    if (channel.kind === 'dm') {
      return isActiveMember;
    }
    if (channel.visibility === 'user_only') {
      return channel.createdByUserId === ctx.userId;
    }

    if (ctx.orgRole === 'admin' || isOwnerRole(ctx.orgRole, 'actor')) return true;
    const overrides = this.listPermissionOverrides(ctx, 'channel', channel.id);
    const verdict = evaluateChannelPermissionOverride(
      overrides,
      ctx.userId,
      [ctx.orgRole],
      'view_channel',
    );
    if (verdict === 'deny') return false;
    if (verdict === 'allow') return true;
    if (isActiveMember || channel.visibility === 'public') return true;
    if (channel.visibility === 'role_restricted') {
      return this.#hasAllowedRole(ctx, channel);
    }
    return false;
  }

  #canWrite(ctx: ConversationAuthContext, channel: Channel): boolean {
    if (channel.orgId !== ctx.orgId) return false;
    const isActiveMember = this.#isActivePersonMember(channel, ctx.userId);
    if (channel.kind === 'dm') {
      return isActiveMember;
    }
    if (channel.visibility === 'user_only') {
      return channel.createdByUserId === ctx.userId;
    }
    if (ctx.orgRole !== 'admin' && !isOwnerRole(ctx.orgRole, 'actor')) {
      const overrides = this.listPermissionOverrides(ctx, 'channel', channel.id);
      const verdict = evaluateChannelPermissionOverride(
        overrides,
        ctx.userId,
        [ctx.orgRole],
        'send_messages',
      );
      if (verdict === 'deny') return false;
      if (verdict === 'allow') return true;
    }
    if (channel.visibility === 'public') return true;
    if (channel.visibility === 'role_restricted') {
      return isActiveMember || this.#hasAllowedRole(ctx, channel);
    }
    return isActiveMember;
  }

  #requireManageAccess(ctx: ConversationAuthContext, channel: Channel): void {
    if (channel.orgId !== ctx.orgId) {
      throw new GatewayConversationError('forbidden', 'Cross-organization access denied.');
    }
    if (channel.kind === 'dm') {
      if (this.#isActivePersonMember(channel, ctx.userId)) return;
      throw new GatewayConversationError('forbidden', 'Insufficient permissions to manage channel.');
    }
    if (isOwnerRole(ctx.orgRole, 'actor') || ctx.orgRole === 'admin') return;
    const member = this.#store.getMember(channel.orgId, channel.id, 'person', ctx.userId);
    if (member && !member.leftAt && (isOwnerRole(member.role, 'actor') || member.role === 'admin')) {
      return;
    }
    throw new GatewayConversationError('forbidden', 'Insufficient permissions to manage channel.');
  }

  #listSpaceMembersRaw(spaceId: OrgId): readonly SpaceMember[] {
    return this.#store.listSpaceMembers
      ? [...this.#store.listSpaceMembers(spaceId)]
      : [...this.#fallbackSpaceMembers.values()].filter((member) => member.spaceId === spaceId);
  }

  #requireSpaceAccess(ctx: ConversationAuthContext, spaceId: OrgId): readonly SpaceMember[] {
    const members = this.#listSpaceMembersRaw(spaceId);
    if (spaceId === ctx.orgId) return members;
    const space = this.#store.getSpace
      ? this.#store.getSpace(spaceId)
      : (this.#fallbackSpaces.get(spaceId) ?? null);
    const actor = members.find(
      (member) => member.memberType === 'person' && member.memberId === ctx.userId,
    );
    if (space?.createdByUserId === ctx.userId || actor) return members;
    throw new GatewayConversationError('forbidden', 'Access to this Space is denied.');
  }

  #requireSpaceManageAccess(
    ctx: ConversationAuthContext,
    spaceId: OrgId,
  ): readonly SpaceMember[] {
    const members = this.#requireSpaceAccess(ctx, spaceId);
    if (spaceId === ctx.orgId && (isOwnerRole(ctx.orgRole, 'actor') || ctx.orgRole === 'admin')) {
      return members;
    }
    const space = this.#store.getSpace
      ? this.#store.getSpace(spaceId)
      : (this.#fallbackSpaces.get(spaceId) ?? null);
    if (space?.createdByUserId === ctx.userId) return members;
    const actor = members.find(
      (member) => member.memberType === 'person' && member.memberId === ctx.userId,
    );
    if (actor && (isOwnerRole(actor.role, 'actor') || actor.role === 'admin')) return members;
    throw new GatewayConversationError(
      'forbidden',
      'Insufficient permissions to manage this Space.',
    );
  }

  #isActivePersonMember(channel: Channel, userId: UserId): boolean {
    const member = this.#store.getMember(channel.orgId, channel.id, 'person', userId);
    return Boolean(member && !member.leftAt);
  }

  #hasAllowedRole(ctx: ConversationAuthContext, channel: Channel): boolean {
    if (channel.audienceRoleIds.length === 0) return false;
    return ctx.roles.some((role) => channel.audienceRoleIds.includes(role));
  }

  #syncChannelAgentSessions(channel: Channel, updatedAt: number): void {
    const agentSessionIds = this.#store
      .listMembers(channel.orgId, channel.id)
      .filter((m) => m.memberType === 'agent' && !m.leftAt)
      .map((m) => m.memberId as SessionId);
    this.#store.saveChannel({
      ...channel,
      memberSessionIds: agentSessionIds,
      updatedAt,
    });
  }

  #recordAudit(
    orgId: OrgId,
    conversationId: ConversationId,
    actorUserId: UserId,
    action: ConversationAuditAction,
    detail: Readonly<Record<string, unknown>>,
  ): void {
    this.#store.appendAudit({
      id: `audit-${crypto.randomUUID()}`,
      orgId,
      conversationId,
      actorUserId,
      action,
      detail,
      createdAt: this.#now(),
    });
  }
}
