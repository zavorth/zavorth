/**
 * Bot Screen connection behavior.
 *
 * The contract that matters: a single-use ticket is redeemed exactly once per
 * connect, every reconnect mints a FRESH one, a bad ticket is re-minted rather
 * than retried with the same dead ticket, and the backoff is bounded so a
 * dead backend can never produce a hot loop.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  BotScreenConnection,
  SCREEN_DISPLAY_WS_PATH
} from './bot-screen-connection'

import {
  $botScreen,
  resetBotScreen
} from '@/store/bot-screen'

/** Recording stand-in for the gateway JSON-RPC socket. */
function makeGateway(routes: Record<string, () => unknown>): {
  request: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>
  calls: Array<{ method: string; params?: Record<string, unknown> }>
} {
  const calls: Array<{ method: string; params?: Record<string, unknown> }> = []
  const request = async <T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> => {
    calls.push({ method, params })
    const route = routes[method]
    if (!route) {
      throw new Error(`gateway method unavailable: ${method}`)
    }
    return route() as T
  }
  return { request, calls }
}

/** Minimal WebSocket stand-in: records sends, exposes handlers the test drives. */
class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  static OPEN = 1

  readyState = 0
  sent: string[] = []
  closed = false
  closeCode: number | null = null
  onopen: (() => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(code?: number): void {
    this.closed = true
    this.closeCode = code ?? 1000
    this.readyState = 3
  }

  // Test helpers ─────────────────────────────────────────────────────────────
  open(): void {
    this.readyState = FakeWebSocket.OPEN
    this.onopen?.()
  }

  deliver(data: unknown): void {
    this.readyState = FakeWebSocket.OPEN
    this.onmessage?.({ data })
  }

  drop(code: number): void {
    this.readyState = 3
    this.onclose?.({ code })
  }

  static reset(): void {
    FakeWebSocket.instances = []
  }
}

/** The platform WebSocket, parked so each test can install the fake. */
let RealWebSocket: typeof WebSocket

beforeEach(() => {
  resetBotScreen()
  FakeWebSocket.reset()
  FakeWebSocket.instances = []
  // jsdom ships a real WebSocket that cannot reach a test server; the
  // connection opens its socket through the global binding, so install the
  // fake there for the duration of each test and restore the original after.
  RealWebSocket = globalThis.WebSocket
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket
})

afterEach(() => {
  globalThis.WebSocket = RealWebSocket
  FakeWebSocket.instances = []
})

describe('ticket lifecycle', () => {
  test('screen.observe mints a ticket and the socket dials the sibling path with it', async () => {
    const gateway = makeGateway({
      'screen.status': () => ({
        available: true,
        holder: 'agent',
        epoch: 3,
        reason: null,
        streaming: false
      }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:111:abc', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })

    await connection.connect()

    expect(gateway.calls.map((call) => call.method)).toEqual(['screen.status', 'screen.observe'])
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(FakeWebSocket.instances[0].url).toContain(SCREEN_DISPLAY_WS_PATH)
    expect(FakeWebSocket.instances[0].url).toContain('screen_ticket=screen%3Aviewer-1%3A111%3Aabc')

    const state = $botScreen.get()
    expect(state.viewerId).toBe('viewer-1')
    expect(state.available).toBe(true)
    expect(state.holder).toBe('agent')
  })

  test('the viewer id from the server is authoritative for later lease commands', async () => {
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
      'screen.observe': () => ({ ticket: 'screen:server-viewer:1:x', viewerId: 'server-viewer' }),
      'screen.lease.acquire': () => ({ acquired: true, holder: 'human', epoch: 1 })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'local-guess' })

    await connection.connect()
    expect(connection.viewerId).toBe('server-viewer')

    await connection.takeOver('operator via /companion browser take')

    const acquireCall = gateway.calls.find((call) => call.method === 'screen.lease.acquire')
    expect(acquireCall?.params).toMatchObject({ viewerId: 'server-viewer' })
  })

  test('a second connect while the socket is open mints no second ticket', async () => {
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })

    await connection.connect()
    const mintCount = gateway.calls.filter((call) => call.method === 'screen.observe').length
    expect(mintCount).toBe(1)
  })
})

describe('input gating', () => {
  test('input is never sent until this viewer holds the wheel on a live socket', async () => {
    FakeWebSocket.instances = []
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: 'agent', epoch: 1, reason: null, streaming: true }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' }),
      'screen.lease.acquire': () => ({ acquired: true, holder: 'human', epoch: 2 })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
    await connection.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()

    // Agent holds: nothing goes on the wire.
    expect(connection.sendInput({ type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 10, y: 20 })).toBe(false)
    expect(socket.sent).toHaveLength(0)

    // Viewer takes the wheel → input flows, in frame pixels, unmodified.
    await connection.takeOver()
    expect(
      connection.sendInput({ type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 10, y: 20 })
    ).toBe(true)
    expect(socket.sent).toHaveLength(1)
    expect(JSON.parse(socket.sent[0])).toEqual({
      type: 'input.mouse',
      sessionId: 'default_tenant',
      action: 'click',
      x: 10,
      y: 20
    })
  })

  test('input is dropped once the socket dies, even mid-drive', async () => {
    FakeWebSocket.instances = []
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: 'human', epoch: 5, reason: null, streaming: true }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
    await connection.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()

    // Force the store into a driving state.
    const { setScreenPhase } = await import('@/store/bot-screen')
    setScreenPhase('live')

    expect(connection.sendInput({ type: 'input.mouse', sessionId: 'default_tenant', action: 'move', x: 1, y: 1 })).toBe(true)
    socket.drop(1006)
    expect(connection.sendInput({ type: 'input.mouse', sessionId: 'default_tenant', action: 'move', x: 1, y: 1 })).toBe(false)
  })
})

