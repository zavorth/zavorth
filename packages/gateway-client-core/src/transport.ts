// Gateway Client — Transport Abstraction
// Provides a unified interface for WebSocket transport (works in Node.js and browser).

import type {
  RequestId,
  SessionId,
  ConnectionId,
  AgentId,
  GroupId,
  RowId,
  OrgId,
  UserId,
  ConversationId,
  MessageId,
  ClientId,
  ConversationBackend,
  ConversationKind,
  ConversationDeliveryPlane,
  ConversationDeliveryStatus,
  DirectConversationTarget,
  ChannelConversationTarget,
  ConversationTarget,
  ConversationCreateMember,
  ConversationCreateParams,
  ConversationCreateResult,
  ConversationDmParams,
  ConversationDmParticipant,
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
  ConversationSelectParams,
  ConversationSelectResult,
  ConversationElementContext,
  ConversationSendParams,
  ConversationSendResult,
  ConversationSendWireParams,
  ConversationSendWireResult,
  MessageSendParams,
  MessageSendResult,
  ConversationMethodMap,
  ConversationMethod,
  RpcRequest,
  RpcResponse,
  RpcError,
  GatewayEventName,
  GatewayEventMap,
  ServerRequestMap,
  ServerRequestMethod,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  SessionCreateParams,
  SessionListParams,
  SessionHistoryParams,
  SessionSendParams,
  SessionCloseParams,
  SessionDeleteParams,
  SessionRewindParams,
  RuntimeConfigSetParams,
  RuntimeConfigSetResult,
  RuntimePromptSubmitParams,
  RuntimeSessionInterruptParams,
  RuntimeSessionPatchParams,
  RuntimeSessionPatchResult,
  SessionCreateResult,
  SessionListResult,
  SessionHistoryResult,
  SessionSummary,
  SessionSendResult,
  SessionRewindResult,
  AgentListParams,
  AgentListResult,
  AgentCreateParams,
  AgentUpdateParams,
  AgentSummary,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  GroupRoutingPolicy,
  RoomSendParams,
  RoomSendResult,
  RoomHistoryParams,
  RoomHistoryResult,
  RoomHistoryEntry,
  RoomMessageEventPayload,
  RoomMessageDeltaEventPayload,
  McpCatalogParams,
  McpCatalogResult,
  McpOAuthCallbackParams,
  McpOAuthCallbackResult,
  McpOAuthConfigInput,
  McpOAuthPollParams,
  McpOAuthPollResult,
  McpOAuthStartParams,
  McpOAuthStartResult,
  McpServerSummary,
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
  GatewayOAuthProviderSummary,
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
  MailMessageHeader,
  MailSendParams,
  MailStatusResult,
  VoiceStatusResult,
  VoiceSynthesizeParams,
  VoiceTranscribeParams,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  PendingApproval,
  ApprovalScope,
  DesignExportFormat,
  DesignExportFormatsResult,
  DesignExportRequest,
  DesignExportResult,
  CanvasDocumentReadParams,
  CanvasDocumentReadResult,
  CanvasDocumentWire,
  CanvasDocumentWriteParams,
  CanvasDocumentWriteResult,
  CanvasDocumentGenerateParams,
  CanvasDocumentGenerateResult,
  SpendApprovalRequest,
  SpendApprovalResponse,
  McpCostEstimate,
  McpCostCapLimits,
  TranscriptRow,
  TranscriptRowKind,
  TranscriptAuthor,
  ChangeSignalPayload,
  StreamDeltaPayload,
  MessageCompletePayload,
  MessageInterimPayload,
  MessageReactionPayload,
  ToolStartPayload,
  ToolGeneratingPayload,
  ToolCompletePayload,
  ToolOutputRiskPayload,
  SessionLiveInfo,
  SessionUsagePayload,
  SessionTitlePayload,
  SessionReclaimedPayload,
  SessionResumeProgressPayload,
  SessionControlUpdatePayload,
  TerminalOutputPayload,
  TerminalClosePayload,
  SubagentEventPayload,
  SideAgentCompletePayload,
  MoaAggregatingPayload,
  MoaPhasePayload,
  MoaProgressPayload,
  MoaReferencePayload,
  ErrorPayload,
  NoticePayload,
  NotificationShowPayload,
  NotificationClearPayload,
  StatusUpdatePayload,
  ConnectionRequestPayload,
  ConnectionUpdatePayload,
  PreviewOpenPayload,
  PreviewClosePayload,
  LayoutApplyPayload,
  PaneRevealPayload,
  TipShowPayload,
  PetChangedPayload,
  PetGenerateProgressPayload,
  PetHatchProgressPayload,
  SkinPayload,
  SetupReadyPayload,
  BillingStepUpVerificationPayload,
  WakeDetectedPayload,
  VoiceStatusPayload,
  VoiceTranscriptPayload,
  TodoUpdatedPayload,
  ReviewSummaryPayload,
  RequestCancelPayload,
  BrowserControllerCommandPayload,
  BrowserControllerCancelPayload,
  BrowserProgressPayload,
  UsagePayload,
} from './protocol.js';

