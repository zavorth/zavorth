/**
 * One channel for security-relevant observations.
 *
 * Every subsystem that notices something security-relevant - the tool circuit
 * breaker, the channel runtime, the egress gate, the sentinel itself - reports
 * it here. A subsystem publishes; it does not know who listens, and does not
 * care. That is the difference between a bus and five integrations: adding a
 * sixth observer is a subscription, not a change to five call sites.
 *
 * A subscriber that throws never stops the others. A security observation that
 * one broken sink can suppress is worse than no observation at all.
 */

export type SentinelObservationCategory = 'security' | 'runtime' | 'governance';

export interface SentinelObservation {
  readonly category: SentinelObservationCategory;
  /** What happened, in a vocabulary stable enough to correlate on. */
  readonly kind: string;
  readonly summary: string;
  readonly detail?: Record<string, unknown>;
  readonly personaId?: string | null;
  readonly sessionId?: string | null;
  readonly at?: number;
}

export type SentinelObservationListener = (observation: SentinelObservation) => void;
export type Unsubscribe = () => void;

export interface SentinelObservationBus {
  subscribe(category: SentinelObservationCategory, listener: SentinelObservationListener): Unsubscribe;
  publish(observation: SentinelObservation): void;
}

/**
 * Builds a bus.
 *
 * Exported for a suite that needs an isolated one; production uses the shared
 * singleton below, because a channel is only a channel when both ends use it.
 */
export function createSentinelObservationBus(logger?: { warn(message: string, detail?: unknown): void }): SentinelObservationBus {
  const listeners = new Map<SentinelObservationCategory, Set<SentinelObservationListener>>();

  return {
    subscribe: (category, listener) => {
      const existing = listeners.get(category) ?? new Set<SentinelObservationListener>();
      existing.add(listener);
      listeners.set(category, existing);
      return () => {
        existing.delete(listener);
      };
    },

    publish: (observation) => {
      const stamped: SentinelObservation = { ...observation, at: observation.at ?? Date.now() };
      const category = stamped.category;
      for (const listener of listeners.get(category) ?? []) {
        try {
          listener(stamped);
        } catch (error: unknown) {
          logger?.warn('observation listener failed', {
            category,
            kind: stamped.kind,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
  };
}

/**
 * The shared bus for this process.
 *
 * A singleton because a channel is only a channel when both ends use it: if each
 * publisher built its own bus, each would be publishing into an empty room. The
 * persistent ledger is attached once, here, so a publisher never has to know it
 * exists.
 */
let sharedBus: SentinelObservationBus | null = null;

/** Publishes on the shared bus. The whole contract a subsystem needs. */
export function publishObservation(observation: SentinelObservation): void {
  getSharedBus().publish(observation);
}

/** The shared bus, with the persistent ledger attached on first use. */
export function getSentinelObservationBus(): SentinelObservationBus {
  return getSharedBus();
}

function getSharedBus(): SentinelObservationBus {
  if (!sharedBus) {
    sharedBus = createSentinelObservationBus();
    attachLedger(sharedBus);
  }
  return sharedBus;
}

/** Drops the shared bus and its subscriptions. Intended for unit suites only. */
export function resetSentinelObservationBus(): void {
  sharedBus = null;
}

/**
 * The two egress kinds are the boundary's own vocabulary. The ledger knows them
 * because an egress record carries host, method and outcome, and squashing that
 * into a generic observation would lose the fields a query needs.
 */
const EGRESS_DENIED = 'egress-denied';
const EGRESS_PERMITTED = 'egress-permitted';

function attachLedger(bus: SentinelObservationBus): void {
  const ledger = SentinelViolationLedger.getInstance();
  for (const category of ['security', 'runtime', 'governance'] as const) {
    bus.subscribe(category, (observation) => {
      if (observation.kind === EGRESS_DENIED || observation.kind === EGRESS_PERMITTED) {
        const detail = observation.detail ?? {};
        ledger.recordEgress({
          allowed: observation.kind === EGRESS_PERMITTED,
          reason: observation.summary,
          host: String(detail.host ?? ''),
          method: String(detail.method ?? 'GET'),
          path: typeof detail.path === 'string' ? detail.path : undefined,
          personaId: observation.personaId ?? null,
          sessionId: observation.sessionId ?? null,
          at: observation.at ?? Date.now(),
        });
        return;
      }
      ledger.recordObservation(observation);
    });
  }
}

import { SentinelViolationLedger } from './SentinelViolationLedger.js';
import type { SentinelObservation } from './SentinelObservationBus.js';
  const listeners = new Map<SentinelObservationCategory, Set<SentinelObservationListener>>();

  return {
    subscribe: (category, listener) => {
      const existing = listeners.get(category) ?? new Set<SentinelObservationListener>();
      existing.add(listener);
      listeners.set(category, existing);
      return () => {
        existing.delete(listener);
      };
    },

    publish: (observation) => {
      const stamped: SentinelObservation = { ...observation, at: observation.at ?? Date.now() };
      const category = stamped.category;
      for (const listener of listeners.get(category) ?? []) {
        try {
          listener(stamped);
        } catch (error: unknown) {
          logger?.warn('observation listener failed', {
            category,
            kind: stamped.kind,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
  };
}
