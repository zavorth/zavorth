/**
 * Model runtime diagnostics.
 *
 * One secret-free view of the canonical runtime for operators and surfaces:
 * engine identity, canonical route (or its classified failure), capability
 * evidence, circuit-breaker state, telemetry aggregates and per-surface
 * connectivity metrics. Every method is total — diagnostics never throw, so
 * a broken provider config still produces an actionable report.
 *
 * The service produces data only. The operator-facing text is composed by the
 * presentation layer (`ModelRuntimeDiagnosticsReport`), which resolves every
 * line through the localization catalogs and renders route failures through
 * the unified failure presentation.
 */

import {
  RuntimeModelFailureError,
  type CapabilityEvidence,
  type ProviderProtocol,
  type ResolvedModelRoute,
  type RuntimeFailureClass,
  type RuntimeRouteInput,
} from '../../../../contracts/runtime/model/index.js';
import { ProviderPluginSeam } from '../plugin/ProviderPluginSeam.js';
import type { ContextPressureSnapshot } from '../../../../domain/observability/diagnostics/ContextPressureTelemetryService.js';
import type {
  SessionDiagnostics,
  SessionDiagnosticsPort,
} from '../../../../domain/observability/diagnostics/SessionDiagnosticsPort.js';
import type {
  TokenPricingDiagnostics,
  TokenPricingPort,
} from '../../../../domain/governance/pricing/TokenPricingPort.js';
import { LlmRuntimeService } from './LlmRuntimeService.js';
import { RuntimeFailurePolicy } from './RuntimeFailurePolicy.js';
import { ProviderHotPathCircuitBreaker, type HotPathBreakerSnapshot } from './ProviderHotPathCircuitBreaker.js';
import {
  defaultLlmRuntimeTelemetryService,
  type LlmRuntimeTelemetryService,
  type LlmRuntimeTelemetrySnapshot,
} from './LlmRuntimeTelemetryService.js';
import { getFabricResilienceRuntime } from '../fabric/FabricResilienceRuntime.js';
import {
  defaultModelCatalogCachePath,
  readModelCatalogCacheHealth,
  type ModelCatalogCacheHealth,
} from '../../catalog/modelCatalogCacheEnvelope.js';
import type {
  FabricResilienceEvent,
  FabricResilienceTelemetry,
} from '../fabric/FabricResilienceTelemetry.js';
import { redactSensitiveText } from '../../../../domain/security/SensitiveDataGuard.js';

/** Newest fabric resilience events kept in the diagnostics snapshot. */
const FABRIC_RESILIENCE_RECENT_LIMIT = 20;

export type ModelRuntimeRouteDiagnostic = {
  ok: boolean;
  route?: ResolvedModelRoute;
  capabilityEvidence?: CapabilityEvidence[];
  failureClass?: RuntimeFailureClass;
  message?: string;
};

export type ModelRuntimeFailureDiagnostic = {
  failureClass: RuntimeFailureClass;
  retryable: boolean;
  fallbackEligible: boolean;
  retryDelayMs: number;
};

export type ModelRuntimeSurfaceMetric = {
  surface: string;
  attempts: number;
  succeeded: number;
  failed: number;
  skippedUnavailable: number;
  fallbackAttempts: number;
  fallbackRate: number;
  providers: string[];
  lastAttemptAt: string | null;
};

export type ModelRuntimeProviderPluginEntry = {
  id: string;
  label: string;
  protocol: ProviderProtocol;
  credentialRef: string;
};

export type ModelRuntimeSnapshot = {
  contractVersion: 'model-runtime-diagnostics/v1';
  generatedAt: string;
  engine: {
    instanceId: string;
    canonicalContractVersion: string;
    preferredProvider: string | null;
    preferredProviderError: string | null;
  };
  route: ModelRuntimeRouteDiagnostic;
  /** Health of the on-disk model catalog: the route can fail because of it. */
  catalog: ModelCatalogCacheHealth;
  providerPlugins: ModelRuntimeProviderPluginEntry[];
  circuitBreakers: HotPathBreakerSnapshot[];
  fabricResilience: {
    /** Newest resilience events, bounded (never more than 20). */
    recent: FabricResilienceEvent[];
    counts: {
      transitions: number;
      failoverProposed: number;
      failoverUnavailable: number;
      routingAdvisory: number;
    };
  };
  telemetry: LlmRuntimeTelemetrySnapshot['summary'];
  surfaces: ModelRuntimeSurfaceMetric[];
  contextPressure: ContextPressureSnapshot[];
  /** Session journal health and recorded spend; null when not attached. */
  sessionJournal: SessionDiagnostics | null;
  /** Governed token-pricing source health; null when not attached. */
  pricing: TokenPricingDiagnostics | null;
};

