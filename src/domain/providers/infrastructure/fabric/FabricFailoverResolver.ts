/**
 * Fabric failover resolver — capability-aware failover proposals.
 *
 * When a provider fails, the Fabric answers "who can serve the same modality
 * and input shape next?". The answer is always a *proposal*: the resolver
 * publishes the candidate plus auditable telemetry, and the official routing
 * engine decides whether to execute it. Nothing is swapped behind a caller's
 * back, and no request is ever dispatched from here.
 *
 * Routing is opt-in (ZAVORTH_FABRIC_ROUTING, see FabricRoutingActivation).
 * While it is disabled, `propose` returns an advisory result and records one
 * routing.advisory event, so the intent stays visible without changing
 * behavior.
 */

import type { AdapterFabricRegistry } from './AdapterFabricRegistry.js';
import type {
  FabricAdapterDescriptor,
  FabricDelivery,
  FabricInputKind,
  FabricModality,
} from './AdapterFabricContract.js';
import type { FabricCircuitBreaker } from './FabricCircuitBreaker.js';
import type { FabricResilienceTelemetry } from './FabricResilienceTelemetry.js';
import { isFabricRoutingEnabled } from './FabricRoutingActivation.js';

export type FabricFailoverSkipReason =
  | 'failed_adapter'
  | 'failed_provider'
  | 'circuit_open'
  | 'routing_disabled';

export interface FabricFailoverRequest {
  modality: FabricModality;
  /** Why failover is being requested; audited verbatim in telemetry. */
  reason: string;
  /** Input kinds the replacement must accept, e.g. ['text'] for TTS. */
  accepts?: FabricInputKind[];
  delivery?: FabricDelivery;
  /** Key ('provider::adapter') of the failed adapter; excluded from the proposal. */
  excludeKey?: string | null;
  /** Optional provider to prefer when several candidates are eligible. */
  preferredProviderId?: string;
  /**
   * Provider-declared backoff hint in milliseconds (e.g. Retry-After),
   * carried into the proposal event and result when available.
   */
  retryAfterMs?: number;
}

export interface FabricFailoverCandidateSummary {
  key: string;
  providerId: string;
  adapterId: string;
  delivery: FabricDelivery;
  modelId: string | null;
}

export interface FabricFailoverConsideredEntry {
  key: string;
  eligible: boolean;
  skipped?: FabricFailoverSkipReason;
}

export interface FabricFailoverResult {
  status: 'proposal' | 'routing_disabled' | 'no_candidate';
  /** Always true: the resolver proposes, the routing engine decides. */
  advisory: true;
  routingEnabled: boolean;
  modality: FabricModality;
  reason: string;
  candidate: FabricFailoverCandidateSummary | null;
  considered: FabricFailoverConsideredEntry[];
  message: string;
  /** Backoff hint mirrored from the request, when the caller supplied one. */
  retryAfterMs?: number;
}

export interface FabricFailoverResolverOptions {
  /** Defaults to the opt-in env switch (FabricRoutingActivation). */
  isRoutingEnabled?: () => boolean;
}

export class FabricFailoverResolver {
  private readonly registry: AdapterFabricRegistry;
  private readonly breaker: FabricCircuitBreaker;
  private readonly telemetry: FabricResilienceTelemetry;
  private readonly isRoutingEnabled: () => boolean;

  constructor(
    registry: AdapterFabricRegistry,
    breaker: FabricCircuitBreaker,
    telemetry: FabricResilienceTelemetry,
    options: FabricFailoverResolverOptions = {},
  ) {
    this.registry = registry;
    this.breaker = breaker;
    this.telemetry = telemetry;
    this.isRoutingEnabled = options.isRoutingEnabled ?? (() => isFabricRoutingEnabled());
  }

