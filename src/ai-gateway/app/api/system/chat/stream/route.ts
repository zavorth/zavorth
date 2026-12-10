import { NextRequest, NextResponse } from "next/server";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { handleCorsOptions, CORS_HEADERS } from "@/shared/utils/cors";
import { ChatStreamSessionService } from "../../../../../../domain/surface/application/services/ChatStreamSessionService.js";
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
  const sessionId = String(url.searchParams.get("sessionId") || "default_chat_session").trim();
  const chatStreamService = ChatStreamSessionService.getInstance();

  const encoder = new TextEncoder();
  let keepAliveTimer: NodeJS.Timeout | null = null;
  let unsubscribe: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      // 1. Initial connection payload
      const initialPayload = JSON.stringify({
        sessionId,
        status: "connected",
        timestamp: Date.now(),
      });
      controller.enqueue(encoder.encode(`event: session_info\ndata: ${initialPayload}\n\n`));

      // 2. Replay buffered events for this session if any
      const history = chatStreamService.getHistory(sessionId);
      for (const evt of history) {
        controller.enqueue(encoder.encode(`event: ${evt.type}\ndata: ${JSON.stringify(evt.payload)}\n\n`));
      }

      // 3. Real-time subscription
      unsubscribe = chatStreamService.subscribe(sessionId, (event) => {
        try {
          const sseEvent = `event: ${event.type}\ndata: ${JSON.stringify(event.payload)}\n\n`;
          controller.enqueue(encoder.encode(sseEvent));
        } catch (error) { logger.debug('Stream controller may be closed', error); }
      });

      // 4. Periodic keep-alive ping
      keepAliveTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`event: ping\ndata: {"timestamp":${Date.now()}}\n\n`));
        } catch {
          if (keepAliveTimer) clearInterval(keepAliveTimer);
        }
      }, 15000);
    },
    cancel() {
      if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
  });

  req.signal.addEventListener("abort", () => {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...CORS_HEADERS,
    },
  });
}
