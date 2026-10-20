/**
 * Model runtime diagnostics.
 *
 * One secret-free view of the canonical runtime for operators and surfaces:
 * engine identity, canonical route (or its classified failure), capability
 * evidence, circuit-breaker state, telemetry aggregates and per-surface
 * connectivity metrics. Every method is total — diagnostics never throw, so
 * a broken provider config still produces an actionable report.
 */

import {
  RuntimeModelFailureError,
  type CapabilityEvidence,
  type ProviderProtocol,
  type ResolvedModelRoute,
  type RuntimeFailureClass,
  type RuntimeRouteInput,
} from '../../../../contracts/runtime/model/index.js';
import { ProviderPluginSeam } from '../../../../providers/plugin/ProviderPluginSeam.js';
import type { ContextPressureSnapshot } from '../../../../services/diagnostics/ContextPressureTelemetryService.js';
import { LlmRuntimeService } from './LlmRuntimeService.js';
import { RuntimeFailurePolicy } from './RuntimeFailurePolicy.js';
import { ProviderHotPathCircuitBreaker, type HotPathBreakerSnapshot } from './ProviderHotPathCircuitBreaker.js';
import {
  defaultLlmRuntimeTelemetryService,
  type LlmRuntimeTelemetryService,
  type LlmRuntimeTelemetrySnapshot,
} from './LlmRuntimeTelemetryService.js';
import { getFabricResilienceRuntime } from '../fabric/FabricResilienceRuntime.js';
import type {
  FabricResilienceEvent,
  FabricResilienceTelemetry,
} from '../fabric/FabricResilienceTelemetry.js';
import { redactSensitiveText } from '../../../../security/SensitiveDataGuard.js';

export type ModelRuntimeRouteDiagnostic = {
  ok: boolean;
  route?: ResolvedModelRoute;
  capabilityEvidence?: CapabilityEvidence[];
  failureClass?: RuntimeFailureClass;
  message?: string;
  nextStep?: string;
};

/** Newest fabric resilience events kept in the diagnostics snapshot. */
const FABRIC_RESILIENCE_RECENT_LIMIT = 20;

/** Rendered fields are ids/reasons only; free text is redacted and capped. */
const FABRIC_RENDER_MAX_KEY = 120;
const FABRIC_RENDER_MAX_TEXT = 160;

function clipFabricText(value: string, maxLength: number): string {
  const redacted = redactSensitiveText(String(value ?? ''));
  return redacted.length <= maxLength ? redacted : `${redacted.slice(0, maxLength - 3)}...`;
}

/** One-line, secret-free rendering of a fabric resilience event. */
function renderFabricResilienceEvent(event: FabricResilienceEvent): string {
  switch (event.type) {
    case 'circuit.transition':
      return `[${event.seq}] ${event.type} ${clipFabricText(event.key, FABRIC_RENDER_MAX_KEY)}: ` +
        `${event.from} -> ${event.to} (${event.reason}, failures=${event.consecutiveFailures})`;
    case 'failover.proposed':
      return `[${event.seq}] ${event.type} ${clipFabricText(event.modality, 40)} ` +
        `${event.fromKey ? `${clipFabricText(event.fromKey, FABRIC_RENDER_MAX_KEY)} -> ` : ''}` +
        `${clipFabricText(event.toKey, FABRIC_RENDER_MAX_KEY)}` +
        ` (reason=${clipFabricText(event.reason, 80)}, advisory` +
        `${event.retryAfterMs !== undefined ? `, retryAfterMs=${event.retryAfterMs}` : ''})`;
    case 'failover.unavailable':
      return `[${event.seq}] ${event.type} ${clipFabricText(event.modality, 40)}` +
        ` (reason=${clipFabricText(event.reason, 80)}; considered=` +
        `${event.considered.map((key) => clipFabricText(key, FABRIC_RENDER_MAX_KEY)).join(', ') || 'none'})`;
    case 'routing.advisory':
      return `[${event.seq}] ${event.type} ${clipFabricText(event.note, FABRIC_RENDER_MAX_TEXT)}`;
  }
}

export type ModelRuntimeFailureDiagnostic = {
  failureClass: RuntimeFailureClass;
  retryable: boolean;
  fallbackEligible: boolean;
  nextStep: string;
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
};

export type ModelRuntimeDiagnosticsDeps = {
  engine?: LlmRuntimeService;
  failurePolicy?: RuntimeFailurePolicy;
  telemetryService?: LlmRuntimeTelemetryService;
  circuitBreaker?: ProviderHotPathCircuitBreaker;
  /** Fabric resilience event stream; defaults to the runtime singleton telemetry. */
  fabricTelemetry?: FabricResilienceTelemetry;
  now?: () => Date;
};

export class ModelRuntimeDiagnosticsService {
  private readonly engine: LlmRuntimeService;
  private readonly failurePolicy: RuntimeFailurePolicy;
  private readonly telemetryService: LlmRuntimeTelemetryService;
  private readonly circuitBreaker: ProviderHotPathCircuitBreaker;
  private readonly fabricTelemetry: FabricResilienceTelemetry;
  private readonly now: () => Date;

