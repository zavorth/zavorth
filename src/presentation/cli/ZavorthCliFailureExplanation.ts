import {
  ZAVORTH_CLI_BRAND_NAME,
  formatZavorthMascotBlock,
} from './ZavorthCliMascot.js';
import { collapseWhitespaceUnicode } from '../../i18n/caseInsensitiveReplace.js';
import { paintCliTone } from './ZavorthCliVisualTheme.js';
import { redactSecretValue } from '../../domain/security/SecretRedactionService.js';
import { loadObservabilityYaml, resolveDebugFlag } from '../../shared/config/observabilityGate.js';
import {
  classifyFailurePresentation,
  operationalKindFromMessage,
  type OperationalHeuristicKind,
} from '../../domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { composeFailurePresentation } from '../../domain/surface/application/failure-presentation/FailurePresentationService.js';
import { envString } from '@zavorth/config/runtimeEnv';
import type {
  FailurePresentation,
} from '../../contracts/surface/FailurePresentationContract.js';

export type ZavorthFailureKind =
  | 'missing-config'
  | 'runtime-not-running'
  | 'provider-not-configured'
  | 'permission-required'
  | 'policy-blocked'
  | 'timeout'
  | 'invalid-workspace'
  | 'non-interactive-terminal'
  | 'unexpected-error';

export type ZavorthFailureSeverity = 'recoverable' | 'blocked' | 'error';

export type ZavorthFailureExplanationInput = {
  kind?: ZavorthFailureKind | null;
  severity?: ZavorthFailureSeverity | null;
  error?: unknown;
  /**
   * Pre-built unified failure-presentation descriptor. When absent, one is
   * classified from `error` (real signals first: runtime failure class,
   * provider adapter category, HTTP status — raw messages are the last
   * resort, phase U2 gate finding L5).
   */
  presentation?: FailurePresentation | null;
  whatHappened?: string | null;
  likelyCause?: string | null;
  nextStep?: string | null;
  tryCommand?: string | null;
  debug?: boolean | null;
};

export type ZavorthFailureExplanation = {
  nativeContract: 'ZavorthFailureExplanation/v1';
  kind: ZavorthFailureKind;
  severity: ZavorthFailureSeverity;
  title: 'Zavorth could not continue';
  whatHappened: string;
  likelyCause: string;
  nextStep: string;
  tryCommand: string;
  recoveryHub: 'zavorth doctor';
  stacktraceHiddenByDefault: true;
  debugDetail: string | null;
};

export type ZavorthFailureExplanationRenderOptions = {
  includeHeader?: boolean;
};

/**
 * The nine public CLI kinds, in the historical wire order. `allZavorthFailure
 * Kinds()` exposes this list; the wire (`ZavorthFailureExplanation/v1`) keeps
 * exactly these values.
 */
const ZAVORTH_FAILURE_KINDS: readonly ZavorthFailureKind[] = [
  'missing-config',
  'runtime-not-running',
  'provider-not-configured',
  'permission-required',
  'policy-blocked',
  'timeout',
  'invalid-workspace',
  'non-interactive-terminal',
  'unexpected-error',
];

/**
 * Historical per-kind severities, kept for callers that pass an explicit
 * `kind` (e.g. the GoRenderer) so their rendered output — including the
 * warning/danger tone keyed on severity — stays byte-identical while the
 * copy fields move to the descriptor. Derived kinds take the descriptor's
 * severity instead.
 */
const LEGACY_KIND_SEVERITY: Readonly<Record<ZavorthFailureKind, ZavorthFailureSeverity>> = {
  'missing-config': 'recoverable',
  'runtime-not-running': 'recoverable',
  'provider-not-configured': 'recoverable',
  'permission-required': 'blocked',
  'policy-blocked': 'blocked',
  'timeout': 'recoverable',
  'invalid-workspace': 'blocked',
  'non-interactive-terminal': 'recoverable',
  'unexpected-error': 'error',
};

/**
 * Descriptor taxon → CLI wire kind. Operational codes map one-to-one onto
 * their kebab-case kinds; the network/timeout taxon keeps the historical
 * 'timeout' kind; every other runtime class folds onto 'unexpected-error'
 * because the v1 wire carries exactly the nine kinds above — the precise
 * situation still reaches the user through the descriptor-composed copy.
 */
const CLI_FAILURE_KIND_BY_TAXON: Readonly<Record<string, ZavorthFailureKind>> = {
  missing_config: 'missing-config',
  runtime_not_running: 'runtime-not-running',
  provider_not_configured: 'provider-not-configured',
  permission_required: 'permission-required',
  policy_blocked: 'policy-blocked',
  invalid_workspace: 'invalid-workspace',
  non_interactive_terminal: 'non-interactive-terminal',
  unexpected: 'unexpected-error',
  timeout: 'timeout',
};

function cliFailureKindFromTaxon(taxon: FailurePresentation['taxon']): ZavorthFailureKind {
  return CLI_FAILURE_KIND_BY_TAXON[taxon.code] ?? 'unexpected-error';
}

export function allZavorthFailureKinds(): ZavorthFailureKind[] {
  return [...ZAVORTH_FAILURE_KINDS];
}