// Re-export all protocol types for consumers
export type {
  RequestId,
  SessionId,
  ConnectionId,
  AgentId,
  GroupId,
  RowId,
  OrgId,
  UserId,
  ConversationId,
  MessageId,
  ClientId,
  ConversationBackend,
  ConversationKind,
  ConversationDeliveryPlane,
  ConversationDeliveryStatus,
  DirectConversationTarget,
  ChannelConversationTarget,
  ConversationTarget,
  ConversationCreateMember,
  ConversationCreateParams,
  ConversationCreateResult,
  ConversationDmParams,
  ConversationDmParticipant,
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
  ConversationSelectParams,
  ConversationSelectResult,
  ConversationElementContext,
  ConversationSendParams,
  ConversationSendResult,
  ConversationSendWireParams,
  ConversationSendWireResult,
  MessageSendParams,
  MessageSendResult,
  ConversationMethodMap,
  ConversationMethod,
  RpcRequest,
  RpcResponse,
  RpcError,
  GatewayEventName,
  GatewayEventMap,
  ServerRequestMap,
  ServerRequestMethod,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  SessionCreateParams,
  SessionListParams,
  SessionHistoryParams,
  SessionSendParams,
  SessionSendResult,
  SessionCloseParams,
  SessionDeleteParams,
  SessionRewindParams,
  RuntimeConfigSetParams,
  RuntimeConfigSetResult,
  RuntimePromptSubmitParams,
  RuntimeSessionInterruptParams,
  RuntimeSessionPatchParams,
  RuntimeSessionPatchResult,
  SessionCreateResult,
  SessionListResult,
  SessionHistoryResult,
  SessionSummary,
  SessionRewindResult,
  AgentListParams,
  AgentListResult,
  AgentCreateParams,
  AgentUpdateParams,
  AgentSummary,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  GroupRoutingPolicy,
  RoomSendParams,
  RoomSendResult,
  RoomHistoryParams,
  RoomHistoryResult,
  RoomHistoryEntry,
  RoomMessageEventPayload,
  RoomMessageDeltaEventPayload,
  McpCatalogParams,
  McpCatalogResult,
  McpOAuthCallbackParams,
  McpOAuthCallbackResult,
  McpOAuthConfigInput,
  McpOAuthPollParams,
  McpOAuthPollResult,
  McpOAuthStartParams,
  McpOAuthStartResult,
  McpServerSummary,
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
  GatewayOAuthProviderSummary,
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
  MailMessageHeader,
  MailSendParams,
  MailStatusResult,
  VoiceStatusResult,
  VoiceSynthesizeParams,
  VoiceTranscribeParams,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  PendingApproval,
  ApprovalScope,
  DesignExportFormat,
  DesignExportFormatsResult,
  DesignExportRequest,
  DesignExportResult,
  CanvasDocumentReadParams,
  CanvasDocumentReadResult,
  CanvasDocumentWire,
  CanvasDocumentWriteParams,
  CanvasDocumentWriteResult,
  CanvasDocumentGenerateParams,
  CanvasDocumentGenerateResult,
  SpendApprovalRequest,
  SpendApprovalResponse,
  McpCostEstimate,
  McpCostCapLimits,
  TranscriptRow,
  TranscriptRowKind,
  TranscriptAuthor,
  ChangeSignalPayload,
  StreamDeltaPayload,
  MessageCompletePayload,
  MessageInterimPayload,
  MessageReactionPayload,
  ToolStartPayload,
  ToolGeneratingPayload,
  ToolCompletePayload,
  ToolOutputRiskPayload,
  SessionLiveInfo,
  SessionUsagePayload,
  SessionTitlePayload,
  SessionReclaimedPayload,
  SessionResumeProgressPayload,
  SessionControlUpdatePayload,
  TerminalOutputPayload,
  TerminalClosePayload,
  SubagentEventPayload,
  SideAgentCompletePayload,
  MoaAggregatingPayload,
  MoaPhasePayload,
  MoaProgressPayload,
  MoaReferencePayload,
  ErrorPayload,
  NoticePayload,
  NotificationShowPayload,
  NotificationClearPayload,
  StatusUpdatePayload,
  ConnectionRequestPayload,
  ConnectionUpdatePayload,
  PreviewOpenPayload,
  PreviewClosePayload,
  LayoutApplyPayload,
  PaneRevealPayload,
  TipShowPayload,
  PetChangedPayload,
  PetGenerateProgressPayload,
  PetHatchProgressPayload,
  SkinPayload,
  SetupReadyPayload,
  BillingStepUpVerificationPayload,
  WakeDetectedPayload,
  VoiceStatusPayload,
  VoiceTranscriptPayload,
  TodoUpdatedPayload,
  ReviewSummaryPayload,
  RequestCancelPayload,
  BrowserControllerCommandPayload,
  BrowserControllerCancelPayload,
  BrowserProgressPayload,
  UsagePayload,
};

