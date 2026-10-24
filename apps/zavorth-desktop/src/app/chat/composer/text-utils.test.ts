/**
 * Test suite: TextUtils
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { blobDedupeKey, detectTrigger, extractClipboardImageBlobs } from './text-utils'

describe('detectTrigger', () => {
  it('identifies a bare slash trigger with an empty query', () => {
    expect(detectTrigger('/')).toEqual({ kind: '/', query: '', tokenLength: 1, value: '' })
  })

  it('identifies a slash command query', () => {
    expect(detectTrigger('/skill')).toEqual({ kind: '/', query: 'skill', tokenLength: 6, value: 'skill' })
  })

  it('identifies a bare at-mention trigger with an empty query', () => {
    expect(detectTrigger('@')).toEqual({ kind: '@', query: '', tokenLength: 1, value: '' })
  })

  it('identifies an at-mention query', () => {
    expect(detectTrigger('@file')).toEqual({ kind: '@', query: 'file', tokenLength: 5, value: 'file' })
  })

  it('resolves null for plain text', () => {
    expect(detectTrigger('hello there')).toBeNull()
  })

  it('keeps the slash trigger live while typing args', () => {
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

  it('does not treat file-style paths as slash triggers', () => {
    expect(detectTrigger('src/foo/bar')).toBeNull()
    expect(detectTrigger('/path/to/file')).toBeNull()
    expect(detectTrigger('check src/foo/bar')).toBeNull()
    expect(detectTrigger('look at /usr/local/bin')).toBeNull()
    expect(detectTrigger('and/or')).toBeNull()
  })

  it('keeps the at-mention live while walking into subfolders', () => {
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
    expect(detectTrigger('@apps/desktop/src')).toEqual({
      kind: '@',
      query: 'apps/desktop/src',
      tokenLength: 17,
      value: 'apps/desktop/src'
    })
  })

  it('interprets a chip edge as a token boundary, like whitespace', () => {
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

  it('splits a typed ref kind off as the browse scope', () => {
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
    expect(detectTrigger('@url:')).toEqual({ kind: '@', query: 'url:', scope: 'url', tokenLength: 5, value: '' })
  })

  it('only interprets a KNOWN kind as a scope', () => {
    expect(detectTrigger('@teknium1:')?.scope).toBeUndefined()
    expect(detectTrigger('@teknium1:')?.value).toBe('teknium1:')
    expect(detectTrigger('@localhost:8080')?.scope).toBeUndefined()
  })

  it('still ends the at-mention token at whitespace', () => {
    expect(detectTrigger('@./src and more')).toBeNull()
    expect(detectTrigger('look at @apps/desktop')).toEqual({
      kind: '@',
      query: 'apps/desktop',
      tokenLength: 13,
      value: 'apps/desktop'
    })
  })

  it('interprets a mid-message slash as an inline reference', () => {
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

  it('does not carry arg completion into an inline slash reference', () => {
    expect(detectTrigger('hello there /personality alic')).toBeNull()
    expect(detectTrigger('run /tools enable foo')).toBeNull()
  })

  it('still anchors at-mention triggers strictly at the token edge', () => {
    expect(detectTrigger('@file:path with space')).toBeNull()
  })
})

describe('extractClipboardImageBlobs', () => {
  it('dedupes the same image exposed on both items and files', () => {
    const image = new File([new Uint8Array([1, 2, 3])], 'paste.png', {
      type: 'image/png',
      lastModified: 1_700_000_000_000
    })

    const clipboard = {
      files: {
        length: 1,
        item: (index: number) => (index === 0 ? image : null)
      },
      getData: () => '',
      items: [
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => image
        }
      ]
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(clipboard)).toEqual([image])
  })

  it('defaults to files when items has no image', () => {
    const image = new File([new Uint8Array([4, 5])], 'shot.jpg', {
      type: 'image/jpeg',
      lastModified: 1_700_000_000_001
    })

    const clipboard = {
      files: {
        length: 1,
        item: (index: number) => (index === 0 ? image : null)
      },
      getData: () => '',
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(clipboard)).toEqual([image])
  })

  it('disregards inline HTML images when the copy carries its own text', () => {
    const clipboard = {
      files: { length: 0, item: () => null },
      getData: (type: string) =>
        type === 'text/html'
          ? `<p>hello from the thread</p><img src="data:image/png;base64,${'A'.repeat(20_000)}">`
          : 'hello from the thread',
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(clipboard)).toEqual([])
  })

  it('keeps inline HTML images when the copy is image-only', () => {
    const clipboard = {
      files: { length: 0, item: () => null },
      getData: (type: string) =>
        type === 'text/html' ? `<img src="data:image/png;base64,${'A'.repeat(20_000)}">` : '',
      items: []
    } as unknown as DataTransfer

    const blobs = extractClipboardImageBlobs(clipboard)

    expect(blobs).toHaveLength(1)
    expect(blobs[0]?.type).toBe('image/png')
  })

  it('discards sub-thumbnail inline images — spacers, trackers, blurhash placeholders', () => {
    const clipboard = {
      files: { length: 0, item: () => null },
      getData: (type: string) => (type === 'text/html' ? `<img src="data:image/png;base64,${'A'.repeat(64)}">` : ''),
      items: []
    } as unknown as DataTransfer

    expect(extractClipboardImageBlobs(clipboard)).toEqual([])
  })
})

describe('blobDedupeKey', () => {
  it('uses file metadata for File blobs', () => {
    const file = new File([], 'a.png', { type: 'image/png', lastModified: 42 })

    expect(blobDedupeKey(file)).toBe('file:a.png:0:image/png:42')
  })
})
