import type {
  ScreenLeaseResult,
  ScreenObserveResult,
  ScreenStatusResult,
  ScreenThumbnailResult,
  ScreenWireLeaseHolder,
} from '@zavorth/gateway-client-core';

export type ScreenLeaseHolder = ScreenWireLeaseHolder;

export type ScreenViewerPhase =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'unavailable'
  | 'taken-over';

export type {
  ScreenLeaseResult,
  ScreenObserveResult,
  ScreenStatusResult,
  ScreenThumbnailResult,
};

export interface ScreenFrameMessage {
  readonly type: 'frame';
  readonly sessionId: string;
  readonly jpegBase64: string;
  readonly width: number;
  readonly height: number;
  readonly ts: number;
}

export interface ScreenLeaseMessage {
  readonly type: 'lease';
  readonly holder: ScreenLeaseHolder;
  readonly epoch: number;
  readonly reason: string | null;
}

export interface ScreenStatusMessage {
  readonly type: 'status';
  readonly available: boolean;
  readonly streaming: boolean;
}

export interface ScreenCloseMessage {
  readonly type: 'close';
  readonly code: string;
}

export type ScreenSocketMessage =
  | ScreenFrameMessage
  | ScreenLeaseMessage
  | ScreenStatusMessage
  | ScreenCloseMessage;

export interface ScreenMouseInput {
  readonly type: 'input.mouse';
  readonly sessionId: string;
  readonly action: 'down' | 'up' | 'move' | 'wheel';
  readonly x: number;
  readonly y: number;
  readonly button?: 'left' | 'middle' | 'right';
  readonly deltaX?: number;
  readonly deltaY?: number;
}

export interface ScreenKeyInput {
  readonly type: 'input.key';
  readonly sessionId: string;
  readonly action: 'down' | 'up';
  readonly key: string;
  readonly code: string;
  readonly modifiers?: number;
  readonly text?: string;
}

export type ScreenInputMessage = ScreenMouseInput | ScreenKeyInput;

export const SCREEN_DISPLAY_WS_PATH = '/api/display/ws';
export const SCREEN_CLOSE_BAD_TICKET = 4401;
export const SCREEN_CLOSE_CONTROL_TAKEN = 4409;

export function isScreenLeaseHolder(value: unknown): value is ScreenLeaseHolder {
  return value === 'human' || value === 'agent' || value === 'none';
}

export function isScreenSocketMessage(value: unknown): value is ScreenSocketMessage {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  switch (record.type) {
    case 'frame':
      return (
        typeof record.sessionId === 'string' &&
        typeof record.jpegBase64 === 'string' &&
        typeof record.width === 'number' &&
        typeof record.height === 'number' &&
        (typeof record.ts === 'number' || typeof record.ts === 'string')
      );
    case 'lease':
      return (
        isScreenLeaseHolder(record.holder) &&
        typeof record.epoch === 'number' &&
        (record.reason === null || typeof record.reason === 'string')
      );
    case 'status':
      return typeof record.available === 'boolean' && typeof record.streaming === 'boolean';
    case 'close':
      return typeof record.code === 'string';
    default:
      return false;
  }
}

export function mapCssPointToFrameCoordinates(
  clientX: number,
  clientY: number,
  containerRect: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
  frameWidth: number,
  frameHeight: number,
): { readonly x: number; readonly y: number } | null {
  if (containerRect.width <= 0 || containerRect.height <= 0 || frameWidth <= 0 || frameHeight <= 0) {
    return null;
  }
  // Account for `object-contain` letterboxing so clicks always land on the exact pixel.
  const containerAspect = containerRect.width / containerRect.height;
  const frameAspect = frameWidth / frameHeight;
  let renderedWidth = containerRect.width;
  let renderedHeight = containerRect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (containerAspect > frameAspect) {
    renderedHeight = containerRect.height;
    renderedWidth = renderedHeight * frameAspect;
    offsetX = (containerRect.width - renderedWidth) / 2;
  } else {
    renderedWidth = containerRect.width;
    renderedHeight = renderedWidth / frameAspect;
    offsetY = (containerRect.height - renderedHeight) / 2;
  }

  const localX = clientX - containerRect.left - offsetX;
  const localY = clientY - containerRect.top - offsetY;
  const clampedX = Math.max(0, Math.min(renderedWidth, localX));
  const clampedY = Math.max(0, Math.min(renderedHeight, localY));

  return {
    x: Math.round((clampedX / renderedWidth) * frameWidth),
    y: Math.round((clampedY / renderedHeight) * frameHeight),
  };
}
