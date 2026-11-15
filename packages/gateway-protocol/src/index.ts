// Zavorth Gateway Protocol — Unified Wire Protocol Types
// This is the single source of truth for the gateway protocol.
// Generated from the canonical contract; do not edit by hand.
// Regenerate: npm run gen:gateway-contract (when script exists)

// ============================================================================
// Base Types
// ============================================================================

/** Unique identifier for a gateway session */
export type SessionId = string & { readonly __brand: unique symbol };

/** Unique identifier for a gateway connection */
export type ConnectionId = string & { readonly __brand: unique symbol };

/** Unique identifier for an agent/bot */
export type AgentId = string & { readonly __brand: unique symbol };

/** Unique identifier for a group/room */
export type GroupId = string & { readonly __brand: unique symbol };

/** Request ID for correlating requests and responses */
export type RequestId = string & { readonly __brand: unique symbol };

/** Durable row ID in the session transcript */
export type RowId = string & { readonly __brand: unique symbol };

// ============================================================================
// RPC Method Definitions (Client → Server)
// ============================================================================

/** Base interface for all RPC requests */
export interface RpcRequest<M extends string, P> {
  readonly jsonrpc: '2.0';
  readonly id: RequestId;
  readonly method: M;
  readonly params: P;
}

/** Base interface for all RPC responses */
export interface RpcResponse<R> {
  readonly jsonrpc: '2.0';
  readonly id: RequestId;
  readonly result?: R;
  readonly error?: RpcError;
}

/** RPC error structure */
export interface RpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

// ============================================================================
// Session Methods
// ============================================================================

export interface SessionCreateParams {
  readonly title?: string;
  readonly kind?: 'chat' | 'room' | 'swarm';
  readonly profile?: string;
  readonly parentSessionId?: SessionId;
  readonly metadata?: Record<string, unknown>;
}

export interface SessionCreateResult {
  readonly sessionId: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly createdAt: number;
}

export interface SessionListParams {
  readonly profile?: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly kind?: 'chat' | 'room' | 'swarm';
}

export interface SessionListResult {
  readonly sessions: readonly SessionSummary[];
  readonly total: number;
}

export interface SessionSummary {
  readonly id: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly status: 'active' | 'idle' | 'closed' | 'archived';
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messageCount: number;
  readonly agentId?: AgentId;
  readonly groupId?: GroupId;
  /** The model profile the Gateway recorded for the session. */
  readonly modelProfile?: string | null;
  /** Workspace directory hint the Gateway recorded for the session. */
  readonly workspace?: string | null;
  /** Whether the session holds unanswered permission requests. */
  readonly hasPendingPermissions?: boolean;
}

export interface SessionGetParams {
  readonly sessionId: SessionId;
}

export interface SessionHistoryParams {
  readonly sessionId: SessionId;
  readonly limit?: number;
  readonly beforeRowId?: RowId;
  readonly afterRowId?: RowId;
  readonly includePending?: boolean;
}

export interface SessionHistoryResult {
  /** Canonical session bundle: the hydrated session, its sibling list and summary. */
  readonly gateway: Record<string, unknown> | null;
  readonly session: Record<string, unknown> | null;
  readonly sessions: readonly SessionSummary[] | null;
  readonly sessionsSummary: readonly Record<string, unknown>[] | null;
  readonly gatewaySessionTools: readonly Record<string, unknown>[] | null;
}

export interface SessionSendParams {
  readonly sessionId: SessionId;
  readonly message: string;
  readonly platform?: string;
}

export interface SessionSendResult {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly taskId?: string | null;
  readonly snapshot?: Record<string, unknown> | null;
}

export interface SessionCloseParams {
  readonly sessionId: SessionId;
}

export interface SessionDeleteParams {
  readonly sessionId: SessionId;
}

export interface SessionRewindParams {
  readonly sessionId: SessionId;
  readonly targetRowId: RowId;
  readonly confirmTruncate: boolean;
}

export interface SessionRewindResult {
  readonly rewoundToRowId: RowId;
  readonly truncatedCount: number;
}

// ============================================================================
// Agent/Bot Methods
// ============================================================================

export interface AgentListParams {
  readonly profile?: string;
}

export interface AgentListResult {
  readonly agents: readonly AgentSummary[];
}

