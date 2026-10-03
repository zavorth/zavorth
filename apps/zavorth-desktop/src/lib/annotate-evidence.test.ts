import { describe, expect, it } from 'vitest'

import {
  ANNOTATE_EVIDENCE_STORAGE_KEY,
  appendAnnotateEvidence,
  buildAnnotateEvidence,
  hashAnnotateAnnotations,
  readAnnotateEvidenceLog,
  readAnnotateEvidenceReceipt,
  recordAnnotateGitOffer,
  writeAnnotateEvidenceReceipt
} from './annotate-evidence'

describe('annotate-evidence', () => {
  it('returns null for an empty stack', () => {
    expect(buildAnnotateEvidence([], 'session-1', 'http://localhost:3000')).toBeNull()
  })

  it('packages pins into contract evidence with prompt and hash', () => {
    const pins = [
      {
        id: 'p1',
        number: 1,
        kind: 'element' as const,
        rect: { x: 0, y: 0, width: 10, height: 10 },
        note: 'Make the title larger',
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA',
        identity: {
          selector: 'header h1',
          tag: 'h1',
          text: 'heading',
          css: {},
          html: '<h1>Hi</h1>'
        }
      }
    ]

    const evidence = buildAnnotateEvidence(pins, 'session-1', 'http://localhost:3000')

    expect(evidence).not.toBeNull()
    expect(evidence?.pinCount).toBe(1)
    expect(evidence?.sessionId).toBe('session-1')
    expect(evidence?.pageUrl).toBe('http://localhost:3000')
    expect(evidence?.items[0].note).toBe('Make the title larger')
    expect(evidence?.items[0].kind).toBe('element')
    expect(evidence?.annotationsHash).toMatch(/^fnv1a-[0-9a-f]{8}$/)
    expect(evidence?.prompt).toContain('Make the title larger')
  })

  it('recomputes a stable hash for identical prompts', () => {
    const a = hashAnnotateAnnotations(['foo', 'bar'])
    const b = hashAnnotateAnnotations(['foo', 'bar'])

    expect(a).toBe(b)
    expect(a).not.toBe(hashAnnotateAnnotations(['foo', 'baz']))
  })

  it('persists the log in renderer storage with bounded capacity', () => {
    localStorage.removeItem(ANNOTATE_EVIDENCE_STORAGE_KEY)
    expect(readAnnotateEvidenceLog()).toEqual([])

    const entry = buildAnnotateEvidence([], 's', null)
    expect(entry).toBeNull()

    const pins = [
      {
        id: 'p2',
        number: 1,
        kind: 'area' as const,
        rect: { x: 0, y: 0, width: 5, height: 5 },
        note: 'note',
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA'
      }
    ]
    const record = buildAnnotateEvidence(pins, null, null)
    expect(record).not.toBeNull()
    appendAnnotateEvidence(record!)

    const log = readAnnotateEvidenceLog()
    expect(log).toHaveLength(1)
    expect(log[0].pinCount).toBe(1)
    expect(log[0].durability).toBe('renderer-store')
  })

  it('merges the diff-offer outcome into the matching receipt only', () => {
    const pins = [
      {
        id: 'p3',
        number: 1,
        kind: 'area' as const,
        rect: { x: 0, y: 0, width: 5, height: 5 },
        note: 'note',
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA'
      }
    ]
    const record = buildAnnotateEvidence(pins, null, null)!
    writeAnnotateEvidenceReceipt(record)

    recordAnnotateGitOffer(record.annotationsHash, { changedFiles: 3, state: 'offered' })
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toEqual({ changedFiles: 3, state: 'offered' })

    recordAnnotateGitOffer('fnv1a-deadbeef', { changedFiles: 1, state: 'clean' })
    expect(readAnnotateEvidenceReceipt()?.gitOffer).toEqual({ changedFiles: 3, state: 'offered' })
  })
})
