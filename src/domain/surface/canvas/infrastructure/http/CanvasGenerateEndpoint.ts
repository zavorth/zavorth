/**
 * CanvasGenerateEndpoint — Marco G2 Studio exposure for prompt-to-canvas
 * generation. A transport-agnostic route handler: the Studio gateway mounts
 * it as POST /api/canvas/generate (or the equivalent RPC channel) and hands
 * over the parsed request body.
 *
 * Wire contract:
 * - Request body: { "prompt": string, "context"?: Record<string, unknown> }.
 * - 400 when the body is malformed or the prompt is missing/empty.
 * - 200 with { ok: true, canvas } on a successful generation, and 200 with
 *   { ok: false, canvas, error, diagnostics } when the G1 service degraded
 *   to its schema-valid fallback document (the Studio renders the fallback
 *   and surfaces the diagnostics).
 */

import type { CanvasPromptGenerationService } from '../../application/services/CanvasPromptGenerationService.js';

export interface CanvasGenerateEndpointDeps {
  service: CanvasPromptGenerationService;
}

export interface CanvasHttpResponse {
  status: 200 | 400;
  body: Record<string, unknown>;
}

function extractPromptAndContext(rawBody: unknown): { prompt: string; context?: Record<string, unknown> } | null {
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
  return { prompt: record.prompt, context };
}

export class CanvasGenerateEndpoint {
  private readonly service: CanvasPromptGenerationService;

  constructor(deps: CanvasGenerateEndpointDeps) {
    this.service = deps.service;
  }

  /** Handles a parsed POST /api/canvas/generate body. */
  public async handle(rawBody: unknown): Promise<CanvasHttpResponse> {
    const request = extractPromptAndContext(rawBody);
    if (!request) {
      return {
        status: 400,
        body: { error: 'A non-empty string "prompt" is required in the request body.' },
      };
    }

    const outcome = await this.service.generate(request.prompt, request.context);

    if (outcome.ok) {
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
}
