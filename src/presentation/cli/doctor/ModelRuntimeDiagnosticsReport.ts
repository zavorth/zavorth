/**
 * Model runtime diagnostics report (operator-facing text).
 *
 * The diagnostics service produces the snapshot; this module turns it into the
 * report an operator reads. The split keeps the domain free of presentation
 * copy: every line resolves through the localization catalogs, so the same
 * diagnostic reads in the operator's language.
 *
 * Route failures are not composed here either: they go through the unified
 * failure presentation, so the doctor explains a failure exactly like every
 * other surface does (what happened / likely cause / next step / commands).
 */

import { getI18nService } from '../../../i18n/ZavorthI18nService.js';
import { redactSensitiveText } from '../../../domain/security/SensitiveDataGuard.js';
import type {
  ModelRuntimeSnapshot,
  ModelRuntimeSurfaceMetric,
} from '../../../domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import type { FabricResilienceEvent } from '../../../domain/providers/infrastructure/fabric/FabricResilienceTelemetry.js';
import { buildZavorthCliFailureReport } from '../ZavorthCliFailureReport.js';
import type { RuntimeFailureClass } from '../../../contracts/runtime/model/RuntimeFailureTaxonomy.js';

/** Rendered fields are ids/reasons only; free text is redacted and capped. */
const FABRIC_RENDER_MAX_KEY = 120;
const FABRIC_RENDER_MAX_TEXT = 160;

export type ModelRuntimeDiagnosticsReportOptions = {
  /** Locale to render in; defaults to the active locale of the i18n service. */
  locale?: string;
};

function clipFabricText(value: string, maxLength: number): string {
  const redacted = redactSensitiveText(String(value ?? ''));
  return redacted.length <= maxLength ? redacted : `${redacted.slice(0, maxLength - 3)}...`;
}

/** Operator-facing lines for an unresolvable route, through the unified presentation. */
function renderRouteFailure(
  failureClass: RuntimeFailureClass,
  message: string,
  locale?: string,
): string[] {
  const report = buildZavorthCliFailureReport({ message, failureClass, locale });
  return report.lines.map((line) => `  ${line}`);
}

/** Human-readable summary of a circuit breaker transition. */
function renderCircuitTransition(
  event: Extract<FabricResilienceEvent, { type: 'circuit.transition' }>,
  locale?: string,
): string {
  const i18n = getI18nService();
  return i18n.t('diagnostics.modelRuntime.fabricCircuitTransition', {
    locale,
    vars: {
      seq: event.seq,
      key: clipFabricText(event.key, FABRIC_RENDER_MAX_KEY),
      from: clipFabricText(event.from, FABRIC_RENDER_MAX_KEY),
      to: clipFabricText(event.to, FABRIC_RENDER_MAX_KEY),
      reason: clipFabricText(event.reason, FABRIC_RENDER_MAX_TEXT),
      failures: event.consecutiveFailures,
    },
  });
}

/** Human-readable summary of an advisory failover proposal. */
function renderFailoverProposal(
  event: Extract<FabricResilienceEvent, { type: 'failover.proposed' }>,
  locale?: string,
): string {
  const i18n = getI18nService();
  const from = event.fromKey ? `${clipFabricText(event.fromKey, FABRIC_RENDER_MAX_KEY)} -> ` : '';
  const retry = event.retryAfterMs !== undefined
    ? i18n.t('diagnostics.modelRuntime.fabricRetryIn', {
      locale,
      vars: { seconds: Math.round(event.retryAfterMs / 1000) },
    })
    : '';
  return i18n.t('diagnostics.modelRuntime.fabricFailoverProposed', {
    locale,
    vars: {
      seq: event.seq,
      modality: clipFabricText(event.modality, 40),
      from,
      to: clipFabricText(event.toKey, FABRIC_RENDER_MAX_KEY),
      reason: clipFabricText(event.reason, 80),
      retry,
    },
  });
}

