import type { DelegationStreamEvent } from '../../../domain/execution/streaming/DelegationStreamEvent.js';
import { logger } from '../../../logger.js';

export interface DelegationSseSubscriber {
  (event: { readonly id: number; readonly kind: string; readonly data: string }): void;
}

export interface DelegationSseBridgeRuntime {
  /** Circular replay capacity (default 100 — the last N events on reconnect). */
  readonly bufferSize?: number;
}

interface ReplayEntry {
  readonly id: number;
  readonly kind: string;
  readonly data: string;
}

/**
 * DelegationSseBridge — the typed SSE seam for the
 * Workbench/PrismUI and any HTTP surface. It keeps a circular buffer of the
 * last N normalized delegation events and serves resilient reconnects: a
 * subscriber that returns with its last seen event id receives exactly the
 * events it missed, in order, before live flow resumes.
 *
 * Wire format matches the house SSE transport (WebAppRealtimeTransportService):
 *   id: <seq>
 *   event: <kind>
 *   data: <json>
 *   (blank line)
 */
export class DelegationSseBridge {
  private readonly bufferSize: number;
  private readonly buffer: ReplayEntry[] = [];
  private readonly subscribers = new Set<DelegationSseSubscriber>();
  private sequence = 0;

  public constructor(runtime: DelegationSseBridgeRuntime = {}) {
    this.bufferSize = Math.max(1, runtime.bufferSize ?? 100);
  }

  /** Fans one normalized event to the replay buffer and every live subscriber. */
  public publish(event: DelegationStreamEvent): void {
    this.sequence += 1;
    const entry: ReplayEntry = {
      id: this.sequence,
      kind: event.kind,
      data: JSON.stringify(event),
    };
    this.buffer.push(entry);
    if (this.buffer.length > this.bufferSize) {
      this.buffer.splice(0, this.buffer.length - this.bufferSize);
    }
    for (const subscriber of [...this.subscribers]) {
      this.safeDeliver(subscriber, entry);
    }
  }

  /**
   * Subscribes a live SSE connection. When lastEventId is provided (the
   * client's Last-Event-ID on reconnect), the missed tail of the replay
   * buffer is delivered first, then live events.
   */
  public subscribe(write: DelegationSseSubscriber, lastEventId?: number | null): () => void {
    if (lastEventId != null && Number.isFinite(lastEventId)) {
      for (const entry of this.buffer) {
        if (entry.id > lastEventId) {
          this.safeDeliver(write, entry);
        }
      }
    }
    this.subscribers.add(write);
    return () => {
      this.subscribers.delete(write);
    };
  }

  /** Wire-format helper for HTTP transports opening a fresh SSE stream. */
  public formatEvent(entry: { readonly id: number; readonly kind: string; readonly data: string }): string {
    return `id: ${entry.id}\nevent: ${entry.kind}\ndata: ${entry.data}\n\n`;
  }

  public snapshot(): { readonly subscribers: number; readonly buffered: number; readonly sequence: number } {
    return {
      subscribers: this.subscribers.size,
      buffered: this.buffer.length,
      sequence: this.sequence,
    };
  }

  private safeDeliver(subscriber: DelegationSseSubscriber, entry: ReplayEntry): void {
    try {
      subscriber(entry);
    } catch {
      // a dead connection must never break the stream for the others
      this.subscribers.delete(subscriber);
    }
  }
}
