import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { buildAnnotateEvidence } from '@/lib/annotate-evidence'

import {
  _resetAnnotateEvidenceSubmitForTests,
  clearAnnotateEvidenceForSubmit,
  peekAnnotateEvidenceForSubmit,
  queueAnnotateEvidenceForSubmit
} from './annotate-evidence-submit'

function makeEvidence(sessionId: null | string, note = 'note') {
  const evidence = buildAnnotateEvidence(
    [
      {
        id: 'p1',
        number: 1,
        kind: 'area' as const,
        rect: { x: 0, y: 0, width: 5, height: 5 },
        note,
        pageTitle: 'Test Page',
        pageUrl: 'http://localhost:3000',
        imageDataUrl: 'data:image/png;base64,AAA'
      }
    ],
    sessionId,
    'http://localhost:3000'
  )!

  return evidence
}

beforeEach(() => {
  _resetAnnotateEvidenceSubmitForTests()
})

afterEach(() => {
  _resetAnnotateEvidenceSubmitForTests()
})

describe('annotate-evidence-submit queue', () => {
  it('returns the queued wire for the matching stored session', () => {
    const evidence = makeEvidence('stored-a')
    queueAnnotateEvidenceForSubmit(evidence)

    const pending = peekAnnotateEvidenceForSubmit('stored-a')

    expect(pending?.wire.evidenceId).toBe(evidence.evidenceId)
    expect(pending?.wire.annotationsHash).toBe(evidence.annotationsHash)
  })

  it('withholds the pending when the submit targets a different stored session', () => {
    queueAnnotateEvidenceForSubmit(makeEvidence('stored-a'))

    expect(peekAnnotateEvidenceForSubmit('stored-b')).toBeNull()
  })

  it('lets a sessionless flush ride any submit', () => {
    queueAnnotateEvidenceForSubmit(makeEvidence(null))

    expect(peekAnnotateEvidenceForSubmit('stored-a')).not.toBeNull()
    expect(peekAnnotateEvidenceForSubmit(null)).not.toBeNull()
  })

  it('replaces an older pending, and peek does not consume it', () => {
    queueAnnotateEvidenceForSubmit(makeEvidence('stored-a', 'older'))
    const newer = makeEvidence('stored-a', 'newer')
    queueAnnotateEvidenceForSubmit(newer)

    expect(peekAnnotateEvidenceForSubmit('stored-a')?.wire.evidenceId).toBe(newer.evidenceId)
    expect(peekAnnotateEvidenceForSubmit('stored-a')?.wire.evidenceId).toBe(newer.evidenceId)
  })

  it('clears only with the matching token', () => {
    queueAnnotateEvidenceForSubmit(makeEvidence('stored-a', 'first'))
    const first = peekAnnotateEvidenceForSubmit('stored-a')!

    queueAnnotateEvidenceForSubmit(makeEvidence('stored-a', 'second'))
    const second = peekAnnotateEvidenceForSubmit('stored-a')!

    clearAnnotateEvidenceForSubmit(first.token)
    expect(peekAnnotateEvidenceForSubmit('stored-a')?.token).toBe(second.token)

    clearAnnotateEvidenceForSubmit(second.token)
    expect(peekAnnotateEvidenceForSubmit('stored-a')).toBeNull()
  })
})
