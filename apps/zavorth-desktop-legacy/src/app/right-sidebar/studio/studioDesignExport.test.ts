import { describe, expect, it } from 'vitest'

import {
  decodeDesignExportPayload,
  decodeStudioDesignExportFormats,
  downloadDesignExportBlob,
  htmlToExportText
} from './studioDesignExport'

describe('htmlToExportText', () => {
  it('turns the item HTML into clean text lines and decodes entities', () => {
    const amp = String.fromCharCode(38)
    const html = [
      '<html><body>',
      '<h1>Launch Plan</h1>',
      '<p>Ship the export chain.</p>',
      '<div>One<br>Two</div>',
      '<!-- a comment -->',
      `<span>Trailing ${amp}amp; escaped ${amp}lt;tag${amp}gt; end</span>`,
      '</body></html>'
    ].join('')

    expect(htmlToExportText(html)).toBe(
      ['Launch Plan', 'Ship the export chain.', 'One', 'Two', 'Trailing & escaped <tag> end'].join('\n')
    )
  })

  it('returns empty text for markup-only content', () => {
    expect(htmlToExportText('<div><br></div>')).toBe('')
  })
})

const issuesOf = (decoded: ReturnType<typeof decodeStudioDesignExportFormats>) => (decoded.ok ? [] : decoded.issues)

describe('decodeStudioDesignExportFormats', () => {
  it('decodes the registry answer, localizing known ids and keeping server labels for new ones', () => {
    const decoded = decodeStudioDesignExportFormats({
      formats: [
        { format: 'pdf', label: 'PDF document', description: 'Paginated document.' },
        { format: 'sparkol', label: 'Video export', description: 'A renderer this surface has never seen.' }
      ]
    })

    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.formats).toEqual([
      { format: 'pdf', label: 'PDF document', labelKey: 'studio.exportFormatPdf' },
      { format: 'sparkol', label: 'Video export', labelKey: null }
    ])
  })

  it('refuses malformed or empty answers by name', () => {
    expect(issuesOf(decodeStudioDesignExportFormats(null))).toHaveLength(1)
    expect(issuesOf(decodeStudioDesignExportFormats({}))).toHaveLength(1)
    expect(issuesOf(decodeStudioDesignExportFormats({ formats: [] }))).toHaveLength(1)
    expect(issuesOf(decodeStudioDesignExportFormats({ formats: [{ label: 'no id' }] }))).toHaveLength(1)
  })
})

describe('decodeDesignExportPayload', () => {
  it('decodes a successful payload into a downloadable blob', () => {
    const payload = {
      ok: true,
      format: 'pdf',
      fileName: 'launch_plan.pdf',
      mimeType: 'application/pdf',
      byteLength: 5,
      // 'hello' in base64
      base64: 'aGVsbG8=',
      exportedAt: '2026-10-25T04:00:00.000Z'
    }

    const decoded = decodeDesignExportPayload(payload)
    expect(decoded.ok).toBe(true)
    if (!decoded.ok) return
    expect(decoded.fileName).toBe('launch_plan.pdf')
    expect(decoded.blob.size).toBe(5)
  })

  it('names the failure when the payload carries no artifact', () => {
    expect(decodeDesignExportPayload({ ok: false, error: 'No renderer registered for "sparkol".' })).toEqual({
      ok: false,
      error: 'No renderer registered for "sparkol".'
    })
    const res = decodeDesignExportPayload({})
    expect(!res.ok ? res.error : '').toContain('no artifact')
  })
})

describe('downloadDesignExportBlob', () => {
  it('anchors a real download and releases the object URL', () => {
    const clicks: Array<{ download: string; href: string }> = []
    const created: string[] = []
    const revoked: string[] = []
    interface MockAnchor {
      href: string
      _download: string
      download: string
      click: () => void
    }
    const anchor: MockAnchor = {
      href: '',
      _download: '',
      set download(value: string) {
        this._download = value
      },
      get download() {
        return this._download
      },
      click() {
        clicks.push({ download: this.download, href: this.href })
      }
    }
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.createObjectURL === undefined ? undefined : URL.revokeObjectURL
    const originalElement = document.createElement

    URL.createObjectURL = (blob: Blob) => {
      const url = `blob:mock-${created.length + 1}`
      created.push(url)
      return url
    }
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url)
    }
    document.createElement = ((tag: string) => (tag === 'a' ? (anchor as unknown as HTMLElement) : originalElement.call(document, tag))) as typeof document.createElement

    try {
      downloadDesignExportBlob({ blob: new Blob(['x']), fileName: 'deck.pptx' })
    } finally {
      URL.createObjectURL = originalCreate
      if (originalRevoke) URL.revokeObjectURL = originalRevoke
      document.createElement = originalElement
    }

    expect(clicks).toEqual([{ download: 'deck.pptx', href: 'blob:mock-1' }])
    expect(revoked).toEqual(['blob:mock-1'])
  })
})