export interface AgentSummary {
  readonly id: AgentId;
  readonly name: string;
  readonly modelProfile: string | null;
  readonly workspaceHint: string | null;
  readonly composition: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentCreateParams {
  readonly name: string;
  readonly modelProfile?: string | null;
  readonly workspaceHint?: string | null;
  readonly composition?: string | null;
}

export interface AgentUpdateParams {
  readonly agentId: AgentId;
  readonly name?: string | null;
  readonly modelProfile?: string | null;
  readonly workspaceHint?: string | null;
  readonly composition?: string | null;
}

// ============================================================================
// Session Group Methods (Multi-bot rooms backed by the host catalog)
// ============================================================================

export interface GroupBudget {
  readonly maxWallClockMs?: number;
  readonly maxOutputBytes?: number;
  readonly maxEstimatedCostUsd?: number;
}

/** A session group as the host catalog stores and returns it. */
export interface GroupSummary {
  readonly id: GroupId;
  readonly name: string;
  readonly sessionIds: readonly SessionId[];
  readonly leaderSessionId: SessionId | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GroupCreateParams {
  readonly name: string;
  readonly sessionIds?: readonly SessionId[];
  readonly leaderSessionId?: SessionId | null;
}

export type GroupCreateResult = GroupSummary;

export interface GroupListParams {
  readonly sessionId?: SessionId;
}

export interface GroupListResult {
  readonly groups: readonly GroupSummary[];
}

export interface GroupSetLeaderParams {
  readonly groupId: GroupId;
  readonly leaderSessionId: SessionId | null;
}

export interface GroupUpdateParams {
  readonly groupId: GroupId;
  readonly name?: string;
  readonly sessionIds?: readonly SessionId[];
  readonly leaderSessionId?: SessionId | null;
}

export interface GroupDeleteParams {
  readonly groupId: GroupId;
}

// ============================================================================
// Transcript Row (Session History)
// ============================================================================

export type TranscriptRowKind = 'user' | 'assistant' | 'tool' | 'system' | 'reasoning' | 'interim';

export interface TranscriptRow {
  readonly rowId: RowId;
  readonly sessionId: SessionId;
  readonly kind: TranscriptRowKind;
  readonly author: TranscriptAuthor;
  readonly content: string;
  readonly timestamp: number;
  readonly displayKind?: string;
  readonly displayMetadata?: Record<string, unknown>;
  readonly toolName?: string;
  readonly toolArgs?: Record<string, unknown>;
  readonly toolResult?: unknown;
  readonly reasoning?: string;
}

export interface TranscriptAuthor {
  readonly type: 'human' | 'agent' | 'system';
  readonly id: string;
  readonly name?: string;
}

// ============================================================================
// MCP (Model Context Protocol) Methods
// ============================================================================

export interface McpCatalogParams {
  readonly profile?: string;
}

export interface McpCatalogResult {
  readonly servers: readonly McpServerSummary[];
}

export interface McpServerSummary {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'connecting' | 'disconnected' | 'error';
  readonly tools: readonly McpToolSummary[];
  readonly transport: 'stdio' | 'sse' | 'websocket';
}

export interface McpToolSummary {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly estimatedCostUsd?: number;
  readonly costUnit?: 'call' | 'token' | 'byte';
}

export interface McpServersAddParams {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Record<string, string>;
  readonly transport?: 'stdio' | 'sse' | 'websocket';
  readonly url?: string;
}

export interface McpServersTestParams {
  readonly serverId: string;
  readonly toolName?: string;
  readonly args?: Record<string, unknown>;
}

// ============================================================================
// Approval Methods
// ============================================================================

export type ApprovalScope = 'once' | 'session' | 'duration' | 'always';

export interface ApprovalListParams {
  readonly sessionId?: SessionId;
  readonly limit?: number;
}

/**
 * Canonical approval plane payload. Pending entries are the session's live
 * permission requests (status 'pending'); mutationPlans are the governance
 * plane's pending action plans awaiting the same decision.
 */
export interface ApprovalListResult {
  readonly generatedAt: string;
  readonly sessionId: string;
  readonly pending: readonly Record<string, unknown>[];
  readonly recent: readonly Record<string, unknown>[];
  readonly mutationPlans: readonly Record<string, unknown>[];
  readonly commands: Record<string, unknown> | null;
}

export interface ApprovalResolveParams {
  readonly approvalId: string;
  readonly decision: 'approve' | 'reject';
  readonly sessionId?: SessionId | null;
  readonly scope?: string | null;
  readonly approvalCode?: string | null;
}

export interface ApprovalResolveResult {
  readonly ok: boolean;
  readonly approvalId?: string;
  readonly decision?: string;
  readonly [key: string]: unknown;
}

export interface PendingApproval {
  readonly id: string;
  readonly sessionId: SessionId;
  readonly kind: 'tool' | 'command' | 'spend' | 'config' | 'connection';
  readonly title: string;
  readonly description: string;
  readonly riskLevel: 'low' | 'medium' | 'high' | 'critical';
  readonly requestedBy: TranscriptAuthor;
  readonly estimatedCostUsd?: number;
  readonly expiresAt?: number;
  readonly scopeOptions: readonly ApprovalScope[];
  readonly defaultScope: ApprovalScope;
  readonly metadata?: Record<string, unknown>;
}

export interface ApprovalRespondParams {
  readonly approvalId: string;
  readonly decision: 'allow' | 'deny' | 'other';
  readonly scope: ApprovalScope;
  readonly customResponse?: string;
}

// ============================================================================
// Spend/Cost Approval (MCP Cost Approval)
// ============================================================================

export interface SpendApprovalRequest {
  readonly id: string;
  readonly sessionId: SessionId;
  readonly serverId: string;
  readonly toolName: string;
  readonly estimatedCostUsd: number;
  readonly costUnit: 'call' | 'token' | 'byte';
  readonly confidence: 'low' | 'medium' | 'high';
  readonly requestedBy: TranscriptAuthor;
  readonly scopeOptions: readonly ApprovalScope[];
  readonly defaultScope: ApprovalScope;
  readonly expiresAt: number;
}

export interface SpendApprovalResponse {
  readonly approved: boolean;
  readonly scope: ApprovalScope;
  readonly actualCostUsd?: number;
  readonly receiptId?: string;
}

// ============================================================================
// MCP Cost Cap & Estimate Types
// ============================================================================

export interface McpCostCapLimits {
  readonly maxToolCallsPerSession?: number;
  readonly maxEstimatedCostUsdPerSession?: number | null;
  readonly currency?: string;
  readonly usdRate?: number;
}

export interface McpCostEstimate {
  readonly serverId: string;
  readonly toolName: string;
  readonly estimatedCostUsd: number;
  readonly costUnit: 'call' | 'token' | 'byte';
  readonly confidence: 'low' | 'medium' | 'high';
  readonly currency: string;
  readonly usdRate: number;
}

// ============================================================================
// Gateway Capabilities & Connection
// ============================================================================

export interface GatewayCapabilitiesResult {
  readonly version: string;
  readonly protocolVersion: string;
  readonly features: readonly string[];
  readonly maxMessageSize: number;
  readonly supportedTransports: readonly ('websocket' | 'ipc' | 'http')[];
}

export interface GatewayReadyPayload {
  readonly sessionId: SessionId;
  readonly profile: string;
  readonly capabilities: GatewayCapabilitiesResult;
  readonly skin: SkinPayload;
  readonly changeEventCapability: boolean;
  readonly replayEpoch: number;
}

// ============================================================================
// Server → Client Requests (Incoming requests the client must handle)
// ============================================================================

export interface ApprovalServerRequestParams {
  readonly requestId: RequestId;
  readonly approval: PendingApproval;
}

export interface ApprovalResult {
  readonly decision: 'allow' | 'deny' | 'other';
  readonly scope: ApprovalScope;
  readonly customResponse?: string;
}

export interface ClarifyRequestParams {
  readonly requestId: RequestId;
  readonly question: string;
  readonly options?: readonly string[];
  readonly multiSelect?: boolean;
}

export interface ClarifyResult {
  readonly answer: string | readonly string[];
}

export interface SecretRequestParams {
  readonly requestId: RequestId;
  readonly key: string;
  readonly prompt: string;
}

export interface ValueResult {
  readonly value: string;
}

export interface SudoRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly command?: string;
}

export interface VaultUnlockRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly backend: string;
  readonly displayName: string;
}

