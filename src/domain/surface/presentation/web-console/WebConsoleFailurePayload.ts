/**
 * Web-console failure payload (hardening phase U3).
 *
 * Builds the wire payload the web-console sends when a request fails. The
 * server classifies the failure through the unified failure-presentation core
 * and composes the localized copy; the browser script only renders it. This
 * keeps one source of truth for failure copy across every surface and every
 * locale, and keeps raw `error.message` out of the browser.
 *
 * The payload carries the composed copy (already localized) plus the
 * descriptor metadata, so the renderer needs no catalog access:
 *
 *   { ok: false, error, presentation }
 *
 * LEI ZERO: `error` carries a short redacted summary; the descriptor's
 * `rawCapped` detail never crosses the wire. `apiKeyEnv` carries an
 * environment variable NAME only.
 */

import { classifyFailurePresentation } from '../../application/failure-presentation/classifyFailurePresentation.js';
import {
  composeFailurePresentation,
  composeResetsAtLine,
} from '../../application/failure-presentation/FailurePresentationService.js';
import type { FailurePresentation } from '../../../../contracts/surface/FailurePresentationContract.js';
export const WEB_CONSOLE_FAILURE_PRESENTATION_VERSION = 'failure-presentation/v1' as const;

/**
 * Failure descriptor as the web-console receives it: composed copy plus the
 * metadata a renderer needs to label and correlate the failure.
 */
export type WebConsoleFailurePresentation = {
  version: typeof WEB_CONSOLE_FAILURE_PRESENTATION_VERSION;
  taxon: { class: string; code: string };
  severity: string;
  retryable: boolean;
  whatHappened: string;
  likelyCause: string;
  nextStep: string;
  tryCommands: string[];
  /** Humanized reset line, or null when the failure carries no reset time. */
  resetsAt: string | null;
  /** Correlation id for support, or null when the failure carries none. */
  reference: string | null;
};

/**
 * Error payload the web-console returns for a failed request.
 */
export type WebConsoleFailurePayload = {
  ok: false;
  /** Short redacted summary; the composed copy carries the full explanation. */
  error: string;
  presentation: WebConsoleFailurePresentation;
};

/**
 * Compose the web-console failure payload from an error-like value.
 *
 * @param error   The failure to explain (Error, structured failure, or a
 *                message string).
 * @param options Optional provider label, environment variable NAME and
 *                HTTP status used to classify the failure.
 */
export function buildWebConsoleFailurePayload(
  error: unknown,
  options: {
    providerLabel?: string | null;
    apiKeyEnv?: string | null;
    httpStatus?: number | null;
  } = {},
): WebConsoleFailurePayload {
  const presentation = classifyFailurePresentation({
    error,
    providerLabel: options.providerLabel ?? undefined,
    apiKeyEnv: options.apiKeyEnv ?? undefined,
    httpStatus: options.httpStatus ?? undefined,
  });

  return {
    ok: false,
    error: buildFailureSummary(presentation),
    presentation: buildFailurePresentationPayload(presentation),
  };
}

/**
 * Project a unified failure descriptor into the web-console wire shape.
 */
export function buildFailurePresentationPayload(
  presentation: FailurePresentation,
): WebConsoleFailurePresentation {
  const composed = composeFailurePresentation(presentation);
  const resetsAtLine = composeResetsAtLine(presentation);

  return {
    version: WEB_CONSOLE_FAILURE_PRESENTATION_VERSION,
    taxon: { ...presentation.taxon },
    severity: presentation.severity,
    retryable: presentation.retryable,
    whatHappened: composed.whatHappened,
    likelyCause: composed.likelyCause,
    nextStep: composed.nextStep,
    tryCommands: [...composed.tryCommands],
    resetsAt: resetsAtLine,
    reference: presentation.reference ?? null,
  };
}

/**
 * Short one-line summary of the failure for logs and `error` fields. Never
 * carries the raw error message: the redacted detail lives in the composed
 * copy, and the raw text stays on the server.
 */
function buildFailureSummary(presentation: FailurePresentation): string {
  const { class: failureClass, code } = presentation.taxon;
  return `${failureClass}/${code}`;
}