/** Human-readable summary of a failover that could not be proposed. */
function renderFailoverUnavailable(
  event: Extract<FabricResilienceEvent, { type: 'failover.unavailable' }>,
  locale?: string,
): string {
  const i18n = getI18nService();
  const considered = event.considered
    .map((key) => clipFabricText(key, FABRIC_RENDER_MAX_KEY))
    .join(', ') || i18n.t('diagnostics.modelRuntime.none', { locale });
  return i18n.t('diagnostics.modelRuntime.fabricFailoverUnavailable', {
    locale,
    vars: {
      seq: event.seq,
      modality: clipFabricText(event.modality, 40),
      reason: clipFabricText(event.reason, 80),
      considered,
    },
  });
}

/** Human-readable summary of a routing advisory. */
function renderRoutingAdvisory(
  event: Extract<FabricResilienceEvent, { type: 'routing.advisory' }>,
  locale?: string,
): string {
  return getI18nService().t('diagnostics.modelRuntime.fabricRoutingAdvisory', {
    locale,
    vars: {
      seq: event.seq,
      note: clipFabricText(event.note, FABRIC_RENDER_MAX_TEXT),
    },
  });
}

/** One-line, secret-free rendering of a fabric resilience event. */
function renderFabricResilienceEvent(event: FabricResilienceEvent, locale?: string): string {
  switch (event.type) {
    case 'circuit.transition':
      return renderCircuitTransition(event, locale);
    case 'failover.proposed':
      return renderFailoverProposal(event, locale);
    case 'failover.unavailable':
      return renderFailoverUnavailable(event, locale);
    case 'routing.advisory':
      return renderRoutingAdvisory(event, locale);
  }
}

function renderRoute(
  snapshot: ModelRuntimeSnapshot,
  locale?: string,
): string[] {
  const i18n = getI18nService();
  if (snapshot.route.ok && snapshot.route.route) {
    const route = snapshot.route.route;
    const credential = route.credentialRef || i18n.t('diagnostics.modelRuntime.none', { locale });
    const lines = [
      `  ${i18n.t('diagnostics.modelRuntime.routeResolved', {
        locale,
        vars: {
          provider: route.providerId,
          model: route.modelId,
          protocol: route.protocol,
          endpoint: route.baseUrl,
        },
      })}`,
      `  ${i18n.t('diagnostics.modelRuntime.routeCredential', {
        locale,
        vars: {
          credential,
          toolCalling: route.toolCalling,
          streaming: route.streaming,
        },
      })}`,
      `  ${i18n.t('diagnostics.modelRuntime.routeCapabilities', {
        locale,
        vars: {
          chat: String(route.capabilities.chat),
          tools: String(route.capabilities.tools),
          vision: String(route.capabilities.vision),
          reasoning: String(route.capabilities.reasoning),
        },
      })}`,
    ];
    const evidence = (snapshot.route.capabilityEvidence ?? [])
      .map((entry) => i18n.t(entry.expiresAt
        ? 'diagnostics.modelRuntime.evidenceItemExpires'
        : 'diagnostics.modelRuntime.evidenceItem', {
        locale,
        vars: {
          capability: entry.capability,
          value: String(entry.value),
          source: entry.source,
          date: entry.expiresAt ?? '',
        },
      }))
      .join('; ');
    if (evidence) {
      lines.push(`  ${i18n.t('diagnostics.modelRuntime.routeEvidence', { locale, vars: { evidence } })}`);
    }
    return lines;
  }
  return renderRouteFailure(
    snapshot.route.failureClass ?? 'unknown',
    snapshot.route.message ?? '',
    locale,
  );
}

/**
 * One line about the model catalog cache. A missing or stale catalog makes
 * the route unresolvable for a reason that has nothing to do with the model,
 * so the report names it instead of leaving the operator guessing.
 */
function renderCatalogHealth(snapshot: ModelRuntimeSnapshot, locale?: string): string {
  const i18n = getI18nService();
  const catalog = snapshot.catalog;
  const stateKey = !catalog.exists
    ? 'diagnostics.modelRuntime.catalogMissing'
    : catalog.current
      ? 'diagnostics.modelRuntime.catalogCurrent'
      : 'diagnostics.modelRuntime.catalogStale';
  const age = catalog.ageMs === null
    ? '-'
    : i18n.t('diagnostics.modelRuntime.catalogAge', {
      locale,
      vars: { age: Math.round((catalog.ageMs / 3_600_000) * 10) / 10 },
    });
  return i18n.t('diagnostics.modelRuntime.catalogLine', {
    locale,
    vars: {
      state: i18n.t(stateKey, { locale }),
      version: catalog.version ?? '-',
      age,
    },
  });
}