export type ModelRuntimeDiagnosticsDeps = {
  engine?: LlmRuntimeService;
  failurePolicy?: RuntimeFailurePolicy;
  telemetryService?: LlmRuntimeTelemetryService;
  circuitBreaker?: ProviderHotPathCircuitBreaker;
  /** Fabric resilience event stream; defaults to the runtime singleton telemetry. */
  fabricTelemetry?: FabricResilienceTelemetry;
  /** Session journal health and spend; absent when the session runtime is off. */
  sessionDiagnostics?: SessionDiagnosticsPort;
  /** Governed pricing source; absent when pricing diagnostics are not attached. */
  tokenPricing?: TokenPricingPort;
  now?: () => Date;
};

export class ModelRuntimeDiagnosticsService {
  private readonly engine: LlmRuntimeService;
  private readonly failurePolicy: RuntimeFailurePolicy;
  private readonly telemetryService: LlmRuntimeTelemetryService;
  private readonly circuitBreaker: ProviderHotPathCircuitBreaker;
  private readonly fabricTelemetry: FabricResilienceTelemetry;
  private readonly sessionDiagnostics: SessionDiagnosticsPort | null;
  private readonly tokenPricing: TokenPricingPort | null;
  private readonly now: () => Date;

  constructor(deps: ModelRuntimeDiagnosticsDeps = {}) {
    this.engine = deps.engine ?? new LlmRuntimeService();
    this.failurePolicy = deps.failurePolicy ?? new RuntimeFailurePolicy();
    this.telemetryService = deps.telemetryService ?? defaultLlmRuntimeTelemetryService;
    this.circuitBreaker = deps.circuitBreaker ?? ProviderHotPathCircuitBreaker.getInstance();
    this.fabricTelemetry = deps.fabricTelemetry ?? getFabricResilienceRuntime().telemetry;
    this.sessionDiagnostics = deps.sessionDiagnostics ?? null;
    this.tokenPricing = deps.tokenPricing ?? null;
    this.now = deps.now ?? (() => new Date());
  }

  /** Canonical route for an input or the preferred selection — never throws. */
  public describeRoute(input?: RuntimeRouteInput): ModelRuntimeRouteDiagnostic {
    try {
      const route = this.engine.resolveRoute(input);
      return {
        ok: true,
        route,
        capabilityEvidence: this.routeCapabilityEvidence(route),
      };
    } catch (error) {
      if (error instanceof RuntimeModelFailureError) {
        return {
          ok: false,
          failureClass: error.failure.failureClass,
          message: redactSensitiveText(error.failure.message),
        };
      }
      const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
      return {
        ok: false,
        failureClass: 'unknown',
        message,
      };
    }
  }

  /** Classify an error/operation failure into an actionable diagnostic. */
  public describeFailure(
    error: unknown,
    context: { providerId?: string; modelId?: string | null } = {},
  ): ModelRuntimeFailureDiagnostic {
    const failure = this.failurePolicy.classify(error, {
      providerId: context.providerId || this.currentProviderName() || '(unresolved)',
      modelId: context.modelId ?? null,
      protocol: 'custom',
    });
    return {
      failureClass: failure.failureClass,
      retryable: this.failurePolicy.isRetryable(failure),
      fallbackEligible: this.failurePolicy.isFallbackEligible(failure),
      retryDelayMs: this.failurePolicy.retryDelayMs(failure, 1),
    };
  }

  /** Full operator snapshot: engine, route, breakers, telemetry, surfaces. */
  public snapshot(input?: RuntimeRouteInput): ModelRuntimeSnapshot {
    let preferredProvider: string | null = null;
    let preferredProviderError: string | null = null;
    try {
      preferredProvider = this.engine.getPreferredProviderName();
    } catch (error) {
      preferredProviderError = redactSensitiveText(
        error instanceof Error ? error.message : String(error),
      );
    }
    return {
      contractVersion: 'model-runtime-diagnostics/v1',
      generatedAt: this.now().toISOString(),
      engine: {
        instanceId: this.engine.instanceId,
        canonicalContractVersion: this.engine.contractVersion,
        preferredProvider,
        preferredProviderError,
      },
      route: this.describeRoute(input),
      catalog: this.describeCatalogHealth(),
      providerPlugins: this.listProviderPlugins(),
      circuitBreakers: this.circuitBreaker.snapshot(),
      fabricResilience: this.fabricResilienceSummary(),
      telemetry: this.telemetryService.buildSnapshot().summary,
      surfaces: this.surfaceMetrics(),
      contextPressure: this.engine.listContextPressureSnapshots(),
      sessionJournal: this.describeSessionHealth(),
      pricing: this.describePricingHealth(),
    };
  }

