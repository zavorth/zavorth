import { describe, expect, it } from 'vitest'

import {
  blobDedupeKey,
  ClipboardImageBinaryExtractor,
  ComposerTriggerLexer,
  detectTrigger,
  extractClipboardImageBlobs
} from './text-utils'

describe('ComposerTriggerLexer: detectTrigger', () => {
  it('identifies bare slash trigger with empty query payload', () => {
    expect(detectTrigger('/')).toEqual({ kind: '/', query: '', tokenLength: 1, value: '' })
  })

  it('identifies slash command query payload', () => {
    expect(detectTrigger('/skill')).toEqual({ kind: '/', query: 'skill', tokenLength: 6, value: 'skill' })
  })

  it('identifies bare at-mention trigger with empty query payload', () => {
    expect(detectTrigger('@')).toEqual({ kind: '@', query: '', tokenLength: 1, value: '' })
  })

  it('identifies at-mention query payload', () => {
    expect(detectTrigger('@file')).toEqual({ kind: '@', query: 'file', tokenLength: 5, value: 'file' })
  })

  it('yields null for ordinary conversational text', () => {
    expect(detectTrigger('hello there')).toBeNull()
  })

  it('preserves slash trigger responsiveness across multi-word argument entry', () => {
    expect(detectTrigger('/personality ')).toEqual({
      kind: '/',
      query: 'personality ',
      tokenLength: 13,
      value: 'personality '
    })
    expect(detectTrigger('/personality alic')).toEqual({
      kind: '/',
      query: 'personality alic',
      tokenLength: 17,
      value: 'personality alic'
    })
    expect(detectTrigger('/tools enable foo')).toEqual({
      kind: '/',
      query: 'tools enable foo',
      tokenLength: 17,
      value: 'tools enable foo'
    })
  })

  it('disqualifies standard file paths from slash trigger recognition', () => {
    expect(detectTrigger('src/foo/bar')).toBeNull()
    expect(detectTrigger('/path/to/file')).toBeNull()
    expect(detectTrigger('check src/foo/bar')).toBeNull()
    expect(detectTrigger('look at /usr/local/bin')).toBeNull()
    expect(detectTrigger('and/or')).toBeNull()
  })

  it('keeps at-mention popovers active during subdirectory descent', () => {
    expect(detectTrigger('@./')).toEqual({ kind: '@', query: './', tokenLength: 3, value: './' })
    expect(detectTrigger('@./src')).toEqual({ kind: '@', query: './src', tokenLength: 6, value: './src' })
    expect(detectTrigger('@~/Desktop/')).toEqual({
      kind: '@',
      query: '~/Desktop/',
      tokenLength: 11,
      value: '~/Desktop/'
    })
    expect(detectTrigger('@/usr/local')).toEqual({
      kind: '@',
      query: '/usr/local',
      tokenLength: 11,
      value: '/usr/local'
    })
    expect(detectTrigger('@apps/zavorth-desktop/src')).toEqual({
      kind: '@',
      query: 'apps/zavorth-desktop/src',
      tokenLength: 25,
      value: 'apps/zavorth-desktop/src'
    })
  })

  it('recognizes pill placeholder boundaries identical to whitespace boundaries', () => {
    expect(detectTrigger('\uFFFC@Desk')).toEqual({ kind: '@', query: 'Desk', tokenLength: 5, value: 'Desk' })
    expect(detectTrigger('\uFFFC/cle')).toEqual({
      inline: true,
      kind: '/',
      query: 'cle',
      tokenLength: 4,
      value: 'cle'
    })
    expect(detectTrigger('@a\uFFFCb')).toBeNull()
  })

  it('separates typed directive prefixes into dedicated scope descriptors', () => {
    expect(detectTrigger('@file:src/main.tsx')).toEqual({
      kind: '@',
      query: 'file:src/main.tsx',
      scope: 'file',
      tokenLength: 18,
      value: 'src/main.tsx'
    })
    expect(detectTrigger('@folder:apps/')).toEqual({
      kind: '@',
      query: 'folder:apps/',
      scope: 'folder',
      tokenLength: 13,
      value: 'apps/'
    })
    expect(detectTrigger('@url:')).toEqual({
      kind: '@',
      query: 'url:',
      scope: 'url',
      tokenLength: 5,
      value: ''
    })
  })

  it('restricts scoped classification exclusively to defined directive taxonomy', () => {
    expect(detectTrigger('@teknium1:')?.scope).toBeUndefined()
    expect(detectTrigger('@teknium1:')?.value).toBe('teknium1:')
    expect(detectTrigger('@localhost:8080')?.scope).toBeUndefined()
  })

  it('terminates at-mention token scanning upon hitting whitespace', () => {
    expect(detectTrigger('@./src and more')).toBeNull()
    expect(detectTrigger('look at @apps/zavorth-desktop')).toEqual({
      kind: '@',
      query: 'apps/zavorth-desktop',
      tokenLength: 21,
      value: 'apps/zavorth-desktop'
    })
  })

  it('classifies non-leading slashes as mid-sentence inline references', () => {
    expect(detectTrigger('hello /')).toEqual({ kind: '/', inline: true, query: '', tokenLength: 1, value: '' })
    expect(detectTrigger('hello /clean')).toEqual({
      kind: '/',
      inline: true,
      query: 'clean',
      tokenLength: 6,
      value: 'clean'
    })
    expect(detectTrigger('text\n/skill')).toEqual({
      kind: '/',
      inline: true,
      query: 'skill',
      tokenLength: 6,
      value: 'skill'
    })
  })

  it('disables argument stage parsing on inline reference mentions', () => {
    expect(detectTrigger('hello there /personality alic')).toBeNull()
    expect(detectTrigger('run /tools enable foo')).toBeNull()
  })

  it('maintains strict token boundary anchors on directive references', () => {
    expect(detectTrigger('@file:path with space')).toBeNull()
  })
})

