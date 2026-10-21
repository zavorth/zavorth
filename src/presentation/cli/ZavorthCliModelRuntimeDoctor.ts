/**
 * `zavorth doctor model-runtime` — operator-facing runtime diagnostics
 * Prints the secret-free snapshot
 * of the canonical model runtime: route, capabilities, circuit breakers,
 * telemetry and per-surface connectivity. Exits non-zero when the canonical
 * route cannot be resolved, so it is usable in production smoke checks.
 */

import { ModelRuntimeDiagnosticsService } from '../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import type { ModelRuntimeFailureRenderer } from '../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import { buildZavorthCliFailureReport } from './ZavorthCliFailureReport.js';
import type { RuntimeRouteInput } from '../../contracts/runtime/model/index.js';

/**
 * Renders a diagnosed route failure through the unified failure
 * presentation: the operator reads the same explanation every other surface
 * shows, in their own language, with the actionable command attached.
 */
const renderUnifiedFailure: ModelRuntimeFailureRenderer = (failure) => {
  const report = buildZavorthCliFailureReport({
    message: failure.message,
    failureClass: failure.failureClass,
  });
  return report.lines.map((line) => `  ${line}`);
};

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
  diagnostics: ModelRuntimeDiagnosticsService = new ModelRuntimeDiagnosticsService({
    failureRenderer: renderUnifiedFailure,
  }),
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
