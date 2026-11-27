export type GhostStreamerStatus =
  | 'idle'
  | 'inspecting'
  | 'streaming'
  | 'applying'
  | 'paused'
  | 'completed';

export interface LineRange {
  readonly startLine: number;
  readonly endLine: number;
}

export interface GhostStreamerSnapshot {
  readonly status: GhostStreamerStatus;
  readonly agentLabel: string;
  readonly targetFilePath: string | null;
  readonly range: LineRange | null;
  readonly actionText: string;
  readonly streamedContent: string;
  readonly progress: number;
}
