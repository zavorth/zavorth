import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLifecycleActivity } from '@/api/lifecycle-activity';
import type { LifecycleActivityData, LifecycleActivityEvent } from './lifecycle-types';

const BACKSTOP_INTERVAL_MS = 60_000;
const FALLBACK_INTERVAL_MS = 15_000;
const MAX_VISIBLE_EVENTS = 15;
const STREAM_URL = '/api/v1/lifecycle/stream';

interface StreamState {
  readonly live: boolean;
  readonly events: readonly LifecycleActivityEvent[];
  readonly lastUpdatedMs: number | null;
}

interface UseLifecycleStreamResult extends StreamState {
  readonly refresh: () => Promise<void>;
  readonly connecting: boolean;
  readonly data: LifecycleActivityData | null;
}

export function useLifecycleStream(): UseLifecycleStreamResult {
  const [data, setData] = useState<LifecycleActivityData | null>(null);
  const [streamEvents, setStreamEvents] = useState<LifecycleActivityEvent[]>([]);
  const [live, setLive] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [lastUpdatedMs, setLastUpdatedMs] = useState<number | null>(null);
  const dataRef = useRef<LifecycleActivityData | null>(null);

  const refresh = useCallback(async () => {
    const snapshot = await fetchLifecycleActivity();
    if (snapshot) {
      dataRef.current = snapshot;
      setData(snapshot);
      setLastUpdatedMs(Date.now());
      setConnecting(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    let streamAborted = false;
    const controller = new AbortController();
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startBackstop = (ms: number): void => {
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
      intervalId = setInterval(() => {
        void refresh();
      }, ms);
    };

    const parseSseChunk = (chunk: string): LifecycleActivityEvent[] => {
      const events: LifecycleActivityEvent[] = [];
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) {
          continue;
        }
        try {
          const parsed: unknown = JSON.parse(line.slice(6));
          if (typeof parsed === 'object' && parsed !== null) {
            const record = parsed as Record<string, unknown>;
            if (typeof record.event === 'string' && typeof record.occurredAt === 'string') {
              events.push({
                event: record.event,
                payload: record.payload ?? null,
                occurredAt: record.occurredAt,
              });
            }
          }
        } catch {
          // Malformed SSE data line — skip
        }
      }
      return events;
    };

    const connectStream = async (): Promise<void> => {
      try {
        const res = await fetch(STREAM_URL, {
          signal: controller.signal,
          headers: { Accept: 'text/event-stream' },
        });
        if (!res.ok || !res.body) {
          startBackstop(FALLBACK_INTERVAL_MS);
          return;
        }

        setLive(true);
        startBackstop(BACKSTOP_INTERVAL_MS);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!streamAborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const events = parseSseChunk(frame);
            if (events.length > 0) {
              setStreamEvents((prev) => [...prev, ...events].slice(-MAX_VISIBLE_EVENTS * 2));
              setLastUpdatedMs(Date.now());
              void refresh();
            }
          }
        }
      } catch {
        // Stream unavailable or aborted — fall back to polling
      } finally {
        if (!streamAborted) {
          setLive(false);
          startBackstop(FALLBACK_INTERVAL_MS);
        }
      }
    };

    void connectStream();

    return () => {
      streamAborted = true;
      controller.abort();
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
    };
  }, [refresh]);

  const snapshotEvents = data ? data.events.slice(-MAX_VISIBLE_EVENTS).reverse() : [];
  const mergedEvents = streamEvents.length > 0
    ? streamEvents.slice(-MAX_VISIBLE_EVENTS).reverse()
    : snapshotEvents;
  const events = live && mergedEvents.length > 0 ? mergedEvents : snapshotEvents;

  return { live, events, refresh, connecting, data, lastUpdatedMs };
}
