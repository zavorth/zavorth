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

export type GhostCursorAction =
  | 'idle'
  | 'pointing'
  | 'clicking'
  | 'inspecting'
  | 'resolving-node'
  | 'calculating-mutation'
  | 'synchronizing-tree'
  | 'generating';

export interface ZavorthGhostCursorBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ZavorthGhostCursorState {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly operatorLabel?: string;
  readonly operatorRole?: string;
  readonly action?: GhostCursorAction;
  readonly targetElementId?: string;
  readonly message?: string;
  readonly accentColor?: string;
  readonly activeNodeBounds?: ZavorthGhostCursorBounds | null;
  readonly diffHash?: string | null;
  readonly previousAttemptId?: string | null;
  readonly agentKind?: 'ui' | 'doc';
  readonly isStreaming?: boolean;
  readonly streamingToken?: string;
  readonly vectorPath?: string;
  readonly laserProgress?: number;
  readonly pathLength?: number;
  readonly isDimmed?: boolean;
}
