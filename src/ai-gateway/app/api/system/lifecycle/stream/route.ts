import path from 'node:path';
import { requireManagementAuth } from '@/lib/api/requireManagementAuth';
import {
  attachSystemLifecycleStream,
  readRecentLifecycleJournalEvents,
} from '../../../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleStreamService.js';
import { logger } from '@/shared/utils/logger';

const KEEP_ALIVE_MS = 15_000;
const DEFAULT_REPLAY_LIMIT = 25;
const MAX_REPLAY_LIMIT = 100;

/**
 * SSE stream of canonical system lifecycle events (config, grants, trust).
 * GET /api/system/lifecycle/stream?replayLimit=25
 *
 * On connect: replays the most recent journal events (best effort), then
 * streams live canonical bus events until client abort.
 */
export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const replayLimitParam = Number.parseInt(String(url.searchParams.get('replayLimit') || ''), 10);
  const replayLimit = Number.isFinite(replayLimitParam)
    ? Math.min(Math.max(1, replayLimitParam), MAX_REPLAY_LIMIT)
    : DEFAULT_REPLAY_LIMIT;

  const projectRoot = process.env.ZAVORTH_PROJECT_ROOT || process.cwd();
  const journalPath = path.join(projectRoot, '.zavorth', 'activity', 'system-lifecycle.jsonl');

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendEvent = (event: unknown) => {
        safeEnqueue(`data: ${JSON.stringify(event)}\n\n`);
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (keepAliveTimer) {
          clearInterval(keepAliveTimer);
          keepAliveTimer = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch (error) { logger.debug('already closed', error); }
      };

      for (const event of readRecentLifecycleJournalEvents(journalPath, replayLimit)) {
        sendEvent(event);
      }

      unsubscribe = attachSystemLifecycleStream(sendEvent);

      keepAliveTimer = setInterval(() => {
        safeEnqueue(': keep-alive\n\n');
      }, KEEP_ALIVE_MS);

      if (request.signal.aborted) {
        cleanup();
        return;
      }
      request.signal.addEventListener('abort', () => cleanup(), { once: true });
    },
    cancel() {
      closed = true;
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

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