// ============================================================================
// Transport Interface
// ============================================================================

/** Connection state */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed';

/** Transport configuration */
export interface TransportConfig {
  /** Unique identifier for this client instance */
  readonly clientId: string;
  /** Called when connection state changes */
  readonly onStateChange?: (state: ConnectionState) => void;
  /** Called when a gateway event is received */
  readonly onEvent?: (name: GatewayEventName, payload: unknown) => void;
  /** Called when a server request (approval, clarify, etc.) is received */
  readonly onServerRequest?: (
    method: ServerRequestMethod,
    params: unknown
  ) => Promise<unknown>;
}

/** Transport interface — implemented by WebSocket transport */
export interface Transport {
  /** Current connection state */
  readonly state: ConnectionState;
  /** Connect to the gateway */
  connect(): Promise<void>;
  /** Disconnect from the gateway */
  disconnect(): Promise<void>;
  /** Send an RPC request and wait for response */
  call<M extends string, P, R>(method: M, params: P): Promise<R>;
  /** Send a notification (fire-and-forget) */
  notify(method: string, params: unknown): Promise<void>;
  /** Register event handler */
  on(name: GatewayEventName, handler: (payload: unknown) => void): () => void;
  /** Register server request handler */
  onServerRequest(
    method: ServerRequestMethod,
    handler: (params: unknown) => Promise<unknown>
  ): () => void;
}

// ============================================================================
// Gateway Client Interface (High-level API)
// ============================================================================

export interface GatewayClient {
  /** Current connection state */
  readonly state: ConnectionState;
  /** Connect to gateway */
  connect(): Promise<void>;
  /** Disconnect from gateway */
  disconnect(): Promise<void>;
  /** Wait for gateway to be ready (after connect) */
  waitUntilReady(): Promise<GatewayReadyPayload>;
  /** Get gateway capabilities */
  getCapabilities(): Promise<GatewayCapabilitiesResult>;

  // Event handling (delegates to transport)
  /** Register event handler for gateway events */
  on(name: GatewayEventName, handler: (payload: unknown) => void): () => void;
  /** Register server request handler */
  onServerRequest(
    method: ServerRequestMethod,
    handler: (params: unknown) => Promise<unknown>
  ): () => void;
  /** Send a fire-and-forget notification */
  notify(method: string, params: unknown): Promise<void>;

  // Session methods
  createSession(params: SessionCreateParams): Promise<SessionCreateResult>;
  listSessions(params?: SessionListParams): Promise<SessionListResult>;
  subscribeSession(params: { sessionId: SessionId; replayMode?: 'none' | 'state' | 'full' }): Promise<{ sessionId: string; replayMode: string }>;
  getSessionHistory(params: SessionHistoryParams): Promise<SessionHistoryResult>;
  getSessionsUsage(
    params: import('./protocol.js').SessionsUsageParams,
  ): Promise<import('./protocol.js').SessionsUsageResult>;
  sendMessage(params: SessionSendParams): Promise<SessionSendResult>;
  /** React to a persisted transcript row (or the newest row of a role). */
  reactToMessage(params: import('./protocol.js').MessageReactParams): Promise<import('./protocol.js').MessageReactResult>;
  closeSession(sessionId: SessionId): Promise<void>;
  deleteSession(sessionId: SessionId): Promise<void>;
  rewindSession(params: SessionRewindParams): Promise<SessionRewindResult>;

  // Agent/Bot methods
  listAgents(params?: AgentListParams): Promise<AgentListResult>;
  createAgent(params: AgentCreateParams): Promise<AgentSummary>;
  updateAgent(params: AgentUpdateParams): Promise<AgentSummary>;

  // Group/Room methods
  createGroup(params: GroupCreateParams): Promise<GroupCreateResult>;
  listGroups(params?: GroupListParams): Promise<GroupListResult>;
  updateGroup(params: GroupUpdateParams): Promise<GroupSummary>;
  setGroupLeader(params: GroupSetLeaderParams): Promise<GroupSummary>;
  deleteGroup(params: GroupDeleteParams): Promise<void>;
  /**
   * Sends a message to a room. The host resolves the room's routing policy
   * and decides who answers - the client never fans out on its own.
   */
  sendRoomMessage(params: RoomSendParams): Promise<RoomSendResult>;
  /**
   * Reads the room's own transcript. The host keeps what the room said, so a
   * surface that opens the room reads the conversation instead of an empty
   * screen.
   */
  getRoomHistory(params: RoomHistoryParams): Promise<RoomHistoryResult>;

