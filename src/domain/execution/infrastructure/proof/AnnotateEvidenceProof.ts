import type {
  ProofEvent,
  ProofEvidenceRecordShape,
} from '../../../../contracts/proof/ProofLedgerContract.js';
import { logger } from '../../../../logger.js';
import type { ProofLedgerService } from './ProofLedgerService.js';
import { proofEventFromEvidenceRecord } from './proofEventMappers.js';

/**
 * Annotation evidence crossing the chat-send boundary — every surface that feeds a
 * turn from pinned comments rides this payload on prompt.submit, and the
 * runtime — not the sending surface — owns the durable record in the proof
 * ledger. Boundary shape mirrors the shared AnnotateEvidence contract minus
 * the packed prompt (the message itself carries it; a receipt never repeats
 * conversation content it can point to).
 */
export interface AnnotateEvidenceProofItem {
  number: number;
  kind: 'area' | 'element';
  identity: string;
  note: string;
}

export interface AnnotateEvidenceProofSubmission {
  version: 'annotate-evidence/v1';
  evidenceId: string;
  sessionId: string | null;
  pageUrl: string | null;
  createdAt: string;
  pinCount: number;
  items: AnnotateEvidenceProofItem[];
  annotationsHash: string;
}

const ANNOTATE_EVIDENCE_VERSION = 'annotate-evidence/v1';
const MAX_ITEMS = 100;
const SUMMARY_LIMIT = 300;

function readText(value: unknown): null | string {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();

  return text || null;
}

function parseItem(input: unknown): AnnotateEvidenceProofItem | null {
  if (!input || typeof input !== 'object') {
    return null;
  }

  const raw = input as Record<string, unknown>;
  const kind = raw.kind === 'area' || raw.kind === 'element' ? raw.kind : null;

  if (kind === null || typeof raw.number !== 'number') {
    return null;
  }

  return {
    number: raw.number,
    kind,
    identity: typeof raw.identity === 'string' ? raw.identity : '',
    note: typeof raw.note === 'string' ? raw.note : '',
  };
}

/** Total boundary guard: anything malformed is dropped (null), never guessed. */
export function parseAnnotateEvidenceSubmission(input: unknown): AnnotateEvidenceProofSubmission | null {
  if (!input || typeof input !== 'object') {
    return null;
  }

  const raw = input as Record<string, unknown>;

  if (raw.version !== ANNOTATE_EVIDENCE_VERSION) {
    return null;
  }

  const evidenceId = readText(raw.evidenceId);
  const createdAt = readText(raw.createdAt);
  const annotationsHash = readText(raw.annotationsHash);

  if (!evidenceId || !createdAt || !annotationsHash || typeof raw.pinCount !== 'number' || raw.pinCount < 1) {
    return null;
  }

  if (!Array.isArray(raw.items) || raw.items.length === 0 || raw.items.length > MAX_ITEMS) {
    return null;
  }

  const items: AnnotateEvidenceProofItem[] = [];

  for (const entry of raw.items) {
    const item = parseItem(entry);

    if (!item) {
      return null;
    }

    items.push(item);
  }

  return {
    version: ANNOTATE_EVIDENCE_VERSION,
    evidenceId,
    sessionId: typeof raw.sessionId === 'string' && raw.sessionId.trim() ? raw.sessionId : null,
    pageUrl: typeof raw.pageUrl === 'string' && raw.pageUrl.trim() ? raw.pageUrl : null,
    createdAt,
    pinCount: Math.floor(raw.pinCount),
    items,
    annotationsHash,
  };
}

function buildSummary(items: readonly AnnotateEvidenceProofItem[]): string {
  const joined = items.map(item => item.identity || `#${item.number}`).join(' | ');

  return joined.length > SUMMARY_LIMIT ? `${joined.slice(0, SUMMARY_LIMIT)}…` : joined;
}

function toEvidenceRecord(
  submission: AnnotateEvidenceProofSubmission,
  runId: string,
): ProofEvidenceRecordShape {
  return {
    id: submission.evidenceId,
    key: `annotate:${submission.annotationsHash}`,
    runId,
    status: 'ok',
    generatedAt: submission.createdAt,
    material: true,
    snapshot: {
      title: `Annotated turn (${submission.pinCount} comments)`,
      summary: buildSummary(submission.items),
      pinCount: submission.pinCount,
      items: submission.items,
      annotationsHash: submission.annotationsHash,
      pageUrl: submission.pageUrl,
      source: 'annotate-evidence',
    },
  };
}

/**
 * Append the evidence receipt to the ledger. A receipt must never break the
 * turn it describes: a ledger failure is logged and swallowed, and the send
 * proceeds — the evidence queue on the sending surface is short-lived by
 * design, so a lost receipt is a degraded audit trail, not a lost turn.
 */
export function recordAnnotateEvidence(
  ledger: Pick<ProofLedgerService, 'append'>,
  submission: AnnotateEvidenceProofSubmission,
  runId: string,
): ProofEvent | null {
  try {
    const event = proofEventFromEvidenceRecord(toEvidenceRecord(submission, runId), {
      surface: 'runtime',
      source: 'annotate-evidence',
    });

    return ledger.append(event);
  } catch (error: unknown) {
    logger.warn('[AnnotateEvidenceProof] Failed to record annotation evidence:', error);
    return null;
  }
}
