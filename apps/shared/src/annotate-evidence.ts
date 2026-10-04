/**
 * Annotation evidence shape shared between the desktop renderer and the
 * runtime's proof ledger surface. The pinned stack always survives flush;
 * this record is what review surfaces read back to answer "which comments fed
 * this turn?" without trusting the agent's prose.
 *
 * Lifecycle: the desktop queues this briefly (in memory only) and rides it on
 * the next prompt.submit; the RUNTIME then owns the durable copy in the
 * central proof ledger. The desktop never persists its own durable record.
 */

export const ANNOTATE_EVIDENCE_CONTRACT_VERSION = 'annotate-evidence/v1' as const

export type AnnotateEvidenceItem = {
  number: number
  kind: 'area' | 'element'
  identity: string
  note: string
}

export type AnnotateEvidence = {
  version: typeof ANNOTATE_EVIDENCE_CONTRACT_VERSION
  evidenceId: string
  sessionId: string | null
  pageUrl: string | null
  createdAt: string
  pinCount: number
  items: AnnotateEvidenceItem[]
  annotationsHash: string
  /** The packed composer prompt the stack produced — what the turn will read. */
  prompt: string
  /** Where the durable record lives once the turn it fed runs. */
  durability: 'runtime-proof-ledger'
}