  constructor(deps: ModelRuntimeDiagnosticsDeps = {}) {
    this.engine = deps.engine ?? new LlmRuntimeService();
    this.failurePolicy = deps.failurePolicy ?? new RuntimeFailurePolicy();
    this.telemetryService = deps.telemetryService ?? defaultLlmRuntimeTelemetryService;
    this.circuitBreaker = deps.circuitBreaker ?? ProviderHotPathCircuitBreaker.getInstance();
    this.fabricTelemetry = deps.fabricTelemetry ?? getFabricResilienceRuntime().telemetry;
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
          nextStep: this.failurePolicy.nextStep(error.failure.failureClass),
        };
      }
      const message = redactSensitiveText(error instanceof Error ? error.message : String(error));
      return {
        ok: false,
        failureClass: 'unknown',
        message,
        nextStep: this.failurePolicy.nextStep('unknown'),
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
      nextStep: this.failurePolicy.nextStep(failure.failureClass),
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
      providerPlugins: this.listProviderPlugins(),
      circuitBreakers: this.circuitBreaker.snapshot(),
      fabricResilience: this.fabricResilienceSummary(),
      telemetry: this.telemetryService.buildSnapshot().summary,
      surfaces: this.surfaceMetrics(),
      contextPressure: this.engine.listContextPressureSnapshots(),
    };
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

  /** Human-readable report for the CLI (`zavorth doctor model-runtime`). */
  public renderText(input?: RuntimeRouteInput): string {
    const snapshot = this.snapshot(input);
    const lines = [
      'Model Runtime Diagnostics',
      `Engine: ${snapshot.engine.instanceId} (${snapshot.engine.canonicalContractVersion})`,
      `Preferred provider: ${snapshot.engine.preferredProvider ?? snapshot.engine.preferredProviderError ?? 'none'}`,
      '',
      'Route:',
    ];
    if (snapshot.route.ok && snapshot.route.route) {
      const route = snapshot.route.route;
      lines.push(
        `  ${route.providerId} / ${route.modelId} via ${route.protocol} @ ${route.baseUrl}`,
        `  credential: ${route.credentialRef || '(none)'} | tool-calling: ${route.toolCalling} | streaming: ${route.streaming}`,
        `  capabilities: chat=${route.capabilities.chat} tools=${route.capabilities.tools} vision=${route.capabilities.vision} reasoning=${route.capabilities.reasoning}`,
      );
      const evidence = (snapshot.route.capabilityEvidence ?? [])
        .map((entry) => `${entry.capability}=${String(entry.value)} (${entry.source}${entry.expiresAt ? `, until ${entry.expiresAt}` : ''})`)
        .join('; ');
      if (evidence) {
        lines.push(`  evidence: ${evidence}`);
      }
    } else {
      lines.push(`  unavailable (${snapshot.route.failureClass}): ${snapshot.route.message}`);
      lines.push(`  next step: ${snapshot.route.nextStep}`);
    }

    lines.push('', 'Provider plugins:');
    if (snapshot.providerPlugins.length === 0) {
      lines.push('  (none registered)');
    } else {
      for (const plugin of snapshot.providerPlugins) {
        lines.push(`  ${plugin.id} (${plugin.label}) via ${plugin.protocol} | credential: ${plugin.credentialRef || '(none)'}`);
      }
    }

    lines.push('', 'Circuit breakers:');
    if (snapshot.circuitBreakers.length === 0) {
      lines.push('  (none recorded)');
    } else {
      for (const breaker of snapshot.circuitBreakers) {
        lines.push(`  ${breaker.providerName}: ${breaker.state} (failures=${breaker.failureCount})`);
      }
    }

    lines.push('', 'Fabric resilience:');
    const fabric = snapshot.fabricResilience;
    lines.push(
      `  events: transitions=${fabric.counts.transitions}` +
        ` failoverProposed=${fabric.counts.failoverProposed}` +
        ` failoverUnavailable=${fabric.counts.failoverUnavailable}` +
        ` routingAdvisory=${fabric.counts.routingAdvisory}`,
    );
    if (fabric.recent.length === 0) {
      lines.push('  (no events recorded yet)');
    } else {
      for (const event of fabric.recent) {
        lines.push(`  ${renderFabricResilienceEvent(event)}`);
      }
    }

    lines.push(
      '',
      `Telemetry: attempts=${snapshot.telemetry.totalAttempts} succeeded=${snapshot.telemetry.succeeded} failed=${snapshot.telemetry.failed} fallbackRate=${(snapshot.telemetry.fallbackRate * 100).toFixed(1)}%`,
      'Surfaces:',
    );
    if (snapshot.surfaces.length === 0) {
      lines.push('  (no attempts recorded yet)');
    } else {
      for (const surface of snapshot.surfaces) {
        lines.push(
          `  ${surface.surface}: ${surface.attempts} attempt(s), fallbacks=${surface.fallbackAttempts}, providers=${surface.providers.join(',') || 'n/a'}`,
        );
      }
    }
    lines.push('', 'Context pressure:');
    if (snapshot.contextPressure.length === 0) {
      lines.push('  (no turns recorded yet)');
    } else {
      for (const pressure of snapshot.contextPressure) {
        lines.push(
          `  ${pressure.sessionId} [${pressure.modelId}]: ${pressure.pressureTier} (${(pressure.utilizationRatio * 100).toFixed(1)}%)${pressure.compactionRecommended ? ' - compaction recommended' : ''}`,
        );
      }
    }
    return `${lines.join('\n')}\n`;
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