export interface VaultSaveLoginRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly origin: string;
  readonly site: string;
}

export interface VaultCodeRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly site?: string;
  readonly hint?: string;
}

export interface ReadRangeRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly start?: number;
  readonly count?: number;
}

export interface EmptyRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
}

export interface PreviewActRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly action: string;
  readonly ref?: string;
  readonly selector?: string;
  readonly text?: string;
  readonly key?: string;
  readonly submit?: boolean;
  readonly full?: boolean;
  readonly to?: string;
  readonly amount?: number;
  readonly max?: number;
}

export interface TourRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly action: string;
}

// ============================================================================
// Backend Gateway Events (Server → Client notifications)
// ============================================================================

export type GatewayEventName =
  | 'message.delta'
  | 'message.complete'
  | 'message.interim'
  | 'message.reaction'
  | 'message.start'
  | 'reasoning.delta'
  | 'reasoning.available'
  | 'tool.start'
  | 'tool.generating'
  | 'tool.complete'
  | 'tool.output_risk'
  | 'session.info'
  | 'session.runtime'
  | 'session.snapshot'
  | 'task.update'
  | 'workflow.update'
  | 'permission.request'
  | 'agent.stream'
  | 'session.usage'
  | 'session.title'
  | 'session.reclaimed'
  | 'session.resume_progress'
  | 'session.control.update'
  | 'sessions.changed'
  | 'agent.terminal.output'
  | 'terminal.close'
  | 'subagent.start'
  | 'subagent.complete'
  | 'subagent.progress'
  | 'subagent.thinking'
  | 'subagent.tool'
  | 'subagent.spawn_requested'
  | 'background.complete'
  | 'btw.complete'
  | 'moa.aggregating'
  | 'moa.phase'
  | 'moa.progress'
  | 'moa.reference'
  | 'error'
  | 'notice'
  | 'notification.show'
  | 'notification.clear'
  | 'status.update'
  | 'connection.request'
  | 'connection.update'
  | 'cron.changed'
  | 'platforms.changed'
  | 'preview.open'
  | 'preview.close'
  | 'preview.progress'
  | 'preview.restart.progress'
  | 'preview.restart.complete'
  | 'bot_relay.outbox.pending'
  | 'browser.controller.command'
  | 'browser.controller.cancel'
  | 'browser.progress'
  | 'layout.apply'
  | 'pane.reveal'
  | 'tip.show'
  | 'pet.changed'
  | 'pet.generate.progress'
  | 'pet.hatch.progress'
  | 'skin.changed'
  | 'setup.ready'
  | 'gateway.ready'
  | 'pairing.changed'
  | 'billing.step_up.verification'
  | 'wake.detected'
  | 'wake.status'
  | 'voice.status'
  | 'voice.transcript'
  | 'voice.interrupted'
  | 'todo.updated'
  | 'review.summary'
  | 'request.cancel';