/** Operator-facing health of the token-pricing source. */
function renderPricingLine(snapshot: ModelRuntimeSnapshot, locale?: string): string {
  const i18n = getI18nService();
  const pricing = snapshot.pricing;
  if (!pricing) {
    return `  ${i18n.t('diagnostics.modelRuntime.tokenPricingUnavailable', { locale })}`;
  }
  const statusKey = pricing.status === 'ready'
    ? 'diagnostics.modelRuntime.tokenPricingReady'
    : pricing.status === 'degraded'
      ? 'diagnostics.modelRuntime.tokenPricingDegraded'
      : 'diagnostics.modelRuntime.tokenPricingUnavailable';
  return `  ${i18n.t('diagnostics.modelRuntime.tokenPricing', { locale })} ${i18n.t(statusKey, { locale })} (${pricing.source})`;
}

/**
 * Lines about the session journal: how healthy the mirroring path is and how
 * much spend the journal recorded. A journal that cannot be read reports
 * "unavailable" instead of zero — unknown is not zero.
 */
function renderSessionJournalLines(snapshot: ModelRuntimeSnapshot, locale?: string): string[] {
  const i18n = getI18nService();
  const sessionJournal = snapshot.sessionJournal;
  if (!sessionJournal) {
    return [i18n.t('diagnostics.modelRuntime.sessionJournalUnavailable', { locale })];
  }

  const lines = [
    i18n.t('diagnostics.modelRuntime.sessionJournal', { locale }),
    `  ${i18n.t('diagnostics.modelRuntime.sessionJournalMirror', {
      locale,
      vars: {
        status: i18n.t(
          sessionJournal.mirror.status === 'degraded'
            ? 'diagnostics.modelRuntime.sessionJournalDegraded'
            : 'diagnostics.modelRuntime.sessionJournalHealthy',
          { locale },
        ),
        sessions: sessionJournal.mirror.trackedSessions,
        recovered: sessionJournal.mirror.recoveredAppends,
      },
    })}`,
  ];

  const spend = sessionJournal.spend;
  if (!spend) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.sessionJournalSpendUnavailable', { locale })}`);
    return lines;
  }

  const tokens =
    spend.inputTokens + spend.outputTokens + spend.cacheReadTokens + spend.cacheWriteTokens;
  lines.push(
    `  ${i18n.t('diagnostics.modelRuntime.sessionJournalSpend', {
      locale,
      vars: {
        sessions: spend.sessions,
        turns: spend.turns,
        tokens,
        cost: spend.costUsd.toFixed(4),
        unpriced: spend.unpricedTurns,
      },
    })}`,
  );
  return lines;
}

function renderSurfaceLines(
  surface: ModelRuntimeSurfaceMetric,
  locale?: string,
): string {
  const i18n = getI18nService();
  const providers = surface.providers.join(',')
    || i18n.t('diagnostics.modelRuntime.notAvailable', { locale });
  return i18n.t('diagnostics.modelRuntime.surfaceEntry', {
    locale,
    vars: {
      surface: surface.surface,
      attempts: surface.attempts,
      fallbacks: surface.fallbackAttempts,
      providers,
    },
  });
}

/**
 * Renders the operator report for `zavorth doctor model-runtime`.
 * Every line resolves through the localization catalogs; the JSON snapshot
 * stays machine-readable and unchanged.
 */
