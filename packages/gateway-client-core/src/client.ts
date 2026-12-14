// Gateway Client — High-level API Implementation
// Uses a Transport (WebSocket) to communicate with the gateway.

import type {
  Transport,
  GatewayClient,
  ConnectionState,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  SessionId,
  SessionCreateResult,
  SessionHistoryResult,
  SessionSendResult,
  SessionRewindResult,
  AgentSummary,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  RoomSendResult,
  McpCatalogResult,
  McpServerSummary,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  McpCostEstimate,
  McpCostCapLimits,
  SpendApprovalRequest,
  SpendApprovalResponse,
  SessionSummary,
  GatewayEventName,
  ServerRequestMethod,
} from './transport.js';

import type {
  SessionCreateParams,
  SessionListParams,
  RuntimeConfigSetParams,
  RuntimeConfigSetResult,
  RuntimePromptSubmitParams,
  RuntimeSessionInterruptParams,
  RuntimeSessionPatchParams,
  RuntimeSessionPatchResult,
  SessionHistoryParams,
  SessionSendParams,
  SessionRewindParams,
  MessageReactParams,
  MessageReactResult,
  AgentListParams,
  AgentListResult,
  AgentCreateParams,
  AgentUpdateParams,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  RoomSendParams,
  RoomHistoryParams,
  RoomHistoryResult,
  McpCatalogParams,
  McpOAuthCallbackParams,
  McpOAuthCallbackResult,
  McpOAuthPollParams,
  McpOAuthPollResult,
  McpOAuthStartParams,
  McpOAuthStartResult,
  McpServersAddParams,
  McpServersRemoveParams,
  McpServersRemoveResult,
  McpServersTestParams,
  McpServersTestResult,
  McpServersToggleParams,
  McpServersToggleResult,
  McpServersUpdateParams,
  GatewayOAuthCallbackParams,
  GatewayOAuthCallbackResult,
  GatewayOAuthPollParams,
  GatewayOAuthPollResult,
  GatewayOAuthProvidersResult,
  GatewayOAuthStartParams,
  GatewayOAuthStartResult,
  UploadCancelParams,
  UploadChunkParams,
  UploadChunkResult,
  UploadCompleteParams,
  UploadCompleteResult,
  UploadStartParams,
  UploadStartResult,
  MailListResult,
  MailSendParams,
  MailStatusResult,
  VoiceStatusResult,
  VoiceSynthesizeParams,
  VoiceTranscribeParams,
  DesignExportFormatsResult,
  DesignExportRequest,
  DesignExportResult,
  CanvasDocumentReadParams,
  CanvasDocumentReadResult,
  CanvasDocumentWriteParams,
  CanvasDocumentWriteResult,
  CanvasDocumentGenerateParams,
  CanvasDocumentGenerateResult,
  ConversationCreateParams,
  ConversationCreateResult,
  ConversationDmParams,
  ConversationDmResult,
  ConversationGetParams,
  ConversationGetResult,
  ConversationJoinParams,
  ConversationJoinResult,
  ConversationLeaveParams,
  ConversationMemberAddParams,
  ConversationMemberRemoveParams,
  ConversationMemberResult,
  ConversationMemberUpdateParams,
  ConversationPresenceSetParams,
  ConversationPresenceSetResult,
  ConversationReadParams,
  ConversationReadResult,
  ConversationRealtimeStateResult,
  ConversationRemovalResult,
  ConversationThreadReadParams,
  ConversationThreadReadResult,
  ConversationListResult,
  ConversationSendWireParams,
  ConversationSendWireResult,
} from './protocol.js';

// ============================================================================
// Gateway Client Implementation
// ============================================================================

export class GatewayClientImpl implements GatewayClient {
  readonly #transport: Transport;
  #readyPromise: Promise<GatewayReadyPayload> | null = null;
  #readyResolver: ((value: GatewayReadyPayload) => void) | null = null;
  #capabilitiesCache: GatewayCapabilitiesResult | null = null;

