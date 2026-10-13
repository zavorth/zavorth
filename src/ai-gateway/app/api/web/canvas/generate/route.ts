import { NextRequest, NextResponse } from "next/server";
import { createCanvasRouteHandler } from "@zavorth/domain/surface/canvas/infrastructure/http/CanvasRouteHandler.js";
import { LlmRuntimeService } from "@zavorth/domain/providers/infrastructure/llm/LlmRuntimeService.js";

export const runtime = "nodejs";

/**
 * POST /api/canvas/generate — canonical Z-Canvas generation mount.
 * The route is a one-liner delegation: the Lane 4 factory assembles the
 * prompt-to-canvas engine over the canonical providers runtime
 * (LlmRuntimeService structurally satisfies the canvas LlmChatClient port),
 * and every concern beyond generation (auth, drain, body limits) belongs to
 * the gateway proxy middleware.
 */
const canvasRouteHandler = createCanvasRouteHandler({
  engineOptions: { client: new LlmRuntimeService() },
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  const body = await req.json().catch(() => null);
  const response = await canvasRouteHandler.handleGenerate(body);
  return NextResponse.json(response.body, { status: response.status });
}