export interface GatewayEventMap {
  'message.delta': StreamDeltaPayload;
  'message.complete': MessageCompletePayload;
  'message.interim': MessageInterimPayload;
  'message.reaction': MessageReactionPayload;
  'message.start': Record<string, never>;
  'reasoning.delta': StreamDeltaPayload;
  'reasoning.available': StreamDeltaPayload;
  'tool.start': ToolStartPayload;
  'tool.generating': ToolGeneratingPayload;
  'tool.complete': ToolCompletePayload;
  'tool.output_risk': ToolOutputRiskPayload;
  'session.info': SessionLiveInfo;
  'session.runtime': { sessionId: string | null; payload: unknown };
  'session.snapshot': { sessionId: string; replayMode?: string; state?: unknown; snapshot?: unknown };
  'task.update': { sessionId: string; task: unknown };
  'workflow.update': { sessionId: string; workflow: unknown };
  'permission.request': { sessionId: string; permission: unknown };
  'agent.stream': { sessionId: string; stream: unknown };
  'session.usage': SessionUsagePayload;
  'session.title': SessionTitlePayload;
  'session.reclaimed': SessionReclaimedPayload;
  'session.resume_progress': SessionResumeProgressPayload;
  'session.control.update': SessionControlUpdatePayload;
  'sessions.changed': ChangeSignalPayload;
  'agent.terminal.output': TerminalOutputPayload;
  'terminal.close': TerminalClosePayload;
  'subagent.start': SubagentEventPayload;
  'subagent.complete': SubagentEventPayload;
  'subagent.progress': SubagentEventPayload;
  'subagent.thinking': SubagentEventPayload;
  'subagent.tool': SubagentEventPayload;
  'subagent.spawn_requested': SubagentEventPayload;
  'background.complete': SideAgentCompletePayload;
  'btw.complete': SideAgentCompletePayload;
  'moa.aggregating': MoaAggregatingPayload;
  'moa.phase': MoaPhasePayload;
  'moa.progress': MoaProgressPayload;
  'moa.reference': MoaReferencePayload;
  'error': ErrorPayload;
  'notice': NoticePayload;
  'notification.show': NotificationShowPayload;
  'notification.clear': NotificationClearPayload;
  'status.update': StatusUpdatePayload;
  'connection.request': ConnectionRequestPayload;
  'connection.update': ConnectionUpdatePayload;
  'cron.changed': ChangeSignalPayload;
  'platforms.changed': ChangeSignalPayload;
  'preview.open': PreviewOpenPayload;
  'preview.close': PreviewClosePayload;
  'preview.restart.progress': PreviewRestartProgressPayload;
  'preview.restart.complete': SideAgentCompletePayload;
  'bot_relay.outbox.pending': ChangeSignalPayload;
  'browser.controller.command': BrowserControllerCommandPayload;
  'browser.controller.cancel': BrowserControllerCancelPayload;
  'browser.progress': BrowserProgressPayload;
  'layout.apply': LayoutApplyPayload;
  'pane.reveal': PaneRevealPayload;
  'tip.show': TipShowPayload;
  'pet.changed': PetChangedPayload;
  'pet.generate.progress': PetGenerateProgressPayload;
  'pet.hatch.progress': PetHatchProgressPayload;
  'skin.changed': SkinPayload;
  'setup.ready': SetupReadyPayload;
  'gateway.ready': GatewayReadyPayload;
  'pairing.changed': ChangeSignalPayload;
  'billing.step_up.verification': BillingStepUpVerificationPayload;
  'wake.detected': WakeDetectedPayload;
  'voice.status': VoiceStatusPayload;
  'voice.transcript': VoiceTranscriptPayload;
  'voice.interrupted': Record<string, never>;
  'todo.updated': TodoUpdatedPayload;
  'review.summary': ReviewSummaryPayload;
  'request.cancel': RequestCancelPayload;
}

