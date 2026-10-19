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
  SurfacePayload,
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

/**
 * Structural projection of an AgentControlEventBus envelope (traceId, runId
 * and causalParentId ride along when present). Kept structural so adapters
 * stay layer-pure with zero domain imports.
 */
export interface EventBusEnvelope {
  sequenceId: number;
  timestamp: number;
  sessionId: string;
  type: string;
  payload?: Record<string, unknown>;
  traceId?: string;
  runId?: string;
  causalParentId?: string;
}

/**
 * Structural contract of a replay-capable event bus (AgentControlEventBus
 * shape): cursor replay + live subscription.
 */
export interface ReplayableEventBus {
  getEventsAfter(sessionId: string, sequenceId: number): EventBusEnvelope[];
  subscribe(listener: (envelope: EventBusEnvelope) => void): () => void;
}

export interface ReplayConnectionOptions {
  /** Session whose history is replayed and whose live events are streamed. */
  sessionId: string;
  /** Cursor to resume from (HTTP Last-Event-ID maps here). 0/omitted = full retained window. */
  fromSequenceId?: number;
}

export interface ReplayConnection {
  /** Sequence of the last envelope emitted on this connection (replay or live). */
  getLastSequence(): number;
  /** Detaches the live subscription. */
  close(): void;
}

export class SurfaceAdapterRegistry {
  private readonly adapters = new Map<OutputProtocol, ISurfaceAdapter>();
  private degradationHandler?: (
    channelOrProtocol: string,
    event: AgentRunRuntimeEvent,
  ) => unknown;

  /** Registers a degradation delegate for non-web channels. */
  setDegradationHandler(
    handler: (channelOrProtocol: string, event: AgentRunRuntimeEvent) => unknown,
  ): this {
    this.degradationHandler = handler;
    return this;
  }

  /** Invokes the degradation handler for a target channel and event. */
  degradeWidgetEvent(
    channelOrProtocol: string,
    event: AgentRunRuntimeEvent,
  ): unknown {
    if (this.degradationHandler) {
      return this.degradationHandler(channelOrProtocol, event);
    }
    return null;
  }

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

  /**
   * Wires an adapter to a replay-capable event bus (live only, no history).
   * Returns the unsubscribe function. Envelopes carry their monotonic
   * sequenceId into the serialized frames (SSE id line / Last-Event-ID).
   */
  attachToEventBus(
    bus: ReplayableEventBus,
    protocol: OutputProtocol,
    sink: SurfaceSink,
  ): () => void {
    return bus.subscribe((envelope) => {
      this.dispatchEnvelope(envelope, protocol, sink);
    });
  }

  /**
   * Reconnection handshake with native replay: emits the historical delta
   * from the cursor (bus.getEventsAfter, ordered) BEFORE opening the live
   * stream, then streams only unseen envelopes for the session. Events
   * replayed are never duplicated on the live leg. The caller maps HTTP
   * Last-Event-ID to fromSequenceId.
   */
  connectWithReplay(
    bus: ReplayableEventBus,
    protocol: OutputProtocol,
    sink: SurfaceSink,
    options: ReplayConnectionOptions,
  ): ReplayConnection {
    const sessionId = options.sessionId;
    let cursor = Math.max(0, options.fromSequenceId ?? 0);

    // Phase 1: ordered historical delta (the replay loop and the live
    // subscription are wired synchronously, so no envelope can be missed
    // or duplicated in between).
    for (const envelope of bus.getEventsAfter(sessionId, cursor)) {
      if (envelope.sequenceId <= cursor) continue;
      this.dispatchEnvelope(envelope, protocol, sink);
      cursor = envelope.sequenceId;
    }

    // Phase 2: live stream (same-session, strictly-new envelopes only).
    const unsubscribe = bus.subscribe((envelope) => {
      if (envelope.sessionId !== sessionId) return;
      if (envelope.sequenceId <= cursor) return;
      this.dispatchEnvelope(envelope, protocol, sink);
      cursor = envelope.sequenceId;
    });

    return { getLastSequence: () => cursor, close: unsubscribe };
  }

  private dispatchEnvelope(envelope: EventBusEnvelope, protocol: OutputProtocol, sink: SurfaceSink): void {
    const adapter = this.adapters.get(protocol);
    if (!adapter) {
      return;
    }
    const event: AgentRunRuntimeEvent = {
      type: envelope.type,
      payload: envelope.payload,
      emittedAt: new Date(envelope.timestamp).toISOString(),
    };
    const normalized: AgentRunRuntimeEvent = {
      ...event,
      type: normalizeInternalEventType(event.type, event.payload),
    };
    for (const translated of adapter.translate(normalized)) {
      // Last-Event-ID: the envelope's monotonic sequence id rides on every frame.
      const payload: SurfacePayload = { ...translated, id: envelope.sequenceId };
      sink(adapter.serialize(payload));
    }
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