  // MCP methods
  getMcpCatalog(params?: McpCatalogParams): Promise<McpCatalogResult>;
  listMcpServers(): Promise<McpCatalogResult>;
  addMcpServer(params: McpServersAddParams): Promise<McpServerSummary>;
  updateMcpServer(params: McpServersUpdateParams): Promise<McpServerSummary>;
  removeMcpServer(params: McpServersRemoveParams): Promise<McpServersRemoveResult>;
  toggleMcpServer(params: McpServersToggleParams): Promise<McpServersToggleResult>;
  testMcpServer(params: McpServersTestParams): Promise<McpServersTestResult>;
  startMcpOAuth(params: McpOAuthStartParams): Promise<McpOAuthStartResult>;
  pollMcpOAuth(params: McpOAuthPollParams): Promise<McpOAuthPollResult>;
  callbackMcpOAuth(params: McpOAuthCallbackParams): Promise<McpOAuthCallbackResult>;
  cancelMcpOAuth(params: McpOAuthPollParams): Promise<{ ok: boolean; sessionId: string; serverId: string; status: string }>;

  // Provider OAuth methods
  listOAuthProviders(): Promise<GatewayOAuthProvidersResult>;
  startOAuth(params: GatewayOAuthStartParams): Promise<GatewayOAuthStartResult>;
  pollOAuth(params: GatewayOAuthPollParams): Promise<GatewayOAuthPollResult>;
  callbackOAuth(params: GatewayOAuthCallbackParams): Promise<GatewayOAuthCallbackResult>;
  cancelOAuth(params: GatewayOAuthPollParams): Promise<{ ok: boolean; sessionId: string; providerId: string; status: string }>;
  disconnectOAuthProvider(providerId: string): Promise<{ ok: boolean; providerId: string }>;

  // Upload methods
  startUpload(params: UploadStartParams): Promise<UploadStartResult>;
  sendUploadChunk(params: UploadChunkParams): Promise<UploadChunkResult>;
  completeUpload(params: UploadCompleteParams): Promise<UploadCompleteResult>;
  cancelUpload(params: UploadCancelParams): Promise<{ ok: boolean; uploadId: string; status: string }>;
  getUploadStatus(uploadId: string): Promise<Record<string, unknown>>;

  // Mail methods
  getMailStatus(): Promise<MailStatusResult>;
  getMailReadIds(): Promise<{ readIds: readonly string[] }>;
  markMailRead(mailId: string): Promise<{ ok: boolean; mailId: string; readIds: readonly string[] }>;
  listMailMessages(limit?: number): Promise<MailListResult>;
  sendMailMessage(params: MailSendParams): Promise<{ ok: boolean; messageId: string }>;

  // Voice methods
  getVoiceStatus(): Promise<VoiceStatusResult>;
  setVoiceTtsLease(lease: string, active: boolean): Promise<{ ok: boolean; lease: string; active: boolean; activeLeases: readonly string[] }>;
  setVoiceWake(params: { status?: 'idle' | 'listening' | 'processing' | 'error'; transcript?: string }): Promise<{ ok: boolean; wakeStatus: string; transcript: string }>;
  transcribeVoice(params: VoiceTranscribeParams): Promise<{ ok: boolean; text: string; segments: readonly unknown[]; provider: string }>;
  synthesizeVoice(params: VoiceSynthesizeParams): Promise<{ ok: boolean; contentType: string; audioBase64: string | null; sourceUrl: string | null; provider: string }>;

  // Approval methods
  listApprovals(params?: ApprovalListParams): Promise<ApprovalListResult>;
  resolveApproval(params: ApprovalResolveParams): Promise<ApprovalResolveResult>;

  // Spend/Cost Approval methods
  requestSpendApproval(request: SpendApprovalRequest): Promise<SpendApprovalResponse>;
  getSpendApprovalStatus(requestId: string): Promise<SpendApprovalResponse | null>;

  // MCP Cost Cap methods
  getCostCapLimits(): Promise<McpCostCapLimits>;
  setCostCapLimits(limits: Partial<McpCostCapLimits>): Promise<McpCostCapLimits>;
  estimateToolCost(serverId: string, toolName: string, args: Record<string, unknown>): Promise<McpCostEstimate>;

  // Runtime control methods (Gateway control surface)
  /**
   * Writes a global Gateway setting (`config.set`, patches the config file).
   *
   * Wire keys the Gateway accepts today: `model` (value
   * `<model> --provider <provider>`) and `reasoning` (effort level).
   * This is GLOBAL state — the handler ignores any session id. Per-session
   * writes use {@link GatewayClient.patchSession}.
   */
  setRuntimeConfig(params: RuntimeConfigSetParams): Promise<RuntimeConfigSetResult>;
  /** Patches a single session (`session.patch`: label, workspace, pin, model). */
  patchSession(params: RuntimeSessionPatchParams): Promise<RuntimeSessionPatchResult>;
  /** Sends a prompt to a live session (`chat.send`). */
  submitPrompt(params: RuntimePromptSubmitParams): Promise<SessionSendResult>;
  /** Stops the running turn of a session (`chat.abort`). */
  interruptSession(params: RuntimeSessionInterruptParams): Promise<void>;

