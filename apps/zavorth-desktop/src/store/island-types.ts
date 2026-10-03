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
}

export interface IslandSubagentSummary {
  id: string;
  goal: string;
  status: SubagentStatus;
  currentTool?: string;
}

export interface IslandStatePayload {
  activeSessionId: string | null;
  isBusy: boolean;
  isAwaiting: boolean;
  activeSubagentsCount: number;
  subagents: IslandSubagentSummary[];
  approvalRequest: IslandApprovalRequest | null;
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
