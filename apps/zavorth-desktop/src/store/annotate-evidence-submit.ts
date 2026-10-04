import type { AnnotateEvidence } from '@zavorth/shared'

import { toAnnotateEvidenceWire, type AnnotateEvidenceWire } from '@/lib/annotate-evidence'

/**
 * One-shot courier for annotation evidence between the flush (clicking "add
 * comments" in the preview) and the submit that sends the turn they fed.
 * Deliberately ephemeral and binding-checked: the desktop persists nothing —
 * the runtime owns the durable receipt in the proof ledger once the turn
 * lands.
 */

export interface PendingAnnotateEvidence {
  /** Monotonic id: a guarded clear only drops the pending the submit saw. */
  token: number
  /** Stored-session id captured at flush time; a submit on a different stored session never carries it. */
  storedSessionId: null | string
  wire: AnnotateEvidenceWire
}

let pending: PendingAnnotateEvidence | null = null
let tokenSequence = 0

/** Replace any older unconsumed pending: the latest flush owns the next submit. */
export function queueAnnotateEvidenceForSubmit(evidence: AnnotateEvidence): void {
  tokenSequence += 1

  pending = {
    token: tokenSequence,
    storedSessionId: evidence.sessionId,
    wire: toAnnotateEvidenceWire(evidence)
  }
}

/**
 * The pending wire for a submit whose stored session matches the flush's, or
 * null when the pending belongs to another conversation (or is older than a
 * same-session flush replacement). Non-destructive: the pending stays until
 * the submit succeeds (clear) or a newer flush replaces it.
 */
export function peekAnnotateEvidenceForSubmit(storedSessionId: null | string): PendingAnnotateEvidence | null {
  if (!pending) {
    return null
  }

  if (pending.storedSessionId && storedSessionId && pending.storedSessionId !== storedSessionId) {
    return null
  }

  return pending
}

/** Drop the pending only when it is still the same one the submit saw. */
export function clearAnnotateEvidenceForSubmit(token: number): void {
  if (pending?.token === token) {
    pending = null
  }
}

/** Test hook: drop the pending so cases cannot leak. */
export function _resetAnnotateEvidenceSubmitForTests(): void {
  pending = null
}
