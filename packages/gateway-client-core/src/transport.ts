// Gateway Client — Transport Abstraction
// Provides a unified interface for WebSocket transport (works in Node.js and browser).

import type {
  RequestId,
  SessionId,
  ConnectionId,
  AgentId,
  GroupId,
  RowId,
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
  McpServerSummary,
  McpServersAddParams,
  McpServersTestParams,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  PendingApproval,
  ApprovalScope,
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
  McpServerSummary,
  McpServersAddParams,
  McpServersTestParams,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  PendingApproval,
  ApprovalScope,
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

  // Session methods
  createSession(params: SessionCreateParams): Promise<SessionCreateResult>;
  listSessions(params?: SessionListParams): Promise<SessionListResult>;
  subscribeSession(params: { sessionId: SessionId; replayMode?: 'none' | 'state' | 'full' }): Promise<{ sessionId: string; replayMode: string }>;
  getSessionHistory(params: SessionHistoryParams): Promise<SessionHistoryResult>;
  sendMessage(params: SessionSendParams): Promise<SessionSendResult>;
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
  addMcpServer(params: McpServersAddParams): Promise<McpServerSummary>;
  testMcpServer(params: McpServersTestParams): Promise<unknown>;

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