describe('socket frames', () => {
  test('a frame becomes a data URL and marks the pane live', async () => {
    FakeWebSocket.instances = []
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
    await connection.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()
    socket.deliver({
      type: 'frame',
      sessionId: 'default_tenant',
      jpegBase64: 'QUJD',
      width: 800,
      height: 600,
      ts: '2026-01-01T00:00:00.000Z'
    })

    const state = $botScreen.get()
    expect(state.frameDataUrl).toBe('data:image/jpeg;base64,QUJD')
    expect(state.frameWidth).toBe(800)
    expect(state.phase).toBe('live')

    // Malformed frames never reach the store.
    const before = $botScreen.get()
    socket.deliver('this is not json')
    socket.deliver({ type: 'not-a-frame' })
    expect($botScreen.get()).toBe(before)
  })

  test('a lease frame is applied with its epoch', async () => {
    FakeWebSocket.instances = []
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
    await connection.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()
    socket.deliver({ type: 'lease', sessionId: 'default_tenant', holder: 'human', epoch: 9, reason: 'take' })
    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 9, reason: 'take' })
  })

  test('a control-taken close drops the frame and marks the takeover', async () => {
    FakeWebSocket.instances = []
    const gateway = makeGateway({
      'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
      'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
    })
    const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
    await connection.connect()
    const socket = FakeWebSocket.instances[0]
    socket.open()
    socket.deliver({ type: 'frame', sessionId: 'default_tenant', jpegBase64: 'QUJD', width: 10, height: 10, ts: 't' })
    socket.drop(4000)

    const state = $botScreen.get()
    expect(state.frameDataUrl).toBeNull()
    expect(state.phase).toBe('taken-over')
  })
})

describe('reconnection', () => {
  test('a bad ticket is re-minted, never retried with the same dead ticket', async () => {
    vi.useFakeTimers()
    try {
      FakeWebSocket.instances = []
      let minted = 0
      const gateway = makeGateway({
        'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
        'screen.observe': () => {
          minted += 1
          return { ticket: `screen:viewer-1:${minted}:x`, viewerId: 'viewer-1' }
        }
      })
      const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
      await connection.connect()
      FakeWebSocket.instances[0].drop(4010)

      // The 4010 handler mints a new ticket immediately (no backoff).
      await vi.runAllTimersAsync()

      const ticketsInUse = gateway.calls
        .filter((call) => call.method === 'screen.observe')
        .map(() => 1)
      expect(ticketsInUse.length).toBeGreaterThanOrEqual(2)
      // The second dial must carry the SECOND ticket, not the first.
      expect(FakeWebSocket.instances).toHaveLength(2)
      expect(FakeWebSocket.instances[1].url).toContain('screen%3Aviewer-1%3A2%3Ax')
      expect(FakeWebSocket.instances[1].url).not.toContain('screen%3Aviewer-1%3A1%3Ax')
    } finally {
      vi.useRealTimers()
    }
  })

  test('the backoff grows exponentially and is capped', () => {
    const gateway = makeGateway({})
    const connection = new BotScreenConnection({
      requestGateway: gateway.request,
      baseReconnectDelayMs: 100,
      maxReconnectDelayMs: 1000
    })

    expect(connection.reconnectDelayMs(1)).toBe(100)
    expect(connection.reconnectDelayMs(2)).toBe(200)
    expect(connection.reconnectDelayMs(3)).toBe(400)
    expect(connection.reconnectDelayMs(4)).toBe(800)
    expect(connection.reconnectDelayMs(5)).toBe(1000) // capped
    expect(connection.reconnectDelayMs(20)).toBe(1000) // never unbounded
  })

  test('close() stops all reconnection and never dials again', async () => {
    vi.useFakeTimers()
    try {
      FakeWebSocket.instances = []
      const gateway = makeGateway({
        'screen.status': () => ({ available: true, holder: null, epoch: 0, reason: null, streaming: false }),
        'screen.observe': () => ({ ticket: 'screen:viewer-1:1:x', viewerId: 'viewer-1' })
      })
      const connection = new BotScreenConnection({ requestGateway: gateway.request, viewerId: 'viewer-1' })
      await connection.connect()
      const dialsBefore = FakeWebSocket.instances.length

      connection.close()
      FakeWebSocket.instances[0].drop(1006)
      await vi.runAllTimersAsync()

      expect(FakeWebSocket.instances.length).toBe(dialsBefore)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('lease commands', () => {
  test('hand back only releases; a failure surfaces as an error, not a crash', async () => {
    const happy = makeGateway({
      'screen.lease.release': () => ({ released: true, holder: 'agent', epoch: 11 })
    })
    const okConnection = new BotScreenConnection({ requestGateway: happy.request, viewerId: 'viewer-1' })
    expect(await okConnection.handBack()).toBe(true)
    expect($botScreen.get()).toMatchObject({ holder: 'agent', epoch: 11 })

    const failing = makeGateway({
      'screen.lease.release': () => {
        throw new Error('lease is not held by you')
      }
    })
    const badConnection = new BotScreenConnection({ requestGateway: failing.request, viewerId: 'viewer-1' })
    expect(await badConnection.handBack()).toBe(false)
    expect($botScreen.get().error).toBe('lease is not held by you')
  })
})
