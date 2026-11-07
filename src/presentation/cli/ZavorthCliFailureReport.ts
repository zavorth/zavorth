/**
 * CLI failure report (hardening phase U2).
 *
 * The routing core behind `logCliError`: every CLI error is classified into
 * the unified `FailurePresentation` descriptor and composed into localized
 * copy (what happened / likely cause / next step / try commands). The raw
 * caller message never reaches the user-facing lines — it is only a
 * classification signal of last resort (LEI ZERO: the classifier redacts
 * before capping). When a structured failure is available it MUST be passed
 * through `error` so the classifier sees the real signals (runtime failure
 * class, provider adapter category, HTTP status) instead of guessing from
 * substrings — phase U2 gate finding L5.
 */
import { classifyFailurePresentation } from '../../domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import {
  composeFailurePresentation,
  composeResetsAtLine,
  failurePresentationLabel,
} from '../../domain/surface/application/failure-presentation/FailurePresentationService.js';
import type { FailurePresentation } from '../../contracts/surface/FailurePresentationContract.js';
import type { RuntimeFailureClass } from '../../contracts/runtime/model/RuntimeFailureTaxonomy.js';
import { loadObservabilityYaml, resolveDebugFlag } from '../../shared/config/observabilityGate.js';
import { envString } from '@zavorth/config/runtimeEnv';

export type ZavorthCliFailureReportInput = {
  /** Caller-provided message; classification fallback, never printed raw. */
  message: string;
  /**
   * Structured failure when one exists (`RuntimeModelFailureError`, or a
   * provider adapter error carrying `category`). Wins over `message` for
   * classification so the real signals drive the taxon.
   */
  error?: unknown;
  /**
   * Runtime failure class already decided by the canonical classifier
   * (U5: the model-runtime doctor knows it). Wins over the message
   * heuristics so the presented situation matches the diagnosed one.
   */
  failureClass?: RuntimeFailureClass;
  providerLabel?: string;
  /** Environment variable NAME only — never a secret value (LEI ZERO). */
  apiKeyEnv?: string;
  /** Locale to compose the copy in; defaults to the active i18n locale. */
  locale?: string;
  /** Explicit debug override for tests; otherwise the observability gate decides. */
  debug?: boolean | null;
};

/**
 * Optional structured signals accepted by the CLI error reporters
 * (`logCliError`). Same shape as the report input minus the message.
 */
export type ZavorthCliErrorLogOptions = Omit<ZavorthCliFailureReportInput, 'message'>;

export type ZavorthCliFailureReport = {
  /** The descriptor the lines below were projected from. */
  presentation: FailurePresentation;
  /** User-facing lines, already localized through the i18n facade. */
  lines: string[];
};

function resolveDebugEnabled(input: ZavorthCliFailureReportInput): boolean {
  return input.debug === true
    || resolveDebugFlag({
      yamlValue: loadObservabilityYaml().debugFailures ?? null,
      envValue: envString('ZAVORTH_DEBUG_FAILURES') ?? null,
      envVar: 'ZAVORTH_DEBUG_FAILURES',
      yamlKey: 'debugFailures',
    }).enabled;
}

/**
 * Classify + compose one CLI failure into its user-facing report lines:
 * the composed copy, the humanized rate-limit reset line when present,
 * the correlation `reference`, and — in debug mode only — the redacted
 * `rawCapped` details line.
 */
export function buildZavorthCliFailureReport(
  input: ZavorthCliFailureReportInput,
): ZavorthCliFailureReport {
  const error = input.error !== undefined && input.error !== null ? input.error : input.message;
  const presentation = classifyFailurePresentation({
    error,
    failureClass: input.failureClass,
    providerLabel: input.providerLabel,
    apiKeyEnv: input.apiKeyEnv,
  });
  const composed = composeFailurePresentation(presentation, { locale: input.locale });

  const lines = [
    `${failurePresentationLabel('whatHappened', { locale: input.locale })}: ${composed.whatHappened}`,
    `${failurePresentationLabel('likelyCause', { locale: input.locale })}: ${composed.likelyCause}`,
    `${failurePresentationLabel('nextStep', { locale: input.locale })}: ${composed.nextStep}`,
    ...(composed.tryCommands.length > 0
      ? [`${failurePresentationLabel('try', { locale: input.locale })}: ${composed.tryCommands.join(' | ')}`]
      : []),
  ];

  const resetsAtLine = composeResetsAtLine(presentation, { locale: input.locale });
  if (resetsAtLine) {
    lines.push(resetsAtLine);
  }

  if (presentation.reference) {
    lines.push(`Reference: ${presentation.reference}`);
  }

  // Debug mode keeps the historical diagnostics affordance: the redacted,
  // capped first line of the underlying error (never a raw message).
  if (resolveDebugEnabled(input) && composed.details) {
    lines.push(`${failurePresentationLabel('details', { locale: input.locale })}: ${composed.details}`);
  }

  return { presentation, lines };
}