  constructor(transport: Transport) {
    this.#transport = transport;

    // Listen for gateway.ready event
    this.#transport.on('gateway.ready', (payload) => {
      if (this.#readyResolver) {
        this.#readyResolver(payload as GatewayReadyPayload);
        this.#readyResolver = null;
      }
    });
  }

  get state(): ConnectionState {
    return this.#transport.state;
  }

  async connect(): Promise<void> {
    await this.#transport.connect();
  }

  async disconnect(): Promise<void> {
    await this.#transport.disconnect();
    this.#readyPromise = null;
    this.#readyResolver = null;
    this.#capabilitiesCache = null;
  }

  async waitUntilReady(): Promise<GatewayReadyPayload> {
    if (this.#readyPromise) {
      return this.#readyPromise;
    }

    this.#readyPromise = new Promise((resolve) => {
      this.#readyResolver = resolve;

      // Timeout after 30 seconds
      setTimeout(() => {
        if (this.#readyResolver) {
          this.#readyResolver = null;
          this.#readyPromise = null;
          // The socket is already connected and calls work; a slow host that
          // has not announced itself yet must not hang initialization forever.
          resolve(null as unknown as GatewayReadyPayload);
        }
      }, 30_000);
    });

    return this.#readyPromise;
  }

  async getCapabilities(): Promise<GatewayCapabilitiesResult> {
    if (this.#capabilitiesCache) {
      return this.#capabilitiesCache;
    }

    const result = await this.#transport.call('gateway.capabilities', {});
    this.#capabilitiesCache = result as GatewayCapabilitiesResult;
    return this.#capabilitiesCache;
  }

  // Event handling (delegates to transport)
  on(name: GatewayEventName, handler: (payload: unknown) => void): () => void {
    return this.#transport.on(name, handler);
  }

  onServerRequest(
    method: ServerRequestMethod,
    handler: (params: unknown) => Promise<unknown>
  ): () => void {
    return this.#transport.onServerRequest(method, handler);
  }

  async notify(method: string, params: unknown): Promise<void> {
    return this.#transport.notify(method, params);
  }

  // ============================================================================
  // Session Methods
  // ============================================================================

  async createSession(params: SessionCreateParams): Promise<SessionCreateResult> {
    return this.#transport.call('session.create', { replayMode: 'none', ...params });
  }

  async listSessions(params?: SessionListParams): Promise<{ sessions: readonly SessionSummary[]; total: number }> {
    return this.#transport.call('session.list', params ?? {});
  }

  /** Activates a session on the socket so its ready/runtime/hydrate frames replay. */
  async subscribeSession(params: { sessionId: SessionId; replayMode?: 'none' | 'state' | 'full' }): Promise<{ sessionId: string; replayMode: string }> {
    return this.#transport.call('subscribe', {
      sessionId: params.sessionId,
      replayMode: params.replayMode ?? 'full',
    });
  }

  async getSessionHistory(params: SessionHistoryParams): Promise<SessionHistoryResult> {
    return this.#transport.call('chat.history', params);
  }

  async getSessionsUsage(
    params: import('./protocol.js').SessionsUsageParams,
  ): Promise<import('./protocol.js').SessionsUsageResult> {
    return this.#transport.call('sessions.usage', params);
  }

  async sendMessage(params: SessionSendParams): Promise<SessionSendResult> {
    return this.#transport.call('chat.send', params);
  }

  async closeSession(sessionId: SessionId): Promise<void> {
    await this.#transport.call('session.close', { sessionId });
  }

  async deleteSession(sessionId: SessionId): Promise<void> {
    await this.#transport.call('session.delete', { sessionId });
  }

  async rewindSession(params: SessionRewindParams): Promise<SessionRewindResult> {
    return this.#transport.call('session.rewind', params);
  }

  // ============================================================================
  // Agent/Bot Methods
  // ============================================================================

  async listAgents(params?: AgentListParams): Promise<AgentListResult> {
    return this.#transport.call('agents.list', params ?? {});
  }

  async createAgent(params: AgentCreateParams): Promise<AgentSummary> {
    return this.#transport.call('agents.create', params);
  }

  async updateAgent(params: AgentUpdateParams): Promise<AgentSummary> {
    return this.#transport.call('agents.update', params);
  }

  // ============================================================================
  // Group/Room Methods
  // ============================================================================

  async createGroup(params: GroupCreateParams): Promise<GroupCreateResult> {
    return this.#transport.call('sessions.groups.create', params);
  }

  async listGroups(params?: GroupListParams): Promise<GroupListResult> {
    return this.#transport.call('sessions.groups.list', params ?? {});
  }

  async updateGroup(params: GroupUpdateParams): Promise<GroupSummary> {
    return this.#transport.call('sessions.groups.update', params);
  }

  async setGroupLeader(params: GroupSetLeaderParams): Promise<GroupSummary> {
    return this.#transport.call('sessions.groups.update', {
      groupId: params.groupId,
      leaderSessionId: params.leaderSessionId,
    });
  }

  async deleteGroup(params: GroupDeleteParams): Promise<void> {
    await this.#transport.call('sessions.groups.delete', params);
  }

  /**
   * Sends a message to a room. The host resolves the room's routing policy
   * and decides who answers - the client never fans out on its own.
   */
  async sendRoomMessage(params: RoomSendParams): Promise<RoomSendResult> {
    return this.#transport.call('room.send', params);
  }

  /**
   * Reads the room's own transcript. The host keeps what the room said, so a
   * surface that opens the room reads the conversation instead of an empty
   * screen.
   */
  async getRoomHistory(params: RoomHistoryParams): Promise<RoomHistoryResult> {
    return this.#transport.call('room.history', params);
  }

  // ============================================================================
  // MCP Methods
  // ============================================================================

  async getMcpCatalog(params?: McpCatalogParams): Promise<McpCatalogResult> {
    return this.#transport.call('mcp.catalog', params ?? {});
  }

  async listMcpServers(): Promise<McpCatalogResult> {
    return this.#transport.call('mcp.servers.list', {});
  }

  async addMcpServer(params: McpServersAddParams): Promise<McpServerSummary> {
    return this.#transport.call('mcp.servers.add', params);
  }

  async updateMcpServer(params: McpServersUpdateParams): Promise<McpServerSummary> {
    return this.#transport.call('mcp.servers.update', params);
  }

  async removeMcpServer(params: McpServersRemoveParams): Promise<McpServersRemoveResult> {
    return this.#transport.call('mcp.servers.remove', params);
  }

  async toggleMcpServer(params: McpServersToggleParams): Promise<McpServersToggleResult> {
    return this.#transport.call('mcp.servers.toggle', params);
  }

  async testMcpServer(params: McpServersTestParams): Promise<McpServersTestResult> {
    return this.#transport.call('mcp.servers.test', params);
  }

  async startMcpOAuth(params: McpOAuthStartParams): Promise<McpOAuthStartResult> {
    return this.#transport.call('mcp.servers.oauth.start', params);
  }

  async pollMcpOAuth(params: McpOAuthPollParams): Promise<McpOAuthPollResult> {
    return this.#transport.call('mcp.servers.oauth.poll', params);
  }

  async callbackMcpOAuth(params: McpOAuthCallbackParams): Promise<McpOAuthCallbackResult> {
    return this.#transport.call('mcp.servers.oauth.callback', params);
  }

  async cancelMcpOAuth(
    params: McpOAuthPollParams,
  ): Promise<{ ok: boolean; sessionId: string; serverId: string; status: string }> {
    return this.#transport.call('mcp.servers.oauth.cancel', params);
  }

  // ============================================================================
  // Provider OAuth Methods
  // ============================================================================

  async listOAuthProviders(): Promise<GatewayOAuthProvidersResult> {
    return this.#transport.call('oauth.providers', {});
  }

  async startOAuth(params: GatewayOAuthStartParams): Promise<GatewayOAuthStartResult> {
    return this.#transport.call('oauth.start', params);
  }

  async pollOAuth(params: GatewayOAuthPollParams): Promise<GatewayOAuthPollResult> {
    return this.#transport.call('oauth.poll', params);
  }

  async callbackOAuth(params: GatewayOAuthCallbackParams): Promise<GatewayOAuthCallbackResult> {
    return this.#transport.call('oauth.callback', params);
  }

  async cancelOAuth(
    params: GatewayOAuthPollParams,
  ): Promise<{ ok: boolean; sessionId: string; providerId: string; status: string }> {
    return this.#transport.call('oauth.cancel', params);
  }

  async disconnectOAuthProvider(providerId: string): Promise<{ ok: boolean; providerId: string }> {
    return this.#transport.call('oauth.disconnect', { providerId });
  }

  // ============================================================================
  // Upload Methods
  // ============================================================================

  async startUpload(params: UploadStartParams): Promise<UploadStartResult> {
    return this.#transport.call('upload.start', params);
  }

  async sendUploadChunk(params: UploadChunkParams): Promise<UploadChunkResult> {
    return this.#transport.call('upload.chunk', params);
  }

  async completeUpload(params: UploadCompleteParams): Promise<UploadCompleteResult> {
    return this.#transport.call('upload.complete', params);
  }

  async cancelUpload(params: UploadCancelParams): Promise<{ ok: boolean; uploadId: string; status: string }> {
    return this.#transport.call('upload.cancel', params);
  }

  async getUploadStatus(uploadId: string): Promise<Record<string, unknown>> {
    return this.#transport.call('upload.status', { uploadId });
  }

  // ============================================================================
  // Mail Methods
  // ============================================================================

  async getMailStatus(): Promise<MailStatusResult> {
    return this.#transport.call('mail.status', {});
  }

  async getMailReadIds(): Promise<{ readIds: readonly string[] }> {
    return this.#transport.call('mail.readIds', {});
  }

  async markMailRead(mailId: string): Promise<{ ok: boolean; mailId: string; readIds: readonly string[] }> {
    return this.#transport.call('mail.markRead', { mailId });
  }

  async listMailMessages(limit?: number): Promise<MailListResult> {
    return this.#transport.call('mail.list', limit ? { limit } : {});
  }

  async sendMailMessage(params: MailSendParams): Promise<{ ok: boolean; messageId: string }> {
    return this.#transport.call('mail.send', params);
  }

  // ============================================================================
  // Voice Methods
  // ============================================================================

  async getVoiceStatus(): Promise<VoiceStatusResult> {
    return this.#transport.call('voice.status', {});
  }

  async setVoiceTtsLease(
    lease: string,
    active: boolean,
  ): Promise<{ ok: boolean; lease: string; active: boolean; activeLeases: readonly string[] }> {
    return this.#transport.call('voice.ttsLease', { lease, active });
  }

  async setVoiceWake(params: {
    status?: 'idle' | 'listening' | 'processing' | 'error';
    transcript?: string;
  }): Promise<{ ok: boolean; wakeStatus: string; transcript: string }> {
    return this.#transport.call('voice.wake', params);
  }

  async transcribeVoice(
    params: VoiceTranscribeParams,
  ): Promise<{ ok: boolean; text: string; segments: readonly unknown[]; provider: string }> {
    return this.#transport.call('voice.transcribe', params);
  }

  async synthesizeVoice(
    params: VoiceSynthesizeParams,
  ): Promise<{ ok: boolean; contentType: string; audioBase64: string | null; sourceUrl: string | null; provider: string }> {
    return this.#transport.call('voice.synthesize', params);
  }

  // ============================================================================
  // Approval Methods
  // ============================================================================

  async listApprovals(params?: ApprovalListParams): Promise<ApprovalListResult> {
    return this.#transport.call('approval.list', params ?? {});
  }

  async resolveApproval(params: ApprovalResolveParams): Promise<ApprovalResolveResult> {
    return this.#transport.call('approval.resolve', params);
  }

  // ============================================================================
  // Spend/Cost Approval Methods
  // ============================================================================

  async requestSpendApproval(request: SpendApprovalRequest): Promise<SpendApprovalResponse> {
    return this.#transport.call('mcp.spend.approve', request);
  }

  async getSpendApprovalStatus(requestId: string): Promise<SpendApprovalResponse | null> {
    return this.#transport.call('mcp.spend.status', { requestId });
  }

  // ============================================================================
  // MCP Cost Cap Methods
  // ============================================================================

  async getCostCapLimits(): Promise<McpCostCapLimits> {
    return this.#transport.call('mcp.cost.cap.get', {});
  }

  async setCostCapLimits(limits: Partial<McpCostCapLimits>): Promise<McpCostCapLimits> {
    return this.#transport.call('mcp.cost.cap.set', limits);
  }

  async estimateToolCost(serverId: string, toolName: string, args: Record<string, unknown>): Promise<McpCostEstimate> {
    return this.#transport.call('mcp.cost.estimate', { serverId, toolName, args });
  }

  // ============================================================================
  // Runtime Control Methods
  // ============================================================================
  // The Gateway control socket is the host's own surface (see
  // src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.ts).
  // These four methods are the only place the camelCase → snake_case
  // translation happens: the desktop asks in TypeScript, the wire stays
  // exactly what the Gateway serves.

  /**
   * Writes a GLOBAL Gateway setting (`config.set`, patches the config file).
   *
   * Wire keys the Gateway accepts today: `model` (value
   * `<model> --provider <provider>`) and `reasoning` (effort level).
   * Global means global — the handler ignores any session id. Per-session
   * writes go through {@link GatewayClientImpl.patchSession}.
   */
  async setRuntimeConfig(params: RuntimeConfigSetParams): Promise<RuntimeConfigSetResult> {
    return this.#transport.call('config.set', {
      ...(params.sessionId ? { session_id: params.sessionId } : {}),
      key: params.key,
      value: params.value,
    });
  }

  async patchSession(params: RuntimeSessionPatchParams): Promise<RuntimeSessionPatchResult> {
    return this.#transport.call('session.patch', {
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      ...(params.label !== undefined ? { label: params.label } : {}),
      ...(params.workspaceHint !== undefined ? { workspaceHint: params.workspaceHint } : {}),
      ...(params.pinned !== undefined ? { pinned: params.pinned } : {}),
      ...(params.modelProfile !== undefined ? { modelProfile: params.modelProfile } : {}),
    });
  }

  async submitPrompt(params: RuntimePromptSubmitParams): Promise<SessionSendResult> {
    return this.#transport.call('chat.send', {
      sessionId: params.sessionId,
      message: params.message,
      platform: params.platform ?? 'desktop',
      ...(params.attachments && params.attachments.length > 0
        ? { attachments: params.attachments }
        : {}),
    });
  }

  async interruptSession(params: RuntimeSessionInterruptParams): Promise<void> {
    await this.#transport.call('chat.abort', {
      sessionId: params.sessionId,
    });
  }

  // ============================================================================
  // Conversation / Threads / Pins / Follows / Reconciliation Methods
  // ============================================================================

  async listConversations(params?: { readonly spaceId?: string }): Promise<ConversationListResult> {
    return this.#transport.call('conversation.list', params ?? {});
  }

  async createConversation(params: ConversationCreateParams): Promise<ConversationCreateResult> {
    return this.#transport.call('conversation.create', params);
  }

  async createOrGetDm(params: ConversationDmParams): Promise<ConversationDmResult> {
    return this.#transport.call('conversation.dm', params);
  }

  async getConversation(params: ConversationGetParams): Promise<ConversationGetResult> {
    return this.#transport.call('conversation.get', params);
  }

  async joinConversation(params: ConversationJoinParams): Promise<ConversationJoinResult> {
    return this.#transport.call('conversation.join', params);
  }

  async leaveConversation(params: ConversationLeaveParams): Promise<ConversationRemovalResult> {
    return this.#transport.call('conversation.leave', params);
  }

  async addConversationMember(params: ConversationMemberAddParams): Promise<ConversationMemberResult> {
    return this.#transport.call('conversation.members.add', params);
  }

  async removeConversationMember(params: ConversationMemberRemoveParams): Promise<ConversationRemovalResult> {
    return this.#transport.call('conversation.members.remove', params);
  }

  async updateConversationMember(params: ConversationMemberUpdateParams): Promise<ConversationMemberResult> {
    return this.#transport.call('conversation.members.update', params);
  }

  async getConversationRealtimeState(): Promise<ConversationRealtimeStateResult> {
    return this.#transport.call('conversation.realtime.state', {});
  }

  async markConversationRead(params: ConversationReadParams): Promise<ConversationReadResult> {
    return this.#transport.call('conversation.read', params);
  }

  async markConversationThreadRead(params: ConversationThreadReadParams): Promise<ConversationThreadReadResult> {
    return this.#transport.call('conversation.thread.read', params);
  }

  async setConversationPresence(params: ConversationPresenceSetParams): Promise<ConversationPresenceSetResult> {
    return this.#transport.call('conversation.presence.set', params);
  }

  async reconcileConversationSubmission(params: {
    readonly clientId: string;
  }): Promise<import('./protocol.js').HostSubmissionReconciliationResult> {
    return this.#transport.call('conversation.reconcile', params);
  }

  async sendConversationMessage(
    params: ConversationSendWireParams,
  ): Promise<ConversationSendWireResult> {
    return this.#transport.call('conversation.send', params);
  }

  async listThreadMessages(params: {
    readonly conversationId: string;
    readonly rootMessageId: string;
  }): Promise<{ readonly messages: readonly Record<string, unknown>[] }> {
    return this.#transport.call('thread.list', params);
  }

  async listConversationMessages(params: {
    readonly conversationId: string;
  }): Promise<{ readonly messages: readonly Record<string, unknown>[] }> {
    return this.#transport.call('message.list', params);
  }

  async updateConversation(params: {
    readonly conversationId: string;
    readonly name?: string;
    readonly topic?: string;
    readonly visibility?: 'public' | 'private' | 'role_restricted' | 'user_only';
    readonly categoryId?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultView?: import('./protocol.js').ChannelViewMode;
    readonly position?: number;
    readonly syncPermissions?: boolean;
    readonly slowmodeSeconds?: number;
    readonly archivedAt?: number | null;
  }): Promise<{ readonly conversation: import('./protocol.js').Channel }> {
    return this.#transport.call('conversation.update', params);
  }

  async listCategories(params?: { readonly spaceId?: string }): Promise<import('./protocol.js').CategoryListResult> {
    return this.#transport.call('category.list', params ?? {});
  }

  async createCategory(
    params: import('./protocol.js').CategoryCreateParams,
  ): Promise<{ readonly category: import('./protocol.js').ConversationCategory }> {
    return this.#transport.call('category.create', params);
  }

  async updateCategory(
    params: import('./protocol.js').CategoryUpdateParams,
  ): Promise<{ readonly category: import('./protocol.js').ConversationCategory }> {
    return this.#transport.call('category.update', params);
  }

  async deleteCategory(
    params: import('./protocol.js').CategoryDeleteParams,
  ): Promise<{ readonly ok: boolean; readonly categoryId: string }> {
    return this.#transport.call('category.delete', params);
  }

  async listPermissionOverrides(
    params: import('./protocol.js').PermissionListParams,
  ): Promise<import('./protocol.js').PermissionListResult> {
    return this.#transport.call('permission.list', params);
  }

  async setPermissionOverride(
    params: import('./protocol.js').PermissionSetParams,
  ): Promise<{ readonly override: import('./protocol.js').PermissionOverride }> {
    return this.#transport.call('permission.set', params);
  }

  async deletePermissionOverride(
    params: import('./protocol.js').PermissionDeleteParams,
  ): Promise<{ readonly ok: boolean }> {
    return this.#transport.call('permission.delete', params);
  }

  async listSpaces(): Promise<{ readonly spaces: readonly import('./protocol.js').ConversationSpace[] }> {
    return this.#transport.call('space.list', {});
  }

  async createSpace(
    params: import('./protocol.js').SpaceCreateParams,
  ): Promise<{ readonly space: import('./protocol.js').ConversationSpace }> {
    return this.#transport.call('space.create', params);
  }

  async updateSpace(
    params: import('./protocol.js').SpaceUpdateParams,
  ): Promise<{ readonly space: import('./protocol.js').ConversationSpace }> {
    return this.#transport.call('space.update', params);
  }

  async deleteSpace(params: {
    readonly spaceId: string;
  }): Promise<{ readonly deleted: boolean; readonly spaceId: string }> {
    return this.#transport.call('space.delete', params);
  }

  async listSpaceMembers(params?: {
    readonly spaceId?: string;
  }): Promise<{ readonly members: readonly import('./protocol.js').SpaceMember[] }> {
    return this.#transport.call('space.members.list', params ?? {});
  }

  async updateSpaceMemberRole(params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
    readonly role: import('./protocol.js').ConversationMemberRole;
  }): Promise<{ readonly member: import('./protocol.js').SpaceMember }> {
    return this.#transport.call('space.members.updateRole', params);
  }

  async removeSpaceMember(params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
  }): Promise<{ readonly removed: boolean }> {
    return this.#transport.call('space.members.remove', params);
  }

  async pingSpacePeer(params: {
    readonly spaceId: string;
    readonly memberId: string;
  }): Promise<{ readonly ping: import('./protocol.js').FederatedPeerPingResult }> {
    return this.#transport.call('space.peer.ping', params);
  }

  async listTransportEndpoints(params?: {
    readonly spaceId?: string;
    readonly customEndpoint?: string | null;
  }): Promise<{ readonly endpoints: readonly import('./protocol.js').HostEndpointCandidate[] }> {
    return this.#transport.call('transport.endpoints.list', params ?? {});
  }

  async listSpaceInvites(params?: {
    readonly spaceId?: string;
  }): Promise<{ readonly invites: readonly import('./protocol.js').SpaceInvite[] }> {
    return this.#transport.call('invite.list', params ?? {});
  }

  async createSpaceInvite(
    params: import('./protocol.js').SpaceInviteCreateParams,
  ): Promise<{ readonly invite: import('./protocol.js').SpaceInvite }> {
    return this.#transport.call('invite.create', params);
  }

  async revokeSpaceInvite(params: { readonly code: string }): Promise<{ readonly ok: boolean }> {
    return this.#transport.call('invite.revoke', params);
  }

  async acceptSpaceInvite(
    params: import('./protocol.js').SpaceInviteAcceptParams,
  ): Promise<{ readonly space: import('./protocol.js').ConversationSpace; readonly invite: import('./protocol.js').SpaceInvite }> {
    return this.#transport.call('invite.accept', params);
  }

  async setConversationTyping(params: {
    readonly conversationId: string;
    readonly active: boolean;
    readonly threadId?: string | null;
  }): Promise<{ readonly event: Record<string, unknown> }> {
    return this.#transport.call('conversation.typing.set', params);
  }

  async updateConversationMessage(params: {
    readonly conversationId: string;
    readonly messageId: string;
    readonly body: string;
  }): Promise<{ readonly message: Record<string, unknown> }> {
    return this.#transport.call('message.update', params);
  }

  async deleteConversationMessage(params: {
    readonly conversationId: string;
    readonly messageId: string;
  }): Promise<{ readonly deleted: boolean; readonly messageId: string }> {
    return this.#transport.call('message.delete', params);
  }

  async replyInThread(params: {
    readonly conversationId: string;
    readonly rootMessageId: string;
    readonly body: string;
  }): Promise<{ readonly message: Record<string, unknown> }> {
    return this.#transport.call('thread.reply', params);
  }

  async pinConversationMessage(params: {
    readonly conversationId: string;
    readonly messageId: string;
  }): Promise<{ readonly pin: Record<string, unknown> }> {
    return this.#transport.call('pin.add', params);
  }

  async unpinConversationMessage(params: {
    readonly conversationId: string;
    readonly messageId: string;
  }): Promise<{ readonly removed: boolean }> {
    return this.#transport.call('pin.remove', params);
  }

  async listPins(params: {
    readonly conversationId: string;
  }): Promise<{ readonly pins: readonly Record<string, unknown>[] }> {
    return this.#transport.call('pin.list', params);
  }

  async toggleMessageReaction(params: {
    readonly conversationId: string;
    readonly messageId: string;
    readonly emoji: string;
  }): Promise<{
    readonly reacted: boolean;
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }> {
    return this.#transport.call('reaction.toggle', params);
  }

  async listMessageReactions(params: {
    readonly conversationId: string;
  }): Promise<{
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }> {
    return this.#transport.call('reaction.list', params);
  }

  /**
   * React to one persisted chat message. Unlike the conversation
   * `reaction.toggle` family, this addresses a transcript row (or the newest
   * row of a given role) and returns the authoritative reaction list.
   */
  async reactToMessage(params: MessageReactParams): Promise<MessageReactResult> {
    return this.#transport.call('message.react', params);
  }

  async setConversationFollow(params: {
    readonly conversationId: string;
    readonly threadId?: string | null;
    readonly follow: boolean;
  }): Promise<Record<string, unknown>> {
    return this.#transport.call('follow.set', params);
  }

  async listFollowedThreads(): Promise<{ readonly threads: readonly Record<string, unknown>[] }> {
    return this.#transport.call('follow.list', {});
  }

  async listMentionNotifications(params?: {
    readonly unreadOnly?: boolean;
  }): Promise<{ readonly notifications: readonly Record<string, unknown>[] }> {
    return this.#transport.call('mention.list', params ?? {});
  }

  async markMentionRead(params: {
    readonly notificationId: string;
  }): Promise<{ readonly ok: boolean; readonly notificationId: string }> {
    return this.#transport.call('mention.read', params);
  }

  async listConversationApprovals(params: {
    readonly conversationId: string;
    readonly surface?: string;
  }): Promise<{
    readonly approvals: readonly Record<string, unknown>[];
    readonly presentations?: readonly Record<string, unknown>[];
  }> {
    return this.#transport.call('conversation.approval.list', params);
  }

  async decideConversationApproval(params: {
    readonly approvalId: string;
    readonly decision: 'approve' | 'reject';
    readonly idempotencyKey?: string;
  }): Promise<{ readonly approval: Record<string, unknown> }> {
    return this.#transport.call('conversation.approval.decide', params);
  }

  async reconcileConversationApproval(params: {
    readonly approvalId: string;
    readonly outcome: 'succeeded' | 'failed';
    readonly error?: string;
  }): Promise<{ readonly approval: Record<string, unknown> }> {
    return this.#transport.call('conversation.approval.reconcile', params);
  }

  async listConversationApprovalAudit(params: {
    readonly approvalId: string;
  }): Promise<{ readonly audit: readonly Record<string, unknown>[] }> {
    return this.#transport.call('conversation.approval.audit.list', params);
  }

  async listDecisions(params?: {
    readonly conversationId?: string;
    readonly groupKey?: string;
  }): Promise<{ readonly decisions: readonly Record<string, unknown>[] }> {
    return this.#transport.call('decision.list', params ?? {});
  }

  async answerDecision(params: {
    readonly decisionId: string;
    readonly revision: number;
    readonly answers: readonly {
      readonly questionId: string;
      readonly selectedOptionIds: readonly string[];
      readonly writeInText?: string;
    }[];
    readonly deny?: boolean;
  }): Promise<{ readonly decision: Record<string, unknown> }> {
    return this.#transport.call('decision.answer', params);
  }

  async reconcileDecision(params: {
    readonly decisionId: string;
    readonly outcome: 'completed' | 'failed';
    readonly evidence: string;
  }): Promise<{ readonly decision: Record<string, unknown> }> {
    return this.#transport.call('decision.reconcile', params);
  }

  // ============================================================================
  // Design Export Methods
  // ============================================================================

  async listDesignFormats(): Promise<DesignExportFormatsResult> {
    return this.#transport.call('design.formats', {});
  }

  async exportDesign(params: DesignExportRequest): Promise<DesignExportResult> {
    return this.#transport.call('design.export', params);
  }

  // ============================================================================
  // Studio Canvas Document Methods
  // ============================================================================

  async readCanvasDocument(params: CanvasDocumentReadParams): Promise<CanvasDocumentReadResult> {
    return this.#transport.call('canvas.document.read', params);
  }

  async writeCanvasDocument(params: CanvasDocumentWriteParams): Promise<CanvasDocumentWriteResult> {
    return this.#transport.call('canvas.document.write', params);
  }

  async generateCanvasDocument(params: CanvasDocumentGenerateParams): Promise<CanvasDocumentGenerateResult> {
    return this.#transport.call('canvas.document.generate', params);
  }

  // ============================================================================
  // Cockpit Parity Methods (Branches, Workboard, Devices, Updates, Meetings)
  // ============================================================================

  async listSessionBranches(
    sessionKey: string,
  ): Promise<import('./protocol.js').SessionBranchesListResult> {
    return this.#transport.call('session.branches.list', { sessionKey });
  }

  async switchSessionBranch(
    params: import('./protocol.js').SessionBranchSwitchParams,
  ): Promise<import('./protocol.js').SessionBranchSwitchResult> {
    return this.#transport.call('session.branches.switch', params);
  }

  async getWorkboard(
    sessionKey: string,
  ): Promise<import('./protocol.js').WorkboardSnapshotResult> {
    return this.#transport.call('board.get', { sessionKey });
  }

  async updateWorkboard(
    params: import('./protocol.js').WorkboardUpdateParams,
  ): Promise<import('./protocol.js').WorkboardSnapshotResult> {
    return this.#transport.call('board.update', params);
  }

  async runWorkboardAction(
    params: import('./protocol.js').WorkboardActionParams,
  ): Promise<{ ok: boolean; action: string; board: import('./protocol.js').WorkboardSnapshotResult }> {
    return this.#transport.call('board.action', params);
  }

  async listDevices(): Promise<import('./protocol.js').DevicePairListResult> {
    return this.#transport.call('device.pair.list', {});
  }

  async approveDevicePairing(
    requestId: string,
  ): Promise<{ requestId: string; device: import('./protocol.js').PairedDeviceSummary }> {
    return this.#transport.call('device.pair.approve', { requestId });
  }

  async rejectDevicePairing(
    requestId: string,
  ): Promise<{ requestId: string; deviceId: string; rejected: boolean }> {
    return this.#transport.call('device.pair.reject', { requestId });
  }

  async removeDevice(deviceId: string): Promise<{ deviceId: string; removed: boolean }> {
    return this.#transport.call('device.pair.remove', { deviceId });
  }

  async renameDevice(
    deviceId: string,
    label: string,
  ): Promise<{ deviceId: string; label: string }> {
    return this.#transport.call('device.pair.rename', { deviceId, label });
  }

  async rotateDeviceToken(params: {
    deviceId: string;
    role?: string;
    scopes?: readonly string[];
  }): Promise<import('./protocol.js').DeviceTokenRotateResult> {
    return this.#transport.call('device.token.rotate', params);
  }

  async revokeDeviceToken(params: {
    deviceId: string;
    role?: string;
  }): Promise<{ deviceId: string; role: string; revokedAtMs: number }> {
    return this.#transport.call('device.token.revoke', params);
  }

  async getUpdateStatus(): Promise<import('./protocol.js').UpdateStatusResult> {
    return this.#transport.call('update.status', {});
  }

  async checkUpdate(
    channel?: 'stable' | 'extended-stable' | 'beta' | 'dev',
  ): Promise<import('./protocol.js').UpdateStatusResult> {
    return this.#transport.call('update.check', channel ? { channel } : {});
  }

  async runUpdate(params?: {
    channel?: 'stable' | 'extended-stable' | 'beta' | 'dev';
    targetVersion?: string;
  }): Promise<import('./protocol.js').UpdateStatusResult> {
    return this.#transport.call('update.run', params ?? {});
  }

  async getMeetingStatus(): Promise<import('./protocol.js').MeetingStatusResult> {
    return this.#transport.call('meeting.status', {});
  }

  async listMeetingSessions(): Promise<{
    sessions: readonly import('./protocol.js').MeetingSessionSummary[];
  }> {
    return this.#transport.call('meeting.sessions.list', {});
  }

  async setupMeetingProvider(
    params: import('./protocol.js').MeetingSetupParams,
  ): Promise<import('./protocol.js').MeetingProviderSetupResult> {
    return this.#transport.call('meeting.setup', params);
  }

  async joinMeeting(
    params: import('./protocol.js').MeetingJoinParams,
  ): Promise<{ ok: boolean; session: import('./protocol.js').MeetingSessionSummary }> {
    return this.#transport.call('meeting.join', params);
  }

  async leaveMeeting(
    sessionId: string,
  ): Promise<{ ok: boolean; session: import('./protocol.js').MeetingSessionSummary }> {
    return this.#transport.call('meeting.leave', { sessionId });
  }

  async getMeetingTranscript(
    sessionId: string,
    sinceIndex?: number,
  ): Promise<import('./protocol.js').MeetingTranscriptResult> {
    return this.#transport.call('meeting.transcript', {
      sessionId,
      ...(typeof sinceIndex === 'number' ? { sinceIndex } : {}),
    });
  }

  // ============================================================================
  // MNEMOS Codex Methods
  // ============================================================================

  async listCodices(): Promise<{
    codices: readonly import('./protocol.js').CodexWorkspaceSummary[];
  }> {
    return this.#transport.call('codex.list', {});
  }

  async createCodex(
    params: import('./protocol.js').CodexCreateParams,
  ): Promise<{ codex: import('./protocol.js').CodexWorkspaceSummary }> {
    return this.#transport.call('codex.create', params);
  }

  async getCodex(codexId: string): Promise<import('./protocol.js').CodexGetResult> {
    return this.#transport.call('codex.get', { codexId });
  }

  async updateCodex(
    params: import('./protocol.js').CodexUpdateParams,
  ): Promise<{ codex: import('./protocol.js').CodexWorkspaceSummary }> {
    return this.#transport.call('codex.update', params);
  }

  async deleteCodex(
    codexId: string,
  ): Promise<{ ok: boolean; deleted: boolean; codexId: string }> {
    return this.#transport.call('codex.delete', { codexId });
  }

  async listCodexModels(): Promise<{
    models: readonly import('./protocol.js').CodexModelDescriptor[];
  }> {
    return this.#transport.call('codex.models.list', {});
  }

  async listCodexSources(params: {
    codexId: string;
    activeOnly?: boolean;
  }): Promise<{ sources: readonly import('./protocol.js').CodexSourceRecord[] }> {
    return this.#transport.call('codex.sources.list', params);
  }

  async getCodexSource(
    sourceId: string,
  ): Promise<{ source: import('./protocol.js').CodexSourceRecord }> {
    return this.#transport.call('codex.sources.get', { sourceId });
  }

  async addCodexSource(
    params: import('./protocol.js').CodexAddSourceParams,
  ): Promise<{ source: import('./protocol.js').CodexSourceRecord }> {
    return this.#transport.call('codex.sources.add', params);
  }

  async toggleCodexSource(
    params: import('./protocol.js').CodexToggleSourceParams,
  ): Promise<{ ok: boolean; sourceId: string; codexId: string; active: boolean }> {
    return this.#transport.call('codex.sources.toggle', params);
  }

  async deleteCodexSource(params: {
    codexId?: string;
    sourceId: string;
  }): Promise<{ ok: boolean; sourceId: string; codexId: string }> {
    return this.#transport.call('codex.sources.delete', params);
  }

  async queryCodex(
    params: import('./protocol.js').CodexQueryParams,
  ): Promise<import('./protocol.js').CodexQueryResult> {
    return this.#transport.call('codex.query', params);
  }

  async listCodexArtifacts(params: {
    codexId: string;
    type?: import('./protocol.js').CodexWireArtifactType;
  }): Promise<{ artifacts: readonly import('./protocol.js').CodexArtifactRecord[] }> {
    return this.#transport.call('codex.artifacts.list', params);
  }

  async getCodexArtifact(
    artifactId: string,
  ): Promise<import('./protocol.js').CodexArtifactGetResult> {
    return this.#transport.call('codex.artifacts.get', { artifactId });
  }

  async synthesizeCodexArtifact(
    params: import('./protocol.js').CodexSynthesizeArtifactParams,
  ): Promise<import('./protocol.js').CodexSynthesizeResult> {
    return this.#transport.call('codex.artifacts.synthesize', params);
  }

  async getScreenStatus(
    params: import('./protocol.js').ScreenStatusParams = {},
  ): Promise<import('./protocol.js').ScreenStatusResult> {
    return this.#transport.call('screen.status', params);
  }

  async observeScreen(
    params: import('./protocol.js').ScreenObserveParams = {},
  ): Promise<import('./protocol.js').ScreenObserveResult> {
    return this.#transport.call('screen.observe', params);
  }

  async getScreenThumbnail(
    params: import('./protocol.js').ScreenThumbnailParams,
  ): Promise<import('./protocol.js').ScreenThumbnailResult> {
    return this.#transport.call('screen.thumbnail', params);
  }

  async acquireScreenLease(
    params: import('./protocol.js').ScreenLeaseAcquireParams,
  ): Promise<import('./protocol.js').ScreenLeaseResult> {
    return this.#transport.call('screen.lease.acquire', params);
  }

  async releaseScreenLease(
    params: import('./protocol.js').ScreenLeaseReleaseParams,
  ): Promise<import('./protocol.js').ScreenLeaseResult> {
    return this.#transport.call('screen.lease.release', params);
  }
}

// ============================================================================
// Factory Function
// ============================================================================

export function createGatewayClient(transport: Transport): GatewayClient {
  return new GatewayClientImpl(transport);
}
