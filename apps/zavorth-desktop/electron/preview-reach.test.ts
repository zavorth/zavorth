import { describe, expect, it, vi } from 'vitest'
import {
  loopbackTarget,
  openPreviewReach,
  PREVIEW_REACH_LEASE_MS,
  PreviewReachRegistry,
  rewriteToLocalPort
} from './preview-reach'

describe('Preview Reach Loopback Detection & Target Forwarding', () => {
  it.each([
    ['http://localhost:5173/', 5173],
    ['http://127.0.0.1:3000/app', 3000],
    ['http://0.0.0.0:8080', 8080],
    ['http://[::1]:4321/dashboard', 4321]
  ])('accurately recognizes loopback interface %s with port %i', (targetUrl, expectedPort) => {
    const recognized = loopbackTarget(targetUrl)
    expect(recognized).not.toBeNull()
    expect(recognized?.port).toBe(expectedPort)
  })

  it('permits arbitrary development port numbers rather than a restrictive static whitelist', () => {
    expect(loopbackTarget('http://localhost:62345/')?.port).toBe(62345)
  })

  it('assigns default well-known ports based on protocol scheme', () => {
    expect(loopbackTarget('http://localhost/')?.port).toBe(80)
    expect(loopbackTarget('https://localhost/')?.port).toBe(443)
  })

  it.each([
    ['external public domain', 'https://zavorth.internal/app'],
    ['spoofed subdomain', 'http://localhost.attacker.com/'],
    ['local file protocol', 'file:///etc/hosts'],
    ['malformed text string', 'invalid-token']
  ])('rejects non-loopback destination: %s', (_, testUrl) => {
    expect(loopbackTarget(testUrl)).toBeNull()
  })
})

describe('Preview Reach URL Rewriter', () => {
  it('preserves query strings, path segments and hash fragments while rewriting origin', () => {
    const rewritten = rewriteToLocalPort('http://localhost:5173/app/editor?query=test#view', 8080)
    expect(rewritten).toBe('http://127.0.0.1:8080/app/editor?query=test#view')
  })

  it('normalizes secure https to standard http for local dev tunnel', () => {
    expect(rewriteToLocalPort('https://localhost:5173/', 3000)).toBe('http://127.0.0.1:3000/')
  })
})
