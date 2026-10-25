/**
 * Fabric resilience telemetry — auditable, in-process event stream.
 *
 * The Fabric circuit breaker and the failover resolver publish every state
 * change and proposal here. Events stay in a bounded ring buffer for
 * diagnostics and tests; an optional sink mirrors them into the wider
 * telemetry stack without changing behavior.
 *
 * Timestamps come from an injectable clock, so event streams are fully
 * deterministic in tests.
 */

import { logger } from '../../../../logger.js';

export type FabricCircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export type FabricCircuitTransitionReason =
  | 'threshold_reached'
  | 'open_window_elapsed'
  | 'half_open_failure'
  | 'half_open_success'
  | 'success_reported'
  | 'manual_reset';

export interface FabricCircuitTransitionEvent {
  type: 'circuit.transition';
  key: string;
  providerId: string;
  adapterId: string;
  from: FabricCircuitState;
  to: FabricCircuitState;
  reason: FabricCircuitTransitionReason;
  consecutiveFailures: number;
}

export interface FabricFailoverProposedEvent {
  type: 'failover.proposed';
  modality: string;
  reason: string;
  fromKey: string | null;
  toKey: string;
  advisory: true;
  /** Provider-declared backoff hint (e.g. Retry-After in ms), when available. */
  retryAfterMs?: number;
}

export interface FabricFailoverUnavailableEvent {
  type: 'failover.unavailable';
  modality: string;
  reason: string;
  considered: string[];
}

export interface FabricRoutingAdvisoryEvent {
  type: 'routing.advisory';
  note: string;
}

export type FabricResilienceEventInput =
  | FabricCircuitTransitionEvent
  | FabricFailoverProposedEvent
  | FabricFailoverUnavailableEvent
  | FabricRoutingAdvisoryEvent;

export type FabricResilienceEvent = FabricResilienceEventInput & {
  at: number;
  seq: number;
};

export interface FabricResilienceTelemetryOptions {
  /** Injectable clock (epoch ms); defaults to Date.now. */
  now?: () => number;
  /** Ring buffer capacity; defaults to 200. */
  capacity?: number;
  /** Optional mirror into the wider telemetry stack. */
  sink?: (event: FabricResilienceEvent) => void;
}

const DEFAULT_CAPACITY = 200;

export class FabricResilienceTelemetry {
  private readonly now: () => number;
  private readonly capacity: number;
  private readonly sink?: (event: FabricResilienceEvent) => void;
  private readonly events: FabricResilienceEvent[] = [];
  private sequence = 0;

  constructor(options: FabricResilienceTelemetryOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.capacity = options.capacity && options.capacity > 0 ? options.capacity : DEFAULT_CAPACITY;
    this.sink = options.sink;
  }

  /** Stamps the input with clock time and sequence, stores it, and mirrors it. */
  public record(input: FabricResilienceEventInput): FabricResilienceEvent {
    this.sequence += 1;
    const event = { ...input, at: this.now(), seq: this.sequence } as FabricResilienceEvent;
    this.events.push(event);
    if (this.events.length > this.capacity) {
      this.events.splice(0, this.events.length - this.capacity);
    }
    if (this.sink) {
      try {
        this.sink(event);
      } catch (error) {
        logger.warn('[FabricTelemetry] Resilience sink failed; event kept in buffer.', error);
      }
    }
    return event;
  }

  /** Events retained in the buffer, oldest first; `limit` keeps the newest ones. */
  public recent(limit?: number): FabricResilienceEvent[] {
    if (limit === undefined || limit >= this.events.length) {
      return [...this.events];
    }
    return this.events.slice(this.events.length - Math.max(0, limit));
  }

  /** Retained-event count, optionally filtered by type. */
  public count(type?: FabricResilienceEvent['type']): number {
    if (!type) {
      return this.events.length;
    }
    return this.events.filter((event) => event.type === type).length;
  }

  public clear(): void {
    this.events.length = 0;
  }
}
