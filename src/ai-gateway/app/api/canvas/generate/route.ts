import { NextRequest, NextResponse } from "next/server";
import { createCanvasRouteHandler } from "@zavorth/domain/surface/canvas/infrastructure/http/CanvasRouteHandler.js";
import { LlmRuntimeService } from "@zavorth/domain/providers/infrastructure/llm/LlmRuntimeService.js";

export const runtime = "nodejs";

const CANVAS_GENERATE_TIMEOUT_MS = 30_000;

/**
 * POST /api/canvas/generate â€” canonical Z-Canvas generation mount.
 * The route is a one-liner delegation: the Lane 4 factory assembles the
 * prompt-to-canvas engine over the canonical providers runtime
 * (LlmRuntimeService structurally satisfies the canvas LlmChatClient port),
 * and every concern beyond generation (auth, drain, body limits) belongs to
 * the gateway proxy middleware.
 */
const canvasRouteHandler = createCanvasRouteHandler({
  engineOptions: { client: new LlmRuntimeService() },
});

/** Extracts the output language: body wins, then Accept-Language, then 'en'. Keeps the full BCP-47 tag (pt-BR, zh-CN...). */
function resolveOutputLanguage(body: Record<string, unknown> | null, req: NextRequest): string {
  if (typeof body?.outputLanguage === 'string' && body.outputLanguage.trim()) {
    return body.outputLanguage.trim();
  }
  const context = (body?.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;
  if (typeof context.outputLanguage === 'string' && context.outputLanguage.trim()) {
    return context.outputLanguage.trim();
  }
  const header = req.headers.get('accept-language');
  const primary = header?.split(',').map((part) => part.split(';')[0].trim()).find(Boolean);
  return primary || 'en';
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body && typeof body === 'object') {
    body.outputLanguage = resolveOutputLanguage(body, req);
  }
  const response = await Promise.race([
    canvasRouteHandler.handleGenerate(body),
    new Promise<{ status: 503; body: Record<string, unknown> }>((resolve) => {
      setTimeout(
        () =>
          resolve({
            status: 503,
            body: { ok: false, error: 'Canvas generation timed out after 30s. Try again.' },
          }),
        CANVAS_GENERATE_TIMEOUT_MS,
      );
    }),
  ]);
  return NextResponse.json(response.body, { status: response.status });
}
