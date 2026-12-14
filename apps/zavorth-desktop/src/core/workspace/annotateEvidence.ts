import type { AnnotateEvidenceSubmission } from '@zavorth/gateway-client-core';
import type { AnnotatePin } from './previewOverlayStore.js';

/**
 * Annotation evidence: the auditable answer to "which comments fed this turn?".
 *
 * The desktop never owns a durable record. A pin that the user attaches to the
 * composer accumulates here in memory, the next accepted send carries the
 * boundary shape, and the runtime writes the receipt into its proof ledger.
 * Nothing is persisted locally, so a lost queue degrades the audit trail — it
 * never blocks a turn.
 */

export const ANNOTATE_EVIDENCE_VERSION = 'annotate-evidence/v1' as const;

export interface AnnotateEvidenceItem {
  readonly number: number;
  readonly kind: 'area' | 'element';
  readonly identity: string;
  readonly note: string;
}

export interface AnnotateEvidence extends AnnotateEvidenceSubmission {
  /** The packed block prepended to the turn so the model reads what the receipt lists. */
  readonly prompt: string;
  readonly durability: 'runtime-proof-ledger';
}

export interface PackagedAnnotation {
  readonly item: AnnotateEvidenceItem;
  readonly prompt: string;
}

const HTML_SNIPPET_LIMIT = 180;
const STYLE_LIMIT = 6;