describe('ClipboardImageBinaryExtractor: extractClipboardImageBlobs', () => {
  it('deduplicates identical image entries exposed across clipboard files and items', () => {
    const testImage = new File([new Uint8Array([1, 2, 3])], 'paste.png', {
      type: 'image/png',
      lastModified: 1_700_000_000_000
    })

    const mockClipboard = {
      files: {
        length: 1,
        item: (index: number) => (index === 0 ? testImage : null)
      },
      getData: () => '',
      items: [
        {
          getAsFile: () => testImage,
          kind: 'file',
          type: 'image/png'
        }
      ]
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(mockClipboard)).toEqual([testImage])
  })

  it('falls back to files collection when items list holds no graphical content', () => {
    const testImage = new File([new Uint8Array([4, 5])], 'shot.jpg', {
      type: 'image/jpeg',
      lastModified: 1_700_000_000_001
    })

    const mockClipboard = {
      files: {
        length: 1,
        item: (index: number) => (index === 0 ? testImage : null)
      },
      getData: () => '',
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(mockClipboard)).toEqual([testImage])
  })

  it('ignores nested HTML images when textual clipboard data is present', () => {
    const mockClipboard = {
      files: { length: 0, item: () => null },
      getData: (format: string) =>
        format === 'text/html'
          ? `<p>thread text</p><img src="data:image/png;base64,${'A'.repeat(20_000)}">`
          : 'thread text',
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(mockClipboard)).toEqual([])
  })

  it('extracts embedded HTML images when clipboard contains purely visual content', () => {
    const mockClipboard = {
      files: { length: 0, item: () => null },
      getData: (format: string) =>
        format === 'text/html' ? `<img src="data:image/png;base64,${'A'.repeat(20_000)}">` : '',
      items: []
    } as unknown as DataTransfer

    const blobs = extractClipboardImageBlobs(mockClipboard)
    expect(blobs).toHaveLength(1)
    expect(blobs[0]?.type).toBe('image/png')
  })

  it('filters out decorative tracking or spacer images below threshold', () => {
    const mockClipboard = {
      files: { length: 0, item: () => null },
      getData: (format: string) =>
        format === 'text/html' ? `<img src="data:image/png;base64,${'A'.repeat(64)}">` : '',
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(mockClipboard)).toEqual([])
  })
})

describe('ClipboardImageBinaryExtractor: generateDeduplicationKey', () => {
  it('generates consistent metadata signature for File blobs', () => {
    const sampleFile = new File([], 'asset.png', { type: 'image/png', lastModified: 42 })
    expect(blobDedupeKey(sampleFile)).toBe('file:asset.png:0:image/png:42')
  })
})