export interface ChangeSignalPayload {
  readonly type: string;
}

export interface StreamDeltaPayload {
  readonly text: string;
  readonly sessionId: SessionId;
}

export interface MessageCompletePayload {
  readonly sessionId: SessionId;
  readonly rowId: RowId;
  readonly text: string;
  readonly role?: 'user' | 'assistant' | 'system';
  readonly usage?: UsagePayload;
  readonly outcome: 'success' | 'error' | 'interrupted' | 'stopped';
}

export interface MessageInterimPayload {
  readonly sessionId: SessionId;
  readonly text: string;
}

export interface MessageReactionPayload {
  readonly sessionId: SessionId;
  readonly rowId: RowId;
  readonly reaction: string;
}

export interface ToolStartPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
}

export interface ToolGeneratingPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly argsDelta: Record<string, unknown>;
}

export interface ToolCompletePayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly name: string;
  readonly result: unknown;
  readonly summary?: string;
  readonly diff?: string;
  readonly todoSnapshot?: unknown;
}

export interface ToolOutputRiskPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly riskType: 'prompt_injection' | 'secret' | 'pii' | 'other';
  readonly details: string;
}

export interface SessionLiveInfo {
  readonly sessionId: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly status: 'active' | 'idle' | 'waiting_input' | 'streaming';
  readonly agentId?: AgentId;
  readonly groupId?: GroupId;
  readonly model?: string;
  readonly tools: readonly string[];
  readonly budget?: GroupBudget;
}

export interface SessionUsagePayload {
  readonly sessionId: SessionId;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number;
}

export interface SessionTitlePayload {
  readonly sessionId: SessionId;
  readonly title: string;
}

export interface SessionReclaimedPayload {
  readonly sessionId: SessionId;
  readonly reason: string;
  readonly newOwner?: string;
}

export interface SessionResumeProgressPayload {
  readonly sessionId: SessionId;
  readonly progress: number;
  readonly stage: string;
}

export interface SessionControlUpdatePayload {
  readonly sessionId: SessionId;
  readonly control: unknown;
}

export interface TerminalOutputPayload {
  readonly sessionId: SessionId;
  readonly processId: string;
  readonly data: string;
}

export interface TerminalClosePayload {
  readonly sessionId: SessionId;
  readonly processId: string;
  readonly exitCode: number;
}

export interface SubagentEventPayload {
  readonly sessionId: SessionId;
  readonly subagentId: string;
  readonly name: string;
  readonly data?: unknown;
}

export interface SideAgentCompletePayload {
  readonly sessionId: SessionId;
  readonly subagentId: string;
  readonly result: unknown;
}

export interface MoaAggregatingPayload {
  readonly sessionId: SessionId;
  readonly references: number;
}

export interface MoaPhasePayload {
  readonly sessionId: SessionId;
  readonly phase: string;
}

export interface MoaProgressPayload {
  readonly sessionId: SessionId;
  readonly completed: number;
  readonly total: number;
}

export interface MoaReferencePayload {
  readonly sessionId: SessionId;
  readonly referenceId: string;
  readonly output: string;
}

export interface ErrorPayload {
  readonly sessionId?: SessionId;
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
  readonly details?: unknown;
}

