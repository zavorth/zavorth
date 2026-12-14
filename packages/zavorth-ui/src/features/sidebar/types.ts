export const DISPLAY_OPTIONS_POPOVER_ID = 'zavorth-display-options';

export type SidebarTab = 'sessions' | 'bots' | 'projects';

export type SessionStatusIndicator = 'blue' | 'amber' | 'green' | 'none';

export type SessionTriageFilter = 'all' | 'needs-attention' | 'working' | 'unread';

export interface TriagePillItem {
  readonly id: SessionTriageFilter;
  readonly label: string;
  readonly count: number;
  readonly testId?: string | undefined;
}

export type SessionEnvironment = 'local' | 'worktree' | 'remote';

export type SessionSource = 'chat' | 'automation' | 'plugin';

export type SessionEnvironmentFilter = 'all' | 'local' | 'remote';

export type SidebarTriageStatus = 'needs-attention' | 'working' | 'unread' | 'ready';

export interface SidebarDisplayFlags {
  readonly showWorktree: boolean;
  readonly showDecorations: boolean;
}

export interface SidebarActiveFilterChip {
  readonly id: string;
  readonly label: string;
  readonly onClear: () => void;
}

export interface SessionSummary {
  readonly id: string;
  readonly title: string;
  /** Last non-empty message text, folded into sidebar search. */
  readonly preview?: string | undefined;
  readonly projectId?: string | undefined;
  readonly projectName?: string | undefined;
  readonly isPinned: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly lastPromptAt?: number | undefined;
  readonly totalTokens?: number | undefined;
  readonly costCents?: number | undefined;
  readonly modelId?: string | undefined;
  readonly statusIndicator?: SessionStatusIndicator | undefined;
  readonly triageStatus?: SidebarTriageStatus | undefined;
  readonly isArchived?: boolean | undefined;
  readonly messageCount?: number | undefined;
  readonly repoName?: string | undefined;
  readonly environment?: SessionEnvironment | undefined;
  readonly source?: SessionSource | undefined;
  readonly worktreeBranch?: string | undefined;
  readonly cwd?: string | undefined;
  readonly todoProgress?: string | undefined;
  readonly diffAdditions?: number | undefined;
  readonly diffDeletions?: number | undefined;
  readonly dirtyCount?: number | undefined;
  readonly parentSessionId?: string | undefined;
  readonly branchKind?: 'side' | 'fork' | undefined;
  readonly hasDraft?: boolean | undefined;
}

export type DateGroupKey = 'today' | 'yesterday' | 'past7days' | 'past30days' | 'older';

export const DATE_GROUP_LABELS: Readonly<Record<DateGroupKey, string>> = {
  today: 'Today',
  yesterday: 'Yesterday',
  past7days: 'Previous 7 Days',
  past30days: 'Previous 30 Days',
  older: 'Older',
};

export type SidebarSortOrder =
  | 'updated'
  | 'last-prompt'
  | 'custom'
  | 'created'
  | 'tokens'
  | 'cost';

export type ProjectSortOrder = 'updated' | 'last-prompt' | 'custom';

export type SidebarGroupingMode =
  | 'date'
  | 'project'
  | 'repo'
  | 'environment'
  | 'status'
  | 'none';

export type BotComposition =
  | 'specialist'
  | 'verifier'
  | 'researcher'
  | 'executor'
  | 'critic'
  | 'observer'
  | 'background'
  | 'team'
  | 'swarm'
  | 'kanban';

export type BotIsolationMode =
  | 'direct'
  | 'temp-worktree'
  | 'docker'
  | 'wsl'
  | 'external-sandbox';

export type BotPresence = 'idle' | 'active' | 'busy';

export type BotAvatarKind =
  | 'bot'
  | 'database'
  | 'shield'
  | 'cloud'
  | 'globe'
  | 'sparkles'
  | 'terminal'
  | (string & {});

export type BotLook = 'orb' | 'face' | 'pet' | 'ai';

export type BotReasoningEffort = 'low' | 'medium' | 'high' | 'max';

export type BotPermissionMode = 'workspace' | 'ask' | 'full';

export interface BotSummary {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly avatar: BotAvatarKind;
  readonly composition: BotComposition;
  readonly isolationMode: BotIsolationMode;
  readonly presence: BotPresence;
  readonly modelPreference?: string | undefined;
  readonly fallbackModelPreference?: string | undefined;
  readonly reasoningEffort?: BotReasoningEffort | undefined;
  readonly permissionMode?: BotPermissionMode | undefined;
  readonly agentsMd?: string | undefined;
  readonly allowedTools?: readonly string[] | undefined;
  readonly allowedFolders?: readonly string[] | undefined;
  readonly computerUseEnabled?: boolean | undefined;
  readonly routinesCount?: number | undefined;
  readonly mandate?: string | undefined;
  readonly activeTask?: string | undefined;
  readonly look?: BotLook | undefined;
  readonly color?: string | undefined;
  readonly orbPalette?: { readonly bg?: string; readonly c1: string; readonly c2: string; readonly c3: string; readonly c4: string } | undefined;
  readonly shape?: string | undefined;
  readonly group?: string | undefined;
  readonly isPinned?: boolean | undefined;
}

export interface BotGroupSummary {
  readonly id: string;
  readonly title: string;
  readonly memberIds: readonly string[];
  readonly leaderId?: string | undefined;
  /** How the host routes a room message: everyone, lead or auto. */
  readonly routing?: 'everyone' | 'lead' | 'auto' | undefined;
  readonly sessionId?: string | undefined;
  readonly isPinned?: boolean | undefined;
  readonly description?: string | undefined;
}

export interface ProjectWorktree {
  readonly id: string;
  readonly path: string;
  readonly branch: string;
  readonly isPrimary: boolean;
  readonly isAgentWorktree?: boolean | undefined;
  readonly dirtyCount?: number | undefined;
}

export interface ProjectSummary {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly createdAt: number;
  readonly lastOpenedAt?: number | undefined;
  readonly repoName?: string | undefined;
  readonly branch?: string | undefined;
  readonly dirtyCount?: number | undefined;
  readonly diffAdditions?: number | undefined;
  readonly diffDeletions?: number | undefined;
  readonly worktrees?: readonly ProjectWorktree[] | undefined;
  readonly sessionsCount?: number | undefined;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Groups sessions chronologically according to updatedAt timestamp.
 */
export function groupSessionsByDate(
  sessions: readonly SessionSummary[],
  nowMs: number = Date.now()
): Record<DateGroupKey, SessionSummary[]> {
  const result: Record<DateGroupKey, SessionSummary[]> = {
    today: [],
    yesterday: [],
    past7days: [],
    past30days: [],
    older: [],
  };

  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTodayMs = startOfToday.getTime();
  const startOfYesterdayMs = startOfTodayMs - ONE_DAY_MS;
  const startOfPast7DaysMs = startOfTodayMs - 7 * ONE_DAY_MS;
  const startOfPast30DaysMs = startOfTodayMs - 30 * ONE_DAY_MS;

  for (const session of sessions) {
    const timestamp = session.updatedAt || session.createdAt;
    if (timestamp >= startOfTodayMs) {
      result.today.push(session);
    } else if (timestamp >= startOfYesterdayMs) {
      result.yesterday.push(session);
    } else if (timestamp >= startOfPast7DaysMs) {
      result.past7days.push(session);
    } else if (timestamp >= startOfPast30DaysMs) {
      result.past30days.push(session);
    } else {
      result.older.push(session);
    }
  }

  return result;
}
