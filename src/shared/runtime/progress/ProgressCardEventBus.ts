/**
 * In-process progress card event bus.
 *
 * The SSE stream subscribes here to fan durable progress card events out to
 * connected surfaces. The bus is delivery-only: the SQLite store is the
 * source of truth, so a missed event heals on the next snapshot. Listener
 * errors never break the emitter or other listeners.
 */

import { logger } from '../../../logger.js';
import type { ProgressCardEvent } from '../../../domain/execution/domain/DurableProgressCard.js';

export type ProgressCardEventListener = (event: ProgressCardEvent) => void;

export class ProgressCardEventBus {
  private static defaultBus: ProgressCardEventBus | null = null;
  private readonly listeners = new Set<ProgressCardEventListener>();

  public static getDefault(): ProgressCardEventBus {
    if (!this.defaultBus) {
      this.defaultBus = new ProgressCardEventBus();
    }
    return this.defaultBus;
  }

  public subscribe(listener: ProgressCardEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(event: ProgressCardEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err: unknown) {
        logger.warn('Progress card listener error', {
          eventType: event.type,
          taskId: event.card.taskId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  public get subscriberCount(): number {
    return this.listeners.size;
  }
}
