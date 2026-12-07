import type { GatewayClient } from '@zavorth/gateway-client-core';

/**
 * Trust boundary for renderer-originated gateway calls.
 *
 * The Electron main process is not the authorization authority: the host derives
 * the actor, organization, and space scope from the authenticated connection and
 * re-checks every operation. This router only enforces what is knowable before
 * the call leaves the process:
 *
 * - the method must be one of the explicit wire methods below;
 * - params must be a plain, safely-shaped object (no prototype-pollution keys,
 *   no unbounded nesting);
 * - tenant identity (`orgId`, `tenantId`) can never be overridden by the
 *   renderer, because the host must derive it from the connection;
 * - an optional `spaceId` must be a non-empty string when supplied.
 *
 * Keeping these checks here prevents a compromised renderer from probing the
 * host with malformed envelopes while leaving organization/space authorization
 * where it belongs: in the host, against the authenticated actor.
 */
export class GatewayRpcRouterError extends Error {
  readonly code: 'invalid_params' | 'forbidden' | 'unsupported_method';

  constructor(code: GatewayRpcRouterError['code'], message: string) {
    super(message);
    this.name = 'GatewayRpcRouterError';
    this.code = code;
  }
}

const TENANT_SCOPED_METHOD_PREFIXES = [
  'conversation.',
  'category.',
  'space.',
  'permission.',
  'invite.',
  'thread.',
  'message.',
  'pin.',
  'reaction.',
  'follow.',
  'mention.',
  'decision.',
] as const;

const TENANT_IDENTITY_KEYS = ['orgId', 'tenantId'] as const;
const FORBIDDEN_PARAM_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const MAX_PARAM_DEPTH = 32;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertSafeParamValue(value: unknown, path: string, depth: number): void {
  if (depth > MAX_PARAM_DEPTH) {
    throw new GatewayRpcRouterError(
      'invalid_params',
      `Gateway RPC params exceed the maximum nesting depth at ${path}.`,
    );
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertSafeParamValue(item, `${path}[${index}]`, depth + 1));
    return;
  }
  if (!isPlainRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_PARAM_KEYS.has(key)) {
      throw new GatewayRpcRouterError(
        'invalid_params',
        `Gateway RPC params contain the forbidden key "${key}" at ${path}.`,
      );
    }
    assertSafeParamValue(child, `${path}.${key}`, depth + 1);
  }
}

