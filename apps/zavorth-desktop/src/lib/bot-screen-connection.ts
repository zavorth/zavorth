/**
 * Bot Screen connection layer — one live view per pane.
 *
 * Two transports, one lifecycle:
 *   1. `screen.observe` on the JSON-RPC socket mints a single-use 30s ticket
 *      bound to a stable viewer id.
 *   2. The sibling WebSocket at `/api/display/ws` redeems that ticket once;
 *      every reconnect mints a FRESH one (a redeemed ticket never works twice).
 *
 * Everything the server says is epoch-guarded at the store boundary, so a
 * reconnecting socket replaying an older lease can never move the UI backwards.
 * Everything the viewer sends is validated here: a click the viewer does not
 * own is never put on the wire, because the runtime would ignore it anyway.
 */

import { buildZavorthWebSocketUrl } from '@zavorth/shared'

import {
  isScreenSocketMessage,
  isScreenStatusResult,
  SCREEN_CLOSE_BAD_TICKET,
  SCREEN_CLOSE_CONTROL_TAKEN,
  type ScreenLeaseHolder,
  type ScreenMouseInput,
  type ScreenSocketMessage,
  type ScreenStatusResult,
  type ScreenThumbnailResult
} from '@/lib/bot-screen-types'
import {
  $canDrive,
  applyScreenFrame,
  applyScreenLease,
  applyScreenLeaseCommand,
  applyScreenStatus,
  clearScreenFrame,
  isScreenLeaseHolder,
  setScreenError,
  setScreenPhase,
  setScreenViewerId
} from '@/store/bot-screen'

/** Anything that can run a JSON-RPC method on the active gateway socket. */
export type ScreenGatewayRequester = <T = unknown>(
  method: string,
  params?: Record<string, unknown>
) => Promise<T>

/** Sibling frame-socket path on the Zavorth gateway. */
export const SCREEN_DISPLAY_WS_PATH = '/api/display/ws'