export function renderModelRuntimeDiagnosticsReport(
  snapshot: ModelRuntimeSnapshot,
  options: ModelRuntimeDiagnosticsReportOptions = {},
): string {
  const i18n = getI18nService();
  const locale = options.locale;
  const lines = [
    i18n.t('diagnostics.modelRuntime.title', { locale }),
    i18n.t('diagnostics.modelRuntime.engine', {
      locale,
      vars: {
        instanceId: snapshot.engine.instanceId,
        contractVersion: snapshot.engine.canonicalContractVersion,
      },
    }),
    i18n.t('diagnostics.modelRuntime.preferredProvider', {
      locale,
      vars: {
        provider: snapshot.engine.preferredProvider
          ?? snapshot.engine.preferredProviderError
          ?? i18n.t('diagnostics.modelRuntime.none', { locale }),
      },
    }),
    '',
    i18n.t('diagnostics.modelRuntime.route', { locale }),
    ...renderRoute(snapshot, locale),
    `  ${renderCatalogHealth(snapshot, locale)}`,
    renderPricingLine(snapshot, locale),
  ];

  lines.push('', i18n.t('diagnostics.modelRuntime.providerPlugins', { locale }));
  if (snapshot.providerPlugins.length === 0) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.noneRegistered', { locale })}`);
  } else {
    for (const plugin of snapshot.providerPlugins) {
      const credential = plugin.credentialRef
        || i18n.t('diagnostics.modelRuntime.none', { locale });
      lines.push(`  ${i18n.t('diagnostics.modelRuntime.pluginEntry', {
        locale,
        vars: {
          id: plugin.id,
          label: plugin.label,
          protocol: plugin.protocol,
          credential,
        },
      })}`);
    }
  }

  lines.push('', i18n.t('diagnostics.modelRuntime.circuitBreakers', { locale }));
  if (snapshot.circuitBreakers.length === 0) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.noneRecorded', { locale })}`);
  } else {
    for (const breaker of snapshot.circuitBreakers) {
      lines.push(`  ${i18n.t('diagnostics.modelRuntime.breakerEntry', {
        locale,
        vars: {
          provider: breaker.providerName,
          state: breaker.state,
          failures: breaker.failureCount,
        },
      })}`);
    }
  }

  const fabric = snapshot.fabricResilience;
  lines.push('', i18n.t('diagnostics.modelRuntime.fabricResilience', { locale }));
  lines.push(`  ${i18n.t('diagnostics.modelRuntime.fabricCounts', {
    locale,
    vars: {
      transitions: fabric.counts.transitions,
      proposed: fabric.counts.failoverProposed,
      unavailable: fabric.counts.failoverUnavailable,
      advisory: fabric.counts.routingAdvisory,
    },
  })}`);
  if (fabric.recent.length === 0) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.noEventsYet', { locale })}`);
  } else {
    for (const event of fabric.recent) {
      lines.push(`  ${renderFabricResilienceEvent(event, locale)}`);
    }
  }

  lines.push(
    '',
    i18n.t('diagnostics.modelRuntime.telemetry', {
      locale,
      vars: {
        attempts: snapshot.telemetry.totalAttempts,
        succeeded: snapshot.telemetry.succeeded,
        failed: snapshot.telemetry.failed,
        rate: (snapshot.telemetry.fallbackRate * 100).toFixed(1),
      },
    }),
    i18n.t('diagnostics.modelRuntime.surfaces', { locale }),
  );
  if (snapshot.surfaces.length === 0) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.noAttemptsYet', { locale })}`);
  } else {
    for (const surface of snapshot.surfaces) {
      lines.push(`  ${renderSurfaceLines(surface, locale)}`);
    }
  }

  lines.push('', i18n.t('diagnostics.modelRuntime.contextPressure', { locale }));
  if (snapshot.contextPressure.length === 0) {
    lines.push(`  ${i18n.t('diagnostics.modelRuntime.noTurnsYet', { locale })}`);
  } else {
    for (const pressure of snapshot.contextPressure) {
      const compaction = pressure.compactionRecommended
        ? i18n.t('diagnostics.modelRuntime.compactionRecommended', { locale })
        : '';
      lines.push(`  ${i18n.t('diagnostics.modelRuntime.contextPressureEntry', {
        locale,
        vars: {
          session: pressure.sessionId,
          model: pressure.modelId,
          tier: pressure.pressureTier,
          utilization: (pressure.utilizationRatio * 100).toFixed(1),
          compaction,
        },
      })}`);
    }
  }

  lines.push('', ...renderSessionJournalLines(snapshot, locale));

  return `${lines.join('\n')}\n`;
}