function validateGatewayRpcRequest(request: GatewayRpcRequest): unknown {
  if (!request || typeof request.method !== 'string' || !request.method.trim()) {
    throw new GatewayRpcRouterError('invalid_params', 'Gateway RPC request requires a non-empty method.');
  }
  if (request.method !== request.method.trim()) {
    throw new GatewayRpcRouterError(
      'invalid_params',
      'Gateway RPC method must not contain leading or trailing whitespace.',
    );
  }
  if (request.params === undefined || request.params === null) return undefined;
  if (!isPlainRecord(request.params)) {
    throw new GatewayRpcRouterError(
      'invalid_params',
      `Gateway RPC params for ${request.method} must be a plain object.`,
    );
  }
  assertSafeParamValue(request.params, 'params', 0);

  if (TENANT_SCOPED_METHOD_PREFIXES.some((prefix) => request.method.startsWith(prefix))) {
    for (const key of TENANT_IDENTITY_KEYS) {
      if (Object.prototype.hasOwnProperty.call(request.params, key)) {
        throw new GatewayRpcRouterError(
          'forbidden',
          `Gateway RPC params for ${request.method} must not override "${key}"; the host derives it from the authenticated connection.`,
        );
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(request.params, 'spaceId')) {
    const spaceId = request.params.spaceId;
    if (spaceId !== undefined && (typeof spaceId !== 'string' || !spaceId.trim())) {
      throw new GatewayRpcRouterError(
        'invalid_params',
        `Gateway RPC params for ${request.method} require spaceId to be a non-empty string when supplied.`,
      );
    }
  }

  return request.params;
}

export interface GatewayRpcRequest {
  readonly id?: string | number;
  readonly method: string;
  readonly params?: unknown;
}

type Params<M extends keyof GatewayClient> = GatewayClient[M] extends (params: infer P) => unknown ? P : never;
type OptionalParams<M extends keyof GatewayClient> = NonNullable<GatewayClient[M]> extends (params: infer P) => unknown ? P : never;

function requireMethod<T extends (...args: never[]) => unknown>(fn: T | undefined, method: string): T {
  if (!fn) {
    throw new Error(`Gateway client does not implement method: ${method}`);
  }
  return fn;
}

/** Routes the renderer's wire method to the same main-process Gateway client used by native bridges. */
export async function dispatchGatewayRpc(client: GatewayClient, request: GatewayRpcRequest): Promise<unknown> {
  const params = validateGatewayRpcRequest(request);
  switch (request.method) {
    case 'gateway.ready': return client.waitUntilReady();
    case 'gateway.capabilities': return client.getCapabilities();
    case 'session.create': return client.createSession(params as Params<'createSession'>);
    case 'session.list': return client.listSessions(params as Params<'listSessions'>);
    case 'subscribe': return client.subscribeSession(params as Params<'subscribeSession'>);
    case 'chat.history': return client.getSessionHistory(params as Params<'getSessionHistory'>);
    case 'chat.send': return client.sendMessage(params as Params<'sendMessage'>);
    case 'session.close': return client.closeSession((params as { sessionId: Params<'closeSession'> }).sessionId);
    case 'session.delete': return client.deleteSession((params as { sessionId: Params<'deleteSession'> }).sessionId);
    case 'session.rewind': return client.rewindSession(params as Params<'rewindSession'>);
    case 'agents.list': return client.listAgents(params as Params<'listAgents'>);
    case 'agents.create': return client.createAgent(params as Params<'createAgent'>);
    case 'agents.update': return client.updateAgent(params as Params<'updateAgent'>);
    case 'sessions.groups.create': return client.createGroup(params as Params<'createGroup'>);
    case 'sessions.groups.list': return client.listGroups(params as Params<'listGroups'>);
    case 'sessions.groups.update': return client.updateGroup(params as Params<'updateGroup'>);
    case 'sessions.groups.delete': return client.deleteGroup(params as Params<'deleteGroup'>);
    case 'room.send': return client.sendRoomMessage(params as Params<'sendRoomMessage'>);
    case 'mcp.catalog': return client.getMcpCatalog(params as Params<'getMcpCatalog'>);
    case 'mcp.servers.list': return client.listMcpServers();
    case 'mcp.servers.add': return client.addMcpServer(params as Params<'addMcpServer'>);
    case 'mcp.servers.update': return client.updateMcpServer(params as Params<'updateMcpServer'>);
    case 'mcp.servers.remove': return client.removeMcpServer(params as Params<'removeMcpServer'>);
    case 'mcp.servers.toggle': return client.toggleMcpServer(params as Params<'toggleMcpServer'>);
    case 'mcp.servers.test': return client.testMcpServer(params as Params<'testMcpServer'>);
    case 'mcp.servers.oauth.start': return client.startMcpOAuth(params as Params<'startMcpOAuth'>);
    case 'mcp.servers.oauth.poll': return client.pollMcpOAuth(params as Params<'pollMcpOAuth'>);
    case 'mcp.servers.oauth.callback': return client.callbackMcpOAuth(params as Params<'callbackMcpOAuth'>);
    case 'mcp.servers.oauth.cancel': return client.cancelMcpOAuth(params as Params<'cancelMcpOAuth'>);
    case 'oauth.providers':
    case 'models.auth.status':
      return client.listOAuthProviders();
    case 'oauth.start': return client.startOAuth(params as Params<'startOAuth'>);
    case 'oauth.poll': return client.pollOAuth(params as Params<'pollOAuth'>);
    case 'oauth.callback': return client.callbackOAuth(params as Params<'callbackOAuth'>);
    case 'oauth.cancel': return client.cancelOAuth(params as Params<'cancelOAuth'>);
    case 'oauth.disconnect': return client.disconnectOAuthProvider(String((params as { providerId?: string })?.providerId ?? ''));
    case 'upload.start': return client.startUpload(params as Params<'startUpload'>);
    case 'upload.chunk': return client.sendUploadChunk(params as Params<'sendUploadChunk'>);
    case 'upload.complete': return client.completeUpload(params as Params<'completeUpload'>);
    case 'upload.cancel': return client.cancelUpload(params as Params<'cancelUpload'>);
    case 'upload.status': return client.getUploadStatus(String((params as { uploadId?: string })?.uploadId ?? ''));
    case 'mail.status': return client.getMailStatus();
    case 'mail.readIds': return client.getMailReadIds();
    case 'mail.markRead': return client.markMailRead(String((params as { mailId?: string })?.mailId ?? ''));
    case 'mail.list': return client.listMailMessages(typeof (params as { limit?: number })?.limit === 'number' ? (params as { limit: number }).limit : undefined);
    case 'mail.send': return client.sendMailMessage(params as Params<'sendMailMessage'>);
    case 'voice.status': return client.getVoiceStatus();
    case 'voice.ttsLease': {
      const lease = params as { lease: string; active: boolean };
      return client.setVoiceTtsLease(lease.lease, lease.active);
    }
    case 'voice.wake': return client.setVoiceWake(params as Params<'setVoiceWake'>);
    case 'voice.transcribe': return client.transcribeVoice(params as Params<'transcribeVoice'>);
    case 'voice.synthesize': return client.synthesizeVoice(params as Params<'synthesizeVoice'>);
    case 'approval.list': return client.listApprovals(params as Params<'listApprovals'>);
    case 'approval.resolve': return client.resolveApproval(params as Params<'resolveApproval'>);
    case 'mcp.spend.approve': return client.requestSpendApproval(params as Params<'requestSpendApproval'>);
    case 'mcp.spend.status': return client.getSpendApprovalStatus((params as { requestId: string }).requestId);
    case 'mcp.cost.cap.get': return client.getCostCapLimits();
    case 'mcp.cost.cap.set': return client.setCostCapLimits(params as Params<'setCostCapLimits'>);
    case 'mcp.cost.estimate': {
      const estimate = params as { serverId: string; toolName: string; args: Record<string, unknown> };
      return client.estimateToolCost(estimate.serverId, estimate.toolName, estimate.args);
    }
    case 'config.set': return client.setRuntimeConfig(params as Params<'setRuntimeConfig'>);
    case 'session.patch': return client.patchSession(params as Params<'patchSession'>);
    case 'chat.abort': return client.interruptSession(params as Params<'interruptSession'>);
    case 'design.formats': return client.listDesignFormats();
    case 'design.export': return client.exportDesign(params as Params<'exportDesign'>);
    case 'canvas.document.read':
      return requireMethod(client.readCanvasDocument, request.method)
        .call(client, params as OptionalParams<'readCanvasDocument'>);
    case 'canvas.document.write':
      return requireMethod(client.writeCanvasDocument, request.method)
        .call(client, params as OptionalParams<'writeCanvasDocument'>);
    case 'canvas.document.generate':
      return requireMethod(client.generateCanvasDocument, request.method)
        .call(client, params as OptionalParams<'generateCanvasDocument'>);
    case 'session.branches.list':
    case 'sessions.branches.list':
      return client.listSessionBranches(String((params as { sessionKey?: string; sessionId?: string })?.sessionKey ?? (params as { sessionId?: string })?.sessionId ?? 'main'));
    case 'session.branches.switch':
    case 'sessions.branches.switch':
      return client.switchSessionBranch(params as Params<'switchSessionBranch'>);
    case 'board.get':
      return client.getWorkboard(String((params as { sessionKey?: string })?.sessionKey ?? 'main'));
    case 'board.update':
      return client.updateWorkboard(params as Params<'updateWorkboard'>);
    case 'board.action':
      return client.runWorkboardAction(params as Params<'runWorkboardAction'>);
    case 'device.pair.list':
      return client.listDevices();
    case 'device.pair.approve':
      return client.approveDevicePairing(String((params as { requestId?: string })?.requestId ?? ''));
    case 'device.pair.reject':
      return client.rejectDevicePairing(String((params as { requestId?: string })?.requestId ?? ''));
    case 'device.pair.remove':
      return client.removeDevice(String((params as { deviceId?: string })?.deviceId ?? ''));
    case 'device.pair.rename': {
      const rename = params as { deviceId?: string; label?: string };
      return client.renameDevice(String(rename.deviceId ?? ''), String(rename.label ?? ''));
    }
    case 'device.token.rotate':
      return client.rotateDeviceToken(params as Params<'rotateDeviceToken'>);
    case 'device.token.revoke':
      return client.revokeDeviceToken(params as Params<'revokeDeviceToken'>);
    case 'update.status':
      return client.getUpdateStatus();
    case 'update.check':
      return client.checkUpdate((params as { channel?: 'stable' | 'extended-stable' | 'beta' | 'dev' })?.channel);
    case 'update.run':
      return client.runUpdate(params as Params<'runUpdate'>);
    case 'meeting.status':
      return client.getMeetingStatus();
    case 'meeting.sessions.list':
      return client.listMeetingSessions();
    case 'meeting.setup':
      return client.setupMeetingProvider(params as Params<'setupMeetingProvider'>);
    case 'meeting.join':
      return client.joinMeeting(params as Params<'joinMeeting'>);
    case 'meeting.leave':
      return client.leaveMeeting(String((params as { sessionId?: string })?.sessionId ?? ''));
    case 'meeting.transcript':
      return client.getMeetingTranscript(
        String((params as { sessionId?: string })?.sessionId ?? ''),
        typeof (params as { sinceIndex?: number })?.sinceIndex === 'number'
          ? (params as { sinceIndex?: number }).sinceIndex
          : undefined,
      );
    case 'codex.list':
      return requireMethod(client.listCodices, request.method).call(client);
    case 'codex.create':
      return requireMethod(client.createCodex, request.method).call(client, params as OptionalParams<'createCodex'>);
    case 'codex.get':
      return requireMethod(client.getCodex, request.method).call(client, String((params as { codexId?: string })?.codexId ?? ''));
    case 'codex.update':
      return requireMethod(client.updateCodex, request.method).call(client, params as OptionalParams<'updateCodex'>);
    case 'codex.delete':
      return requireMethod(client.deleteCodex, request.method).call(client, String((params as { codexId?: string })?.codexId ?? ''));
    case 'codex.models.list':
      return requireMethod(client.listCodexModels, request.method).call(client);
    case 'codex.sources.list':
      return requireMethod(client.listCodexSources, request.method).call(client, params as OptionalParams<'listCodexSources'>);
    case 'codex.sources.get':
      return requireMethod(client.getCodexSource, request.method).call(client, String((params as { sourceId?: string })?.sourceId ?? ''));
    case 'codex.sources.add':
      return requireMethod(client.addCodexSource, request.method).call(client, params as OptionalParams<'addCodexSource'>);
    case 'codex.sources.toggle':
      return requireMethod(client.toggleCodexSource, request.method).call(client, params as OptionalParams<'toggleCodexSource'>);
    case 'codex.sources.delete':
      return requireMethod(client.deleteCodexSource, request.method).call(client, params as OptionalParams<'deleteCodexSource'>);
    case 'codex.query':
      return requireMethod(client.queryCodex, request.method).call(client, params as OptionalParams<'queryCodex'>);
    case 'codex.artifacts.list':
      return requireMethod(client.listCodexArtifacts, request.method).call(client, params as OptionalParams<'listCodexArtifacts'>);
    case 'codex.artifacts.get':
      return requireMethod(client.getCodexArtifact, request.method).call(client, String((params as { artifactId?: string })?.artifactId ?? ''));
    case 'conversation.list': {
      const spaceId = typeof (params as { spaceId?: unknown } | undefined)?.spaceId === 'string'
        ? (params as { spaceId: string }).spaceId
        : undefined;
      return spaceId ? client.listConversations({ spaceId }) : client.listConversations();
    }
    case 'conversation.create':
      return client.createConversation(params as Params<'createConversation'>);
    case 'conversation.update':
      return requireMethod(client.updateConversation, request.method).call(client, params as OptionalParams<'updateConversation'>);
    case 'category.list':
      return requireMethod(client.listCategories, request.method).call(client, params as { readonly spaceId?: string } | undefined);
    case 'category.create':
      return requireMethod(client.createCategory, request.method).call(client, params as OptionalParams<'createCategory'>);
    case 'category.update':
      return requireMethod(client.updateCategory, request.method).call(client, params as OptionalParams<'updateCategory'>);
    case 'category.delete':
      return requireMethod(client.deleteCategory, request.method).call(client, params as OptionalParams<'deleteCategory'>);
    case 'permission.list':
      return requireMethod(client.listPermissionOverrides, request.method).call(client, params as OptionalParams<'listPermissionOverrides'>);
    case 'permission.set':
      return requireMethod(client.setPermissionOverride, request.method).call(client, params as OptionalParams<'setPermissionOverride'>);
    case 'permission.delete':
      return requireMethod(client.deletePermissionOverride, request.method).call(client, params as OptionalParams<'deletePermissionOverride'>);
    case 'space.list':
      return requireMethod(client.listSpaces, request.method).call(client);
    case 'space.create':
      return requireMethod(client.createSpace, request.method).call(client, params as OptionalParams<'createSpace'>);
    case 'space.update':
      return requireMethod(client.updateSpace, request.method).call(client, params as OptionalParams<'updateSpace'>);
    case 'space.delete':
      return requireMethod(client.deleteSpace, request.method).call(client, params as OptionalParams<'deleteSpace'>);
    case 'space.members.list':
      return requireMethod(client.listSpaceMembers, request.method).call(client, params as OptionalParams<'listSpaceMembers'>);
    case 'space.members.updateRole':
      return requireMethod(client.updateSpaceMemberRole, request.method).call(client, params as Params<'updateSpaceMemberRole'>);
    case 'space.members.remove':
      return requireMethod(client.removeSpaceMember, request.method).call(client, params as Params<'removeSpaceMember'>);
    case 'space.peer.ping':
      return requireMethod(client.pingSpacePeer, request.method).call(client, params as Params<'pingSpacePeer'>);
    case 'transport.endpoints.list':
      return requireMethod(client.listTransportEndpoints, request.method).call(client, params as OptionalParams<'listTransportEndpoints'>);
    case 'invite.list':
      return requireMethod(client.listSpaceInvites, request.method).call(client, params as OptionalParams<'listSpaceInvites'>);
    case 'invite.create':
      return requireMethod(client.createSpaceInvite, request.method).call(client, params as OptionalParams<'createSpaceInvite'>);
    case 'invite.revoke':
      return requireMethod(client.revokeSpaceInvite, request.method).call(client, params as OptionalParams<'revokeSpaceInvite'>);
    case 'invite.accept':
      return requireMethod(client.acceptSpaceInvite, request.method).call(client, params as OptionalParams<'acceptSpaceInvite'>);
    case 'conversation.dm':
      return client.createOrGetDm(params as Params<'createOrGetDm'>);
    case 'conversation.get':
      return client.getConversation(params as Params<'getConversation'>);
    case 'conversation.join':
      return client.joinConversation(params as Params<'joinConversation'>);
    case 'conversation.leave':
      return client.leaveConversation(params as Params<'leaveConversation'>);
    case 'conversation.members.add':
      return client.addConversationMember(params as Params<'addConversationMember'>);
    case 'conversation.members.remove':
      return client.removeConversationMember(params as Params<'removeConversationMember'>);
    case 'conversation.members.update':
      return client.updateConversationMember(params as Params<'updateConversationMember'>);
    case 'conversation.realtime.state':
      return client.getConversationRealtimeState();
    case 'conversation.read':
      return client.markConversationRead(params as Params<'markConversationRead'>);
    case 'conversation.thread.read':
      return client.markConversationThreadRead(params as Params<'markConversationThreadRead'>);
    case 'conversation.presence.set':
      return client.setConversationPresence(params as Params<'setConversationPresence'>);
    case 'conversation.typing.set':
      return requireMethod(client.setConversationTyping, request.method).call(
        client,
        params as Params<'setConversationTyping'>,
      );
    case 'conversation.reconcile':
      return requireMethod(client.reconcileConversationSubmission, request.method).call(client, params as Params<'reconcileConversationSubmission'>);
    case 'conversation.send':
      return requireMethod(client.sendConversationMessage, request.method).call(client, params as Params<'sendConversationMessage'>);
    case 'thread.list':
      return requireMethod(client.listThreadMessages, request.method).call(client, params as Params<'listThreadMessages'>);
    case 'message.list':
      return requireMethod(client.listConversationMessages, request.method).call(client, params as Params<'listConversationMessages'>);
    case 'message.update':
      return requireMethod(client.updateConversationMessage, request.method).call(
        client,
        params as Params<'updateConversationMessage'>,
      );
    case 'message.delete':
      return requireMethod(client.deleteConversationMessage, request.method).call(
        client,
        params as Params<'deleteConversationMessage'>,
      );
    case 'thread.reply':
      return requireMethod(client.replyInThread, request.method).call(client, params as Params<'replyInThread'>);
    case 'pin.add':
      return requireMethod(client.pinConversationMessage, request.method).call(client, params as Params<'pinConversationMessage'>);
    case 'pin.remove':
      return requireMethod(client.unpinConversationMessage, request.method).call(client, params as Params<'unpinConversationMessage'>);
    case 'pin.list':
      return requireMethod(client.listPins, request.method).call(client, params as Params<'listPins'>);
    case 'reaction.toggle':
      return requireMethod(client.toggleMessageReaction, request.method).call(
        client,
        params as Params<'toggleMessageReaction'>,
      );
    case 'reaction.list':
      return requireMethod(client.listMessageReactions, request.method).call(
        client,
        params as Params<'listMessageReactions'>,
      );
    case 'follow.set':
      return requireMethod(client.setConversationFollow, request.method).call(client, params as Params<'setConversationFollow'>);
    case 'follow.list':
      return requireMethod(client.listFollowedThreads, request.method).call(client);
    case 'mention.list':
      return requireMethod(client.listMentionNotifications, request.method).call(client, params as OptionalParams<'listMentionNotifications'>);
    case 'mention.read':
      return requireMethod(client.markMentionRead, request.method).call(client, params as Params<'markMentionRead'>);
    case 'conversation.approval.list':
      return requireMethod(client.listConversationApprovals, request.method).call(client, params as OptionalParams<'listConversationApprovals'>);
    case 'conversation.approval.decide':
      return requireMethod(client.decideConversationApproval, request.method).call(client, params as Params<'decideConversationApproval'>);
    case 'conversation.approval.reconcile':
      return requireMethod(client.reconcileConversationApproval, request.method).call(client, params as Params<'reconcileConversationApproval'>);
    case 'conversation.approval.audit.list':
      return requireMethod(client.listConversationApprovalAudit, request.method).call(client, params as Params<'listConversationApprovalAudit'>);
    case 'decision.list':
      return requireMethod(client.listDecisions, request.method).call(client, params as Params<'listDecisions'>);
    case 'decision.answer':
      return requireMethod(client.answerDecision, request.method).call(client, params as Params<'answerDecision'>);
    case 'decision.reconcile':
      return requireMethod(client.reconcileDecision, request.method).call(client, params as Params<'reconcileDecision'>);
    case 'codex.artifacts.synthesize':
      return requireMethod(client.synthesizeCodexArtifact, request.method).call(client, params as OptionalParams<'synthesizeCodexArtifact'>);
    case 'screen.status':
      return requireMethod(client.getScreenStatus, request.method).call(client, params as OptionalParams<'getScreenStatus'>);
    case 'screen.observe':
      return requireMethod(client.observeScreen, request.method).call(client, params as OptionalParams<'observeScreen'>);
    case 'screen.thumbnail':
      return requireMethod(client.getScreenThumbnail, request.method).call(client, params as OptionalParams<'getScreenThumbnail'>);
    case 'screen.lease.acquire':
      return requireMethod(client.acquireScreenLease, request.method).call(client, params as OptionalParams<'acquireScreenLease'>);
    case 'screen.lease.release':
      return requireMethod(client.releaseScreenLease, request.method).call(client, params as OptionalParams<'releaseScreenLease'>);
    default: throw new GatewayRpcRouterError(
      'unsupported_method',
      `Unsupported gateway method: ${request.method}`,
    );
  }
}
