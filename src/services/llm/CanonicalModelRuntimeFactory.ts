/**
 * Canonical model runtime composition root (Phase 2 of the runtime
 * unification plan).
 *
 * `createCanonicalModelRuntime` is the one place a process composes the
 * canonical LLM runtime. It is not a second runtime: it returns the
 * `LlmRuntimeService` hot path — provider chain, model attempts, circuit
 * breaker, egress guard, abort handling and telemetry preserved as-is —
 * exposed through the `CanonicalModelRuntime` contract and guarded at
 * composition time. Surfaces and loops receive this instance by injection;
 * none of them may build a competing runtime.
 */

import {
  assertCanonicalModelRuntime,
  type CanonicalModelRuntime,
} from '../../contracts/runtime/model/index.js';
import { LlmRuntimeService } from './LlmRuntimeService.js';
import type { LlmRuntimeServiceDeps } from './LlmRuntimeService.js';
import { RuntimeRouteResolver, type RuntimeRouteResolverDeps } from './RuntimeRouteResolver.js';
import { RuntimeFailurePolicy } from './RuntimeFailurePolicy.js';
import { RuntimeReceiptMapper } from './RuntimeReceiptMapper.js';

export type CanonicalModelRuntimeOptions = {
  /**
   * Provider pinned at composition. Route resolution still happens late at
   * every call; pinning only seeds the preference order.
   */
  preferredProviderName?: string;
  /** When false, the runtime pins the primary hop (user-stack fallback off). */
  allowFallback?: boolean;
  /** Overrides for collaborators (tests, specialized processes). */
  routeResolverDeps?: RuntimeRouteResolverDeps;
  routeResolver?: RuntimeRouteResolver;
  failurePolicy?: RuntimeFailurePolicy;
  receiptMapper?: RuntimeReceiptMapper;
};

export class CanonicalModelRuntimeFactory {
  public create(options: CanonicalModelRuntimeOptions = {}): CanonicalModelRuntime {
    const resolver = options.routeResolver
      ?? new RuntimeRouteResolver({
        ...(options.routeResolverDeps ?? {}),
        ...(options.preferredProviderName
          ? { preferredProviderName: () => String(options.preferredProviderName) }
          : {}),
      });
    const deps: LlmRuntimeServiceDeps = {
      ...(options.allowFallback === false ? { defaultAllowFallback: false } : {}),
      routeResolver: resolver,
      ...(options.failurePolicy ? { failurePolicy: options.failurePolicy } : {}),
      ...(options.receiptMapper ? { receiptMapper: options.receiptMapper } : {}),
    };
    const runtime = new LlmRuntimeService(options.preferredProviderName, deps);
    assertCanonicalModelRuntime(runtime);
    return runtime;
  }
}

/**
 * Single composition entry point per process/session (plan §5.1). Every
 * surface, gateway and loop must consume the returned instance.
 */
export function createCanonicalModelRuntime(
  options?: CanonicalModelRuntimeOptions,
): CanonicalModelRuntime {
  return new CanonicalModelRuntimeFactory().create(options);
}