export interface NoticePayload {
  readonly key: string;
  readonly message: string;
  readonly level: 'info' | 'warning' | 'error';
  readonly action?: { label: string; action: string };
}

export interface NotificationShowPayload {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly level: 'info' | 'warning' | 'error';
}

export interface NotificationClearPayload {
  readonly key: string;
}

export interface StatusUpdatePayload {
  readonly sessionId: SessionId;
  readonly kind: 'status' | 'lifecycle' | 'compacting' | 'goal' | 'loop' | 'heartbeat' | 'process';
  readonly message: string;
  readonly progress?: number;
}

export interface ConnectionRequestPayload {
  readonly requestId: RequestId;
  readonly connectionId: ConnectionId;
  readonly type: string;
  readonly title: string;
  readonly description: string;
}

export interface ConnectionUpdatePayload {
  readonly connectionId: ConnectionId;
  readonly status: 'pending' | 'connected' | 'failed' | 'disconnected';
  readonly details?: string;
}

export interface PreviewOpenPayload {
  readonly sessionId: SessionId;
  readonly url: string;
  readonly title: string;
}

export interface PreviewClosePayload {
  readonly sessionId: SessionId;
  readonly tabId?: string;
}

export interface PreviewRestartProgressPayload {
  readonly taskId: string;
  readonly text: string;
  readonly level?: string;
}

export interface LayoutApplyPayload {
  readonly preset: string;
}

export interface PaneRevealPayload {
  readonly pane: string;
}

export interface TipShowPayload {
  readonly elementId: string;
  readonly text: string;
}

export interface PetChangedPayload {
  readonly petId: string;
  readonly spritesheet: string;
}

export interface PetGenerateProgressPayload {
  readonly progress: number;
  readonly stage: string;
}

export interface PetHatchProgressPayload {
  readonly progress: number;
  readonly row: number;
}

export interface SkinPayload {
  readonly name: string;
  readonly colors: Record<string, string>;
}

export interface SetupReadyPayload {
  readonly profile: string;
}

export interface BillingStepUpVerificationPayload {
  readonly url: string;
  readonly code: string;
}

export interface WakeDetectedPayload {
  readonly sessionId: SessionId;
  readonly phrase: string;
}

export interface VoiceStatusPayload {
  readonly sessionId: SessionId;
  readonly status: 'listening' | 'processing' | 'idle' | 'error';
}

export interface VoiceTranscriptPayload {
  readonly sessionId: SessionId;
  readonly text: string;
  readonly final: boolean;
}

export interface TodoUpdatedPayload {
  readonly sessionId: SessionId;
  readonly todos: readonly unknown[];
}

export interface ReviewSummaryPayload {
  readonly sessionId: SessionId;
  readonly summary: string;
  readonly issues: readonly string[];
}

export interface RequestCancelPayload {
  readonly requestId: RequestId;
  readonly reason: string;
}

export interface BrowserControllerCommandPayload {
  readonly controllerId: string;
  readonly action: string;
  readonly args: Record<string, unknown>;
}

export interface BrowserControllerCancelPayload {
  readonly controllerId: string;
}

export interface BrowserProgressPayload {
  readonly stage: string;
  readonly progress: number;
}

export interface UsagePayload {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number;
}

// ============================================================================
// Server Request Types (Server → Client requests)
// ============================================================================

export type ApprovalChoice = 'allow' | 'deny' | 'other';

export interface ApprovalRequestParams {
  readonly sessionId: SessionId;
  readonly requestId: RequestId;
  readonly command?: string;
  readonly description?: string;
  readonly choices?: readonly ApprovalChoice[];
  readonly allowPermanent?: boolean;
  readonly allowSession?: boolean;
  readonly smartDenied?: boolean;
  readonly toolName?: string;
  readonly gatewaySessionId?: SessionId;
  readonly [key: string]: unknown;
}

export interface ApprovalResult {
  readonly choice: ApprovalChoice;
  readonly all?: boolean;
}

// ============================================================================
// Server Request Map (Server → Client requests)
// ============================================================================

