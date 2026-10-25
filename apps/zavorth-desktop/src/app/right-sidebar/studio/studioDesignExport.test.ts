import { describe, expect, it } from 'vitest'

import {
  decodeDesignExportPayload,
  downloadDesignExportBlob,
  htmlToExportText,
  STUDIO_DESIGN_EXPORT_FORMATS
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

describe('STUDIO_DESIGN_EXPORT_FORMATS', () => {
  it('offers every well-known chain format with a catalog label', () => {
    expect(STUDIO_DESIGN_EXPORT_FORMATS.map(entry => entry.format)).toEqual(['pdf', 'pptx', 'google-slides', 'canva', 'zip'])
    for (const entry of STUDIO_DESIGN_EXPORT_FORMATS) {
      expect(entry.labelKey).toMatch(/^studio\.exportFormat/)
    }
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
    expect(decodeDesignExportPayload({}).error).toContain('no artifact')
  })
})

describe('downloadDesignExportBlob', () => {
  it('anchors a real download and releases the object URL', () => {
    const clicks: Array<{ download: string; href: string }> = []
    const created: string[] = []
    const revoked: string[] = []
    const anchor = {
      set download(value: string) {
        this._download = value
      },
      get download() {
        return this._download
      },
      click() {
        clicks.push({ download: this.download, href: this.href })
      },
      href: '',
      _download: ''
    } as unknown as HTMLAnchorElement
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
    document.createElement = (tag: string) => (tag === 'a' ? anchor : originalElement.call(document, tag))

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
