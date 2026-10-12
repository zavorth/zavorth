/**
 * CanvasPromptGenerationService — Marco G1 orchestrator: turns a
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

import crypto from 'node:crypto';
import {
  canvasDocumentSchema,
  type CanvasDocument,
  type CanvasNode,
} from '../../domain/CanvasNodeSchemas.js';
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
    this.idFactory = options.idFactory ?? ((prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`);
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
   * Returns null when the payload shape is unrecognizable.
   */
  private normalizeCandidate(raw: unknown, prompt: string): Record<string, unknown> | null {
    if (Array.isArray(raw)) {
      return { canvasId: this.idFactory('canvas'), title: this.deriveTitle(prompt), nodes: raw };
    }
    if (raw !== null && typeof raw === 'object') {
      const record = raw as Record<string, unknown>;
      if (!Array.isArray(record.nodes)) {
        return null;
      }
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
    return null;
  }

  /**
   * Defensive fallback: a deterministic, schema-valid document with a single
   * container and a degradation card carrying the failure reason.
   */
  private fallbackOutcome(prompt: string, error: string, diagnostics: string[]): CanvasGenerationOutcome {
    const title = this.deriveTitle(prompt) || 'Canvas';
    const fallback: CanvasDocument = {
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