  // Conversation / Threads / Pins / Follows / Reconciliation methods
  listConversations(params?: { readonly spaceId?: string }): Promise<ConversationListResult>;
  createConversation(params: ConversationCreateParams): Promise<ConversationCreateResult>;
  updateConversation?(params: {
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
  }): Promise<{ readonly conversation: import('./protocol.js').Channel }>;
  listCategories?(params?: { readonly spaceId?: string }): Promise<import('./protocol.js').CategoryListResult>;
  createCategory?(params: import('./protocol.js').CategoryCreateParams): Promise<{ readonly category: import('./protocol.js').ConversationCategory }>;
  updateCategory?(params: import('./protocol.js').CategoryUpdateParams): Promise<{ readonly category: import('./protocol.js').ConversationCategory }>;
  deleteCategory?(params: import('./protocol.js').CategoryDeleteParams): Promise<{ readonly ok: boolean; readonly categoryId: string }>;
  listPermissionOverrides?(params: import('./protocol.js').PermissionListParams): Promise<import('./protocol.js').PermissionListResult>;
  setPermissionOverride?(params: import('./protocol.js').PermissionSetParams): Promise<{ readonly override: import('./protocol.js').PermissionOverride }>;
  deletePermissionOverride?(params: import('./protocol.js').PermissionDeleteParams): Promise<{ readonly ok: boolean }>;
  listSpaces?(): Promise<{ readonly spaces: readonly import('./protocol.js').ConversationSpace[] }>;
  createSpace?(params: import('./protocol.js').SpaceCreateParams): Promise<{ readonly space: import('./protocol.js').ConversationSpace }>;
  updateSpace?(params: import('./protocol.js').SpaceUpdateParams): Promise<{ readonly space: import('./protocol.js').ConversationSpace }>;
  deleteSpace?(params: { readonly spaceId: string }): Promise<{ readonly deleted: boolean; readonly spaceId: string }>;
  listSpaceMembers?(params?: { readonly spaceId?: string }): Promise<{ readonly members: readonly import('./protocol.js').SpaceMember[] }>;
  updateSpaceMemberRole?(params: { readonly spaceId: string; readonly memberType: 'person' | 'zavorth_peer'; readonly memberId: string; readonly role: import('./protocol.js').ConversationMemberRole }): Promise<{ readonly member: import('./protocol.js').SpaceMember }>;
  removeSpaceMember?(params: { readonly spaceId: string; readonly memberType: 'person' | 'zavorth_peer'; readonly memberId: string }): Promise<{ readonly removed: boolean }>;
  pingSpacePeer?(params: { readonly spaceId: string; readonly memberId: string }): Promise<{ readonly ping: import('./protocol.js').FederatedPeerPingResult }>;
  listTransportEndpoints?(params?: { readonly spaceId?: string; readonly customEndpoint?: string | null }): Promise<{ readonly endpoints: readonly import('./protocol.js').HostEndpointCandidate[] }>;
  listSpaceInvites?(params?: { readonly spaceId?: string }): Promise<{ readonly invites: readonly import('./protocol.js').SpaceInvite[] }>;
  createSpaceInvite?(params: import('./protocol.js').SpaceInviteCreateParams): Promise<{ readonly invite: import('./protocol.js').SpaceInvite }>;
  revokeSpaceInvite?(params: { readonly code: string }): Promise<{ readonly ok: boolean }>;
  acceptSpaceInvite?(params: import('./protocol.js').SpaceInviteAcceptParams): Promise<{
    readonly space: import('./protocol.js').ConversationSpace;
    readonly invite: import('./protocol.js').SpaceInvite;
    readonly member?: import('./protocol.js').SpaceMember;
    readonly pairingClaim?: { readonly nodeId: string; readonly sharedSecret: string; readonly claimedAt: string } | null;
  }>;
  createOrGetDm(params: ConversationDmParams): Promise<ConversationDmResult>;
  getConversation(params: ConversationGetParams): Promise<ConversationGetResult>;
  joinConversation(params: ConversationJoinParams): Promise<ConversationJoinResult>;
  leaveConversation(params: ConversationLeaveParams): Promise<ConversationRemovalResult>;
  addConversationMember(params: ConversationMemberAddParams): Promise<ConversationMemberResult>;
  removeConversationMember(params: ConversationMemberRemoveParams): Promise<ConversationRemovalResult>;
  updateConversationMember(params: ConversationMemberUpdateParams): Promise<ConversationMemberResult>;
  getConversationRealtimeState(): Promise<ConversationRealtimeStateResult>;
  markConversationRead(params: ConversationReadParams): Promise<ConversationReadResult>;
  markConversationThreadRead(params: ConversationThreadReadParams): Promise<ConversationThreadReadResult>;
  setConversationPresence(params: ConversationPresenceSetParams): Promise<ConversationPresenceSetResult>;
  reconcileConversationSubmission(params: { readonly clientId: string }): Promise<import('./protocol.js').HostSubmissionReconciliationResult>;
  sendConversationMessage(params: ConversationSendWireParams): Promise<ConversationSendWireResult>;
  listThreadMessages(params: { readonly conversationId: string; readonly rootMessageId: string }): Promise<{ readonly messages: readonly Record<string, unknown>[] }>;
  replyInThread(params: { readonly conversationId: string; readonly rootMessageId: string; readonly body: string }): Promise<{ readonly message: Record<string, unknown> }>;
  pinConversationMessage(params: { readonly conversationId: string; readonly messageId: string }): Promise<{ readonly pin: Record<string, unknown> }>;
  unpinConversationMessage(params: { readonly conversationId: string; readonly messageId: string }): Promise<{ readonly removed: boolean }>;
  setConversationFollow(params: { readonly conversationId: string; readonly threadId?: string | null; readonly follow: boolean }): Promise<Record<string, unknown>>;
  setConversationTyping?(params: { readonly conversationId: string; readonly active: boolean; readonly threadId?: string | null }): Promise<{ readonly event: Record<string, unknown> }>;
  listConversationMessages?(params: { readonly conversationId: string }): Promise<{ readonly messages: readonly Record<string, unknown>[] }>;
  updateConversationMessage?(params: { readonly conversationId: string; readonly messageId: string; readonly body: string }): Promise<{ readonly message: Record<string, unknown> }>;
  deleteConversationMessage?(params: { readonly conversationId: string; readonly messageId: string }): Promise<{ readonly deleted: boolean; readonly messageId: string }>;
  listPins?(params: { readonly conversationId: string }): Promise<{ readonly pins: readonly Record<string, unknown>[] }>;
  toggleMessageReaction?(params: { readonly conversationId: string; readonly messageId: string; readonly emoji: string }): Promise<{
    readonly reacted: boolean;
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }>;
  listMessageReactions?(params: { readonly conversationId: string }): Promise<{
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }>;
  listFollowedThreads?(): Promise<{ readonly threads: readonly Record<string, unknown>[] }>;
  listMentionNotifications?(params?: { readonly unreadOnly?: boolean }): Promise<{ readonly notifications: readonly Record<string, unknown>[] }>;
  markMentionRead?(params: { readonly notificationId: string }): Promise<{ readonly ok: boolean; readonly notificationId: string }>;
  listConversationApprovalAudit?(params: { readonly approvalId: string }): Promise<{ readonly audit: readonly Record<string, unknown>[] }>;
  listConversationApprovals?(params: {
    readonly conversationId: string;
    readonly surface?: string;
  }): Promise<{
    readonly approvals: readonly Record<string, unknown>[];
    readonly presentations?: readonly Record<string, unknown>[];
  }>;
  decideConversationApproval(params: {
    readonly approvalId: string;
    readonly decision: 'approve' | 'reject';
    readonly idempotencyKey?: string;
  }): Promise<{ readonly approval: Record<string, unknown> }>;
  reconcileConversationApproval?(params: { readonly approvalId: string; readonly outcome: 'succeeded' | 'failed'; readonly error?: string }): Promise<{ readonly approval: Record<string, unknown> }>;
  listDecisions?(params?: { readonly conversationId?: string; readonly groupKey?: string }): Promise<{ readonly decisions: readonly Record<string, unknown>[] }>;
  answerDecision?(params: {
    readonly decisionId: string;
    readonly revision: number;
    readonly answers: readonly {
      readonly questionId: string;
      readonly selectedOptionIds: readonly string[];
      readonly writeInText?: string;
    }[];
    readonly deny?: boolean;
  }): Promise<{ readonly decision: Record<string, unknown> }>;
  reconcileDecision?(params: { readonly decisionId: string; readonly outcome: 'completed' | 'failed'; readonly evidence: string }): Promise<{ readonly decision: Record<string, unknown> }>;

