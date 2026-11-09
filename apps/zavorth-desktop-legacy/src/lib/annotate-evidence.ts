/**
 * Annotation evidence builder + submit wire projection.
 *
 * The desktop keeps NO durable annotation store: flush builds the evidence,
 * a short-lived in-memory queue rides it on the next prompt.submit, and the
 * runtime records the durable receipt in the central proof ledger. This
 * module is the pure half of that contract.
 */

import type {
  AnnotateEvidence,
  AnnotateEvidenceItem
} from '@zavorth/shared'

import { annotateFlushPrompt, packageAnnotateStack } from './preview-annotate/pack'
import type { AnnotatePin } from './preview-annotate/stack'

/**
 * Stable 32-bit FNV-1a over the packed prompts — enough to answer "which
 * comments fed this turn?" when the agent later edits only some of them,
 * without inventing crypto. Deliberately NOT content-extracting: identities
 * and notes only.
 */
export function hashAnnotateAnnotations(prompts: readonly string[]): string {
  let hash = 0x811c9dc5

  for (const prompt of prompts) {
    for (let i = 0; i < prompt.length; i++) {
      hash ^= prompt.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
  }

  return `fnv1a-${hash.toString(16).padStart(8, '0')}`
}

/** Build the contract record for a flush. Return null when stack is empty —
 * there is no evidence of nothing, and the caller should keep flushing. */
export function buildAnnotateEvidence(
  pins: readonly AnnotatePin[],
  sessionId: string | null,
  pageUrl: string | null
): AnnotateEvidence | null {
  const items = packageAnnotateStack(pins)

  if (items.length === 0) {
    return null
  }

  const itemEntries: AnnotateEvidenceItem[] = items.map(item => ({
    number: item.number,
    kind: item.identity ? 'element' : 'area',
    identity: item.identity
      ? [item.identity.selector, item.identity.text]
          .filter(Boolean)
          .join(' · ')
      : '(dragged area)',
    note: item.note
  }))

  const prompt = annotateFlushPrompt(items, pageUrl ?? undefined)

  return {
    version: 'annotate-evidence/v1',
    evidenceId: `annotate-${Date.now().toString(36)}-${items.length}`,
    sessionId,
    pageUrl,
    createdAt: new Date().toISOString(),
    pinCount: items.length,
    items: itemEntries,
    annotationsHash: hashAnnotateAnnotations(items.map(item => item.prompt)),
    prompt,
    durability: 'runtime-proof-ledger'
  }
}

/**
 * The wire shape riding prompt.submit — the shared contract minus the packed
 * prompt (the message itself carries it; the receipt never repeats
 * conversation content it can point to). Mirrors
 * `AnnotateEvidenceProofSubmission` in the generated gateway contract.
 */
export type AnnotateEvidenceWire = Omit<AnnotateEvidence, 'prompt' | 'durability'>

export function toAnnotateEvidenceWire(evidence: AnnotateEvidence): AnnotateEvidenceWire {
  return {
    version: evidence.version,
    evidenceId: evidence.evidenceId,
    sessionId: evidence.sessionId,
    pageUrl: evidence.pageUrl,
    createdAt: evidence.createdAt,
    pinCount: evidence.pinCount,
    items: evidence.items,
    annotationsHash: evidence.annotationsHash
  }
}
