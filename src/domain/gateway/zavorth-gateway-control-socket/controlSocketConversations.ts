/**
 * Conversation-plane RPC handlers: channels, DMs, spaces, members, messages,
 * threads, pins, follows, mentions, reactions, and approval/decision flows.
 * Extracted from controlSocketDispatch so the send pipeline and its approval
 * path live next to the publication contract they must honor.
 */
import type {
  GatewayControlSocketDeps,
  GatewayControlSocketSendError,
  GatewayControlSocketSendResponse,
} from './controlSocketTypes.js';
import { NodeRegistryService } from '../../../application/services/NodeRegistryService.js';
import type { GatewayOpsControlHandler } from './controlSocketOpsManage.js';
import {
  GatewayConversationError,
  requireChannelVisibility,
  requireConversationMemberType,
} from '../application/GatewayConversationService.js';
import { requirePresenceStatus } from '../application/GatewayConversationRealtimeService.js';
import {
  parseOptionalBoolean,
  parseOptionalMessageId,
  parseOptionalTimestamp,
  requireMessageId,
} from './conversationRealtimeValidation.js';
import type {
  ClientId,
  ConversationId,
  ConversationMemberRole,
  MessageId,
  OrgId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import { enrichDispatchParamsWithUploads } from './controlSocketAttachments.js';
import { resolveApprovalService } from './controlSocketConversationActions.js';
import {
  parseConversationMember,
  parseConversationMembers,
  publishConversationSendReceipt,
  requireBoolean,
  resolveConversationAuthContext,
  resolveConversationService,
  resolveRealtimeService,
  resolveThreadService,
  toChannelReads,
  toThreadReads,
} from './controlSocketConversationSupport.js';

export async function handleConversationRpc(input: {
  method: string;
  params: Record<string, unknown>;
  requestId: string | null;
  deps: GatewayControlSocketDeps;
  opsControl: GatewayOpsControlHandler;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
}): Promise<boolean> {
  const { method, params, requestId, deps } = input;

  try {
    const service = resolveConversationService(deps);
    const baseCtx = resolveConversationAuthContext(deps);
    const requestedSpaceId = typeof params.spaceId === 'string' && params.spaceId.trim()
      ? (params.spaceId.trim() as OrgId)
      : null;
    const channelIdForOrg = typeof params.conversationId === 'string' && params.conversationId.trim()
      ? (params.conversationId.trim() as ConversationId)
      : null;
    const resolvedChannelOrg =
      !requestedSpaceId && channelIdForOrg && service.store.findChannelOrgId
        ? service.store.findChannelOrgId(channelIdForOrg)
        : null;
    const candidateOrgId = requestedSpaceId ?? resolvedChannelOrg;
    let effectiveOrgId: OrgId = baseCtx.orgId;
    if (candidateOrgId && candidateOrgId !== baseCtx.orgId) {
      const targetSpace = service.store.getSpace?.(candidateOrgId);
      const isSpaceCreator = targetSpace?.createdByUserId === baseCtx.userId;
      const isSpaceMember =
        Boolean(targetSpace) &&
        (service.store.listSpaceMembers?.(candidateOrgId) ?? []).some(
          (member) => member.memberType === 'person' && member.memberId === baseCtx.userId,
        );
      if (isSpaceCreator || isSpaceMember) {
        effectiveOrgId = candidateOrgId;
      }
    }
    const ctx = effectiveOrgId !== baseCtx.orgId ? { ...baseCtx, orgId: effectiveOrgId } : baseCtx;
    if (method === 'conversation.list') {
      input.sendResponse(requestId, { conversations: service.listConversations(ctx) });
      return true;
    }
    if (method === 'conversation.realtime.state') {
      input.sendResponse(requestId, resolveRealtimeService(deps).getState(ctx));
      return true;
    }
    if (method === 'conversation.read') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const muted = parseOptionalBoolean(params.muted, 'muted');
      const read = resolveRealtimeService(deps).markChannelRead(ctx, {
        conversationId: id,
        lastReadMessageId: parseOptionalMessageId(params.lastReadMessageId, 'lastReadMessageId'),
        lastReadAt: parseOptionalTimestamp(params.lastReadAt, Date.now(), 'lastReadAt'),
        ...(muted !== undefined ? { muted } : {}),
      });
      input.sendResponse(requestId, { read: toChannelReads(read) });
      return true;
    }
    if (method === 'conversation.thread.read') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const read = resolveRealtimeService(deps).markThreadRead(ctx, {
        conversationId: id,
        threadId: requireMessageId(params.threadId, 'threadId'),
        lastReadMessageId: parseOptionalMessageId(params.lastReadMessageId, 'lastReadMessageId'),
        lastReadAt: parseOptionalTimestamp(params.lastReadAt, Date.now(), 'lastReadAt'),
      });
      input.sendResponse(requestId, { read: toThreadReads(read) });
      return true;
    }
    if (method === 'conversation.presence.set') {
      const presence = resolveRealtimeService(deps).setPersonPresence(
        ctx,
        requirePresenceStatus(params.status),
      );
      input.sendResponse(requestId, { presence });
      return true;
    }
    if (method === 'conversation.typing.set') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const event = resolveRealtimeService(deps).setTyping(ctx, {
        conversationId: id,
        active: Boolean(params.active),
        threadId: parseOptionalMessageId(params.threadId, 'threadId'),
      });
      input.sendResponse(requestId, { event });
      return true;
    }
    if (method === 'conversation.get') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, {
        conversation: service.getConversation(ctx, id),
        members: service.listMembers(ctx, id),
      });
      return true;
    }
    if (method === 'category.list') {
      input.sendResponse(requestId, { categories: service.listCategories(ctx) });
      return true;
    }
    if (method === 'category.create') {
      const category = service.createCategory(ctx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() } : {}),
        name: String(params.name ?? ''),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.defaultVisibility === 'string'
          ? { defaultVisibility: requireChannelVisibility(params.defaultVisibility) }
          : {}),
        ...(Array.isArray(params.defaultAudienceRoleIds)
          ? { defaultAudienceRoleIds: params.defaultAudienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.collapsedDefault === 'boolean' ? { collapsedDefault: params.collapsedDefault } : {}),
      });
      input.sendResponse(requestId, { category });
      return true;
    }
    if (method === 'category.update') {
      const categoryId = String(params.categoryId ?? '').trim();
      if (!categoryId) {
        input.sendError(requestId, 'invalid_params', 'categoryId is required');
        return true;
      }
      const category = service.updateCategory(ctx, categoryId, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.defaultVisibility === 'string'
          ? { defaultVisibility: requireChannelVisibility(params.defaultVisibility) }
          : {}),
        ...(Array.isArray(params.defaultAudienceRoleIds)
          ? { defaultAudienceRoleIds: params.defaultAudienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.collapsedDefault === 'boolean' ? { collapsedDefault: params.collapsedDefault } : {}),
      });
      input.sendResponse(requestId, { category });
      return true;
    }
    if (method === 'category.delete') {
      const categoryId = String(params.categoryId ?? '').trim();
      if (!categoryId) {
        input.sendError(requestId, 'invalid_params', 'categoryId is required');
        return true;
      }
      const ok = service.deleteCategory(ctx, categoryId);
      input.sendResponse(requestId, { ok, categoryId });
      return true;
    }
    if (method === 'permission.list') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const scopeId = String(params.scopeId ?? '').trim();
      if (!scopeId) {
        input.sendError(requestId, 'invalid_params', 'scopeId is required');
        return true;
      }
      input.sendResponse(requestId, { overrides: service.listPermissionOverrides(ctx, scopeType, scopeId) });
      return true;
    }
    if (method === 'permission.set') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const targetType = params.targetType === 'role' || params.targetType === 'agent' ? params.targetType : 'member';
      const override = service.setPermissionOverride(ctx, {
        scopeType,
        scopeId: String(params.scopeId ?? ''),
        targetType,
        targetId: String(params.targetId ?? ''),
        allow: Array.isArray(params.allow) ? params.allow.map((f) => String(f) as import('../../../../packages/gateway-client-core/src/protocol.js').PermissionFlag) : [],
        deny: Array.isArray(params.deny) ? params.deny.map((f) => String(f) as import('../../../../packages/gateway-client-core/src/protocol.js').PermissionFlag) : [],
      });
      input.sendResponse(requestId, { override });
      return true;
    }
    if (method === 'permission.delete') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const targetType = params.targetType === 'role' || params.targetType === 'agent' ? params.targetType : 'member';
      const ok = service.deletePermissionOverride(
        ctx,
        scopeType,
        String(params.scopeId ?? ''),
        targetType,
        String(params.targetId ?? ''),
      );
      input.sendResponse(requestId, { ok });
      return true;
    }
    if (method === 'space.list') {
      input.sendResponse(requestId, { spaces: service.listSpaces(baseCtx) });
      return true;
    }
    if (method === 'space.create') {
      const space = service.createSpace(baseCtx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() } : {}),
        name: String(params.name ?? ''),
        ...(typeof params.description === 'string' || params.description === null ? { description: params.description as string | null } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.allowExternalZavorthPeers === 'boolean'
          ? { allowExternalZavorthPeers: params.allowExternalZavorthPeers }
          : {}),
        ...(typeof params.transportAdapter === 'string' || params.transportAdapter === null
          ? {
              transportAdapter: params.transportAdapter as
                | import('../../../../packages/gateway-client-core/src/protocol.js').HostTransportAdapterKind
                | null,
            }
          : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
      });
      input.sendResponse(requestId, { space });
      return true;
    }
    if (method === 'space.update') {
      const spaceId = String(params.spaceId ?? '').trim();
      if (!spaceId) {
        input.sendError(requestId, 'invalid_params', 'spaceId is required');
        return true;
      }
      const space = service.updateSpace(baseCtx, spaceId, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.description === 'string' || params.description === null ? { description: params.description as string | null } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.allowExternalZavorthPeers === 'boolean'
          ? { allowExternalZavorthPeers: params.allowExternalZavorthPeers }
          : {}),
        ...(typeof params.transportAdapter === 'string' || params.transportAdapter === null
          ? {
              transportAdapter: params.transportAdapter as
                | import('../../../../packages/gateway-client-core/src/protocol.js').HostTransportAdapterKind
                | null,
            }
          : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
      });
      input.sendResponse(requestId, { space });
      return true;
    }
    if (method === 'space.delete') {
      const spaceId = String(params.spaceId ?? '').trim();
      if (!spaceId) {
        input.sendError(requestId, 'invalid_params', 'spaceId is required');
        return true;
      }
      const deleted = service.deleteSpace(baseCtx, spaceId);
      input.sendResponse(requestId, { deleted, spaceId });
      return true;
    }
    if (method === 'transport.endpoints.list') {
      input.sendResponse(requestId, {
        endpoints: service.listTransportEndpoints(ctx, {
          ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
          ...(typeof params.customEndpoint === 'string' || params.customEndpoint === null
            ? { customEndpoint: params.customEndpoint as string | null }
            : {}),
        }),
      });
      return true;
    }
    if (method === 'space.members.list') {
      input.sendResponse(requestId, {
        members: service.listSpaceMembers(ctx, typeof params.spaceId === 'string' ? params.spaceId : undefined),
      });
      return true;
    }
    if (method === 'space.members.updateRole') {
      const member = service.updateSpaceMemberRole(
        ctx,
        String(params.spaceId ?? ctx.orgId),
        params.memberType === 'zavorth_peer' ? 'zavorth_peer' : 'person',
        String(params.memberId ?? ''),
        String(params.role ?? 'member') as ConversationMemberRole,
      );
      input.sendResponse(requestId, { member });
      return true;
    }
    if (method === 'space.members.remove') {
      const removed = service.removeSpaceMember(
        ctx,
        String(params.spaceId ?? ctx.orgId),
        params.memberType === 'zavorth_peer' ? 'zavorth_peer' : 'person',
        String(params.memberId ?? ''),
      );
      input.sendResponse(requestId, { removed });
      return true;
    }
    if (method === 'space.peer.ping') {
      const ping = await service.pingSpacePeer(
        ctx,
        String(params.spaceId ?? ctx.orgId),
        String(params.memberId ?? ''),
      );
      input.sendResponse(requestId, { ping });
      return true;
    }
    if (method === 'invite.list') {
      input.sendResponse(requestId, {
        invites: service.listSpaceInvites(ctx, typeof params.spaceId === 'string' ? params.spaceId : undefined),
      });
      return true;
    }
    if (method === 'invite.create') {
      const invite = service.createSpaceInvite(ctx, {
        ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
        kind: params.kind === 'zavorth_peer' ? 'zavorth_peer' : 'person',
        ...(typeof params.role === 'string' ? { role: params.role as ConversationMemberRole } : {}),
        ...(typeof params.label === 'string' || params.label === null ? { label: params.label as string | null } : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
        ...(typeof params.maxUses === 'number' || params.maxUses === null ? { maxUses: params.maxUses as number | null } : {}),
        ...(typeof params.expiresInHours === 'number' || params.expiresInHours === null
          ? { expiresInHours: params.expiresInHours as number | null }
          : {}),
      });
      input.sendResponse(requestId, { invite });
      return true;
    }
    if (method === 'invite.revoke') {
      const ok = service.revokeSpaceInvite(ctx, String(params.code ?? ''));
      input.sendResponse(requestId, { ok });
      return true;
    }
    if (method === 'invite.accept') {
      const result = service.acceptSpaceInvite(
        baseCtx,
        String(params.code ?? ''),
        typeof params.peerLabel === 'string' ? params.peerLabel : undefined,
      );
      input.sendResponse(requestId, result);
      return true;
    }
    if (method === 'conversation.create') {
      const visibility = requireChannelVisibility(params.visibility ?? 'public');
      const members = parseConversationMembers(params.members);
      const channel = service.createChannel(ctx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() as ConversationId } : {}),
        name: String(params.name ?? ''),
        visibility,
        ...(typeof params.topic === 'string' ? { topic: params.topic } : {}),
        ...(Array.isArray(params.audienceRoleIds)
          ? { audienceRoleIds: params.audienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.categoryId === 'string' || params.categoryId === null
          ? { categoryId: params.categoryId as string | null }
          : {}),
        ...(typeof params.icon === 'string' || params.icon === null
          ? { icon: params.icon as string | null }
          : {}),
        ...(typeof params.color === 'string' || params.color === null
          ? { color: params.color as string | null }
          : {}),
        ...(typeof params.defaultView === 'string'
          ? { defaultView: params.defaultView as 'stream' | 'gallery' | 'topics' }
          : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.syncPermissions === 'boolean' ? { syncPermissions: params.syncPermissions } : {}),
        ...(typeof params.slowmodeSeconds === 'number' ? { slowmodeSeconds: params.slowmodeSeconds } : {}),
        ...(members ? { members } : {}),
      });
      input.sendResponse(requestId, { conversation: channel });
      return true;
    }
    if (method === 'conversation.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      if (!id) {
        input.sendError(requestId, 'invalid_params', 'conversationId is required');
        return true;
      }
      const conversation = resolveConversationService(deps).updateChannel(ctx, id, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.topic === 'string' ? { topic: params.topic } : {}),
        ...(typeof params.visibility === 'string'
          ? { visibility: params.visibility as 'public' | 'private' | 'role_restricted' | 'user_only' }
          : {}),
        ...(typeof params.categoryId === 'string' || params.categoryId === null
          ? { categoryId: params.categoryId as string | null }
          : {}),
        ...(typeof params.icon === 'string' || params.icon === null
          ? { icon: params.icon as string | null }
          : {}),
        ...(typeof params.color === 'string' || params.color === null
          ? { color: params.color as string | null }
          : {}),
        ...(typeof params.defaultView === 'string'
          ? { defaultView: params.defaultView as 'stream' | 'gallery' | 'topics' }
          : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.syncPermissions === 'boolean' ? { syncPermissions: params.syncPermissions } : {}),
        ...(typeof params.slowmodeSeconds === 'number' ? { slowmodeSeconds: params.slowmodeSeconds } : {}),
        ...(typeof params.archivedAt === 'number' || params.archivedAt === null
          ? { archivedAt: params.archivedAt as number | null }
          : {}),
      });
      resolveRealtimeService(deps).publishEvent({
        orgId: ctx.orgId,
        conversationId: conversation.id,
        type: 'conversation.updated',
        payload: { conversation },
      });
      input.sendResponse(requestId, { conversation });
      return true;
    }

    if (method === 'conversation.dm') {
      const rawParticipants = Array.isArray(params.participants) ? params.participants : [];
      const participants = rawParticipants.map((p) => {
        const rec = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
        return {
          type: requireConversationMemberType(rec.type),
          id: String(rec.id ?? ''),
        };
      });
      const channel = service.createOrGetDm(ctx, {
        participants,
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
      });
      input.sendResponse(requestId, { conversation: channel });
      return true;
    }
    if (method === 'conversation.join') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { member: service.joinConversation(ctx, id) });
      return true;
    }
    if (method === 'conversation.leave') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      service.leaveConversation(ctx, id);
      input.sendResponse(requestId, { ok: true, conversationId: id });
      return true;
    }
    if (method === 'conversation.members.add') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const member = service.addMember(ctx, id, parseConversationMember(params));
      input.sendResponse(requestId, { member });
      return true;
    }
    if (method === 'conversation.members.remove') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      service.removeMember(
        ctx,
        id,
        requireConversationMemberType(params.memberType),
        String(params.memberId ?? ''),
      );
      input.sendResponse(requestId, { ok: true, conversationId: id });
      return true;
    }
    if (method === 'conversation.members.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const memberType = requireConversationMemberType(params.memberType);
      if (memberType !== 'agent') {
        throw new GatewayConversationError(
          'invalid_params',
          'Only agent members support autoReply updates.',
        );
      }
      const member = service.updateAgentAutoReply(
        ctx,
        id,
        String(params.memberId ?? ''),
        requireBoolean(params.autoReply, 'autoReply'),
      );
      input.sendResponse(requestId, { member });
      return true;
    }
    if (method === 'conversation.send') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const clientId = String(params.clientId ?? '').trim() as ClientId;
      const body = String(params.body ?? params.message ?? '').trim();
      const threadId = parseOptionalMessageId(params.threadId, 'threadId');
      const claimedOrgId = typeof params.orgId === 'string' && params.orgId.trim()
        ? (params.orgId.trim() as OrgId)
        : undefined;
      const opsHandler = input.opsControl;
      let dispatchParams: Record<string, unknown>;
      try {
        dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
      } catch (error: unknown) {
        throw new GatewayConversationError(
          'invalid_params',
          error instanceof Error ? error.message : 'Invalid attachment upload receipt.',
        );
      }
      const receipt = await service.sendMessage(
        ctx,
        {
          conversationId: id,
          clientId,
          body,
          ...(threadId ? { threadId } : {}),
          ...(claimedOrgId ? { claimedOrgId } : {}),
        },
        async () => deps.processChatSend({
          ...dispatchParams,
          sessionId: String(params.sessionId ?? id),
          message: body,
          text: body,
          platform: String(params.platform ?? 'web'),
        }),
      );
      publishConversationSendReceipt(deps, ctx, {
        conversationId: id,
        threadId: threadId ?? null,
        receipt,
      });
      void service
        .dispatchFederatedMentions(ctx, id, body, (nodeId) =>
          new NodeRegistryService().getSecretValue(nodeId, 'sharedSecret'),
        )
        .catch(() => {
          // Graceful degradation: never block local channel sends if a remote peer is unreachable.
        });
      input.sendResponse(requestId, receipt);
      return true;
    }
    if (method === 'conversation.reconcile') {
      const clientId = String(params.clientId ?? '').trim() as ClientId;
      input.sendResponse(requestId, service.reconcileSubmission(ctx, clientId));
      return true;
    }
    if (method === 'conversation.audit.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { events: service.listAuditEvents(ctx, id) });
      return true;
    }
    if (method === 'message.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, {
        messages: resolveThreadService(deps).listConversationMessages(ctx, id),
      });
      return true;
    }
    if (method === 'thread.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const rootMessageId = String(params.rootMessageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, {
        messages: resolveThreadService(deps).listThreadMessages(ctx, id, rootMessageId),
      });
      return true;
    }
    if (method === 'message.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      const body = typeof params.body === 'string' ? params.body : '';
      if (!id || !messageId || !body.trim()) {
        input.sendError(requestId, 'invalid_params', 'conversationId, messageId, and body are required');
        return true;
      }
      const message = resolveThreadService(deps).updateMessage(ctx, id, messageId, body);
      input.sendResponse(requestId, { message });
      return true;
    }
    if (method === 'message.delete') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      if (!id || !messageId) {
        input.sendError(requestId, 'invalid_params', 'conversationId and messageId are required');
        return true;
      }
      const res = resolveThreadService(deps).deleteMessage(ctx, id, messageId);
      input.sendResponse(requestId, res);
      return true;
    }
    if (method === 'thread.reply') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const rootMessageId = String(params.rootMessageId ?? '').trim() as MessageId;
      const messageId = (String(params.messageId ?? '').trim() || `msg-${Date.now()}`) as MessageId;
      const body = String(params.body ?? '').trim();
      const message = resolveThreadService(deps).registerMessage(ctx, {
        id: messageId,
        conversationId: id,
        rootMessageId,
        body,
      });
      input.sendResponse(requestId, { message });
      return true;
    }
    if (method === 'pin.add') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, { pin: resolveThreadService(deps).pinMessage(ctx, id, messageId) });
      return true;
    }
    if (method === 'pin.remove') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, { removed: resolveThreadService(deps).unpinMessage(ctx, id, messageId) });
      return true;
    }
    if (method === 'pin.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { pins: resolveThreadService(deps).listPins(ctx, id) });
      return true;
    }
    if (method === 'reaction.toggle') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      const emoji = typeof params.emoji === 'string' ? params.emoji.trim() : '';
      if (!id || !messageId || !emoji) {
        input.sendError(requestId, 'invalid_params', 'conversationId, messageId, and emoji are required');
        return true;
      }
      const res = resolveThreadService(deps).toggleReaction(ctx, id, messageId, emoji);
      input.sendResponse(requestId, res);
      return true;
    }
    if (method === 'reaction.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      if (!id) {
        input.sendError(requestId, 'invalid_params', 'conversationId is required');
        return true;
      }
      input.sendResponse(requestId, { reactions: resolveThreadService(deps).listReactions(ctx, id) });
      return true;
    }
    if (method === 'follow.set') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const threadId = typeof params.threadId === 'string' && params.threadId.trim()
        ? (params.threadId.trim() as MessageId)
        : null;
      const follow = params.follow !== false;
      const svc = resolveThreadService(deps);
      if (follow) {
        input.sendResponse(requestId, { follow: svc.follow(ctx, id, threadId) });
      } else {
        input.sendResponse(requestId, { unfollowed: svc.unfollow(ctx, id, threadId) });
      }
      return true;
    }
    if (method === 'follow.list') {
      input.sendResponse(requestId, { threads: resolveThreadService(deps).listFollowedThreads(ctx) });
      return true;
    }
    if (method === 'mention.list') {
      const unreadOnly = params.unreadOnly === true;
      input.sendResponse(requestId, {
        notifications: resolveThreadService(deps).listMentionNotifications(ctx, unreadOnly),
      });
      return true;
    }
    if (method === 'mention.read') {
      const notificationId = typeof params.notificationId === 'string' ? params.notificationId.trim() : '';
      if (!notificationId) {
        input.sendError(requestId, 'invalid_params', 'notificationId is required');
        return true;
      }
      resolveThreadService(deps).markMentionRead(ctx, notificationId);
      input.sendResponse(requestId, { ok: true, notificationId });
      return true;
    }
    if (method === 'conversation.approval.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const surface = typeof params.surface === 'string' ? params.surface.trim() : '';
      const approvalService = resolveApprovalService(deps);
      input.sendResponse(
        requestId,
        surface
          ? approvalService.listApprovalsForSurface(ctx, id, surface)
          : { approvals: approvalService.listApprovals(ctx, id) },
      );
      return true;
    }
    if (method === 'conversation.approval.decide') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      if (params.decision !== 'approve' && params.decision !== 'reject') {
        input.sendError(requestId, 'invalid_params', 'decision must be "approve" or "reject"');
        return true;
      }
      const decision = params.decision;
      const idempotencyKey = typeof params.idempotencyKey === 'string' && params.idempotencyKey.trim()
        ? params.idempotencyKey.trim()
        : undefined;
      const decided = await resolveApprovalService(deps).decideApproval(ctx, {
        approvalId,
        decision,
        ...(idempotencyKey ? { idempotencyKey } : {}),
        ...(params.retryUnknown === true ? { retryUnknown: true } : {}),
      });
      input.sendResponse(requestId, { approval: decided });
      return true;
    }
    if (method === 'conversation.approval.reconcile') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      if (params.outcome !== 'succeeded' && params.outcome !== 'failed') {
        input.sendError(requestId, 'invalid_params', 'outcome must be "succeeded" or "failed"');
        return true;
      }
      const outcome = params.outcome;
      const error = typeof params.error === 'string' ? params.error : undefined;
      const reconciled = resolveApprovalService(deps).reconcileExecution(ctx, {
        approvalId,
        outcome,
        ...(error ? { error } : {}),
      });
      input.sendResponse(requestId, { approval: reconciled });
      return true;
    }
    if (method === 'conversation.approval.audit.list') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      input.sendResponse(requestId, {
        audit: resolveApprovalService(deps).listAudit(ctx, approvalId),
      });
      return true;
    }
    if (method === 'decision.list') {
      const decisions = resolveApprovalService(deps).decisions;
      const conversationId =
        typeof params.conversationId === 'string' && params.conversationId.trim()
          ? (params.conversationId.trim() as ConversationId)
          : undefined;
      const groupKey =
        typeof params.groupKey === 'string' && params.groupKey.trim()
          ? params.groupKey.trim()
          : undefined;
      input.sendResponse(requestId, {
        decisions: decisions.listRequests(
          { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
          {
            ...(conversationId ? { conversationId } : {}),
            ...(groupKey ? { groupKey } : {}),
          },
        ),
      });
      return true;
    }
    if (method === 'decision.get') {
      const decisionId = String(params.decisionId ?? '').trim();
      const decision = resolveApprovalService(deps).decisions.getRequest(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        decisionId,
      );
      input.sendResponse(requestId, { decision });
      return true;
    }
    if (method === 'decision.answer') {
      const decisionId = String(params.decisionId ?? '').trim();
      const revision = Number(params.revision ?? 1);
      const deny = params.deny === true;
      const decisionCtx = {
        orgId: ctx.orgId,
        userId: ctx.userId,
        orgRole: ctx.orgRole,
        roles: ctx.roles,
      };
      const decisions = resolveApprovalService(deps).decisions;
      const existing = decisions.getRequest(decisionCtx, decisionId);
      if (existing.execution?.required) {
        input.sendError(
          requestId,
          'invalid_params',
          "Execution-backed decisions must be decided via 'conversation.approval.decide'.",
        );
        return true;
      }
      const rawAnswers = Array.isArray(params.answers) ? params.answers : [];
      const answers = rawAnswers.map((item) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          questionId: String(rec.questionId ?? '').trim(),
          selectedOptionIds: Array.isArray(rec.selectedOptionIds)
            ? rec.selectedOptionIds.map((id) => String(id))
            : [],
          ...(typeof rec.writeInText === 'string' ? { writeInText: rec.writeInText } : {}),
        };
      });
      const answered = await decisions.answer(
        decisionCtx,
        { decisionId, revision, answers, ...(deny ? { deny: true } : {}) },
      );
      input.sendResponse(requestId, { decision: answered });
      return true;
    }
    if (method === 'decision.reconcile') {
      const decisionId = String(params.decisionId ?? '').trim();
      const outcome = params.outcome === 'completed' ? 'completed' : 'failed';
      const evidence = String(params.evidence ?? '').trim() || `Reconciled as ${outcome}.`;
      const reconciled = resolveApprovalService(deps).decisions.reconcile(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        { decisionId, outcome, evidence },
      );
      input.sendResponse(requestId, { decision: reconciled });
      return true;
    }
    if (method === 'decision.cancel') {
      const decisionId = String(params.decisionId ?? '').trim();
      const reason = String(params.reason ?? '').trim() || 'Cancelled via control socket.';
      const cancelled = resolveApprovalService(deps).decisions.cancel(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        decisionId,
        reason,
      );
      input.sendResponse(requestId, { decision: cancelled });
      return true;
    }
    return false;
  } catch (error: unknown) {
    if (error instanceof GatewayConversationError) {
      input.sendError(requestId, error.code, error.message);
      return true;
    }
    if (error instanceof Error && error.name === 'DecisionError' && 'code' in error) {
      input.sendError(requestId, String((error as { code: unknown }).code), error.message);
      return true;
    }
    throw error;
  }
}
