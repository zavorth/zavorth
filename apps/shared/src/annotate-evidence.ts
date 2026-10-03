/**
 * Annotation evidence shape shared between the desktop renderer and the
 * runtime's proof ledger surface. The pinned stack always survives flush;
 * this record is what the review UI reads back to answer "which comments fed
 * this turn?" without trusting the agent's prose.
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
  /** Renderer-local persistence is the durable layer; no backend RPC invented. */
  durability: 'renderer-store'
}
