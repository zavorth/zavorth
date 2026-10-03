/**
 * `zavorth doctor model-runtime` — operator-facing runtime diagnostics
 * (Phase 11 of the runtime unification plan). Prints the secret-free snapshot
 * of the canonical model runtime: route, capabilities, circuit breakers,
 * telemetry and per-surface connectivity. Exits non-zero when the canonical
 * route cannot be resolved, so it is usable in production smoke checks.
 */

import { ModelRuntimeDiagnosticsService } from '../../services/llm/ModelRuntimeDiagnosticsService.js';
import type { RuntimeRouteInput } from '../../contracts/runtime/model/index.js';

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

export function runModelRuntimeDoctor(
  rawArgs: string[] = [],
  diagnostics: ModelRuntimeDiagnosticsService = new ModelRuntimeDiagnosticsService(),
): number {
  const json = rawArgs.includes('--json');
  const input = parseProviderModel(rawArgs);

  if (json) {
    console.log(JSON.stringify(diagnostics.snapshot(input), null, 2));
  } else {
    console.log(diagnostics.renderText(input));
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
