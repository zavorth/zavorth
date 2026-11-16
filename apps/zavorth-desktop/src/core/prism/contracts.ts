/**
 * contracts.ts (Desktop PrismUI)
 *
 * Canonical protocol channels, message contracts, security constraints,
 * and capability specifications for the Desktop Universal Bidirectional Bridge.
 */

export const MAX_WIDGET_PAYLOAD_BYTES = 512 * 1024; // 512 KB boundary protection

export const PRISM_CHANNELS = {
  STATE_SYNC: 'zavorth:prism:state-sync',
  STATE_UPDATE: 'zavorth:prism:state-update',
  INTENT: 'zavorth:prism:intent',
  EVENT: 'zavorth:prism:event',
  RESIZE: 'zavorth:prism:resize',
  THEME: 'zavorth:prism:theme',
  SNAPSHOT_REQUEST: 'zavorth:prism:snapshot-request',
  SNAPSHOT_REPLY: 'zavorth:prism:snapshot-reply',
  CALL_TOOL: 'zavorth:prism:call-tool',
  ERROR: 'zavorth:prism:error',
} as const;

export type PrismChannelType = (typeof PRISM_CHANNELS)[keyof typeof PRISM_CHANNELS];

export type DesktopWidgetTemplate =
  | 'metric-card'
  | 'chart-view'
  | 'streaming-chart'
  | 'interactive-form'
  | 'interactive-choice'
  | 'single-choice'
  | 'multi-choice'
  | 'data-table'
  | 'timeline-view'
  | 'simulator'
  | 'slider'
  | 'quiz'
  | 'map-view'
  | '3d-model'
  | 'threejs'
  | 'canvas-studio'
  | 'media-embed';

export interface DesktopWidgetCapabilities {
  readonly netOrigins?: readonly string[] | string[];
  readonly tools?: readonly string[] | string[];
  readonly ticket?: string;
  readonly confirmIntents?: boolean;
}

export interface DesktopWidgetSpec {
  id: string;
  title: string;
  template?: DesktopWidgetTemplate | string;
  widgetCode?: string;
  report?: Record<string, unknown>;
  size?: 'inline' | 'compact' | 'expanded' | 'full' | string;
  pinned?: boolean;
  sessionId?: string;
  capabilities?: DesktopWidgetCapabilities;
  state?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface PrismBridgeMessage<T = unknown> {
  readonly type: PrismChannelType;
  readonly token: string;
  readonly id?: string;
  readonly payload?: T;
  readonly patch?: Record<string, unknown>;
  readonly prompt?: string;
  readonly displayKind?: 'hidden' | 'visible';
  readonly height?: number;
  readonly theme?: Record<string, string>;
  readonly dataUrl?: string;
  readonly error?: string;
  readonly toolName?: string;
  readonly toolArgs?: Record<string, unknown>;
}

export interface PrismStateSyncMessage {
  readonly type: typeof PRISM_CHANNELS.STATE_SYNC;
  readonly token: string;
  readonly patch: Record<string, unknown>;
}

export interface PrismStateUpdateMessage {
  readonly type: typeof PRISM_CHANNELS.STATE_UPDATE;
  readonly token: string;
  readonly state: Record<string, unknown>;
}

export interface PrismIntentMessage {
  readonly type: typeof PRISM_CHANNELS.INTENT;
  readonly token: string;
  readonly prompt: string;
  readonly displayKind?: 'hidden' | 'visible';
}

export interface PrismEventMessage<T = unknown> {
  readonly type: typeof PRISM_CHANNELS.EVENT;
  readonly token: string;
  readonly payload: T;
}

export interface PrismResizeMessage {
  readonly type: typeof PRISM_CHANNELS.RESIZE;
  readonly token: string;
  readonly height: number;
}

export interface PrismThemeMessage {
  readonly type: typeof PRISM_CHANNELS.THEME;
  readonly token: string;
  readonly theme: Record<string, string>;
}

export interface PrismSnapshotRequestMessage {
  readonly type: typeof PRISM_CHANNELS.SNAPSHOT_REQUEST;
  readonly id: string;
  readonly token: string;
}

export interface PrismSnapshotReplyMessage {
  readonly type: typeof PRISM_CHANNELS.SNAPSHOT_REPLY;
  readonly id: string;
  readonly token: string;
  readonly dataUrl?: string;
  readonly error?: string;
}

export interface PrismCallToolMessage {
  readonly type: typeof PRISM_CHANNELS.CALL_TOOL;
  readonly token: string;
  readonly toolName: string;
  readonly toolArgs: Record<string, unknown>;
}

export interface PrismErrorMessage {
  readonly type: typeof PRISM_CHANNELS.ERROR;
  readonly token: string;
  readonly error: string;
  readonly details?: string;
}

export function isPrismBridgeMessage(data: unknown): data is PrismBridgeMessage {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.type === 'string' &&
    typeof candidate.token === 'string' &&
    Object.values(PRISM_CHANNELS).includes(candidate.type as PrismChannelType)
  );
}