export interface ServerRequestMap {
  readonly approval: { params: ApprovalServerRequestParams; result: ApprovalResult };
  readonly clarify: { params: ClarifyRequestParams; result: ClarifyResult };
  readonly 'preview.act': { params: PreviewActRequestParams; result: ValueResult };
  readonly 'preview.read': { params: ReadRangeRequestParams; result: ValueResult };
  readonly secret: { params: SecretRequestParams; result: ValueResult };
  readonly sudo: { params: SudoRequestParams; result: ValueResult };
  readonly 'terminal.read': { params: ReadRangeRequestParams; result: ValueResult };
  readonly tour: { params: TourRequestParams; result: ValueResult };
  readonly 'vault.code': { params: VaultCodeRequestParams; result: ValueResult };
  readonly 'vault.save_login': { params: VaultSaveLoginRequestParams; result: ValueResult };
  readonly 'vault.unlock_prompt': { params: VaultUnlockRequestParams; result: ValueResult };
  readonly 'window.read': { params: EmptyRequestParams; result: ValueResult };
}

export type ServerRequestMethod = keyof ServerRequestMap;

// ============================================================================
// Zod Schemas for Runtime Validation
// ============================================================================

import { z } from 'zod';

// Re-export zod for consumers
export { z };

export const SessionIdSchema = z.string().describe('SessionId');
export const ConnectionIdSchema = z.string().describe('ConnectionId');
export const AgentIdSchema = z.string().describe('AgentId');
export const GroupIdSchema = z.string().describe('GroupId');
export const RequestIdSchema = z.string().describe('RequestId');
export const RowIdSchema = z.string().describe('RowId');

export const RpcRequestSchema = <M extends string, P extends z.ZodTypeAny>(method: M, paramsSchema: P) =>
  z.object({
    jsonrpc: z.literal('2.0'),
    id: RequestIdSchema,
    method: z.literal(method),
    params: paramsSchema,
  });

export const RpcResponseSchema = <R extends z.ZodTypeAny>(resultSchema: R) =>
  z.object({
    jsonrpc: z.literal('2.0'),
    id: RequestIdSchema,
    result: resultSchema.optional(),
    error: z.object({
      code: z.number(),
      message: z.string(),
      data: z.unknown().optional(),
    }).optional(),
  });

