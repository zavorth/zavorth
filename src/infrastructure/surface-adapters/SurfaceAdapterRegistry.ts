/**
 * SurfaceAdapterRegistry — registers surface adapters per output protocol and
 * wires them to runtime event buses (Section 4.4).
 *
 * Two binding styles are supported:
 * - attachToBus: listener-style buses exposing `on(type, listener) => unsubscribe`.
 * - createBusSubscriber: adapter-style subscriber for the emit-only
 *   AgentRunRuntimeEventBus (register the returned object with
 *   `addRuntimeEventBus`; unregister with `removeRuntimeEventBus`).
 */

import type {
  AgentRunRuntimeEvent,
  ISurfaceAdapter,
  OutputProtocol,
} from './ISurfaceAdapter.js';
import { normalizeInternalEventType } from './ISurfaceAdapter.js';

/** Listener-style bus contract accepted by attachToBus. */
export type ListenerStyleEventBus = {
  on: (
    type: string,
    listener: (event: AgentRunRuntimeEvent) => void,
  ) => () => void;
};

/** Emit-only subscriber contract matching AgentRunRuntimeEventBus structurally. */
export type RuntimeEventBusSubscriber = {
  emit: (type: string, payload?: Record<string, unknown>) => void | Promise<void>;
  snapshot?: () => unknown;
};

/** Sink receives serialized frames ready for the wire. */
export type SurfaceSink = (serialized: string | Uint8Array) => void;

export class SurfaceAdapterRegistry {
  private readonly adapters = new Map<OutputProtocol, ISurfaceAdapter>();

  /** Registers an adapter for its protocol (last wins). */
  register(adapter: ISurfaceAdapter): this {
    this.adapters.set(adapter.protocol, adapter);
    return this;
  }

  get(protocol: OutputProtocol): ISurfaceAdapter | undefined {
    return this.adapters.get(protocol);
  }

  list(): ISurfaceAdapter[] {
    return [...this.adapters.values()];
  }

  /**
   * Wires an adapter to a listener-style bus. Returns the unsubscribe
   * function. Every bus event is translated to the target protocol and
   * pushed to the sink frame by frame.
   */
  attachToBus(
    bus: ListenerStyleEventBus,
    protocol: OutputProtocol,
    sink: SurfaceSink,
  ): () => void {
    return bus.on('*', (event) => {
      this.dispatch(event, protocol, sink);
    });
  }

  /**
   * Creates an emit-style subscriber for the AgentRunRuntimeEventBus pattern
   * (the runtime bus has no `on`; subscribers are bus objects registered via
   * addRuntimeEventBus). Feed the returned object to the bus registration and
   * call `detach()` (or removeRuntimeEventBus) to unsubscribe.
   */
  createBusSubscriber(
    protocol: OutputProtocol,
    sink: SurfaceSink,
  ): RuntimeEventBusSubscriber & { detach: () => void } {
    let attached = true;
    return {
      emit: (type, payload) => {
        if (!attached) {
          return;
        }
        this.dispatch(
          { type, payload, emittedAt: new Date().toISOString() },
          protocol,
          sink,
        );
      },
      snapshot: () => ({
        source: 'SurfaceAdapterRegistry',
        protocol,
      }),
      detach: () => {
        attached = false;
      },
    };
  }

  private dispatch(event: AgentRunRuntimeEvent, protocol: OutputProtocol, sink: SurfaceSink): void {
    const adapter = this.adapters.get(protocol);
    if (!adapter) {
      return;
    }
    // Normalize live bus names before translation (structural, no domain import).
    const normalized: AgentRunRuntimeEvent = {
      ...event,
      type: normalizeInternalEventType(event.type, event.payload),
    };
    for (const payload of adapter.translate(normalized)) {
      sink(adapter.serialize(payload));
    }
  }
}
