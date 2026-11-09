/**
 * Wire contract for the Bot Screen live view (Zavorth desktop parity with the
 * sovereign desktop's Screen panel).
 *
 * Two transports, one truth:
 *  - The JSON-RPC gateway socket carries commands and state
 *    (`screen.status`, `screen.observe`, `screen.lease.acquire` / `release`).
 *  - A SIBLING WebSocket at `/api/display/ws` carries the live frame stream and
 *    human input, admitted by a single-use ticket minted by `screen.observe`.
 *
 * These shapes mirror `src/domain/ecosystem/tool-runtime/tools/browser/BrowserScreenService.ts`
 * exactly. Changing one without the other is a defect.
 */

/** Who holds the browser wheel. `none` is the wire spelling of `null`. */
export type ScreenLeaseHolder = 'human' | 'agent' | 'none'

/** Result of `screen.status` on the JSON-RPC socket. */
export interface ScreenStatusResult {
  available: boolean
  holder: ScreenLeaseHolder
  epoch: number
  reason: string | null
  streaming: boolean
}

/** Result of `screen.observe`: a single-use ticket plus the viewer identity it binds. */
export interface ScreenObserveResult {
  ticket: string
  viewerId: string
}

/** Result of `screen.thumbnail`: one still, or `suppressed: true` while another human holds the wheel. */
export interface ScreenThumbnailResult {
  jpegBase64: string | null
  suppressed: boolean
}

/** Result of `screen.lease.acquire` / `screen.lease.release`. */
export interface ScreenLeaseCommandResult {
  acquired?: boolean
  released?: boolean
  holder: ScreenLeaseHolder
  epoch: number
}

/** Server→client frame on the sibling socket: a JPEG frame of the agent's page. */
export interface ScreenFrameMessage {
  type: 'frame'
  sessionId: string
  jpegBase64: string
  width: number
  height: number
  ts: string
}

/** Server→client frame on the sibling socket: a holder transition. */
export interface ScreenLeaseMessage {
  type: 'lease'
  sessionId: string
  holder: ScreenLeaseHolder
  epoch: number
  reason: string | null
}

/** Server→client frame on the sibling socket: stream lifecycle. */
export interface ScreenStatusMessage {
  type: 'status'
  sessionId: string
  available: boolean
  streaming: boolean
}

/** Server→client frame on the sibling socket: the socket is closing. */
export interface ScreenCloseMessage {
  type: 'close'
  sessionId: string
  code: string
}

export type ScreenSocketMessage =
  | ScreenFrameMessage
  | ScreenLeaseMessage
  | ScreenStatusMessage
  | ScreenCloseMessage

/** Client→server frame on the sibling socket: a mouse action, in FRAME pixels. */
export interface ScreenMouseInput {
  type: 'input.mouse'
  sessionId: string
  action: 'move' | 'down' | 'up' | 'click' | 'dblclick' | 'wheel'
  x: number
  y: number
  button?: 'left' | 'middle' | 'right'
  deltaX?: number
  deltaY?: number
}

/** Client→server frame on the sibling socket: a keyboard action. */
export interface ScreenKeyInput {
  type: 'input.key'
  sessionId: string
  action: 'down' | 'up'
  key: string
  code: string
  modifiers?: number
}

export type ScreenSocketInput = ScreenMouseInput | ScreenKeyInput

/** Close code the server uses when a viewer's control was taken by someone else. */
export const SCREEN_CLOSE_CONTROL_TAKEN = 4000
/** Close code the server uses for a bad / expired / already-redeemed ticket. */
export const SCREEN_CLOSE_BAD_TICKET = 4010

/**
 * Narrows an unknown parsed frame to a `ScreenSocketMessage`. Fail-closed:
 * anything that does not match a known variant is discarded, so a malformed
 * frame can never corrupt the viewer's state.
 */
export function isScreenSocketMessage(value: unknown): value is ScreenSocketMessage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Record<string, unknown>
  switch (candidate.type) {
    case 'frame':
      return (
        typeof candidate.sessionId === 'string' &&
        typeof candidate.jpegBase64 === 'string' &&
        typeof candidate.width === 'number' &&
        typeof candidate.height === 'number' &&
        typeof candidate.ts === 'string'
      )
    case 'lease':
      return (
        typeof candidate.sessionId === 'string' &&
        (candidate.holder === 'human' || candidate.holder === 'agent' || candidate.holder === 'none') &&
        typeof candidate.epoch === 'number'
      )
    case 'status':
      return (
        typeof candidate.sessionId === 'string' &&
        typeof candidate.available === 'boolean' &&
        typeof candidate.streaming === 'boolean'
      )
    case 'close':
      return typeof candidate.sessionId === 'string' && typeof candidate.code === 'string'
    default:
      return false
  }
}

/** Narrows an unknown payload to a `ScreenStatusResult` on the JSON-RPC socket. */
export function isScreenStatusResult(value: unknown): value is ScreenStatusResult {
  if (typeof value !== 'object' || value === null) return false
  const c = value as Record<string, unknown>
  return (
    typeof c.available === 'boolean' &&
    (c.holder === 'human' || c.holder === 'agent' || c.holder === 'none' || c.holder === null) &&
    typeof c.epoch === 'number' &&
    typeof c.streaming === 'boolean'
  )
}

/** The part of a DOM rect this mapping needs — kept structural so it is mockable. */
export interface ScreenFrameRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Maps a CSS-pixel pointer position into the FRAME's own pixel space.
 *
 * The server caps the frame width (1024px) but the pane renders it however wide
 * the window is, so a click must be scaled down before it reaches the browser.
 * A wrong mapping sends the click to the wrong place — worse than sending
 * nothing — so this returns null whenever either space is degenerate instead of
 * dividing by zero and emitting a NaN the runtime would reject.
 */
export function frameCoordinatesFromClient(
  clientX: number,
  clientY: number,
  rect: ScreenFrameRect,
  frameWidth: number,
  frameHeight: number
): { x: number; y: number } | null {
  if (frameWidth <= 0 || frameHeight <= 0 || rect.width <= 0 || rect.height <= 0) {
    return null
  }
  const scaleX = frameWidth / rect.width
  const scaleY = frameHeight / rect.height
  const x = Math.round((clientX - rect.left) * scaleX)
  const y = Math.round((clientY - rect.top) * scaleY)
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null
  }
  return { x, y }
}