export const SessionCreateParamsSchema = z.object({
  title: z.string().optional(),
  kind: z.enum(['chat', 'room', 'swarm'] as const).optional(),
  profile: z.string().optional(),
  parentSessionId: SessionIdSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const SessionListParamsSchema = z.object({
  profile: z.string().optional(),
  limit: z.number().int().positive().optional(),
  offset: z.number().int().nonnegative().optional(),
  kind: z.enum(['chat', 'room', 'swarm'] as const).optional(),
});

export const AgentSummarySchema = z.object({
  id: AgentIdSchema,
  name: z.string(),
  role: z.string(),
  model: z.string().optional(),
  tools: z.array(z.string()),
  composition: z.enum(['solo', 'swarm', 'specialist', 'researcher', 'verifier'] as const),
  isolationMode: z.enum(['direct', 'temp-worktree', 'container'] as const),
  presence: z.enum(['active', 'idle', 'busy', 'offline'] as const),
  mandate: z.string().optional(),
  group: z.string().optional(),
});

export const McpCostEstimateSchema = z.object({
  serverId: z.string(),
  toolName: z.string(),
  estimatedCostUsd: z.number(),
  costUnit: z.enum(['call', 'token', 'byte'] as const),
  confidence: z.enum(['low', 'medium', 'high'] as const),
  currency: z.string(),
  usdRate: z.number(),
});

export const ApprovalScopeSchema = z.enum(['once', 'session', 'duration', 'always'] as const);

export const PendingApprovalSchema = z.object({
  id: z.string(),
  sessionId: SessionIdSchema,
  kind: z.enum(['tool', 'command', 'spend', 'config', 'connection'] as const),
  title: z.string(),
  description: z.string(),
  riskLevel: z.enum(['low', 'medium', 'high', 'critical'] as const),
  requestedBy: z.object({
    type: z.enum(['human', 'agent', 'system'] as const),
    id: z.string(),
    name: z.string().optional(),
  }),
  estimatedCostUsd: z.number().optional(),
  expiresAt: z.number().optional(),
  scopeOptions: z.array(ApprovalScopeSchema),
  defaultScope: ApprovalScopeSchema,
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const GatewayCapabilitiesResultSchema = z.object({
  version: z.string(),
  protocolVersion: z.string(),
  features: z.array(z.string()),
  maxMessageSize: z.number(),
  supportedTransports: z.array(z.enum(['websocket', 'ipc', 'http'] as const)),
});

export const GatewayReadyPayloadSchema = z.object({
  sessionId: SessionIdSchema,
  profile: z.string(),
  capabilities: GatewayCapabilitiesResultSchema,
  skin: z.object({
    name: z.string(),
    colors: z.record(z.string(), z.string()),
  }),
  changeEventCapability: z.boolean(),
  replayEpoch: z.number(),
});

// ============================================================================
// Runtime Control Wire Contracts
// ============================================================================
// The Gateway control surface exposes session-scoped settings as key/value
// writes (`config.set`), a workspace attachment (`session.cwd.set`), a prompt
// submit (`prompt.submit`) and a turn stop (`session.interrupt`).
//
// These wire contracts were verified against the legacy desktop client, which
// speaks this protocol against the live Gateway. The TypeScript side stays
// camelCase (EN-First rule); the client below emits the snake_case wire names.

/** Params for the `config.set` method (per-session key/value settings). */
export interface RuntimeConfigSetParams {
  /** The session that owns the setting. Omitted = the gateway's active session. */
  readonly sessionId?: string | undefined;
  /** Setting key, e.g. `model` or `reasoning`. */
  readonly key: string;
  /** The value written for the key. */
  readonly value: string;
}

/**
 * Result of `config.set`.
 *
 * `deferred` means the Gateway queued the write for the next turn start —
 * a model switch requested mid-turn is applied when the turn ends.
 */
export interface RuntimeConfigSetResult {
  readonly key: string;
  readonly value: string;
  readonly deferred?: boolean;
  readonly scope?: string;
}

/** Params for `chat.send` (send a prompt to a live session). */
export interface RuntimePromptSubmitParams {
  readonly sessionId: string;
  /** The message text the Gateway records as the user turn. */
  readonly message: string;
  /** The calling surface; the Gateway records it on the turn. */
  readonly platform?: 'desktop' | 'web';
}

/** Params for `session.interrupt` (stop the running turn). */
export interface RuntimeSessionInterruptParams {
  readonly sessionId: string;
}

/**
 * Params for `session.patch` — the canonical per-session write on the Gateway
 * control socket. Every field is optional; only the fields sent are patched.
 */
export interface RuntimeSessionPatchParams {
  /**
   * The session to patch. Omitted = the Gateway connection's active session,
   * which is what a desktop-scoped change means.
   */
  readonly sessionId?: string | undefined;
  readonly label?: string | null;
  /** Workspace directory hint for the session. */
  readonly workspaceHint?: string | null;
  readonly pinned?: boolean;
  /** Model selection as the Gateway records it (`<model> --provider <provider>`). */
  readonly modelProfile?: string | null;
}

/** What `session.patch` returns: the session's stored metadata after the write. */
export interface RuntimeSessionPatchResult {
  readonly label: string | null;
  readonly workspaceHint: string | null;
  readonly pinned: boolean;
  readonly modelProfile: string | null;
  readonly updatedAt: string | null;
}

// ============================================================================
// Type Exports for Consumers
// ============================================================================

export type SessionCreateParamsType = z.infer<typeof SessionCreateParamsSchema>;
export type SessionListParamsType = z.infer<typeof SessionListParamsSchema>;
export type AgentSummaryType = z.infer<typeof AgentSummarySchema>;
export type McpCostEstimateType = z.infer<typeof McpCostEstimateSchema>;
export type ApprovalScopeType = z.infer<typeof ApprovalScopeSchema>;
export type PendingApprovalType = z.infer<typeof PendingApprovalSchema>;
export type GatewayCapabilitiesResultType = z.infer<typeof GatewayCapabilitiesResultSchema>;
export type GatewayReadyPayloadType = z.infer<typeof GatewayReadyPayloadSchema>;

export type ApprovalChoiceType = ApprovalChoice;
export type ServerRequestMapType = ServerRequestMap;
export type ServerRequestMethodType = ServerRequestMethod;
export type ApprovalServerRequestParamsType = ApprovalServerRequestParams;
export type ApprovalRequestParamsType = ApprovalRequestParams;
export type ApprovalResultType = ApprovalResult;
export type ClarifyRequestParamsType = ClarifyRequestParams;
export type ClarifyResultType = ClarifyResult;
export type SudoRequestParamsType = SudoRequestParams;
export type ValueResultType = ValueResult;
export type SecretRequestParamsType = SecretRequestParams;
export type VaultUnlockRequestParamsType = VaultUnlockRequestParams;
export type VaultSaveLoginRequestParamsType = VaultSaveLoginRequestParams;
export type VaultCodeRequestParamsType = VaultCodeRequestParams;
export type ReadRangeRequestParamsType = ReadRangeRequestParams;
export type EmptyRequestParamsType = EmptyRequestParams;
export type PreviewActRequestParamsType = PreviewActRequestParams;
export type TourRequestParamsType = TourRequestParams;