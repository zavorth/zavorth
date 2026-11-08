import type { GatewayBrowserClient, GatewayHelloOk } from "../../api/gateway.ts";
import type { AgentsListResult, GatewaySessionRow, SessionBranch } from "../../api/types.ts";
import type { ApplicationChatSubmissions } from "../../app/chat-submissions.ts";
import type { ApplicationConfigCapability } from "../../app/config.ts";
import type { ExecApprovalRequest } from "../../app/exec-approval.ts";
import type { ApplicationOverlays } from "../../app/overlays-types.ts";
import type { AuthenticatedUser } from "../../app/user-profile.ts";
import type {
  ChatAttachment,
  ChatQueueItem,
  ChatReplyTarget,
  HumanMention,
} from "../../lib/chat/chat-types.ts";
import type { SessionCapability, SessionMessageSubscription } from "../../lib/sessions/index.ts";
import type { ChatHistoryCursor, ChatHistoryPagination } from "./chat-history-pagination.ts";
import type { ChatPendingInputView } from "./chat-pending-inputs.types.ts";
import type { ChatRunStartupState } from "./chat-run-startup.ts";
import type { ChatRunError, LocalTerminalReconcile } from "./run-lifecycle.ts";
import type { ChatMessageCache } from "./session-message-cache.ts";
import type { StreamCausalBoundaryState } from "./stream-causal-boundary.ts";
import type {
  ChatReasoning,
  ToolStreamState,
  ProviderPolicyNotice,
  RunOutputUsage,
} from "./tool-stream-contract.ts";

export type ChatAgentsListSnapshot = Partial<Omit<AgentsListResult, "agents">> & {
  agents?: AgentsListResult["agents"];
};

export type ChatHistorySessions = Pick<SessionCapability, "captureReconcile">;
export type ChatHistoryHost = ChatState & { sessions: ChatHistorySessions };

export interface SessionApprovalReplayState {
  client: GatewayBrowserClient | null;
  connectionEpoch: number;
  sessionKey: string;
  agentId?: string;
  complete: boolean;
}

export interface SovereignChatConnectionMesh {
  client: GatewayBrowserClient | null;
  connected: boolean;
  connectionEpoch: number;
  gatewayWorkPaused?: boolean;
  mediaPolicyEpoch?: number;
  uploadConfig?: ApplicationConfigCapability;
  hello: GatewayHelloOk | null;
  selfUser?: AuthenticatedUser | null;
  canvasPluginSurfaceUrl?: string | null;
  settings?: {
    chatPersistCommentary?: boolean;
    gatewayUrl?: string | null;
  };
}

export interface SovereignChatMessageFeed {
  sessionKey: string;
  currentSessionId?: string | null;
  reconnectResumeSessionId?: string | null;
  chatLoading: boolean;
  chatHistoryPagination: ChatHistoryPagination;
  chatMessages: unknown[];
  chatPendingInputs?: ChatPendingInputView;
  chatMessagesBySession?: ChatMessageCache;
  chatHistoryCursor?: ChatHistoryCursor;
  chatDisplayedLeafEntryId?: string | null;
  chatVerboseLevel: string | null;
  chatQueueModeOverride?: GatewaySessionRow["queueMode"];
  chatEffectiveQueueMode?: GatewaySessionRow["effectiveQueueMode"];
}

export interface SovereignChatComposerPipeline {
  chatSubmissions?: ApplicationChatSubmissions;
  hasPendingInitialTurn?: (sessionKey: string) => boolean;
  isRouteSessionPending?: () => boolean;
  chatSending: boolean;
  chatMessage: string;
  chatMentions?: readonly HumanMention[];
  chatAttachments: ChatAttachment[];
  chatQueue: ChatQueueItem[];
  chatReplyTarget?: ChatReplyTarget | null;
  resetChatInputHistoryNavigation?: () => void;
}

export interface SovereignChatExecutionTelemetry {
  chatRunId: string | null;
  chatRunLifecycleGeneration?: number;
  chatRunSessionAbortable?: boolean;
  chatRunUsageById?: Map<string, RunOutputUsage>;
  providerPolicyNotice?: ProviderPolicyNotice | null;
  chatStream: string | null;
  chatStreamStartedAt: number | null;
  chatReasoning?: ChatReasoning | null;
  chatRunStartup?: ChatRunStartupState | null;
  lastError: string | null;
  chatError?: string | null;
  chatRunError?: ChatRunError | null;
  chatDismissedRunErrorId?: string | null;
  lastLocalTerminalReconcile?: LocalTerminalReconcile | null;
}

export interface SovereignChatGovernanceScope {
  reconcileApprovalTerminals?: ApplicationOverlays["reconcileApprovalTerminals"];
  assistantAgentId?: string | null;
  agentsList?: ChatAgentsListSnapshot | null;
  agentsSelectedId?: string | null;
  agentsError?: string | null;
  sessions?: Partial<SessionCapability>;
  chatSessionMessageSubscriptionRequestedKey?: string | null;
  chatSessionMessageSubscription?: SessionMessageSubscription | null;
  chatSessionApprovalQueue?: ExecApprovalRequest[];
  chatSessionApprovalReplay?: SessionApprovalReplayState;
  chatBranches?: SessionBranch[];
  chatBranchesSessionKey?: string | null;
  chatBranchesConnectionEpoch?: number | null;
  transcriptLoadingChanged?: () => void;
  historyRecoveryChanged?: () => void;
}

/**
 * Sovereign aggregated state model powering autonomous conversation interfaces.
 */
export type ChatState = StreamCausalBoundaryState &
  ToolStreamState &
  SovereignChatConnectionMesh &
  SovereignChatMessageFeed &
  SovereignChatComposerPipeline &
  SovereignChatExecutionTelemetry &
  SovereignChatGovernanceScope;
