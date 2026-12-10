import { NextRequest, NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { handleCorsOptions, CORS_HEADERS } from "@/shared/utils/cors";
import { PtySessionService } from "../../../../../../domain/surface/infrastructure/terminal/PtySessionService.js";
import { safeParseInt } from "@/shared/utils/safeParseInt";
import { logger } from '@/shared/utils/logger';

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function OPTIONS() {
  return handleCorsOptions();
}

export async function GET(req: NextRequest) {
  const authError = await requireManagementAuth(req);
  if (authError) {
    for (const [key, val] of Object.entries(CORS_HEADERS)) {
      authError.headers.set(key, val);
    }
    return authError;
  }

  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId") || "terminal_operator_default";
  const afterSeq = safeParseInt(url.searchParams.get("afterSeq") || "0", 0);
  const cols = safeParseInt(url.searchParams.get("cols") || "80", 80);
  const rows = safeParseInt(url.searchParams.get("rows") || "24", 24);
  const cwd = url.searchParams.get("cwd") || undefined;

  const ptyService = PtySessionService.getInstance();
  let sessionHandle;
  try {
    sessionHandle = await ptyService.ensureInteractiveSession({
      sessionId,
      workspaceId: "operator",
      cwd,
      cols,
      rows,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to start PTY session",
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const bufferedChunks = ptyService.getOutput(sessionHandle.sessionId, afterSeq);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let isClosed = false;

      const send = (data: Record<string, unknown>) => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          isClosed = true;
        }
      };

      // Initial session metadata event
      send({
        type: "session_info",
        sessionId: sessionHandle.sessionId,
        attachToken: sessionHandle.attachToken,
        shell: sessionHandle.shell,
        cwd: sessionHandle.cwd,
        isNew: sessionHandle.isNew,
      });

      // Catch-up replay of buffered sequence chunks
      for (const chunk of bufferedChunks) {
        send({
          type: "output",
          seq: chunk.seq,
          chunk: chunk.chunk,
          truncated: chunk.truncated,
          createdAt: chunk.createdAt,
        });
      }

      // Live subscription to incoming PTY data chunks
      const unsubscribe = ptyService.subscribeOutput(sessionHandle.sessionId, (chunk) => {
        send({
          type: "output",
          seq: chunk.seq,
          chunk: chunk.chunk,
          truncated: chunk.truncated,
          createdAt: chunk.createdAt,
        });
      });

      // Keep-alive heartbeat ping every 15 seconds
      const pingInterval = setInterval(() => {
        send({ type: "ping", timestamp: Date.now() });
      }, 15_000);

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;
        clearInterval(pingInterval);
        unsubscribe();
        try {
          controller.close();
        } catch (error) { logger.debug('stream already closed', error); }
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
