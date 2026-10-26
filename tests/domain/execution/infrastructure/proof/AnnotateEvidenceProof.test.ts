import type { ProofEvent } from '../../../../../src/contracts/proof/ProofLedgerContract.js';
import {
  parseAnnotateEvidenceSubmission,
  recordAnnotateEvidence,
  type AnnotateEvidenceProofSubmission,
} from '../../../../../src/domain/execution/infrastructure/proof/AnnotateEvidenceProof.js';
import {
  InMemoryProofLedgerAdapter,
  ProofLedgerService,
} from '../../../../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';

function createService(): ProofLedgerService {
  let counter = 0;

  return new ProofLedgerService({
    now: () => new Date('2026-10-03T12:00:00.000Z'),
    idFactory: prefix => `${prefix}-${++counter}`,
    ledgerId: 'ledger-annotate-test',
    adapter: new InMemoryProofLedgerAdapter(),
  });
}

function sampleSubmission(): AnnotateEvidenceProofSubmission {
  return {
    version: 'annotate-evidence/v1',
    evidenceId: 'annotate-abc-3',
    sessionId: 'stored-session-1',
    pageUrl: 'http://127.0.0.1:4173/',
    createdAt: '2026-10-03T11:59:00.000Z',
    pinCount: 2,
    items: [
      { identity: 'header h1 · heading', kind: 'element', note: 'Larger title', number: 1 },
      { identity: '(dragged area)', kind: 'area', note: 'Align grid', number: 2 }
    ],
    annotationsHash: 'fnv1a-0123abcd'
  }
}

describe('parseAnnotateEvidenceSubmission', () => {
  it('accepts a well-formed payload', () => {
    expect(parseAnnotateEvidenceSubmission(sampleSubmission())).toEqual(sampleSubmission())
  })

  it('normalizes blank optional strings to null', () => {
    const parsed = parseAnnotateEvidenceSubmission({ ...sampleSubmission(), pageUrl: '   ', sessionId: '' })

    expect(parsed?.pageUrl).toBeNull()
    expect(parsed?.sessionId).toBeNull()
  })

  it('rejects malformed payloads instead of guessing', () => {
    expect(parseAnnotateEvidenceSubmission(undefined)).toBeNull()
    expect(parseAnnotateEvidenceSubmission('nope')).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), version: 'other/v9' })).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), evidenceId: '' })).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), pinCount: 0 })).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), items: [] })).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), items: [{ kind: 'bogus', number: 1 }] })).toBeNull()
    expect(parseAnnotateEvidenceSubmission({ ...sampleSubmission(), annotationsHash: ' ' })).toBeNull()
  })
})

describe('recordAnnotateEvidence', () => {
  it('appends an evidence receipt bound to the run session', () => {
    const ledger = createService()

    const event = recordAnnotateEvidence(ledger, sampleSubmission(), 'runtime-session-9')

    expect(event).not.toBeNull()
    expect(event?.kind).toBe('evidence')
    expect(event?.runId).toBe('runtime-session-9')
    expect(event?.source).toBe('annotate-evidence')
    expect(event?.metadata?.evidenceKey).toBe('annotate:fnv1a-0123abcd')

    const stored = ledger.list({ kind: 'evidence' }) as ProofEvent[]
    expect(stored).toHaveLength(1)
    const snapshot = (stored[0]?.metadata?.snapshot ?? {}) as { pinCount?: number; items?: unknown[] }
    expect(snapshot.pinCount).toBe(2)
  })

  it('keeps the full item list in the snapshot and a bounded summary', () => {
    const ledger = createService()
    const submission = sampleSubmission()
    submission.items = Array.from({ length: 30 }, (_, index) => ({
      identity: `selector-${index} · ${'x'.repeat(30)}`,
      kind: 'element' as const,
      note: `note-${index}`,
      number: index + 1
    }))

    const event = recordAnnotateEvidence(ledger, submission, 'runtime-session-9')

    expect(event).not.toBeNull()
    const snapshot = (event?.metadata?.snapshot ?? {}) as { items?: unknown[]; summary?: string }
    expect(snapshot.items).toHaveLength(30)
    expect(String(snapshot.summary ?? '').length).toBeLessThanOrEqual(301)
  })

  it('returns null (and never throws) when the ledger append fails', () => {
    const failing = { append: () => { throw new Error('disk full') } }

    expect(recordAnnotateEvidence(failing, sampleSubmission(), 'runtime-session-9')).toBeNull()
  })
})
