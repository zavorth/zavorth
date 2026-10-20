/**
 * CanvasPromptGenerationService â€” Marco G1 orchestrator: turns a
 * natural-language prompt (plus optional context) into a VALID canvas
 * document (CanvasDocument / CanvasNode tree).
 *
 * Contract boundaries:
 * - The provider is reached exclusively through the
 *   ICanvasGenerationProviderPort; its payload is UNTRUSTED.
 * - Every candidate payload is validated against the canonical Zod node
 *   schemas. Malformed payloads, unknown node families, wrong shapes and
 *   empty responses never surface to the caller: the service degrades to a
 *   deterministic, schema-valid fallback document carrying the failure
 *   diagnostics.
 * - Sanitization drops duplicate node ids (first occurrence wins, whole
 *   document scope) so orphaned or colliding references cannot survive.
 */

import {
  canvasDocumentSchema,
  canvasNodeSchema,
  canvasNodeIdSchema,
  containerBaseSchema,
  type CanvasDocument,
  type CanvasNode,
} from '../../domain/CanvasNodeSchemas.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../../../../presentation/surface/canvas/nodes/diagnostic.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../domain/ICanvasGenerationProviderPort.js';

export interface CanvasPromptGenerationServiceOptions {
  provider: ICanvasGenerationProviderPort;
  /** Optional deterministic id factory; defaults to crypto randomUUID-based ids. */
  idFactory?: (prefix: string) => string;
}

export type CanvasGenerationOutcome =
  | { ok: true; document: CanvasDocument }
  | {
      ok: false;
      document: CanvasDocument;
      error: string;
      diagnostics: string[];
    };

export class CanvasPromptGenerationService {
  private readonly provider: ICanvasGenerationProviderPort;
  private readonly idFactory: (prefix: string) => string;

  constructor(options: CanvasPromptGenerationServiceOptions) {
    this.provider = options.provider;
    this.idFactory = options.idFactory ?? ((prefix: string) => `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`);
  }

