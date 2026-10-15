/**
 * CanvasGenerateEndpoint — Marco G2/G3 Studio exposure for prompt-to-canvas
 * generation. A transport-agnostic route handler: the Studio gateway mounts
 * it as POST /api/canvas/generate (or the equivalent RPC channel) and hands
 * over the parsed request body.
 *
 * Wire contract:
 * - Request body:
 *   { "prompt": string, "context"?: object, "currentCanvas"?: CanvasDocument | CanvasNode[] }.
 * - 400 when the body is malformed or the prompt is missing/empty.
 * - 200 with { ok: true, canvas } on a successful generation, and 200 with
 *   { ok: false, canvas, error, diagnostics } when the G1 service degrades
 *   to its schema-valid fallback document (the Studio renders the fallback
 *   and surfaces the diagnostics).
 * - G3: with an injected CanvasWorkspaceContextEnricher, a request carrying
 *   currentCanvas drives INCREMENTAL editing (the enricher validates the
 *   current state through the canonical schemas and emits incremental
 *   editing hints); malformed currentCanvas payloads are ignored (create
 *   mode) rather than failing the request.
 */

import { z } from 'zod';
import type { CanvasPromptGenerationService } from '../../application/services/CanvasPromptGenerationService.js';
import type { CanvasWorkspaceContextEnricher } from '../../application/services/CanvasWorkspaceContextEnricher.js';
import {
  canvasDocumentSchema,
  canvasNodeSchema,
  type CanvasDocument,
  type CanvasNode,
} from '../../domain/CanvasNodeSchemas.js';

export interface CanvasGenerateEndpointDeps {
  service: CanvasPromptGenerationService;
  /** Optional G3 enricher: injects the current canvas state for incremental editing. */
  enricher?: CanvasWorkspaceContextEnricher;
}

export interface CanvasHttpResponse {
  status: 200 | 400;
  body: Record<string, unknown>;
}

interface ExtractedGenerateRequest {
  prompt: string;
  context?: Record<string, unknown>;
  outputLanguage?: string;
}

function extractGenerateRequest(rawBody: unknown): ExtractedGenerateRequest | null {
  if (rawBody === null || typeof rawBody !== 'object') {
    return null;
  }
  const record = rawBody as Record<string, unknown>;
  if (typeof record.prompt !== 'string' || record.prompt.trim().length === 0) {
    return null;
  }
  const context =
    record.context !== undefined && record.context !== null && typeof record.context === 'object'
      ? (record.context as Record<string, unknown>)
      : undefined;
  const outputLanguage =
    typeof record.outputLanguage === 'string' && record.outputLanguage.trim().length > 0
      ? record.outputLanguage.trim()
      : undefined;
  return { prompt: record.prompt, context, outputLanguage };
}

/**
 * Validates the currentCanvas payload through the canonical schemas.
 * Returns undefined when absent or malformed (create mode wins over a
 * corrupt incremental state — never a request failure).
 */
function sanitizeCurrentCanvas(raw: unknown): CanvasDocument | CanvasNode[] | undefined {
  if (Array.isArray(raw)) {
    const parsedNodes = z.array(canvasNodeSchema).safeParse(raw);
    return parsedNodes.success ? parsedNodes.data : undefined;
  }
  if (raw !== null && typeof raw === 'object') {
    const parsedDocument = canvasDocumentSchema.safeParse(raw);
    return parsedDocument.success ? parsedDocument.data : undefined;
  }
  return undefined;
}

export class CanvasGenerateEndpoint {
  private readonly service: CanvasPromptGenerationService;
  private readonly enricher: CanvasWorkspaceContextEnricher | undefined;

  constructor(deps: CanvasGenerateEndpointDeps) {
    this.service = deps.service;
    this.enricher = deps.enricher;
  }

  /** Handles a parsed POST /api/canvas/generate body. */
  public async handle(rawBody: unknown): Promise<CanvasHttpResponse> {
    const request = extractGenerateRequest(rawBody);
    if (!request) {
      return {
        status: 400,
        body: { error: 'A non-empty string "prompt" is required in the request body.' },
      };
    }

    const generationContext = this.resolveGenerationContext(rawBody, request);
    const outcome = await this.service.generate(request.prompt, generationContext);

    if (outcome.ok === true) {
      return {
        status: 200,
        body: { ok: true, canvas: outcome.document },
      };
    }
    return {
      status: 200,
      body: {
        ok: false,
        canvas: outcome.document,
        error: outcome.error,
        diagnostics: outcome.diagnostics,
      },
    };
  }

  /**
   * G3: with an enricher and a valid currentCanvas in the body, the context
   * becomes the enriched incremental-editing payload; otherwise the raw
   * request context flows through untouched.
   */
  private resolveGenerationContext(
    rawBody: unknown,
    request: ExtractedGenerateRequest,
  ): Record<string, unknown> {
    if (!this.enricher) {
      // G4: without an enricher the output language still reaches the
      // adapter through the raw context (the adapter defaults to pt-BR).
      if (request.outputLanguage === undefined) {
        return request.context ?? {};
      }
      return { ...(request.context ?? {}), outputLanguage: request.outputLanguage };
    }
    const record = (rawBody ?? {}) as Record<string, unknown>;
    const currentCanvas = sanitizeCurrentCanvas(record.currentCanvas);
    return this.enricher.enrich({
      ...(currentCanvas !== undefined ? { currentCanvas } : {}),
      ...(request.outputLanguage !== undefined ? { outputLanguage: request.outputLanguage } : {}),
      projectContext: request.context ?? {},
    });
  }
}
