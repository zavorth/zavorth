/**
 * CanvasStreamingGenerationService — streaming companion of the Marco G1
 * generation orchestrator. Owns the progressive canvas contract:
 *
 * - CanvasGenerationStreamEvent: the wire shape every stream consumer
 *   (route lanes, client lanes) codes against — text chunks, a terminal
 *   done event with the best-effort final document, and a single error
 *   channel. Stream iterators NEVER throw — every transport failure maps to
 *   one { type: 'error' } event.
 * - parsePartialCanvasDocument: best-effort repair of a TRUNCATED JSON
 *   payload. Purely structural: the scanner balances strings, brackets
 *   and braces and closes open containers minimally — no regex hacks
 *   against specific node types. The repaired candidate is validated
 *   through the canonical canvas document Zod schema; on schema failure
 *   a deterministic G4-parity salvage walk (same canonical node schemas,
 *   same diagnostic-card contract) keeps valid nodes and replaces
 *   unrecoverable ones with diagnostic cards. Returns null when nothing
 *   is salvageable yet. NEVER throws.
 * - CanvasProgressiveDocumentAssembler: accumulates streamed text and
 *   re-parses after every push so live surfaces can render the document
 *   as it materializes.
 *
 * Determinism: the parse is a PURE function — fallback identities and
 * diagnostic ids are positionally derived, never random, so repeated
 * parses of the same prefix are stable across progressive pushes.
 */

import {
  canvasDocumentSchema,
  canvasNodeSchema,
  canvasNodeIdSchema,
  containerBaseSchema,
  type CanvasDocument,
  type CanvasNode,
} from '../../domain/CanvasNodeSchemas.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../presentation/nodes/diagnostic.js';
import type { CanvasGenerationRequest } from '../../domain/ICanvasGenerationProviderPort.js';
import { logger } from '../../../../../logger.js';

/** Streaming event wire contract consumed by route and client lanes. */
export type CanvasGenerationStreamEvent =
  | { type: 'chunk'; text: string }
  | { type: 'done'; document: CanvasDocument | null }
  | { type: 'error'; message: string };

/** Provider-agnostic streaming generation port. */
export interface ICanvasGenerationStreamPort {
  streamGeneration(request: CanvasGenerationRequest): AsyncIterable<CanvasGenerationStreamEvent>;
}

/** Deterministic fallback identity when the truncated payload has none yet. */
const PARTIAL_CANVAS_ID = 'canvas-partial';
/** Deterministic fallback title (schema requires min(1)). */
const PARTIAL_CANVAS_TITLE = 'Canvas';
/** G4 parity: guard against pathological nesting during salvage. */
const MAX_SALVAGE_DEPTH = 16;

/**
 * Best-effort progressive parse of an accumulated raw LLM output into a
 * canvas document. NEVER throws; returns null when nothing salvageable yet.
 */
export function parsePartialCanvasDocument(rawSoFar: string): CanvasDocument | null {
  try {
    if (typeof rawSoFar !== 'string' || rawSoFar.length === 0) {
      return null;
    }
    const parsed = repairTruncatedJsonText(rawSoFar);
    if (parsed === null) {
      return null;
    }
    const candidate = normalizeStreamCandidate(parsed);
    if (candidate === null) {
      return null;
    }
    const schemaParsed = canvasDocumentSchema.safeParse(candidate);
    if (schemaParsed.success) {
      return {
        schemaVersion: schemaParsed.data.schemaVersion,
        canvasId: schemaParsed.data.canvasId,
        title: schemaParsed.data.title,
        nodes: sanitizeDuplicateIds(schemaParsed.data.nodes),
      };
    }
    return salvagePartialDocument(candidate);
  } catch {
    // The progressive parse is a total function: hostile input can never
    // throw out of the streaming pipeline.
    return null;
  }
}

/**
 * Accumulates stream text and re-parses after each push. Every push
 * returns the best document so far (or null while nothing is salvageable);
 * rawLength exposes the accumulated byte count. Parsing is O(raw) per
 * push — canvas payloads are small documents, so simplicity wins.
 */
export class CanvasProgressiveDocumentAssembler {
  private raw = '';
  private lastResult: CanvasDocument | null = null;

  constructor() {
    // Trivial accumulator: all state lives in the raw buffer.
  }

  public push(chunkText: string): CanvasDocument | null {
    if (typeof chunkText === 'string') {
      this.raw += chunkText;
    } else if (chunkText !== undefined && chunkText !== null) {
      // Defensive: hostile chunk payloads degrade to their string form.
      this.raw += String(chunkText);
    }
    this.lastResult = parsePartialCanvasDocument(this.raw);
    return this.lastResult;
  }

  public finish(): CanvasDocument | null {
    this.lastResult = parsePartialCanvasDocument(this.raw);
    return this.lastResult;
  }

  public get rawLength(): number {
    return this.raw.length;
  }
}

// ---------------------------------------------------------------------------
// Structural truncated-JSON repair
// ---------------------------------------------------------------------------