function trimTo(value: string, limit: number): string {
  const text = value.trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** Stable FNV-1a over the packed comments: identity of the review set, not crypto. */
export function hashAnnotateAnnotations(prompts: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const prompt of prompts) {
    for (let index = 0; index < prompt.length; index += 1) {
      hash ^= prompt.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
  }
  return `fnv1a-${hash.toString(16).padStart(8, '0')}`;
}

/** A human-readable target for the receipt and the prompt block. */
export function describeAnnotationTarget(pin: AnnotatePin): string {
  const identity = pin.identity;
  if (!identity) {
    const width = Math.round(pin.rect?.width ?? 0);
    const height = Math.round(pin.rect?.height ?? 0);
    return width > 0 && height > 0 ? `area on the page (${width}×${height}px)` : 'area on the page';
  }
  if (identity.compact?.trim()) return identity.compact.trim();
  const parts = [identity.selector, identity.elementText].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  if (parts.length > 0) return parts.join(' · ');
  if (identity.tagName?.trim()) return `<${identity.tagName.trim().toLowerCase()}>`;
  return 'element on the page';
}

function styleLine(pin: AnnotatePin): string {
  const styles = pin.identity?.computedStyles;
  if (!styles) return '';
  const entries = Object.entries(styles)
    .filter(([, value]) => typeof value === 'string' && value.trim().length > 0)
    .slice(0, STYLE_LIMIT)
    .map(([name, value]) => `${name}: ${value.trim()}`);
  return entries.length > 0 ? `Styles: ${entries.join('; ')}` : '';
}

export function packageAnnotatePin(pin: AnnotatePin): PackagedAnnotation {
  const target = describeAnnotationTarget(pin);
  const note = pin.note.trim();
  const identity = pin.identity;
  const html = identity?.htmlSnippet?.trim() ?? '';

  const prompt = [
    `Comment ${pin.number}`,
    `Target: ${target}`,
    identity?.selector ? `Selector: ${identity.selector}` : '',
    html ? `HTML: ${trimTo(html, HTML_SNIPPET_LIMIT)}` : '',
    styleLine(pin),
    note ? `Note: ${note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    item: {
      number: pin.number,
      kind: pin.identity ? 'element' : 'area',
      identity: target,
      note,
    },
    prompt,
  };
}

/**
 * The block prepended to the turn. Grouping is deliberately flat: the receipt
 * lists exactly the comments in this turn, and the model works them as one
 * focused change instead of guessing at worker partitions.
 */
export function buildAnnotatePrompt(
  items: readonly PackagedAnnotation[],
  pageUrl?: string | null,
): string {
  if (items.length === 0) return '';
  const where = pageUrl ? ` on ${pageUrl}` : '';
  const heading =
    items.length === 1
      ? `I annotated one spot${where}. Address it and keep the change focused.`
      : `I annotated ${items.length} spots${where}. Address them and keep the change focused.`;
  return [heading, '', ...items.map((entry) => entry.prompt)].join('\n');
}

export function buildAnnotateEvidence(
  pins: readonly AnnotatePin[],
  sessionId: string | null,
  pageUrl?: string | null,
): AnnotateEvidence | null {
  const packaged = pins.map(packageAnnotatePin);
  if (packaged.length === 0) return null;

  const prompt = buildAnnotatePrompt(packaged, pageUrl);
  const items = packaged.map((entry) => entry.item);
  const resolvedPageUrl = pageUrl?.trim() ? pageUrl.trim() : null;

  return {
    version: ANNOTATE_EVIDENCE_VERSION,
    evidenceId: `annotate-${Date.now().toString(36)}-${items.length}`,
    sessionId: sessionId?.trim() ? sessionId.trim() : null,
    pageUrl: resolvedPageUrl,
    createdAt: new Date().toISOString(),
    pinCount: items.length,
    items,
    annotationsHash: hashAnnotateAnnotations(packaged.map((entry) => entry.prompt)),
    prompt,
    durability: 'runtime-proof-ledger',
  };
}

export function toAnnotateEvidenceWire(evidence: AnnotateEvidence): AnnotateEvidenceSubmission {
  return {
    version: evidence.version,
    evidenceId: evidence.evidenceId,
    sessionId: evidence.sessionId,
    pageUrl: evidence.pageUrl,
    createdAt: evidence.createdAt,
    pinCount: evidence.pinCount,
    items: evidence.items,
    annotationsHash: evidence.annotationsHash,
  };
}

// ============================================================================
// One-shot courier between pin attachment and the next accepted send
// ============================================================================

export interface PendingAnnotateEvidence {
  /** Monotonic token so a guarded clear never drops a newer queue. */
  readonly token: number;
  readonly sessionId: string | null;
  readonly evidence: AnnotateEvidence;
}

interface PendingState {
  readonly token: number;
  readonly sessionId: string | null;
  readonly pins: readonly AnnotatePin[];
  readonly evidence: AnnotateEvidence;
}

let pending: PendingState | null = null;
let tokenSequence = 0;

/**
 * Add pins to the pending turn. Same session accumulates (deduped by pin id);
 * a different session starts fresh, because evidence never crosses
 * conversations. Each call rebuilds the evidence so the hash always matches
 * the exact set it will ship.
 */
export function queueAnnotatePins(
  pins: readonly AnnotatePin[],
  sessionId: string | null,
): PendingAnnotateEvidence | null {
  if (pins.length === 0) return peekAnnotateEvidenceForSession(sessionId);

  const normalizedSession = sessionId?.trim() ? sessionId.trim() : null;
  const base = pending && pending.sessionId === normalizedSession ? pending.pins : [];
  const byId = new Map<string, AnnotatePin>();
  for (const pin of [...base, ...pins]) {
    byId.set(pin.id, pin);
  }
  const merged = Array.from(byId.values());
  const pageUrl =
    [...merged].reverse().find((pin) => pin.pageUrl?.trim())?.pageUrl ?? null;
  const evidence = buildAnnotateEvidence(merged, normalizedSession, pageUrl);
  if (!evidence) return null;

  tokenSequence += 1;
  pending = {
    token: tokenSequence,
    sessionId: normalizedSession,
    pins: merged,
    evidence,
  };
  return toPending(pending);
}

function toPending(state: PendingState): PendingAnnotateEvidence {
  return { token: state.token, sessionId: state.sessionId, evidence: state.evidence };
}

/**
 * The evidence that may ride a send for this session. Non-destructive: the
 * caller clears it only after the send is accepted. A pending bound to another
 * session is never returned.
 */
export function peekAnnotateEvidenceForSession(
  sessionId: string | null,
): PendingAnnotateEvidence | null {
  if (!pending) return null;
  const normalized = sessionId?.trim() ? sessionId.trim() : null;
  // Evidence bound to a session never leaks into another session or into an
  // unbound draft; unbound evidence may ride the first send that names one.
  if (pending.sessionId !== normalized && pending.sessionId !== null) return null;
  return toPending(pending);
}

export function clearAnnotateEvidenceForSubmit(token: number): void {
  if (pending?.token === token) pending = null;
}

/** The wire-shaped evidence a send carries (the shared contract drops the prompt). */
export type AnnotateEvidenceWire = AnnotateEvidenceSubmission;

export interface AnnotateSendEnvelope {
  /** Turn payload with the packed comment block at its head when evidence is pending. */
  readonly content: string;
  readonly evidence: AnnotateEvidenceWire | null;
  /** Clears the queue only after the gateway accepts this envelope. */
  readonly commit: () => void;
}

/**
 * The exact decision every session send makes: pending evidence (bound to this
 * session) becomes the head of the turn and a boundary receipt on the same
 * call, while the queue survives until `commit`. Pure apart from reading the
 * in-memory queue, so the funnel stays the only writer.
 */
export function prepareAnnotateSend(
  sessionId: string | null,
  content: string,
): AnnotateSendEnvelope {
  const pendingEvidence = peekAnnotateEvidenceForSession(sessionId);
  if (!pendingEvidence) {
    return { content, evidence: null, commit: () => undefined };
  }
  const prompt = pendingEvidence.evidence.prompt.trim();
  return {
    content: prompt ? `${prompt}\n\n${content}` : content,
    evidence: toAnnotateEvidenceWire(pendingEvidence.evidence),
    commit: () => clearAnnotateEvidenceForSubmit(pendingEvidence.token),
  };
}

/** Drops the queue (test hook and explicit session teardown). */
export function resetAnnotateEvidence(): void {
  pending = null;
}
