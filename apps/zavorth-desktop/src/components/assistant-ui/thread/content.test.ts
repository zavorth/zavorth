import { describe, expect, it } from 'vitest'

import {
  contentHasVisibleText,
  messageAttachmentRefs,
  MessageContentParsingService,
  messageContentText,
  partText,
  pickPrimaryPreviewTarget
} from './content'

describe('MessageContentParsingService: partText', () => {
  it('passes bare strings through unmodified', () => {
    expect(partText('sample')).toBe('sample')
    expect(MessageContentParsingService.extractPartText('sample')).toBe('sample')
  })

  it('extracts string from standard text parts and untyped text containers', () => {
    expect(partText({ text: 'first' })).toBe('first')
    expect(partText({ text: 'second', type: 'text' })).toBe('second')
  })

  it('rejects non-text parts and ill-formed structures', () => {
    expect(partText({ text: 'payload', type: 'tool' })).toBe('')
    expect(partText({ text: 12345 })).toBe('')
    expect(partText(null)).toBe('')
    expect(partText(undefined)).toBe('')
  })
})

describe('MessageContentParsingService: messageContentText', () => {
  it('strips boundary whitespace from strings', () => {
    expect(messageContentText('   sample text   ')).toBe('sample text')
  })

  it('concatenates structured text segments cleanly and trims result', () => {
    expect(messageContentText([{ text: 'alpha' }, { text: 'beta', type: 'text' }])).toBe('alphabeta')
    expect(messageContentText([{ text: ' alpha ' }, { text: 'beta ', type: 'text' }])).toBe('alpha beta')
  })

  it('returns empty string for non-string, non-array inputs', () => {
    expect(messageContentText(null)).toBe('')
    expect(messageContentText({ text: 'discarded' })).toBe('')
  })
})

describe('MessageContentParsingService: contentHasVisibleText', () => {
  it('verifies presence of non-whitespace characters in string and array content', () => {
    expect(contentHasVisibleText('valid')).toBe(true)
    expect(contentHasVisibleText([{ text: '   ' }, { text: 'content' }])).toBe(true)
  })

  it('returns false when no visible text is present', () => {
    expect(contentHasVisibleText('   ')).toBe(false)
    expect(contentHasVisibleText([{ text: '  ' }, { text: 'tool result', type: 'tool' }])).toBe(false)
    expect(contentHasVisibleText(null)).toBe(false)
  })
})

describe('MessageContentParsingService: messageAttachmentRefs', () => {
  it('preserves valid array of string references untouched', () => {
    const validReferences = ['@file:path/a.ts', '@file:path/b.ts']
    expect(messageAttachmentRefs(validReferences)).toBe(validReferences)
  })

  it('falls back to stable immutable empty array for malformed structures', () => {
    const resultNull = messageAttachmentRefs(null)
    const resultInvalidNumbers = messageAttachmentRefs([1, 2, 3])
    expect(resultNull).toEqual([])
    expect(resultNull).toBe(resultInvalidNumbers)
  })
})

describe('MessageContentParsingService: pickPrimaryPreviewTarget', () => {
  it('returns inputs directly when collection contains zero or one target', () => {
    expect(pickPrimaryPreviewTarget([])).toEqual([])
    expect(pickPrimaryPreviewTarget(['https://cloud.app'])).toEqual(['https://cloud.app'])
  })

  it('prioritizes local development server addresses when available', () => {
    expect(
      pickPrimaryPreviewTarget(['https://public.service', 'http://localhost:5173'])
    ).toEqual(['http://localhost:5173'])
  })

  it('defaults to trailing target URL when no local addresses match', () => {
    expect(pickPrimaryPreviewTarget(['https://first.dev', 'https://second.dev'])).toEqual([
      'https://second.dev'
    ])
  })
})
