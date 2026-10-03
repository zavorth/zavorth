/**
 * Annotation evidence builder + durable records.
 *
 * Pure builder (`buildAnnotateEvidence`) + the renderer store that remembers
 * every flush. Rendering is not calling this so it reads it back; the ledger
 * projection in `src/contracts/proof/` mirrors the same shape on the runtime
 * side when the turn runs.
 *
 * The annotations stack always survives — evidence recording is a non-blocking
 * side channel, not a gate on flush. If the ledger lookup fails we keep the
 * pin stack intact and return null.
 */

import type {
  AnnotateEvidence,
  AnnotateEvidenceItem
} from '@zavorth/shared'

import { annotateFlushPrompt, packageAnnotateStack } from './preview-annotate/pack'
import type { AnnotatePin } from './preview-annotate/stack'

export const ANNOTATE_EVIDENCE_STORAGE_KEY = 'zavorth.annotate.evidence_log'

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
    durability: 'renderer-store'
  }
}

/** Append an evidence record to the persisted renderer log. Bounded — oldest
 * entries fall off past the cap so a noisy picker cannot balloon storage. */
export const ANNOTATE_EVIDENCE_LOG_CAP = 200

export function appendAnnotateEvidence(entry: AnnotateEvidence): void {
  try {
    const raw = localStorage.getItem(ANNOTATE_EVIDENCE_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    const list: AnnotateEvidence[] = Array.isArray(parsed)
      ? (parsed as AnnotateEvidence[]).filter(
          (entry): entry is AnnotateEvidence => typeof entry === 'object' && entry !== null
        )
      : []

    list.push(entry)

    localStorage.setItem(
      ANNOTATE_EVIDENCE_STORAGE_KEY,
      JSON.stringify(list.slice(-ANNOTATE_EVIDENCE_LOG_CAP))
    )
  } catch {
    /* Non-fatal: evidence persistence must never break the flush. */
  }
}

/** Read the persisted evidence log (newest last). Empty when nothing written
 * or storage is unreadable. */
export function readAnnotateEvidenceLog(): AnnotateEvidence[] {
  try {
    const raw = localStorage.getItem(ANNOTATE_EVIDENCE_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null

    return Array.isArray(parsed)
      ? (parsed as AnnotateEvidence[]).filter(
          (entry): entry is AnnotateEvidence => typeof entry === 'object' && entry !== null
        )
      : []
  } catch {
    return []
  }
}

/** Outcome of the post-turn diff offer that the settle edge records back onto
 * the receipt: the probe was dry (read-only `git status`), so every state is
 * safe to persist. */
export interface AnnotateGitOfferReceipt {
  state: 'clean' | 'offered' | 'unavailable'
  changedFiles: number
}

/** Durable last-run receipt — mirrors the shape of LearnedKnowledgeDreamReceipt.
 * This is the bounded, copyable snapshot the session store shows after a flush
 * finishes; it never carries free-form annotation text. */
export interface AnnotateEvidenceLastReceipt {
  version: 'annotate-evidence/v1'
  generatedAt: string
  mode: 'preview'
  candidateCount: number
  durableMutation: false
  annotationsHash: string
  gitOffer?: AnnotateGitOfferReceipt
}

const ANNOTATE_EVIDENCE_RECEIPT_KEY = 'zavorth.annotate.evidence_receipt'

/** Record the latest flush as a durable last-run receipt next to the full log. */
export function writeAnnotateEvidenceReceipt(entry: AnnotateEvidence): void {
  const receipt: AnnotateEvidenceLastReceipt = {
    version: 'annotate-evidence/v1',
    generatedAt: entry.createdAt,
    mode: 'preview',
    candidateCount: entry.pinCount,
    durableMutation: false,
    annotationsHash: entry.annotationsHash
  }

  try {
    localStorage.setItem(ANNOTATE_EVIDENCE_RECEIPT_KEY, JSON.stringify(receipt))
  } catch {
    /* Non-fatal: receipt persistence must never break the flush. */
  }
}

/** Read the durable last-run receipt, or null when absent. */
export function readAnnotateEvidenceReceipt(): AnnotateEvidenceLastReceipt | null {
  try {
    const raw = localStorage.getItem(ANNOTATE_EVIDENCE_RECEIPT_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null

    return typeof parsed === 'object' && parsed !== null
      ? (parsed as AnnotateEvidenceLastReceipt)
      : null
  } catch {
    return null
  }
}

/** Merge the diff-offer outcome into the stored receipt. The hash guard keeps
 * a late settle from stamping its outcome onto a NEWER flush's receipt. */
export function recordAnnotateGitOffer(annotationsHash: string, offer: AnnotateGitOfferReceipt): void {
  const receipt = readAnnotateEvidenceReceipt()

  if (!receipt || receipt.annotationsHash !== annotationsHash) {
    return
  }

  try {
    localStorage.setItem(ANNOTATE_EVIDENCE_RECEIPT_KEY, JSON.stringify({ ...receipt, gitOffer: offer }))
  } catch {
    /* Non-fatal: the receipt merge must never break the settle path. */
  }
}