/**
 * Projection of the unified failure-presentation descriptor onto the
 * `ZavorthFailureExplanation/v1` wire (phase U2). The wire shape, its
 * constant fields and the GoRenderer output are unchanged: every copy
 * field now derives from the descriptor + composed copy instead of
 * hand-composed strings, while explicit input fields keep winning so
 * existing callers render byte-identically.
 *
 * No raw `error.message` reaches the user-facing fields — the message is
 * only a classification signal of last resort; copy comes from the
 * curated catalog (LEI ZERO: the classifier redacts before capping).
 */
export function buildZavorthFailureExplanation(
  input: ZavorthFailureExplanationInput = {},
): ZavorthFailureExplanation {
  const presentation = input.presentation ?? classifyFailurePresentation({ error: input.error });
  const composed = composeFailurePresentation(presentation);
  const explicitKind = input.kind ?? null;

  const kind = explicitKind ?? cliFailureKindFromTaxon(presentation.taxon);
  const severity = input.severity
    ?? (explicitKind ? LEGACY_KIND_SEVERITY[explicitKind] : presentation.severity);

  const debugEnabled = input.debug === true || resolveDebugFlag({ yamlValue: loadObservabilityYaml().debugFailures ?? null, envValue: envString('ZAVORTH_DEBUG_FAILURES') ?? null, envVar: 'ZAVORTH_DEBUG_FAILURES', yamlKey: 'debugFailures' }).enabled;

  return {
    nativeContract: 'ZavorthFailureExplanation/v1',
    kind,
    severity,
    title: 'Zavorth could not continue',
    whatHappened: cleanLine(input.whatHappened) || composed.whatHappened,
    likelyCause: cleanLine(input.likelyCause) || composed.likelyCause,
    nextStep: cleanLine(input.nextStep) || composed.nextStep,
    tryCommand: cleanLine(input.tryCommand) || composed.tryCommands[0] || 'zavorth doctor',
    recoveryHub: 'zavorth doctor',
    stacktraceHiddenByDefault: true,
    debugDetail: debugEnabled ? debugDetailFromError(input.error) : null,
  };
}

/**
 * Kebab-case view over the unified operational heuristic kinds. The
 * substring table itself now lives exactly once, in
 * `operationalKindFromMessage` (moved from this file in phase U1), so the
 * CLI kinds and the presentation taxons can never drift apart.
 */
const CLI_FAILURE_KIND_BY_OPERATIONAL_KIND: Readonly<Record<OperationalHeuristicKind, ZavorthFailureKind>> = {
  missing_config: 'missing-config',
  runtime_not_running: 'runtime-not-running',
  provider_not_configured: 'provider-not-configured',
  permission_required: 'permission-required',
  policy_blocked: 'policy-blocked',
  invalid_workspace: 'invalid-workspace',
  non_interactive_terminal: 'non-interactive-terminal',
  unexpected: 'unexpected-error',
  timeout: 'timeout',
};

export function classifyZavorthFailureKind(error: unknown): ZavorthFailureKind {
  // `operationalKindFromMessage` lowercases its input; the message is
  // redacted here before it can be reused anywhere else (LEI ZERO).
  const message = `${messageFromError(error)} ${errorCodeFrom(error)}`;
  return CLI_FAILURE_KIND_BY_OPERATIONAL_KIND[operationalKindFromMessage(message)];
}

export function renderZavorthFailureExplanation(
  explanation: ZavorthFailureExplanation,
  options: ZavorthFailureExplanationRenderOptions = {},
): string {
  const includeHeader = options.includeHeader !== false;
  const lines = [
    ...(includeHeader ? formatZavorthMascotBlock([
      paintCliTone(ZAVORTH_CLI_BRAND_NAME, 'brand'),
      paintCliTone('Failure explained', explanation.severity === 'blocked' ? 'warning' : 'danger'),
      paintCliTone(`Recovery hub: ${explanation.recoveryHub}`, 'muted'),
    ]) : []),
    ...(includeHeader ? [''] : []),
    paintCliTone(explanation.title, explanation.severity === 'blocked' ? 'warning' : 'danger'),
    `What happened: ${explanation.whatHappened}`,
    `Likely cause: ${explanation.likelyCause}`,
    `Next step: ${explanation.nextStep}`,
    `Try: ${explanation.tryCommand}`,
  ];

  if (explanation.debugDetail) {
    lines.push('', paintCliTone('Debug detail', 'muted'), explanation.debugDetail);
  }

  return lines.join('\n');
}

export function formatZavorthFailureExplanation(input: ZavorthFailureExplanationInput): string {
  return renderZavorthFailureExplanation(buildZavorthFailureExplanation(input));
}

function messageFromError(error: unknown): string {
  if (!error) {
    return '';
  }
  if (error instanceof Error) {
    return redactSensitiveText(error.message || error.name || '');
  }
  return redactSensitiveText(String(error));
}

function errorCodeFrom(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return '';
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
}

function debugDetailFromError(error: unknown): string | null {
  if (!error) {
    return null;
  }
  if (error instanceof Error) {
    return redactSensitiveText(error.stack || error.message || error.name || '');
  }
  return redactSensitiveText(String(error));
}

function cleanLine(value: string | null | undefined): string {
  return collapseWhitespaceUnicode(redactSensitiveText(String(value || ''))).trim();
}

function redactSensitiveText(value: string): string {
  return redactSecretValue(value);
}
