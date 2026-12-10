/**
 * GET /api/progress/stream — durable progress card SSE stream.
 *
 * Opens a Server-Sent Events channel: the first message rehydrates the
 * current cards for the session, then every live progress event flows as
 * it is recorded. A reload replays the snapshot, so the operator never
 * loses the running state of a background task.
 */

import { requireStrictManagementAuth } from "@/lib/api/requireManagementAuth";
import { DurableProgressCardService } from '../../../../../domain/sessions/progress/DurableProgressCardService.js';
import { logger } from '@/shared/utils/logger';

export async function GET(request: Request) {
  const authError = await requireStrictManagementAuth(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const sessionId = url.searchParams.get('sessionId');
  if (!sessionId) {
    return new Response('sessionId is required', { status: 400 });
  }

  const encoder = new TextEncoder();
  const service = DurableProgressCardService.getDefault();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: string, payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      send('snapshot', { sessionId, cards: service.listForSession(sessionId) });

      const unsubscribe = service.subscribe((progressEvent) => {
        if (progressEvent.card.sessionId === sessionId) {
          send('progress', progressEvent);
        }
      });

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': heartbeat\n\n'));
        } catch {
          closed = true;
        }
      }, 15000);

      request.signal.addEventListener('abort', () => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch (error) { logger.debug('Stream already closed by the client', error); }
        logger.info('[route] progress stream closed', { sessionId });
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