  // Design export methods
  /** Lists the Gateway registry's live design export formats. */
  listDesignFormats(): Promise<DesignExportFormatsResult>;
  /** Renders the active design content through one registered export renderer. */
  exportDesign(params: DesignExportRequest): Promise<DesignExportResult>;

  // Studio canvas document methods
  /**
   * Reads the active attempt's HTML document. Optional so a daemon that
   * predates the method is reported as unavailable, never as an empty document.
   */
  readCanvasDocument?(params: CanvasDocumentReadParams): Promise<CanvasDocumentReadResult>;
  /** Persists HTML content to the active attempt's HTML document. */
  writeCanvasDocument?(params: CanvasDocumentWriteParams): Promise<CanvasDocumentWriteResult>;
  /** Generates a design attempt through the Gateway's canonical LLM runtime. */
  generateCanvasDocument?(params: CanvasDocumentGenerateParams): Promise<CanvasDocumentGenerateResult>;

  // Cockpit parity methods (Branches, Workboard, Devices, Updates, Meetings)
  listSessionBranches(sessionKey: string): Promise<import('./protocol.js').SessionBranchesListResult>;
  switchSessionBranch(params: import('./protocol.js').SessionBranchSwitchParams): Promise<import('./protocol.js').SessionBranchSwitchResult>;
  getWorkboard(sessionKey: string): Promise<import('./protocol.js').WorkboardSnapshotResult>;
  updateWorkboard(params: import('./protocol.js').WorkboardUpdateParams): Promise<import('./protocol.js').WorkboardSnapshotResult>;
  runWorkboardAction(params: import('./protocol.js').WorkboardActionParams): Promise<{ ok: boolean; action: string; board: import('./protocol.js').WorkboardSnapshotResult }>;
  listDevices(): Promise<import('./protocol.js').DevicePairListResult>;
  approveDevicePairing(requestId: string): Promise<{ requestId: string; device: import('./protocol.js').PairedDeviceSummary }>;
  rejectDevicePairing(requestId: string): Promise<{ requestId: string; deviceId: string; rejected: boolean }>;
  removeDevice(deviceId: string): Promise<{ deviceId: string; removed: boolean }>;
  renameDevice(deviceId: string, label: string): Promise<{ deviceId: string; label: string }>;
  rotateDeviceToken(params: { deviceId: string; role?: string; scopes?: readonly string[] }): Promise<import('./protocol.js').DeviceTokenRotateResult>;
  revokeDeviceToken(params: { deviceId: string; role?: string }): Promise<{ deviceId: string; role: string; revokedAtMs: number }>;
  getUpdateStatus(): Promise<import('./protocol.js').UpdateStatusResult>;
  checkUpdate(channel?: 'stable' | 'extended-stable' | 'beta' | 'dev'): Promise<import('./protocol.js').UpdateStatusResult>;
  runUpdate(params?: { channel?: 'stable' | 'extended-stable' | 'beta' | 'dev'; targetVersion?: string }): Promise<import('./protocol.js').UpdateStatusResult>;
  getMeetingStatus(): Promise<import('./protocol.js').MeetingStatusResult>;
  listMeetingSessions(): Promise<{ sessions: readonly import('./protocol.js').MeetingSessionSummary[] }>;
  setupMeetingProvider(params: import('./protocol.js').MeetingSetupParams): Promise<import('./protocol.js').MeetingProviderSetupResult>;
  joinMeeting(params: import('./protocol.js').MeetingJoinParams): Promise<{ ok: boolean; session: import('./protocol.js').MeetingSessionSummary }>;
  leaveMeeting(sessionId: string): Promise<{ ok: boolean; session: import('./protocol.js').MeetingSessionSummary }>;
  getMeetingTranscript(sessionId: string, sinceIndex?: number): Promise<import('./protocol.js').MeetingTranscriptResult>;

