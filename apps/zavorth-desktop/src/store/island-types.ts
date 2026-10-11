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