/** One open container tracked by the repair scanner. */
interface RepairFrame {
  /** The closer matching the container's opening bracket. */
  readonly closer: '}' | ']';
  /**
   * End positions (exclusive) of every COMPLETE member/element observed
   * inside this container, in scan order. A cut at any of these positions
   * plus the minimal closers yields a syntactically balanced JSON prefix.
   */
  readonly completes: number[];
}

function tryParseJson(text: string): { ok: boolean; value: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, value: null };
  }
}

/**
 * Structural repair of a truncated JSON payload. Scans from the first
 * structural root token ('{' or '['), tracking string/escape state and
 * the open-container stack; at the truncation point it derives candidate
 * prefixes cut at the last complete member of the innermost containers
 * and closed with the minimal set of matching brackets. Candidates are
 * tried deepest/latest first (maximum preserved content); the first that
 * JSON-parses wins. Returns null when no balanced prefix is parseable.
 */
function repairTruncatedJsonText(raw: string): unknown {
  const objectStart = raw.indexOf('{');
  const arrayStart = raw.indexOf('[');
  let start: number;
  if (objectStart === -1 && arrayStart === -1) {
    return null;
  }
  if (objectStart === -1) {
    start = arrayStart;
  } else if (arrayStart === -1) {
    start = objectStart;
  } else {
    start = Math.min(objectStart, arrayStart);
  }

  const frames: RepairFrame[] = [];
  let inString = false;
  let escaped = false;
  let primitiveStart = -1;
  let completedRootEnd = -1;

  const markComplete = (endExclusive: number): void => {
    const top = frames[frames.length - 1];
    if (top && top.completes[top.completes.length - 1] !== endExclusive) {
      top.completes.push(endExclusive);
    }
  };
  const markPrimitiveComplete = (endExclusive: number): void => {
    if (primitiveStart !== -1) {
      primitiveStart = -1;
      markComplete(endExclusive);
    }
  };

  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        markComplete(i + 1);
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      primitiveStart = -1;
      continue;
    }
    if (ch === '{' || ch === '[') {
      frames.push({ closer: ch === '{' ? '}' : ']', completes: [] });
      primitiveStart = -1;
      continue;
    }
    if (ch === '}' || ch === ']') {
      const open = frames[frames.length - 1];
      if (open === undefined) {
        // Stray closer with nothing open: nothing usable extends past here.
        break;
      }
      if (open.closer !== ch) {
        // Mismatched closer (corruption): usable prefix ends before it.
        markPrimitiveComplete(i);
        break;
      }
      frames.pop();
      primitiveStart = -1;
      if (frames.length === 0) {
        // The root closed: a complete JSON value ends at i + 1; trailing
        // content (prose, fences, later objects) is ignored.
        completedRootEnd = i + 1;
        break;
      }
      markComplete(i + 1);
      continue;
    }
    if (ch === ',' || ch === ':') {
      markPrimitiveComplete(i);
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      markPrimitiveComplete(i);
      continue;
    }
    if (primitiveStart === -1) {
      primitiveStart = i;
    }
  }

  // A trailing bare primitive (number / keyword) counts as complete at the
  // truncation point; an unterminated string never does.
  markPrimitiveComplete(raw.length);

  if (completedRootEnd !== -1) {
    const direct = tryParseJson(raw.slice(start, completedRootEnd));
    return direct.ok ? direct.value : null;
  }

  // Candidates: innermost frames first, latest complete point first — the
  // deepest/latest cut preserves the most streamed content.
  for (let f = frames.length - 1; f >= 0; f -= 1) {
    const completes = frames[f].completes;
    for (let c = completes.length - 1; c >= 0; c -= 1) {
      const closers = frames
        .slice(0, f + 1)
        .map((frame) => frame.closer)
        .reverse()
        .join('');
      const attempt = tryParseJson(raw.slice(start, completes[c]) + closers);
      if (attempt.ok) {
        return attempt.value;
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Candidate normalization (deterministic mirror of the G1 service)
// ---------------------------------------------------------------------------

/**
 * Normalizes a repaired payload into a document candidate: a bare node
 * array becomes a document with synthesized identity; a document object
 * keeps its declared identity when well-formed. Deterministic fallbacks —
 * no id factory, no prompt-derived titles.
 */
function normalizeStreamCandidate(parsed: unknown): Record<string, unknown> | null {
  if (Array.isArray(parsed)) {
    return { canvasId: PARTIAL_CANVAS_ID, title: PARTIAL_CANVAS_TITLE, nodes: parsed };
  }
  if (parsed !== null && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    if (Array.isArray(record.nodes)) {
      return {
        canvasId:
          typeof record.canvasId === 'string' && record.canvasId.trim().length > 0
            ? record.canvasId.trim()
            : PARTIAL_CANVAS_ID,
        title:
          typeof record.title === 'string' && record.title.trim().length > 0
            ? record.title.trim().slice(0, 200)
            : PARTIAL_CANVAS_TITLE,
        nodes: record.nodes,
      };
    }
    // Tolerate an embedded nodes array inside a nested structure.
    for (const value of Object.values(record)) {
      if (Array.isArray(value) && value.length > 0) {
        return { canvasId: PARTIAL_CANVAS_ID, title: PARTIAL_CANVAS_TITLE, nodes: value };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Deterministic G4-parity partial salvage
// ---------------------------------------------------------------------------

interface SalvageNodeResult {
  node: CanvasNode | null;
  reason: string | null;
  originalId: string | null;
}

/**
 * Schema failure does not doom the repaired document: valid nodes survive
 * (recursively — containers keep their salvageable children); unrecoverable
 * nodes are replaced by informative diagnostic cards carrying the canonical
 * G4 prefix. Returns null when NOTHING is salvageable.
 */
function salvagePartialDocument(candidate: Record<string, unknown>): CanvasDocument | null {
  const rawNodes = candidate.nodes;
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
    return null;
  }
  const walk = salvageChildren(rawNodes, 'nodes', 0);
  if (walk.salvagedCount === 0) {
    return null;
  }
  const canvasIdParsed = canvasNodeIdSchema.safeParse(candidate.canvasId);
  const titleCandidate = typeof candidate.title === 'string' ? candidate.title.trim() : '';
  return {
    schemaVersion: '1.0.0',
    canvasId: canvasIdParsed.success ? canvasIdParsed.data : PARTIAL_CANVAS_ID,
    title:
      titleCandidate.length > 0
        ? titleCandidate.slice(0, 200)
        : PARTIAL_CANVAS_TITLE,
    nodes: sanitizeDuplicateIds(walk.nodes),
  };
}

/** Salvage walk for a single node (G4 parity: shell-first for containers). */
function salvageNode(raw: unknown, path: string, depth: number): SalvageNodeResult {
  if (depth > MAX_SALVAGE_DEPTH) {
    return { node: null, reason: 'max nesting depth exceeded', originalId: null };
  }
  if (raw === null || typeof raw !== 'object') {
    return { node: null, reason: 'node payload is not an object', originalId: null };
  }
  const record = raw as Record<string, unknown>;
  const nodeType = typeof record.type === 'string' ? record.type : '';
  const originalId =
    typeof record.id === 'string' && record.id.trim().length > 0 ? record.id.trim() : null;

  if (nodeType === 'container') {
    const base = containerBaseSchema.safeParse(record);
    if (!base.success) {
      const lostChildren = Array.isArray(record.children) ? record.children.length : 0;
      return {
        node: null,
        reason: `invalid container structure (${lostChildren} children lost)`,
        originalId,
      };
    }
    const rawChildren = Array.isArray(record.children) ? record.children : [];
    const childrenWalk = salvageChildren(rawChildren, path, depth + 1);
    return { node: { ...base.data, children: childrenWalk.nodes }, reason: null, originalId };
  }

  const parsed = canvasNodeSchema.safeParse(record);
  if (parsed.success) {
    return { node: parsed.data, reason: null, originalId };
  }
  return {
    node: null,
    reason: `unsupported or malformed node type "${nodeType || 'missing'}"`,
    originalId,
  };
}

/** Walks a children list; unrecoverable nodes become diagnostic cards. */
function salvageChildren(
  rawList: readonly unknown[],
  parentPath: string,
  depth: number,
): { nodes: CanvasNode[]; salvagedCount: number } {
  const nodes: CanvasNode[] = [];
  let salvagedCount = 0;
  rawList.forEach((raw, index) => {
    const path = `${parentPath}.children[${index}]`;
    const result = salvageNode(raw, path, depth);
    if (result.node) {
      nodes.push(result.node);
      salvagedCount += 1;
      return;
    }
    nodes.push(diagnosticCard(path, result.originalId, result.reason ?? 'unrecoverable node'));
  });
  return { nodes, salvagedCount };
}

/** Deterministic diagnostic card replacing an unrecoverable node (G4 parity). */
function diagnosticCard(path: string, originalId: string | null, reason: string): CanvasNode {
  // The id derives from the salvage position — stable across progressive
  // re-parses of the same prefix and unique within the document.
  return {
    id: `canvas-diagnostic-${path}`,
    type: 'card',
    title: `${DIAGNOSTIC_CARD_TITLE_PREFIX} at ${path}`,
    body: `Original id: ${originalId ?? 'unknown'}. Reason: ${reason}.`,
  };
}

/** Drops nodes whose id collides with an earlier node (first occurrence wins). */
function sanitizeDuplicateIds(nodes: readonly CanvasNode[]): CanvasNode[] {
  const seen = new Set<string>();
  const walk = (list: readonly CanvasNode[]): CanvasNode[] => {
    const result: CanvasNode[] = [];
    for (const node of list) {
      if (seen.has(node.id)) {
        continue;
      }
      seen.add(node.id);
      if (node.type === 'container') {
        result.push({ ...node, children: walk(node.children) });
      } else {
        result.push(node);
      }
    }
    return result;
  };
  return walk(nodes);
}
