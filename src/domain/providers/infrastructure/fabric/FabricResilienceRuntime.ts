/**
 * Fabric resilience runtime — the composition-root trio.
 *
 * One process-wide wiring of the (already built) Fabric resilience layer:
 * the per provider::adapter circuit breaker, the auditable resilience
 * telemetry stream, and the advisory failover resolver over the adapter
 * Fabric registry. Hot paths resolve this singleton lazily, mirroring the
 * ProviderHotPathCircuitBreaker pattern, so no module freezes the wiring at
 * import time and tests can reset it deterministically.
 *
 * Routing stays opt-in (FabricRoutingActivation): the resolver only
 * proposes, and callers must discard the proposal — retry and fallback
 * authority never leaves the canonical failure policy.
 */

import { adapterFabric } from './AdapterFabricRegistry.js';
import { FabricCircuitBreaker } from './FabricCircuitBreaker.js';
import { FabricFailoverResolver } from './FabricFailoverResolver.js';
import { FabricResilienceTelemetry } from './FabricResilienceTelemetry.js';
import { isFabricRoutingEnabled } from './FabricRoutingActivation.js';

export interface FabricResilienceRuntime {
  /** Per provider::adapter circuit breaker (transitions are recorded in telemetry). */
  readonly breaker: FabricCircuitBreaker;
  /** Bounded, auditable resilience event stream. */
  readonly telemetry: FabricResilienceTelemetry;
  /** Advisory failover proposer over the adapter Fabric registry. */
  readonly resolver: FabricFailoverResolver;
}

export interface FabricResilienceRuntimeOptions {
  /** Injectable clock (epoch ms); applies when the trio is first created. */
  now?: () => number;
  /** Telemetry ring-buffer capacity; applies when the trio is first created. */
  capacity?: number;
  /** Routing switch override; defaults to the opt-in env flag (ZAVORTH_FABRIC_ROUTING). */
  isRoutingEnabled?: () => boolean;
}

let runtimeInstance: FabricResilienceRuntime | null = null;

/**
 * Process-wide Fabric resilience trio. Options apply only at first
 * creation; later calls return the existing wiring unchanged.
 */
export function getFabricResilienceRuntime(
  options: FabricResilienceRuntimeOptions = {},
): FabricResilienceRuntime {
  if (!runtimeInstance) {
    const telemetry = new FabricResilienceTelemetry({
      ...(options.now !== undefined ? { now: options.now } : {}),
      ...(options.capacity !== undefined ? { capacity: options.capacity } : {}),
    });
    const breaker = FabricCircuitBreaker.getInstance({
      ...(options.now !== undefined ? { now: options.now } : {}),
      telemetry,
    });
    const resolver = new FabricFailoverResolver(adapterFabric, breaker, telemetry, {
      isRoutingEnabled: options.isRoutingEnabled ?? (() => isFabricRoutingEnabled(process.env)),
    });
    runtimeInstance = { breaker, telemetry, resolver };
  }
  return runtimeInstance;
}

/** Drops the trio (and the breaker singleton) so the next call rewires fresh. */
export function resetFabricResilienceRuntimeForTests(): void {
  runtimeInstance = null;
  FabricCircuitBreaker.resetInstanceForTests();
}
