import type { CompanionBusListenerPort } from '../../../domain/companion/contracts/CompanionBriefContracts.js';

type BusSubscribeLike = {
  subscribe(listener: (type: string, payload?: Record<string, unknown>) => void | Promise<void>): () => void;
};

/**
 * Connects the Companion to the canonical runtime event bus. Any system
 * that emits on this bus is automatically visible to the Companion —
 * no per-source adapters needed. New capabilities that emit new event
 * types are automatically included.
 */
export class RuntimeBusListenerAdapter implements CompanionBusListenerPort {
  private readonly bus: BusSubscribeLike;

  public constructor(bus: BusSubscribeLike) {
    this.bus = bus;
  }

  public onEvent(listener: (type: string, payload?: Record<string, unknown>) => void): () => void {
    return this.bus.subscribe((type, payload) => {
      try {
        listener(type, payload ?? {});
      } catch (err: unknown) {
        // Never let one listener error propagate to the bus or other listeners.
      }
    });
  }
}