  /** Session journal health and recorded spend; never throws. */
  private describeSessionHealth(): SessionDiagnostics | null {
    if (!this.sessionDiagnostics) return null;
    try {
      return this.sessionDiagnostics.describeSessionHealth();
    } catch (error) {
      return {
        mirror: {
          status: 'degraded',
          trackedSessions: 0,
          lastError: redactSensitiveText(error instanceof Error ? error.message : String(error)),
          lastFailureAt: null,
          recoveredAppends: 0,
        },
        spend: null,
      };
    }
  }

  /** Token-pricing source health; diagnostics never throw. */
  private describePricingHealth(): TokenPricingDiagnostics | null {
    if (!this.tokenPricing?.describe) return null;
    try {
      return this.tokenPricing.describe();
    } catch (error) {
      return {
        status: 'degraded',
        source: 'token-pricing',
        freshness: 'unknown',
        updatedAt: null,
        detail: redactSensitiveText(error instanceof Error ? error.message : String(error)),
      };
    }
  }

  /**
   * Health of the on-disk model catalog.
   *
   * A missing or stale catalog makes the route unresolvable for a reason
   * that has nothing to do with the model, so the report says so instead of
   * leaving the operator with "choose an installed model".
   */
  private describeCatalogHealth(): ModelCatalogCacheHealth {
    try {
      return readModelCatalogCacheHealth(this.catalogCachePath());
    } catch {
      return {
        cachePath: this.catalogCachePath(),
        exists: false,
        ageMs: null,
        version: null,
        current: false,
      };
    }
  }

  /** Path of the catalog cache this installation reads. */
  private catalogCachePath(): string {
    return defaultModelCatalogCachePath();
  }

  /** Fabric resilience view: newest events (bounded) plus type counts. */
  private fabricResilienceSummary(): ModelRuntimeSnapshot['fabricResilience'] {
    return {
      recent: this.fabricTelemetry.recent(FABRIC_RESILIENCE_RECENT_LIMIT),
      counts: {
        transitions: this.fabricTelemetry.count('circuit.transition'),
        failoverProposed: this.fabricTelemetry.count('failover.proposed'),
        failoverUnavailable: this.fabricTelemetry.count('failover.unavailable'),
        routingAdvisory: this.fabricTelemetry.count('routing.advisory'),
      },
    };
  }

  /** Provider plugin seam inventory (names/protocols/credential refs only). */
  private listProviderPlugins(): ModelRuntimeProviderPluginEntry[] {
    try {
      return ProviderPluginSeam.list().map((plugin) => ({
        id: plugin.metadata.id,
        label: plugin.metadata.label,
        protocol: plugin.metadata.protocol,
        credentialRef: plugin.metadata.credentialEnv ? `env:${plugin.metadata.credentialEnv}` : '',
      }));
    } catch {
      return [];
    }
  }

  /** Per-surface connectivity built from the canonical runtime telemetry. */
  public surfaceMetrics(): ModelRuntimeSurfaceMetric[] {
    const snapshot = this.telemetryService.buildSnapshot();
    return snapshot.surfaces.map((surface) => {
      const attempts = snapshot.recentAttempts.filter((attempt) => attempt.surface === surface.surface);
      return {
        surface: surface.surface,
        attempts: surface.attempts,
        succeeded: attempts.filter((attempt) => attempt.status === 'succeeded').length,
        failed: attempts.filter((attempt) => attempt.status === 'failed').length,
        skippedUnavailable: attempts.filter((attempt) => attempt.status === 'skipped_unavailable').length,
        fallbackAttempts: surface.fallbackAttempts,
        fallbackRate: surface.fallbackRate,
        providers: Array.from(new Set(attempts.map((attempt) => attempt.providerName))),
        lastAttemptAt: attempts.at(-1)?.recordedAt ?? null,
      };
    });
  }

  private routeCapabilityEvidence(route: ResolvedModelRoute): CapabilityEvidence[] {
    try {
      return this.engine.routeCapabilityEvidence(route);
    } catch {
      return [];
    }
  }

  private currentProviderName(): string | null {
    try {
      return this.engine.getPreferredProviderName();
    } catch {
      return null;
    }
  }
}