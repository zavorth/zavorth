import type { SubagentStatus } from '@/store/subagents';

export type IslandMode = 'strip' | 'panel' | 'pinned';

export interface IslandRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface IslandApprovalRequest {
  id: string;
  requestId?: string;
  serverRequestId?: string;
  sessionId: string | null;
  command: string;
  description: string;
  dangerLevel: 'low' | 'medium' | 'high';
  /**
   * Patch preview for the change under approval, when the gateway's approval
   * model carries one. The current approval contract (command/description/
   * choices only) has no diff field, so this stays undefined until a backend
   * ships diff-bearing approvals — the dock renders it as soon as it arrives.
   */
  diffSnippet?: string;
}

export interface IslandSubagentSummary {
  id: string;
  goal: string;
  status: SubagentStatus;
  currentTool?: string;
}

/**
 * One mirrored chat entry for the island's dock prompt view. Structurally the
 * DockStore's PromptChatMessage (id/role/content) — the wire shape both
 * windows agree on.
 */
export interface IslandChatEntry {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

/**
 * File-edit footprint of the active turn, aggregated from the inline diffs
 * the gateway reports on mutating `tool.complete` events. Present only while
 * the active turn has at least one recorded diff; a new turn clears it.
 */
export interface IslandLiveDiff {
  /** Lines starting with `+` across the turn's diffs (unified-diff parse). */
  added: number;
  /** Lines starting with `-` across the turn's diffs (unified-diff parse). */
  removed: number;
  /** First lines of the most recent diff in the turn (bounded preview). */
  snippet?: string;
}

/**
 * Plan/usage saturation state for the island. Only what the runtime really
 * exposes: today the backend publishes no token-quota window, so
 * `tokensUsed`/`tokensLimit` stay unset and `saturated` derives from the
 * provider rate-limit failure the turn error surface classifies.
 */
export interface IslandPlanUsage {
  saturated: boolean;
  /** Which known limit saturated ('Free tier' | 'Provider rate limit'). */
  windowLabel?: string;
  tokensUsed?: number;
  tokensLimit?: number;
}

export interface IslandStatePayload {
  activeSessionId: string | null;
  isBusy: boolean;
  isAwaiting: boolean;
  activeSubagentsCount: number;
  subagents: IslandSubagentSummary[];
  approvalRequest: IslandApprovalRequest | null;
  /**
   * Bounded tail of the active session's user/assistant transcript. Pushed on
   * every state change, so it grows per streaming flush while a turn runs.
   */
  chatHistory?: IslandChatEntry[];
  /**
   * Present while the active session's latest turn failed on a provider rate
   * limit — the dock paints its `ratelimit` sentinel mood instead of the
   * busy/idle moods. Clears on the next push once the conversation moves on.
   */
  moodOverride?: 'ratelimit';
  /** Active-turn diff footprint; omitted when no tool reported a diff. */
  liveDiff?: IslandLiveDiff;
  /**
   * Plan saturation signal; omitted when the runtime has nothing real to
   * report (today: only a rate-limited turn makes this non-undefined).
   */
  planUsage?: IslandPlanUsage;
}

export type IslandControl =
  | { type: 'ready' }
  | { type: 'set-mode'; mode: IslandMode }
  | { type: 'open-app' }
  | { type: 'file-drop'; filePaths: string[] }
  | {
      type: 'chat-query';
      query: string;
      fileContext?: string;
    }
  | {
      type: 'approval-decision';
      sessionId: string | null;
      requestId?: string;
      serverRequestId?: string;
      choice: 'once' | 'deny' | 'permanent';
    };
