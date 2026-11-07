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
