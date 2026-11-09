import { describe, it, expect } from 'vitest'
import {
  serializeJsonBody,
  setJsonRequestHeaders,
  OAuthNetworkProtocolHelper
} from './oauth-net-request'

describe('OAuth Network Request Protocol Helpers', () => {
  it('safely passes undefined when request body is not specified', () => {
    expect(serializeJsonBody(undefined)).toBeUndefined()
  })

  it('converts serializable objects into utf-8 binary buffers', () => {
    const serialized = serializeJsonBody({ enabled: true, code: 200 })
    expect(Buffer.isBuffer(serialized)).toBe(true)
    expect(serialized?.toString('utf8')).toBe('{"enabled":true,"code":200}')
  })

  it('configures Content-Type application/json without injecting restricted Content-Length', () => {
    const recordedHeaders: Array<[string, string]> = []
    const mockRequest = {
      setHeader(headerName: string, headerValue: string) {
        recordedHeaders.push([headerName, headerValue])
      }
    }

    setJsonRequestHeaders(mockRequest)

    expect(recordedHeaders).toEqual([['Content-Type', 'application/json']])
    const hasContentLength = recordedHeaders.some(([name]) => name.toLowerCase() === 'content-length')
    expect(hasContentLength).toBe(false)
  })
})
