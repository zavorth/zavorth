import type { TurnTokenomics, ApprovalRequest } from '@zavorth/ui';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export interface ToolCallExecution {
  readonly id: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly status: 'pending' | 'running' | 'success' | 'error';
  readonly result?: string;
  readonly error?: string;
  readonly durationMs?: number;
}

export interface WorkspaceMessage {
  readonly id: string;
  readonly role: MessageRole;
  readonly content: string;
  readonly timestamp: number;
  readonly thoughts?: string;
  readonly thinkingDurationMs?: number;
  readonly tokenomics?: TurnTokenomics;
  readonly approvalRequest?: ApprovalRequest;
  readonly toolCalls?: readonly ToolCallExecution[];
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

export interface WorkspaceProject {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly createdAt: number;
  readonly branch?: string;
  readonly dirtyCount?: number;
  readonly worktrees?: readonly WorkspaceProjectWorktree[];
}

export interface WorkspaceSession {
  readonly id: string;
  readonly title: string;
  readonly isPinned: boolean;
  readonly workspaceId?: string;
  readonly workspaceName?: string;
  /** The agent this session belongs to, when the session is an agent's own. */
  readonly botId?: string;
  readonly statusIndicator?: 'blue' | 'amber' | 'green' | 'none';
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messages: readonly WorkspaceMessage[];
  readonly subagents: readonly SubagentSession[];
  readonly activeTasks: readonly BackgroundTask[];
}
