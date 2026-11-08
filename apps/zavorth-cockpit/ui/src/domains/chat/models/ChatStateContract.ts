import type { GatewayBrowserClient as IGatewayRpcClient, GatewayHelloOk as IGatewayHelloPayload } from "../../../api/gateway.ts";
import type { AgentsListResult as IAgentListingPayload, GatewaySessionRow as ISessionRowEntity, SessionBranch as ISessionBranchRecord } from "../../../api/types.ts";
import type { ApplicationChatSubmissions as IChatSubmissionService } from "../../../app/chat-submissions.ts";
import type { ApplicationConfigCapability as IConfigCapabilityFacet } from "../../../app/config.ts";
import type { ExecApprovalRequest as IExecutionApprovalEntity } from "../../../app/exec-approval.ts";
import type { ApplicationOverlays as IOverlayRegistry } from "../../../app/overlays-types.ts";
import type { AuthenticatedUser as IAuthIdentity } from "../../../app/user-profile.ts";
import type {
  ChatAttachment as IChatMediaAttachment,
  ChatQueueItem as IOutboxQueueRecord,
  ChatReplyTarget as IMessageReplyAnchor,
  HumanMention as IUserMentionAnchor,
} from "../../../lib/chat/chat-types.ts";
import type { SessionCapability as ISessionEngineCapability, SessionMessageSubscription as IMessageStreamSubscription } from "../../../lib/sessions/index.ts";
import type { ChatHistoryCursor as ITranscriptCursor, ChatHistoryPagination as ITranscriptPaginationMetrics } from "../../../pages/chat/chat-history-pagination.ts";
import type { ChatPendingInputView as IPendingInputPresentation } from "../../../pages/chat/chat-pending-inputs.types.ts";
import type { ChatRunStartupState as IAgentStartupPhaseRecord } from "../../../pages/chat/chat-run-startup.ts";
import type { ChatRunError as IExecutionRunFault, LocalTerminalReconcile as ITerminalReconciliationStrategy } from "../../../pages/chat/run-lifecycle.ts";
import type { ChatMessageCache as ISessionMessageCacheStore } from "../../../pages/chat/session-message-cache.ts";
import type { StreamCausalBoundaryState as ICausalStreamBoundaryMetrics } from "../../../pages/chat/stream-causal-boundary.ts";
import type {
  ChatReasoning as IReasoningTracePayload,
  ToolStreamState as IActiveToolInvocationStream,
  ProviderPolicyNotice as IPolicyConstraintNotice,
  RunOutputUsage as ITokenConsumptionMetrics,
} from "../../../pages/chat/tool-stream-contract.ts";

export type ChatAgentsListSnapshot = Partial<Omit<IAgentListingPayload, "agents">> & {
  agents?: IAgentListingPayload["agents"];
};

export type ChatHistorySessions = Pick<ISessionEngineCapability, "captureReconcile">;
export type ChatHistoryHost = ChatState & { sessions: ChatHistorySessions };

export interface SessionApprovalReplayState {
  client: IGatewayRpcClient | null;
  connectionEpoch: number;
  sessionKey: string;
  agentId?: string;
  complete: boolean;
}

export interface SovereignTransportTopology {
  client: IGatewayRpcClient | null;
  connected: boolean;
  connectionEpoch: number;
  gatewayWorkPaused?: boolean;
  mediaPolicyEpoch?: number;
  uploadConfig?: IConfigCapabilityFacet;
  hello: IGatewayHelloPayload | null;
  selfUser?: IAuthIdentity | null;
  canvasPluginSurfaceUrl?: string | null;
  settings?: {
    chatPersistCommentary?: boolean;
    gatewayUrl?: string | null;
  };
}

export interface SovereignTranscriptFeed {
  sessionKey: string;
  currentSessionId?: string | null;
  reconnectResumeSessionId?: string | null;
  chatLoading: boolean;
  chatHistoryPagination: ITranscriptPaginationMetrics;
  chatMessages: unknown[];
  chatPendingInputs?: IPendingInputPresentation;
  chatMessagesBySession?: ISessionMessageCacheStore;
  chatHistoryCursor?: ITranscriptCursor;
  chatDisplayedLeafEntryId?: string | null;
  chatVerboseLevel: string | null;
  chatQueueModeOverride?: ISessionRowEntity["queueMode"];
  chatEffectiveQueueMode?: ISessionRowEntity["effectiveQueueMode"];
}

export interface SovereignComposerPipeline {
  chatSubmissions?: IChatSubmissionService;
  hasPendingInitialTurn?: (sessionKey: string) => boolean;
  isRouteSessionPending?: () => boolean;
  chatSending: boolean;
  chatMessage: string;
  chatMentions?: readonly IUserMentionAnchor[];
  chatAttachments: IChatMediaAttachment[];
  chatQueue: IOutboxQueueRecord[];
  chatReplyTarget?: IMessageReplyAnchor | null;
  resetChatInputHistoryNavigation?: () => void;
}

export interface SovereignExecutionTelemetry {
  chatRunId: string | null;
  chatRunLifecycleGeneration?: number;
  chatRunSessionAbortable?: boolean;
  chatRunUsageById?: Map<string, ITokenConsumptionMetrics>;
  providerPolicyNotice?: IPolicyConstraintNotice | null;
  chatStream: string | null;
  chatStreamStartedAt: number | null;
  chatReasoning?: IReasoningTracePayload | null;
  chatRunStartup?: IAgentStartupPhaseRecord | null;
  lastError: string | null;
  chatError?: string | null;
  chatRunError?: IExecutionRunFault | null;
  chatToolStream?: IActiveToolInvocationStream;
  localTerminalReconcile?: ITerminalReconciliationStrategy | null;
}

export interface SovereignEnvironmentGovernance {
  sessionBranches?: ISessionBranchRecord[];
  sessionBranchesLoading?: boolean;
  sessionBranchesActiveBranch?: string | null;
  activeExecApproval?: IExecutionApprovalEntity | null;
  pendingExecApprovals?: IExecutionApprovalEntity[];
  overlays?: IOverlayRegistry;
  agentsList?: ChatAgentsListSnapshot | null;
  assistantAgentId?: string | null;
  chatSendingScopeKey?: string | null;
  chatHistoryLoading?: boolean;
  currentSessionSubscription?: IMessageStreamSubscription | null;
}

export type ChatState = ICausalStreamBoundaryMetrics &
  SovereignTransportTopology &
  SovereignTranscriptFeed &
  SovereignComposerPipeline &
  SovereignExecutionTelemetry &
  SovereignEnvironmentGovernance;