  // Bot Screen & Take Over methods
  getScreenStatus?(params?: import('./protocol.js').ScreenStatusParams): Promise<import('./protocol.js').ScreenStatusResult>;
  observeScreen?(params?: import('./protocol.js').ScreenObserveParams): Promise<import('./protocol.js').ScreenObserveResult>;
  getScreenThumbnail?(params: import('./protocol.js').ScreenThumbnailParams): Promise<import('./protocol.js').ScreenThumbnailResult>;
  acquireScreenLease?(params: import('./protocol.js').ScreenLeaseAcquireParams): Promise<import('./protocol.js').ScreenLeaseResult>;
  releaseScreenLease?(params: import('./protocol.js').ScreenLeaseReleaseParams): Promise<import('./protocol.js').ScreenLeaseResult>;

  // MNEMOS Codex methods
  listCodices?(): Promise<{ codices: readonly import('./protocol.js').CodexWorkspaceSummary[] }>;
  createCodex?(params: import('./protocol.js').CodexCreateParams): Promise<{ codex: import('./protocol.js').CodexWorkspaceSummary }>;
  getCodex?(codexId: string): Promise<import('./protocol.js').CodexGetResult>;
  updateCodex?(params: import('./protocol.js').CodexUpdateParams): Promise<{ codex: import('./protocol.js').CodexWorkspaceSummary }>;
  deleteCodex?(codexId: string): Promise<{ ok: boolean; deleted: boolean; codexId: string }>;
  listCodexModels?(): Promise<{ models: readonly import('./protocol.js').CodexModelDescriptor[] }>;
  listCodexSources?(params: { codexId: string; activeOnly?: boolean }): Promise<{ sources: readonly import('./protocol.js').CodexSourceRecord[] }>;
  getCodexSource?(sourceId: string): Promise<{ source: import('./protocol.js').CodexSourceRecord }>;
  addCodexSource?(params: import('./protocol.js').CodexAddSourceParams): Promise<{ source: import('./protocol.js').CodexSourceRecord }>;
  toggleCodexSource?(params: import('./protocol.js').CodexToggleSourceParams): Promise<{ ok: boolean; sourceId: string; codexId: string; active: boolean }>;
  deleteCodexSource?(params: { codexId?: string; sourceId: string }): Promise<{ ok: boolean; sourceId: string; codexId: string }>;
  queryCodex?(params: import('./protocol.js').CodexQueryParams): Promise<import('./protocol.js').CodexQueryResult>;
  listCodexArtifacts?(params: { codexId: string; type?: import('./protocol.js').CodexWireArtifactType }): Promise<{ artifacts: readonly import('./protocol.js').CodexArtifactRecord[] }>;
  getCodexArtifact?(artifactId: string): Promise<import('./protocol.js').CodexArtifactGetResult>;
  synthesizeCodexArtifact?(params: import('./protocol.js').CodexSynthesizeArtifactParams): Promise<import('./protocol.js').CodexSynthesizeResult>;
}

