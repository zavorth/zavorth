import { describe, expect, it } from 'vitest'

import {
  directiveFrameHeight,
  extractInlineContent,
  frameSizeFromMessage,
  intentFromMessage,
  themePrelude,
  withInlineChrome
} from './inline-preview-directive'

describe('directiveFrameHeight', () => {
  it('returns null (auto-size) when absent or garbage', () => {
    expect(directiveFrameHeight(undefined)).toBeNull()
    expect(directiveFrameHeight('')).toBeNull()
    expect(directiveFrameHeight('tall')).toBeNull()
    expect(directiveFrameHeight('12.5')).toBeNull()
  })

  it('clamps an explicit height to the sane band and parses px units', () => {
    expect(directiveFrameHeight('50')).toBe(120)
    expect(directiveFrameHeight('480')).toBe(480)
    expect(directiveFrameHeight('480px')).toBe(480)
    expect(directiveFrameHeight(' 600PX ')).toBe(600)
    expect(directiveFrameHeight('99999')).toBe(1200)
  })
})

describe('withInlineChrome', () => {
  const prelude = themePrelude({ '--foreground': '#eee' }, 'Inter')

  it('puts the theme prelude FIRST so page styles override it', () => {
    const doc = '<html><head><style>body{color:red}</style></head><body><h1>hi</h1></body></html>'
    const framed = withInlineChrome(doc, 'tok', prelude)

    expect(framed.startsWith(prelude)).toBe(true)
    expect(framed.indexOf(prelude)).toBeLessThan(framed.indexOf('color:red'))
  })

  it('injects the measuring script before </body>', () => {
    const doc = '<html><body><h1>hi</h1></body></html>'
    const framed = withInlineChrome(doc, 'tok', prelude)

    expect(framed.indexOf('postMessage')).toBeGreaterThan(framed.indexOf('<h1>'))
    expect(framed.indexOf('postMessage')).toBeLessThan(framed.indexOf('</body>'))
    expect(framed).toContain('"tok"')
  })

  it('appends the script when there is no body close tag', () => {
    const framed = withInlineChrome('<h1>fragment</h1>', 'tok', prelude)

    expect(framed).toContain('<h1>fragment</h1>')
    expect(framed).toContain('postMessage')
  })
})

describe('themePrelude', () => {
  it('carries resolved tokens, transparent background, and the app font', () => {
    const prelude = themePrelude({ '--foreground': 'oklch(0.9 0 0)', '--accent': '#7aa2f7' }, 'Inter, sans-serif')

    expect(prelude).toContain('--foreground:oklch(0.9 0 0)')
    expect(prelude).toContain('--accent:#7aa2f7')
    expect(prelude).toContain('background:transparent')
    expect(prelude).toContain('font-family:Inter, sans-serif')
  })

  it('omits the font rule when no font resolved', () => {
    expect(themePrelude({}, '')).not.toContain('font-family')
  })
})

describe('frameSizeFromMessage', () => {
  const msg = (over: Record<string, unknown> = {}) => ({
    type: 'zavorth-inline-preview-size',
    token: 'tok',
    height: 500,
    width: 300,
    ...over
  })

  it('accepts our message with our token, height clamped', () => {
    expect(frameSizeFromMessage(msg(), 'tok')).toEqual({ height: 500, width: 300 })
    expect(frameSizeFromMessage(msg({ height: 12 }), 'tok')?.height).toBe(120)
    expect(frameSizeFromMessage(msg({ height: 5000 }), 'tok')?.height).toBe(1200)
    expect(frameSizeFromMessage(msg({ height: 500.7 }), 'tok')?.height).toBe(501)
  })

  it('sanitizes width to 0 when missing or hostile', () => {
    expect(frameSizeFromMessage(msg({ width: undefined }), 'tok')?.width).toBe(0)
    expect(frameSizeFromMessage(msg({ width: 'wide' }), 'tok')?.width).toBe(0)
    expect(frameSizeFromMessage(msg({ width: Infinity }), 'tok')?.width).toBe(0)
    expect(frameSizeFromMessage(msg({ width: -10 }), 'tok')?.width).toBe(0)
  })

  it('rejects wrong type, wrong token, and hostile shapes', () => {
    expect(frameSizeFromMessage(msg({ type: 'other' }), 'tok')).toBeNull()
    expect(frameSizeFromMessage(msg({ token: 'stolen' }), 'tok')).toBeNull()
    expect(frameSizeFromMessage(msg({ height: 'tall' }), 'tok')).toBeNull()
    expect(frameSizeFromMessage(msg({ height: Infinity }), 'tok')).toBeNull()
    expect(frameSizeFromMessage(msg({ height: -5 }), 'tok')).toBeNull()
    expect(frameSizeFromMessage(null, 'tok')).toBeNull()
    expect(frameSizeFromMessage('str', 'tok')).toBeNull()
  })
})

