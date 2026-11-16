/**
 * contracts.ts (Desktop PrismUI)
 *
 * Canonical protocol channels and message contracts for the Desktop Universal Bidirectional Bridge.
 */

export const PRISM_CHANNELS = {
  STATE_SYNC: 'zavorth:prism:state-sync',
  STATE_UPDATE: 'zavorth:prism:state-update',
  INTENT: 'zavorth:prism:intent',
  EVENT: 'zavorth:prism:event',
  RESIZE: 'zavorth:prism:resize',
  THEME: 'zavorth:prism:theme',
} as const;

export type PrismChannelType = (typeof PRISM_CHANNELS)[keyof typeof PRISM_CHANNELS];

export interface DesktopWidgetCapabilities {
  readonly netOrigins?: readonly string[] | string[];
  readonly tools?: readonly string[] | string[];
}

export interface DesktopWidgetSpec {
  id: string;
  title: string;
  template?: string;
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
  readonly payload?: T;
  readonly patch?: Record<string, unknown>;
  readonly prompt?: string;
  readonly displayKind?: 'hidden' | 'visible';
  readonly height?: number;
  readonly theme?: Record<string, string>;
}

export interface PrismStateSyncMessage {
  readonly type: typeof PRISM_CHANNELS.STATE_SYNC;
  readonly token: string;
  readonly patch: Record<string, unknown>;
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