// ============================================================================
// Platform Bridge Interface (Desktop vs Web capabilities)
// ============================================================================

export interface PlatformBridge {
  /** Read file from filesystem */
  readFile(path: string): Promise<Uint8Array>;
  /** Write file to filesystem */
  writeFile(path: string, data: Uint8Array): Promise<void>;
  /** Show native notification */
  notify(title: string, body: string, options?: NotificationOptions): Promise<void>;
  /** Open external URL in system browser */
  openExternal(url: string): Promise<void>;
  /** Show save dialog */
  showSaveDialog(options: SaveDialogOptions): Promise<string | null>;
  /** Show open dialog */
  showOpenDialog(options: OpenDialogOptions): Promise<string[] | null>;
  /** Get platform info */
  getPlatform(): PlatformInfo;
  /** Check if capability is available */
  hasCapability(cap: PlatformCapability): boolean;
}

export interface PlatformInfo {
  readonly platform: 'win32' | 'darwin' | 'linux' | 'web';
  readonly isDesktop: boolean;
  readonly isWeb: boolean;
  readonly version: string;
  readonly arch?: string;
}

export type PlatformCapability =
  | 'filesystem'
  | 'notifications'
  | 'shell'
  | 'tray'
  | 'window-management'
  | 'clipboard'
  | 'native-dialogs'
  | 'auto-updater'
  | 'hardware-acceleration';

export interface SaveDialogOptions {
  readonly title?: string;
  readonly defaultPath?: string;
  readonly suggestedName?: string;
  readonly filters?: readonly { name: string; extensions: readonly string[] }[];
  readonly types?: readonly { description: string; accept: Record<string, string[]> }[];
}

export interface OpenDialogOptions {
  readonly title?: string;
  readonly defaultPath?: string;
  readonly filters?: readonly { name: string; extensions: readonly string[] }[];
  readonly properties?: readonly ('openFile' | 'openDirectory' | 'multiSelections' | 'showHiddenFiles')[];
  readonly multiple?: boolean;
  readonly types?: readonly { description: string; accept: Record<string, string[]> }[];
}

export interface NotificationOptions {
  readonly icon?: string;
  readonly silent?: boolean;
  readonly onClick?: () => void;
}

// ============================================================================
// Client Factory
// ============================================================================

export interface ClientFactory {
  /** Create a gateway client for the current platform */
  createGatewayClient(config: TransportConfig): GatewayClient;
  /** Create a platform bridge for the current platform */
  createPlatformBridge(): PlatformBridge;
}

// ============================================================================
// WebSocket Transport Types (re-exported for convenience)
// ============================================================================

export interface WsTransportConfig extends TransportConfig {
  /** WebSocket URL (e.g., wss://gateway.example.com/ws) */
  readonly url: string;
  /** Authentication token */
  readonly token?: string;
  /** HTTP base of the same gateway, used to mint browser upgrade tickets. */
  readonly httpBaseUrl?: string;
  /**
   * Extra handshake headers (access-proxy credentials etc.). Node/Electron
   * sends them on the upgrade request; browsers cannot set handshake
   * headers, so there they are ignored (ticket minting covers auth).
   */
  readonly extraHeaders?: Readonly<Record<string, string>>;
  /** Reconnection policy */
  readonly reconnect?: ReconnectPolicy;
  /** Heartbeat interval (ms) */
  readonly heartbeatInterval?: number;
  /** Connection timeout (ms) */
  readonly connectTimeout?: number;
}

export interface ReconnectPolicy {
  /** Maximum reconnection attempts (0 = infinite) */
  readonly maxAttempts?: number;
  /** Base delay (ms) */
  readonly baseDelay?: number;
  /** Maximum delay (ms) */
  readonly maxDelay?: number;
  /** Jitter factor (0-1) */
  readonly jitter?: number;
}