describe('intentFromMessage', () => {
  const msg = (over: Record<string, unknown> = {}) => ({
    type: 'zavorth-inline-preview-intent',
    token: 'tok',
    prompt: 'get-price eth',
    ...over
  })

  it('accepts our intent with our token, trimmed', () => {
    expect(intentFromMessage(msg(), 'tok')).toBe('get-price eth')
    expect(intentFromMessage(msg({ prompt: '  hi  ' }), 'tok')).toBe('hi')
  })

  it('caps runaway prompts to a sentence-sized budget', () => {
    expect(intentFromMessage(msg({ prompt: 'x'.repeat(9000) }), 'tok')).toHaveLength(500)
  })

  it('rejects wrong token, wrong type, empty, and hostile shapes', () => {
    expect(intentFromMessage(msg({ token: 'stolen' }), 'tok')).toBeNull()
    expect(intentFromMessage(msg({ type: 'zavorth-inline-preview-size' }), 'tok')).toBeNull()
    expect(intentFromMessage(msg({ prompt: '   ' }), 'tok')).toBeNull()
    expect(intentFromMessage(msg({ prompt: 42 }), 'tok')).toBeNull()
    expect(intentFromMessage(null, 'tok')).toBeNull()
  })
})

describe('withInlineChrome intent wiring', () => {
  it('injects zavorth.send and the data-zavorth-send click bridge', () => {
    const framed = withInlineChrome('<html><body><h1>w</h1></body></html>', 'tok', '')

    expect(framed).toContain('window.zavorth={send:send};window.zavorth=window.zavorth')
    expect(framed).toContain('data-zavorth-send')
    expect(framed).toContain('zavorth-inline-preview-intent')
  })
})

describe('extractInlineContent', () => {
  it('returns null when no content attributes are present', () => {
    expect(extractInlineContent({})).toBeNull()
    expect(extractInlineContent({ file: 'test.html' })).toBeNull()
    expect(extractInlineContent({ code: '   ' })).toBeNull()
  })

  it('extracts raw in-memory code, html, and widget_code', () => {
    expect(extractInlineContent({ code: '<h1>Hello</h1>' })).toBe('<h1>Hello</h1>')
    expect(extractInlineContent({ html: '<p>Paragraph</p>' })).toBe('<p>Paragraph</p>')
    expect(extractInlineContent({ widget_code: '<canvas></canvas>' })).toBe('<canvas></canvas>')
    expect(extractInlineContent({ content: '<div>Content</div>' })).toBe('<div>Content</div>')
  })

  it('decodes base64 content when marked', () => {
    const raw = '<h1>Base64</h1>'
    const b64 = Buffer.from(raw).toString('base64')
    expect(extractInlineContent({ code: b64, b64: 'true' })).toBe(raw)
    expect(extractInlineContent({ code: b64, encoding: 'base64' })).toBe(raw)
  })

  it('decodes URI encoded content when marked', () => {
    const raw = '<h1>URI & Special</h1>'
    const encoded = encodeURIComponent(raw)
    expect(extractInlineContent({ code: encoded, encoded: 'true' })).toBe(raw)
    expect(extractInlineContent({ code: encoded, encoding: 'uri' })).toBe(raw)
  })
})
