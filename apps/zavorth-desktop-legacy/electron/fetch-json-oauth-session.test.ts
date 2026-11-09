import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { httpStatusError, readStatusCode } from './api-transport'
import { wireOauthSessionResponse } from './oauth-session-response'

interface MockHttpResponse extends EventEmitter {
  statusCode: number
  headers: Record<string, string | undefined>
}

function createMockResponseStream(
  status = 200,
  headers: Record<string, string | undefined> = {}
): MockHttpResponse {
  const streamEmitter = new EventEmitter() as MockHttpResponse
  streamEmitter.statusCode = status
  streamEmitter.headers = headers
  return streamEmitter
}

function bindResponseWire(responseStream: MockHttpResponse) {
  const mockResolve = vi.fn()
  const mockReject = vi.fn()
  const mockClearTimer = vi.fn()
  let hasTimedOut = false

  wireOauthSessionResponse(responseStream, {
    url: 'https://gateway.zavorth.internal/api',
    isTimedOut: () => hasTimedOut,
    clearTimer: mockClearTimer,
    resolve: mockResolve,
    reject: mockReject
  })

  return {
    resolve: mockResolve,
    reject: mockReject,
    clearTimer: mockClearTimer,
    expireTimeout: () => {
      hasTimedOut = true
    }
  }
}

describe('OAuth Session Response Binding & Stream Settlement', () => {
  it('guarantees single settlement when chunk transfer errors out mid-stream', () => {
    const stream = createMockResponseStream()
    const wireState = bindResponseWire(stream)
    const socketError = new Error('net::ERR_CONNECTION_RESET')

    stream.emit('data', Buffer.from('{"chunk": 1,'))
    expect(() => stream.emit('error', socketError)).not.toThrow()

    expect(() => stream.emit('error', new Error('secondary failure'))).not.toThrow()
    stream.emit('end')

    expect(wireState.reject).toHaveBeenCalledExactlyOnceWith(socketError)
    expect(wireState.resolve).not.toHaveBeenCalled()
    expect(wireState.clearTimer).toHaveBeenCalledTimes(1)
  })

  it('silently ignores stream errors once timeout condition has already triggered', () => {
    const timedOutStream = createMockResponseStream()
    const wireState = bindResponseWire(timedOutStream)

    timedOutStream.emit('data', Buffer.from('{"partial": true}'))
    wireState.expireTimeout()

    const lateError = new Error('Late network reset')
    expect(() => timedOutStream.emit('error', lateError)).not.toThrow()
    timedOutStream.emit('end')

    expect(wireState.reject).not.toHaveBeenCalled()
    expect(wireState.resolve).not.toHaveBeenCalled()
  })
})
