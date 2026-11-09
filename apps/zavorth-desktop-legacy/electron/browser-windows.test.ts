import { describe, it, expect } from 'vitest'
import {
  buildBrowserWindowUrl,
  BrowserWindowUrlResolver,
  BROWSER_WINDOW_WIDTH,
  BROWSER_WINDOW_HEIGHT,
  BROWSER_WINDOW_MIN_WIDTH,
  BROWSER_WINDOW_MIN_HEIGHT
} from './browser-windows'

describe('BrowserWindow Routing & URL Resolver', () => {
  it('exposes standard viewport dimension constraints', () => {
    expect(BROWSER_WINDOW_WIDTH).toBe(960)
    expect(BROWSER_WINDOW_HEIGHT).toBe(720)
    expect(BROWSER_WINDOW_MIN_WIDTH).toBe(480)
    expect(BROWSER_WINDOW_MIN_HEIGHT).toBe(400)
  })

  it('correctly anchors query parameters prior to hash fragment under dev server', () => {
    const outputUrl = buildBrowserWindowUrl('url:browser-1', { devServer: 'http://localhost:5173' })
    expect(outputUrl).toBe('http://localhost:5173/?win=browser&tab=url%3Abrowser-1#/')
    expect(outputUrl.indexOf('?win=browser')).toBeLessThan(outputUrl.indexOf('#/'))
  })

  it('escapes complex and whitespace-laden tab identifiers', () => {
    const outputUrl = BrowserWindowUrlResolver.resolveUrl('url:browser a/b', { devServer: 'http://localhost:5173' })
    expect(outputUrl).toBe('http://localhost:5173/?win=browser&tab=url%3Abrowser%20a%2Fb#/')
  })

  it('sanitizes trailing slashes on development origin', () => {
    const outputUrl = buildBrowserWindowUrl('t', { devServer: 'http://localhost:5173/' })
    expect(outputUrl).toBe('http://localhost:5173/?win=browser&tab=t#/')
  })

  it('gracefully suppresses tab parameter when given empty or null identifier', () => {
    expect(buildBrowserWindowUrl('  ', { devServer: 'http://localhost:5173' })).toBe(
      'http://localhost:5173/?win=browser#/'
    )
    expect(buildBrowserWindowUrl(null, { devServer: 'http://localhost:5173' })).toBe(
      'http://localhost:5173/?win=browser#/'
    )
  })

  it('constructs well-formed file URI when operating in packaged runtime mode', () => {
    const packagedUrl = buildBrowserWindowUrl('abc', { rendererIndexPath: '/opt/app/index.html' })
    expect(packagedUrl).toMatch(/^file:\/\/.*index\.html\?win=browser&tab=abc#\/$/)
  })
})