  public propose(request: FabricFailoverRequest): FabricFailoverResult {
    const routingEnabled = this.isRoutingEnabled();
    const excludeKey = request.excludeKey ? normalizeKey(request.excludeKey) : null;
    const excludedProviderId = excludeKey ? providerIdFromKey(excludeKey) : null;
    const retryAfterMs = request.retryAfterMs !== undefined && request.retryAfterMs >= 0
      ? Math.round(request.retryAfterMs)
      : undefined;
    const candidates = this.registry.resolve({
      modality: request.modality,
      accepts: request.accepts,
      delivery: request.delivery,
    });

    if (!routingEnabled) {
      this.telemetry.record({
        type: 'routing.advisory',
        note:
          `Failover was requested for modality "${request.modality}" (${request.reason}), ` +
          'but intelligent Fabric routing is disabled by default.',
      });
      return {
        status: 'routing_disabled',
        advisory: true,
        routingEnabled: false,
        modality: request.modality,
        reason: request.reason,
        candidate: null,
        considered: candidates.map((descriptor) => ({
          key: this.breaker.key(descriptor.providerId, descriptor.adapterId),
          eligible: false,
          skipped: 'routing_disabled' as const,
        })),
        message:
          'Intelligent Fabric routing is disabled by default. Ask the user to enable it ' +
          'with the configure_llm_profile tool (action "routing_enable") or by setting ' +
          'ZAVORTH_FABRIC_ROUTING=enabled.',
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    }

    const ordered = this.orderCandidates(candidates, request.preferredProviderId);
    const considered: FabricFailoverConsideredEntry[] = [];
    let chosen: FabricAdapterDescriptor | null = null;

    for (const descriptor of ordered) {
      const key = this.breaker.key(descriptor.providerId, descriptor.adapterId);
      if (excludeKey && key === excludeKey) {
        considered.push({ key, eligible: false, skipped: 'failed_adapter' });
        continue;
      }
      // The exclude key names the adapter that failed, but the loop builds it
      // from its own protocol id while the registry names chat adapters, so the
      // exact key can miss. Retrying the provider that just failed is not a
      // failover either way, so the whole provider is skipped.
      if (excludedProviderId && normalizeKey(descriptor.providerId) === excludedProviderId) {
        considered.push({ key, eligible: false, skipped: 'failed_provider' });
        continue;
      }
      if (!this.breaker.canAttempt(descriptor.providerId, descriptor.adapterId)) {
        considered.push({ key, eligible: false, skipped: 'circuit_open' });
        continue;
      }
      considered.push({ key, eligible: true });
      if (!chosen) {
        chosen = descriptor;
      }
    }

    if (!chosen) {
      this.telemetry.record({
        type: 'failover.unavailable',
        modality: request.modality,
        reason: request.reason,
        considered: considered.map((entry) => entry.key),
      });
      return {
        status: 'no_candidate',
        advisory: true,
        routingEnabled: true,
        modality: request.modality,
        reason: request.reason,
        candidate: null,
        considered,
        message:
          `No eligible adapter for modality "${request.modality}" with the requested shape: ` +
          'every candidate is excluded, open-circuit, or absent.',
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    }

    const candidate: FabricFailoverCandidateSummary = {
      key: this.breaker.key(chosen.providerId, chosen.adapterId),
      providerId: chosen.providerId,
      adapterId: chosen.adapterId,
      delivery: chosen.delivery,
      modelId: chosen.modelId ?? null,
    };
    this.telemetry.record({
      type: 'failover.proposed',
      modality: request.modality,
      reason: request.reason,
      fromKey: excludeKey,
      toKey: candidate.key,
      advisory: true,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
    return {
      status: 'proposal',
      advisory: true,
      routingEnabled: true,
      modality: request.modality,
      reason: request.reason,
      candidate,
      considered,
      message:
        `Proposal: route "${request.modality}" to "${candidate.key}". ` +
        'The official routing engine decides execution; this resolver never dispatches.',
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    };
  }

  private orderCandidates(
    candidates: FabricAdapterDescriptor[],
    preferredProviderId?: string,
  ): FabricAdapterDescriptor[] {
    if (!preferredProviderId) {
      return candidates;
    }
    const preferred = normalizeKey(preferredProviderId);
    return [...candidates].sort((a, b) => {
      const rankA = a.providerId === preferred ? 0 : 1;
      const rankB = b.providerId === preferred ? 0 : 1;
      return rankA - rankB;
    });
  }
}

function normalizeKey(value: string): string {
  return String(value || '').trim().toLowerCase();
}

/** Provider part of a `provider::adapter` circuit key. */
function providerIdFromKey(key: string): string {
  const separator = key.indexOf('::');
  return separator === -1 ? key : key.slice(0, separator);
}
