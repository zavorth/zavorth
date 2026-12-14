import type { TurnTokenomics, ApprovalRequest, ChatAttachment } from '@zavorth/ui';
import type { SessionLiveSteps } from './sessionSliceStore';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';
export type MessageDeliveryStatus = 'sending' | 'sent' | 'read' | 'failed';

export interface ToolCallExecution {
  readonly id: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly status: 'pending' | 'running' | 'success' | 'error';
  readonly result?: string;
  readonly error?: string;
  readonly durationMs?: number;
}

export interface RecalledMemoryRef {
  readonly id: string;
  readonly summary: string;
  readonly source?: string | undefined;
  readonly score?: number | undefined;
}

export interface WorkspaceMessage {
  readonly id: string;
  readonly role: MessageRole;
  readonly content: string;
  readonly timestamp: number;
  readonly deliveryStatus?: MessageDeliveryStatus;
  readonly retryPrompt?: string;
  readonly thoughts?: string;
  readonly thinkingDurationMs?: number;
  readonly tokenomics?: TurnTokenomics;
  readonly approvalRequest?: ApprovalRequest;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly liveSteps?: SessionLiveSteps;
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
  readonly recalledMemories?: readonly RecalledMemoryRef[];
  readonly codeCitations?: readonly {
    readonly filePath: string;
    readonly lineStart?: number;
    readonly lineEnd?: number;
  }[];
}

export interface SubagentSession {
  readonly id: string;
  readonly parentSessionId: string;
  readonly name: string;
  readonly role: string;
  readonly branchName?: string;
  readonly worktreePath?: string;
  readonly status: 'spawning' | 'running' | 'waiting_approval' | 'idle' | 'completed' | 'failed';
  readonly unreadCount: number;
}

export interface BackgroundTask {
  readonly id: string;
  readonly title: string;
  readonly type: 'command' | 'subagent' | 'watch' | 'build';
  readonly startedAt: number;
  readonly status: 'running' | 'completed' | 'failed';
  readonly logs?: readonly string[];
}

export interface WorkspaceProjectWorktree {
  readonly id: string;
  readonly path: string;
  readonly branch: string;
  readonly isPrimary: boolean;
  readonly isAgentWorktree?: boolean;
}

export type SessionEnvironment = 'local' | 'worktree' | 'remote';
export type SessionSource = 'chat' | 'automation' | 'plugin';
export type SessionGroupByMode = 'project' | 'repo' | 'environment' | 'status' | 'none';
export type SessionSortOrder = 'updated' | 'last-prompt' | 'custom';
export type ProjectSortOrder = 'updated' | 'last-prompt' | 'custom';
export type SessionEnvironmentFilter = 'all' | 'local' | 'remote';

export interface SidebarFilterState {
  readonly last7Days: boolean;
  readonly automationsOnly: boolean;
  readonly pluginsOnly: boolean;
  readonly environment: SessionEnvironmentFilter;
}

export interface SidebarDisplayFlags {
  readonly showWorktree: boolean;
  readonly showDecorations: boolean;
}

export interface WorkspaceProject {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly createdAt: number;
  readonly repoName?: string;
  readonly branch?: string;
  readonly dirtyCount?: number;
  readonly diffAdditions?: number;
  readonly diffDeletions?: number;
  readonly worktrees?: readonly WorkspaceProjectWorktree[];
}

/**
 * The gateway that served a session row: endpoint identity plus gateway
 * profile. An absent owner means the local persistence plane.
 */
export interface SessionOwnerStamp {
  readonly connectionId: string;
  readonly profile: string;
}

export interface WorkspaceSession {
  readonly id: string;
  readonly title: string;
  readonly isPinned: boolean;
  /** The gateway that served this row; absent on local-plane rows. */
  readonly owner?: SessionOwnerStamp;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  /** The agent this session belongs to, when the session is an agent's own. */
  readonly botId?: string;
  readonly statusIndicator?: 'blue' | 'amber' | 'green' | 'none';
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly lastPromptAt?: number;
  readonly cwd?: string;
  readonly repoName?: string;
  readonly worktreeBranch?: string;
  readonly environment?: SessionEnvironment;
  readonly source?: SessionSource;
  readonly isArchived?: boolean;
  readonly parentSessionId?: string;
  readonly branchKind?: 'side' | 'fork';
  readonly sideContext?: {
    readonly sourceSessionTitle: string;
    readonly selectedText: string;
  };
  readonly messages: readonly WorkspaceMessage[];
  readonly subagents: readonly SubagentSession[];
  readonly activeTasks: readonly BackgroundTask[];
}