  /**
   * Generates a canvas document from the natural-language prompt. Always
   * resolves with a schema-valid document; `ok: false` outcomes carry the
   * failure reason and diagnostics alongside the fallback document.
   */
  async generate(prompt: string, context?: Record<string, unknown>): Promise<CanvasGenerationOutcome> {
    const trimmedPrompt = String(prompt ?? '').trim();
    if (trimmedPrompt.length === 0) {
      return this.fallbackOutcome('', 'prompt is required and cannot be empty', ['empty prompt']);
    }

    const request: CanvasGenerationRequest = {
      prompt: this.buildGenerationPrompt(trimmedPrompt),
      context,
    };

    let raw: unknown;
    try {
      raw = await this.provider.generateCanvasPayload(request);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return this.fallbackOutcome(trimmedPrompt, `canvas generation provider failed: ${reason}`, [
        'provider threw an exception',
      ]);
    }

    const candidate = this.normalizeCandidate(raw, trimmedPrompt);
    if (!candidate) {
      return this.fallbackOutcome(
        trimmedPrompt,
        'provider payload was not a recognizable canvas structure',
        ['payload was neither a document object with a nodes array nor a bare node array'],
      );
    }

    const parsed = canvasDocumentSchema.safeParse(candidate);
    if (!parsed.success) {
      // G4: partial salvage â€” a schema failure does not doom the whole
      // document; valid nodes survive and invalid ones become diagnostic
      // cards. Full fallback only when nothing is salvageable.
      const salvaged = this.attemptPartialSalvage(candidate, trimmedPrompt);
      if (salvaged) {
        return salvaged;
      }
      const diagnostics = parsed.error.issues
        .slice(0, 12)
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`);
      return this.fallbackOutcome(
        trimmedPrompt,
        'provider payload failed canonical canvas schema validation',
        diagnostics,
      );
    }

    const sanitized = this.sanitizeDuplicateIds(parsed.data.nodes);
    return {
      ok: true,
      document: {
        schemaVersion: parsed.data.schemaVersion,
        canvasId: parsed.data.canvasId,
        title: parsed.data.title,
        nodes: sanitized.nodes,
      },
    };
  }

  /**
   * Deterministic generation prompt embedding the canonical node families
   * and the JSON contract. The port adapts it to its provider.
   */
  private buildGenerationPrompt(prompt: string): string {
    return [
      'Generate a Z-Canvas document as JSON with the shape:',
      '{ "canvasId": string, "title": string, "nodes": CanvasNode[] }.',
      'Supported node families (discriminated by "type"):',
      '- container: { id, type: "container", title?, layout: "grid"|"stack"|"columns", children: CanvasNode[] }',
      '- card: { id, type: "card", title, body }',
      '- metric: { id, type: "metric", label, value, unit?, trend?: "up"|"down"|"flat", delta? }',
      '- flow: { id, type: "flow", title, steps: [{ label, status?: "pending"|"active"|"done"|"failed" }] }',
      '- ticker: { id, type: "ticker", items: [{ label, value }] }',
      'Rules: every id unique inside the document; containers may nest; no other node types.',
      'User request:',
      prompt,
    ].join('\n');
  }

  /**
   * Normalizes the raw provider payload into a schema candidate:
   * - a bare node array becomes a document with generated identity;
   * - a document object keeps its declared identity when well-formed.
   * G9.1: when `nodes` is not a direct array, attempts structural coercion
   * (embedded arrays, string collections converted to card nodes).
   * Returns null when the payload shape is unrecognizable even after coercion.
   */
  private normalizeCandidate(raw: unknown, prompt: string): Record<string, unknown> | null {
    // G9.1: coerce string collections into card nodes.
    if (Array.isArray(raw) && raw.every((item) => typeof item === 'string')) {
      return {
        canvasId: this.idFactory('canvas'),
        title: this.deriveTitle(prompt),
        nodes: (raw as string[]).map((text, index) => ({
          id: this.idFactory('node'),
          type: 'card' as const,
          title: text.slice(0, 200),
          body: text,
        })),
      };
    }
    if (Array.isArray(raw)) {
      return { canvasId: this.idFactory('canvas'), title: this.deriveTitle(prompt), nodes: raw };
    }
    if (raw !== null && typeof raw === 'object') {
      const record = raw as Record<string, unknown>;
      if (Array.isArray(record.nodes)) {
        const canvasId =
          typeof record.canvasId === 'string' && record.canvasId.trim().length > 0
            ? record.canvasId.trim()
            : this.idFactory('canvas');
        const title =
          typeof record.title === 'string' && record.title.trim().length > 0
            ? record.title.trim().slice(0, 200)
            : this.deriveTitle(prompt);
        return { canvasId, title, nodes: record.nodes };
      }
      // G9.1: try extracting an embedded nodes array from a nested structure.
      for (const value of Object.values(record)) {
        if (Array.isArray(value) && value.length > 0) {
          return { canvasId: this.idFactory('canvas'), title: this.deriveTitle(prompt), nodes: value };
        }
      }
    }
    return null;
  }

  /** G4: guard against pathological nesting during partial salvage. */
  private readonly maxSalvageDepth = 16;

  /**
   * G4 partial salvage: node-by-node validation walk. Valid nodes survive
   * (recursively â€” containers keep their valid children); unrecoverable
   * nodes are replaced by informative diagnostic cards. Returns null when
   * NOTHING is salvageable (the caller then engages the full fallback).
   */
  private attemptPartialSalvage(
    candidate: Record<string, unknown>,
    prompt: string,
  ): CanvasGenerationOutcome | null {
    const rawNodes = candidate.nodes;
    if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
      return null;
    }
    const diagnostics: string[] = [];
    const walk = this.salvageChildren(rawNodes, 'nodes', 0, diagnostics);
    if (walk.salvagedCount === 0) {
      return null;
    }
    // Identity: keep the declared canvasId/title when valid, synthesize otherwise.
    const canvasIdParsed = canvasNodeIdSchema.safeParse(candidate.canvasId);
    const canvasId = canvasIdParsed.success ? canvasIdParsed.data : this.idFactory('canvas');
    const titleCandidate = typeof candidate.title === 'string' ? candidate.title.trim() : '';
    const title = titleCandidate.length > 0 ? titleCandidate.slice(0, 200) : this.deriveTitle(prompt);
    const sanitized = this.sanitizeDuplicateIds(walk.nodes);
    return {
      ok: true,
      document: {
        schemaVersion: '1.0.0',
        canvasId,
        title: title.length > 0 ? title : 'Canvas',
        nodes: sanitized.nodes,
      },
    };
  }

  /**
   * G4 salvage walk for a single node. A valid node returns itself; an
   * invalid node returns null (the caller replaces it with a diagnostic
   * card). Containers with a valid shell keep their salvageable children.
   */
  private salvageNode(
    raw: unknown,
    path: string,
    depth: number,
    diagnostics: string[],
  ): { node: CanvasNode | null; reason: string | null; originalId: string | null } {
    if (depth > this.maxSalvageDepth) {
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
      const childrenWalk = this.salvageChildren(rawChildren, path, depth + 1, diagnostics);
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

  /**
   * Walks a children list: salvageable nodes pass through; unrecoverable
   * ones are REPLACED by diagnostic cards (G4 partial salvage contract).
   */
  private salvageChildren(
    rawList: readonly unknown[],
    parentPath: string,
    depth: number,
    diagnostics: string[],
  ): { nodes: CanvasNode[]; salvagedCount: number } {
    const nodes: CanvasNode[] = [];
    let salvagedCount = 0;
    rawList.forEach((raw, index) => {
      const path = `${parentPath}.children[${index}]`;
      const result = this.salvageNode(raw, path, depth, diagnostics);
      if (result.node) {
        nodes.push(result.node);
        salvagedCount += 1;
        return;
      }
      const reason = result.reason ?? 'unrecoverable node';
      diagnostics.push(`${path}: ${reason} (original id: ${result.originalId ?? 'unknown'})`);
      nodes.push(this.diagnosticCard(path, result.originalId, reason));
    });
    return { nodes, salvagedCount };
  }

  /** Replaces an unrecoverable node with an informative diagnostic card (G4). */
  private diagnosticCard(path: string, originalId: string | null, reason: string): CanvasNode {
    return {
      id: this.idFactory('node'),
      type: 'card',
      title: `${DIAGNOSTIC_CARD_TITLE_PREFIX} at ${path}`,
      body: `Original id: ${originalId ?? 'unknown'}. Reason: ${reason}.`,
    };
  }

  /**
   * Defensive fallback: a deterministic, schema-valid document with a single
   * container and a degradation card carrying the failure reason.
   */
  private fallbackOutcome(prompt: string, error: string, diagnostics: string[]): CanvasGenerationOutcome {
    const title = this.deriveTitle(prompt) || 'Canvas';
    const fallback: CanvasDocument = {
      schemaVersion: '1.0.0',
      canvasId: this.idFactory('canvas'),
      title: title.length > 0 ? title : 'Canvas',
      nodes: [
        {
          id: this.idFactory('node'),
          type: 'container',
          title: 'Generation degraded',
          layout: 'stack',
          children: [
            {
              id: this.idFactory('node'),
              type: 'card',
              title: 'Canvas generation could not be completed',
              body: `Reason: ${error}. Provide a more structured request or retry with a different provider.`,
            },
          ],
        },
      ],
    };
    return { ok: false, document: fallback, error, diagnostics };
  }

  /** Drops nodes whose id collides with an earlier node (whole-document scope). */
  private sanitizeDuplicateIds(nodes: CanvasNode[]): { nodes: CanvasNode[]; diagnostics: string[] } {
    const seen = new Set<string>();
    const diagnostics: string[] = [];
    const walk = (list: CanvasNode[]): CanvasNode[] => {
      const result: CanvasNode[] = [];
      for (const node of list) {
        if (seen.has(node.id)) {
          diagnostics.push(`duplicate node id dropped: ${node.id}`);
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
    return { nodes: walk(nodes), diagnostics };
  }

  private deriveTitle(prompt: string): string {
    const trimmed = prompt.trim();
    if (trimmed.length === 0) {
      return '';
    }
    return trimmed.length > 60 ? `${trimmed.slice(0, 60)}...` : trimmed;
  }
}
