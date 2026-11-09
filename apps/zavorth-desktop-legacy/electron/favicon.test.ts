import { describe, it, expect } from 'vitest'
import {
  fallbackIconCandidates,
  type FaviconIo,
  iconCandidatesFromHtml,
  iconCandidatesFromManifest,
  imageMime,
  isPublicHttpUrl,
  largestDeclaredSize,
  manifestUrlFromHtml,
  rankCandidates,
  resolveFavicon,
  sniffImageMime
} from './favicon'

const MOCK_PNG_DATA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...new Array(60).fill(0)])
const MOCK_HTML_DOCUMENT = new Uint8Array([...Buffer.from('<!doctype html><html><body>Invalid Image</body></html>'), ...new Array(40).fill(0x20)])

function createMockIo(mockData: {
  images?: Record<string, { bytes: Uint8Array; mime: string }>
  text?: Record<string, string>
}): { requestLog: string[]; io: FaviconIo } {
  const requestLog: string[] = []

  return {
    requestLog,
    io: {
      fetchImage: async url => {
        requestLog.push(url)
        return mockData.images?.[url] ?? null
      },
      fetchText: async url => mockData.text?.[url] ?? ''
    }
  }
}

describe('Host Security & Address Classification', () => {
  it('accepts legitimate public HTTPS web destinations', () => {
    expect(isPublicHttpUrl('https://zavorth.ai')).toBe(true)
    expect(isPublicHttpUrl('https://api.github.com/status')).toBe(true)
  })

  it.each([
    ['loopback domain', 'http://localhost:8000/service'],
    ['loopback ip', 'http://127.0.0.1:3000'],
    ['rfc1918 class A', 'http://10.1.2.3'],
    ['rfc1918 class B', 'http://172.16.0.9'],
    ['rfc1918 class C', 'http://192.168.1.5'],
    ['link local address', 'http://169.254.1.1'],
    ['mdns zero-conf domain', 'http://device.local'],
    ['bare host without tld', 'http://workstation'],
    ['local filesystem scheme', 'file:///etc/hosts']
  ])('rejects non-public endpoint: %s', (_, targetUrl) => {
    expect(isPublicHttpUrl(targetUrl)).toBe(false)
  })
})

describe('HTML & Manifest Icon Dimension Calculus', () => {
  it('parses multi-dimensional sizes strings to extract maximum edge', () => {
    expect(largestDeclaredSize('16x16 32x32 64x64')).toBe(64)
    expect(largestDeclaredSize('192x192')).toBe(192)
    expect(largestDeclaredSize('any')).toBe(512)
    expect(largestDeclaredSize('invalid')).toBe(0)
  })

  it('extracts link icons from HTML markup resolving relative targets to base URI', () => {
    const sampleHtml = `
      <html>
        <head>
          <link rel="icon" type="image/svg+xml" href="/assets/brand.svg">
          <link rel="apple-touch-icon" sizes="180x180" href="/touch.png">
          <link rel="shortcut icon" href="icon.png">
        </head>
      </html>
    `
    const candidates = iconCandidatesFromHtml(sampleHtml, 'https://example.com/subpage/index.html')
    expect(candidates).toHaveLength(3)
    expect(candidates[0].url).toBe('https://example.com/assets/brand.svg')
    expect(candidates[0].score).toBe(1024)
    expect(candidates[1].url).toBe('https://example.com/touch.png')
    expect(candidates[1].score).toBe(180)
    expect(candidates[2].url).toBe('https://example.com/subpage/icon.png')
  })

  it('discovers linked Web App Manifest URL from document head', () => {
    const documentHtml = '<html><head><link rel="manifest" href="/manifest.webmanifest"></head></html>'
    expect(manifestUrlFromHtml(documentHtml, 'https://example.com/')).toBe('https://example.com/manifest.webmanifest')
  })

  it('extracts icons declared in manifest payload with fallback scores', () => {
    const manifestJson = JSON.stringify({
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }
      ]
    })
    const manifestCandidates = iconCandidatesFromManifest(manifestJson, 'https://example.com/manifest.json')
    expect(manifestCandidates).toHaveLength(2)
    expect(manifestCandidates[0].url).toBe('https://example.com/icon-192.png')
    expect(manifestCandidates[0].score).toBe(192)
    expect(manifestCandidates[1].url).toBe('https://example.com/icon-512.png')
    expect(manifestCandidates[1].score).toBe(512)
  })

  it('generates standard root and apex fallback URLs', () => {
    const fallbacks = fallbackIconCandidates('https://api.cloud.service.com/dashboard')
    expect(fallbacks.some(f => f.url === 'https://api.cloud.service.com/favicon.ico')).toBe(true)
    expect(fallbacks.some(f => f.url === 'https://service.com/favicon.ico')).toBe(true)
  })
})

describe('Binary MIME Sniffing & Content Verification', () => {
  it('detects PNG binary signature regardless of headers', () => {
    expect(sniffImageMime(MOCK_PNG_DATA)).toBe('image/png')
  })

  it('detects SVG xml prologue in byte stream', () => {
    const svgBytes = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'))
    expect(sniffImageMime(svgBytes)).toBe('image/svg+xml')
  })

  it('rejects HTML payload disguised as image/png', () => {
    expect(imageMime('image/png', MOCK_HTML_DOCUMENT)).toBe('')
  })

  it('deduplicates and prioritizes candidates by score', () => {
    const inputCandidates = [
      { url: 'https://example.com/small.png', score: 32 },
      { url: 'https://example.com/vector.svg', score: 1024 },
      { url: 'https://example.com/small.png', score: 64 }
    ]
    const ranked = rankCandidates(inputCandidates)
    expect(ranked[0].url).toBe('https://example.com/vector.svg')
    expect(ranked[1].url).toBe('https://example.com/small.png')
    expect(ranked[1].score).toBe(64)
  })
})

describe('Favicon End-to-End Resolution Engine', () => {
  it('successfully crawls HTML, fetches top scoring mark and serializes as data URL', async () => {
    const pageMarkup = '<html><head><link rel="icon" type="image/svg+xml" href="/logo.svg"></head></html>'
    const svgContent = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="5"/></svg>'))

    const mockEnvironment = createMockIo({
      text: {
        'https://app.example.com': pageMarkup
      },
      images: {
        'https://app.example.com/logo.svg': { bytes: svgContent, mime: 'image/svg+xml' }
      }
    })

    const resolvedDataUrl = await resolveFavicon('https://app.example.com', mockEnvironment.io)
    expect(resolvedDataUrl).toContain('data:image/svg+xml;base64,')
  })

  it('returns empty string when querying private infrastructure', async () => {
    const mockEnvironment = createMockIo({})
    const emptyResult = await resolveFavicon('http://192.168.1.50/panel', mockEnvironment.io)
    expect(emptyResult).toBe('')
    expect(mockEnvironment.requestLog).toHaveLength(0)
  })
})
