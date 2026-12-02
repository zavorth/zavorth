/**
 * `zavorth doctor model-runtime` — operator-facing runtime diagnostics
 * Prints the secret-free snapshot
 * of the canonical model runtime: route, capabilities, circuit breakers,
 * telemetry and per-surface connectivity. Exits non-zero when the canonical
 * route cannot be resolved, so it is usable in production smoke checks.
 */

import { ModelRuntimeDiagnosticsService } from '../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import { resolveSessionDiagnostics } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalDiagnosticsAdapter.js';
import { renderModelRuntimeDiagnosticsReport } from './doctor/ModelRuntimeDiagnosticsReport.js';
import type { RuntimeRouteInput } from '../../contracts/runtime/model/index.js';
import { resolveTokenPricingPort } from '../../domain/governance/pricing/TokenPricingRuntime.js';

function parseProviderModel(args: string[]): RuntimeRouteInput | undefined {
  const providerIndex = args.indexOf('--provider');
  const modelIndex = args.indexOf('--model');
  if (providerIndex < 0 && modelIndex < 0) {
    return undefined;
  }
  return {
    ...(providerIndex >= 0 && args[providerIndex + 1] ? { providerName: args[providerIndex + 1] } : {}),
    ...(modelIndex >= 0 && args[modelIndex + 1] ? { modelName: args[modelIndex + 1] } : {}),
  };
}

/**
 * Prints the secret-free snapshot of the canonical model runtime: route,
 * capabilities, circuit breakers, telemetry and per-surface connectivity.
 * The report text is composed by the presentation layer, so it reads in the
 * operator's language and explains route failures through the unified
 * failure presentation.
 */
export function runModelRuntimeDoctor(
  rawArgs: string[] = [],
  diagnostics: ModelRuntimeDiagnosticsService = new ModelRuntimeDiagnosticsService({
    sessionDiagnostics: resolveSessionDiagnostics(),
    tokenPricing: resolveTokenPricingPort(),
  }),
): number {
  const json = rawArgs.includes('--json');
  const input = parseProviderModel(rawArgs);
  const snapshot = diagnostics.snapshot(input);

  if (json) {
    console.log(JSON.stringify(snapshot, null, 2));
  } else {
    console.log(renderModelRuntimeDiagnosticsReport(snapshot));
  }
  return diagnostics.describeRoute(input).ok ? 0 : 1;
}

export function formatModelRuntimeDoctorHelp(): string {
  return [
    'zavorth doctor model-runtime — canonical runtime diagnostics (secret-free)',
    '',
    'Usage:',
    '  zavorth doctor model-runtime [--json]',
    '  zavorth doctor model-runtime --provider <name> [--model <id>]',
    '',
    'Shows engine identity, canonical route (provider/model/protocol/endpoint,',
    'credential ref, capabilities + evidence), circuit breakers, telemetry and',
    'per-surface connectivity. Exit code 1 when the route is unresolvable.',
  ].join('\n');
}