/** A stable identity per desktop window/instance, minted once. */
function defaultViewerId(): string {
  return `viewer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export interface BotScreenConnectionOptions {
  /** Gateway RPC runner (the active profile's socket). */
  requestGateway: ScreenGatewayRequester
  /** Browser-session key; defaults to the runtime's default tenant. */
  sessionId?: string
  /** Stable viewer id. Default: minted per connection instance. */
  viewerId?: string
  /** Injectable clock for the reconnect backoff (ms). Defaults to Date.now. */
  now?: () => number
  /** Base delay for the exponential reconnect backoff (ms). */
  baseReconnectDelayMs?: number
  /** Cap for the reconnect backoff (ms). */
  maxReconnectDelayMs?: number
}

interface ScreenConnectionInternals {
  socket: WebSocket | null
  /** Viewer id bound to the live ticket; fixed for the pane's lifetime. */
  viewerId: string
  /** Currently-redeemed ticket, kept only to refuse reuse. */
  activeTicket: string | null
  /** Monotonic attempt counter, so a late close never cancels a newer attempt. */
  attempt: number
  reconnectTimer: ReturnType<typeof setTimeout> | null
  closed: boolean
}

const DEFAULT_BASE_DELAY_MS = 500
const DEFAULT_MAX_DELAY_MS = 8_000

export class BotScreenConnection {
  private readonly requestGateway: ScreenGatewayRequester
  private readonly sessionId: string
  private readonly now: () => number
  private readonly baseReconnectDelayMs: number
  private readonly maxReconnectDelayMs: number
  private readonly state: ScreenConnectionInternals

  constructor(options: BotScreenConnectionOptions) {
    this.requestGateway = options.requestGateway
    this.sessionId = options.sessionId ?? 'default_tenant'
    this.now = options.now ?? (() => Date.now())
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? DEFAULT_BASE_DELAY_MS
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? DEFAULT_MAX_DELAY_MS
    this.state = {
      socket: null,
      viewerId: options.viewerId ?? defaultViewerId(),
      activeTicket: null,
      attempt: 0,
      reconnectTimer: null,
      closed: false
    }
  }

  /** The viewer id bound to this connection (identical across reconnects). */
  public get viewerId(): string {
    return this.state.viewerId
  }

  /** True while the sibling socket is open or opening. */
  public get connected(): boolean {
    const socket = this.state.socket
    return socket !== null && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
  }

  /**
   * Full bring-up: read server truth first (`screen.status`), then mint a
   * ticket and open the sibling socket. Safe to call on every pane mount —
   * an already-open connection is a no-op.
   */
  public async connect(): Promise<void> {
    if (this.state.closed || this.connected) {
      return
    }
    setScreenPhase('connecting')

    const status = await this.readStatus()
    if (status) {
      applyScreenStatus(status)
      setScreenViewerId(this.state.viewerId)
    }

    await this.mintAndOpen()
  }

  /** Reads authoritative status from the gateway socket (never from the cache). */
  public async readStatus(): Promise<ScreenStatusResult | null> {
    try {
      const raw = await this.requestGateway('screen.status', { sessionId: this.sessionId })
      if (isScreenStatusResult(raw)) {
        return raw
      }
      setScreenError('The agent browser reported an unreadable state.')
      return null
    } catch (error: unknown) {
      setScreenError(error instanceof Error ? error.message : String(error))
      return null
    }
  }

  /** Asks a human to take the wheel. Only the caller's viewer gains input. */
  public async takeOver(reason?: string): Promise<boolean> {
    try {
      const raw = await this.requestGateway('screen.lease.acquire', {
        sessionId: this.sessionId,
        viewerId: this.state.viewerId,
        ...(reason ? { reason } : {})
      })
      const result = raw as { acquired?: boolean; holder: ScreenLeaseHolder; epoch: number } | null
      if (result && isScreenLeaseHolder(result.holder) && typeof result.epoch === 'number') {
        applyScreenLeaseCommand(result.holder, result.epoch, { viewerId: this.state.viewerId })
        return result.acquired ?? result.holder === 'human'
      }
      setScreenError('The wheel could not be taken.')
      return false
    } catch (error: unknown) {
      setScreenError(error instanceof Error ? error.message : String(error))
      return false
    }
  }

  /** Hands the wheel back to the agent (holder-only on the server). */
  public async handBack(): Promise<boolean> {
    try {
      const raw = await this.requestGateway('screen.lease.release', {
        sessionId: this.sessionId,
        viewerId: this.state.viewerId
      })
      const result = raw as { released?: boolean; holder: ScreenLeaseHolder; epoch: number } | null
      if (result && isScreenLeaseHolder(result.holder) && typeof result.epoch === 'number') {
        applyScreenLeaseCommand(result.holder, result.epoch)
        return result.released ?? result.holder !== 'human'
      }
      setScreenError('The wheel could not be handed back.')
      return false
    } catch (error: unknown) {
      setScreenError(error instanceof Error ? error.message : String(error))
      return false
    }
  }

  /**
   * One still frame for the portal card. Returns null when suppressed (a
   * different human holds the wheel) or when there is no browser to capture.
   */
  public async thumbnail(): Promise<ScreenThumbnailResult | null> {
    try {
      const raw = await this.requestGateway('screen.thumbnail', {
        sessionId: this.sessionId,
        viewerId: this.state.viewerId
      })
      if (raw && typeof raw === 'object' && 'suppressed' in raw) {
        const result = raw as ScreenThumbnailResult
        return {
          jpegBase64: typeof result.jpegBase64 === 'string' ? result.jpegBase64 : null,
          suppressed: result.suppressed === true
        }
      }
      return null
    } catch {
      return null
    }
  }

  /**
   * Sends human input. Coordinates are already in FRAME pixels (the pane
   * scales CSS pixels before calling). The runtime ignores anything from a
   * viewer that does not hold the wheel; the connection simply refuses to
   * send while the store says it cannot drive.
   */
  public sendInput(input: ScreenMouseInput): boolean {
    if (!this.canDrive()) {
      return false
    }
    const socket = this.state.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false
    }
    try {
      socket.send(JSON.stringify(input))
      return true
    } catch {
      setScreenError('The connection dropped while you were driving.')
      return false
    }
  }

  /** Whether this viewer currently owns the wheel (local mirror of the rule). */
  public canDrive(): boolean {
    return $canDrive.get()
  }

  /** Closes the socket and stops reconnecting. The pane calls this on unmount. */
  public close(): void {
    this.state.closed = true
    if (this.state.reconnectTimer !== null) {
      clearTimeout(this.state.reconnectTimer)
      this.state.reconnectTimer = null
    }
    const socket = this.state.socket
    this.state.socket = null
    if (socket) {
      try {
        socket.close()
      } catch {
        // Already gone.
      }
    }
    clearScreenFrame()
  }

  /** Pure backoff: exponential with a ceiling, seeded by the attempt number. */
  public reconnectDelayMs(attempt: number): number {
    const exponent = Math.max(0, attempt - 1)
    const delay = this.baseReconnectDelayMs * 2 ** exponent
    return Math.min(delay, this.maxReconnectDelayMs)
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async mintAndOpen(): Promise<void> {
    const attempt = ++this.state.attempt
    try {
      const raw = await this.requestGateway('screen.observe', {
        sessionId: this.sessionId,
        viewerId: this.state.viewerId
      })
      if (this.state.closed || attempt !== this.state.attempt) {
        return // A newer connect replaced this attempt while we waited.
      }
      if (!raw || typeof raw !== 'object') {
        setScreenError('The agent browser would not issue a viewing ticket.')
        return
      }
      const minted = raw as { ticket?: unknown; viewerId?: unknown }
      if (typeof minted.ticket !== 'string' || !minted.ticket) {
        setScreenError('The agent browser would not issue a viewing ticket.')
        return
      }
      if (typeof minted.viewerId === 'string' && minted.viewerId) {
        this.state.viewerId = minted.viewerId
      }
      setScreenViewerId(this.state.viewerId)
      this.state.activeTicket = minted.ticket
      this.openSocket(minted.ticket)
    } catch (error: unknown) {
      if (this.state.closed || attempt !== this.state.attempt) {
        return
      }
      setScreenError(error instanceof Error ? error.message : String(error))
      this.scheduleReconnect()
    }
  }

  private openSocket(ticket: string): void {
    const url = buildZavorthWebSocketUrl({
      path: SCREEN_DISPLAY_WS_PATH,
      params: { screen_ticket: ticket }
    })
    const socket = new WebSocket(url)
    this.state.socket = socket

    socket.onmessage = (event: MessageEvent) => this.onSocketMessage(event)
    socket.onopen = () => {
      this.state.reconnectTimer && clearTimeout(this.state.reconnectTimer)
      setScreenPhase('live')
      setScreenError(null)
    }
    socket.onclose = (event: CloseEvent) => this.onSocketClose(event.code)
    socket.onerror = () => {
      // The close handler owns recovery; an error alone is not actionable.
    }
  }

  private onSocketMessage(event: MessageEvent): void {
    let parsed: unknown
    try {
      parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
    } catch {
      return // A malformed frame is dropped, never applied.
    }
    if (!isScreenSocketMessage(parsed)) {
      return
    }
    this.applySocketMessage(parsed)
  }

  /** Pure-ish dispatcher — every branch is a store merge, nothing else. */
  private applySocketMessage(message: ScreenSocketMessage): void {
    switch (message.type) {
      case 'frame':
        applyScreenFrame(
          `data:image/jpeg;base64,${message.jpegBase64}`,
          message.width,
          message.height
        )
        break
      case 'lease':
        applyScreenLease(message.holder, message.epoch, message.reason)
        break
      case 'status':
        if (!message.available) {
          clearScreenFrame()
          setScreenPhase('unavailable')
        } else if (message.streaming) {
          setScreenPhase('live')
        }
        break
      case 'close':
        if (message.code === String(SCREEN_CLOSE_CONTROL_TAKEN)) {
          clearScreenFrame()
          setScreenPhase('taken-over')
        }
        break
      default:
        break
    }
  }

  private onSocketClose(code: number): void {
    if (this.state.closed) {
      return
    }
    this.state.socket = null
    this.state.activeTicket = null
    // A bad ticket is never retried: a fresh one must be minted instead.
    if (code === SCREEN_CLOSE_BAD_TICKET) {
      setScreenError('The viewing ticket was rejected. Requesting a new one…')
      void this.mintAndOpen()
      return
    }
    // Control was taken by another human. The server sends this both as a
    // `close` JSON frame and as the socket's own close code, so a pane that
    // missed the frame still ends up in the honest terminal state.
    if (code === SCREEN_CLOSE_CONTROL_TAKEN) {
      clearScreenFrame()
      setScreenPhase('taken-over')
      return
    }
    setScreenPhase('reconnecting')
    setScreenError('Reconnecting to the live view…')
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    if (this.state.closed || this.state.reconnectTimer !== null) {
      return
    }
    const attempt = this.state.attempt
    const delay = this.reconnectDelayMs(attempt)
    this.state.reconnectTimer = setTimeout(() => {
      this.state.reconnectTimer = null
      void this.mintAndOpen()
    }, delay)
  }
}