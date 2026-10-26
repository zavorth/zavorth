/**
 * Unified failure classifier (hardening phase U1).
 *
 * Converges the three historical error taxonomies into the single
 * presentation taxon `{ class, code }`:
 *
 *  Chain (first match wins):
 *   1. `RuntimeModelFailureError` (or a `RuntimeModelFailure` provided
 *      directly) — the canonical runtime taxonomy already classified it.
 *   2. `ProviderErrorDetails.category` carried on the error, mapped through
 *      `PROVIDER_FAILURE_TAXON_MAP` (provider adapter taxonomy).
 *   3. Structural HTTP status (401/403/404/402/429/5xx/other 4xx).
 *   4. LAST RESORT: operational substring heuristics (moved here from
 *      `classifyZavorthFailureKind` in the CLI; the CLI now delegates to
 *      `operationalKindFromMessage`). Heuristics stay English — the OUTPUT is
 *      translated, never the heuristic.
 *
 * Severity / retryable / recovery guidance is a pure per-taxon table aligned
 * with `RuntimeFailurePolicy`'s retryable set (rate_limited,
 * provider_unavailable, network).
 *
 * LEI ZERO: no field may ever carry a secret value. `rawCapped` is redacted
 * with the shared redaction utilities before it is returned, and live secret
 * candidates (explicit or resolved from `apiKeyEnv`) are masked as well — the
 * values are used only to mask, never printed.
 */
import { randomBytes } from 'node:crypto';

import {
  RuntimeModelFailureError,
  type RuntimeFailureClass,
  type RuntimeModelFailure,
} from '../../../../contracts/runtime/model/RuntimeFailureTaxonomy.js';
import {
  FAILURE_PRESENTATION_CONTRACT_VERSION,
  type FailurePresentation,
  type FailureRecoveryFlag,
  type PresentationFailureClass,
} from '../../../../contracts/surface/FailurePresentationContract.js';
import {
  PROVIDER_FAILURE_CATEGORIES,
  PROVIDER_FAILURE_TAXON_MAP,
  redactProviderSecrets,
  type ProviderFailureCategory,
} from '../../../providers/infrastructure/protocols/ProviderFailure.js';
import { redactSensitiveText } from '../../../../domain/security/SensitiveDataGuard.js';
import { collapseWhitespaceUnicode } from '../../../../i18n/caseInsensitiveReplace.js';
import { logger } from '../../../../logger.js';

/** Operational codes emitted under class 'operational'. Each is a distinct user situation. */
export type OperationalFailureCode =
  | 'missing_config'
  | 'runtime_not_running'
  | 'provider_not_configured'
  | 'permission_required'
  | 'policy_blocked'
  | 'invalid_workspace'
  | 'non_interactive_terminal'
  | 'unexpected';

export const OPERATIONAL_FAILURE_CODES: readonly OperationalFailureCode[] = [
  'missing_config',
  'runtime_not_running',
  'provider_not_configured',
  'permission_required',
  'policy_blocked',
  'invalid_workspace',
  'non_interactive_terminal',
  'unexpected',
];

/**
 * Heuristic kinds produced by {@link operationalKindFromMessage}. The CLI's
 * historical 'timeout' kind converges onto the runtime class `network`
 * (code 'timeout'), matching `PROVIDER_FAILURE_TAXON_MAP`'s timeout entry.
 */
export type OperationalHeuristicKind = OperationalFailureCode | 'timeout';

/**
 * Operational substring heuristics moved verbatim from the CLI's
 * `classifyZavorthFailureKind` (same token groups, same precedence). Pure:
 * lowercases its input, matches English tokens, returns one kind. The public
 * CLI function delegates here so the table exists exactly once.
 */
export function operationalKindFromMessage(message: string): OperationalHeuristicKind {
  const text = String(message ?? '').toLowerCase();
  const hasAny = (tokens: readonly string[]) => tokens.some((token) => text.includes(token));

  if (hasAny(['non-interactive', 'non interactive', 'tty', 'stdin', 'stdout', 'prompt'])) {
    return 'non_interactive_terminal';
  }
  if (hasAny(['timeout', 'timed out', 'etimedout'])) {
    return 'timeout';
  }
  if (hasAny(['policy', 'blocked', 'denied', 'not allowed', 'safety'])) {
    return 'policy_blocked';
  }
  if (hasAny(['permission', 'approval', 'required approval', 'eacces', 'eperm'])) {
    return 'permission_required';
  }
  if (hasAny(['provider', 'model', 'api key', 'apikey', 'credential', 'secret'])) {
    return 'provider_not_configured';
  }
  if (hasAny(['runtime', 'listener', 'port', 'econnrefused', 'connection refused', 'not running', 'zavorthcontrol', 'host'])) {
    return 'runtime_not_running';
  }
  if (hasAny(['workspace', 'project root', 'invalid cwd', 'outside root', 'enoent'])) {
    return 'invalid_workspace';
  }
  if (hasAny(['config', 'missing', 'env', '.env', 'not configured'])) {
    return 'missing_config';
  }

  return 'unexpected';
}

const OPERATIONAL_TAXON_BY_KIND: Readonly<
  Record<OperationalHeuristicKind, { class: PresentationFailureClass; code: string }>
> = {
  missing_config: { class: 'operational', code: 'missing_config' },
  runtime_not_running: { class: 'operational', code: 'runtime_not_running' },
  provider_not_configured: { class: 'operational', code: 'provider_not_configured' },
  permission_required: { class: 'operational', code: 'permission_required' },
  policy_blocked: { class: 'operational', code: 'policy_blocked' },
  invalid_workspace: { class: 'operational', code: 'invalid_workspace' },
  non_interactive_terminal: { class: 'operational', code: 'non_interactive_terminal' },
  unexpected: { class: 'operational', code: 'unexpected' },
  // The CLI 'timeout' kind converges onto the runtime network class, exactly
  // like provider timeout errors do.
  timeout: { class: 'network', code: 'timeout' },
};

/** Default presentation code per runtime class when no finer signal exists. */
export const RUNTIME_FAILURE_DEFAULT_CODE: Readonly<Record<RuntimeFailureClass, string>> = {
  authentication: 'auth',
  authorization: 'authorization',
  not_found: 'model_not_found',
  rate_limited: 'rate_limit',
  invalid_request: 'invalid_request',
  provider_unavailable: 'overloaded',
  network: 'network',
  malformed_response: 'malformed_response',
  aborted: 'aborted',
  unknown: 'unknown',
};

type FailurePresentationPolicy = {
  severity: FailurePresentation['severity'];
  retryable: boolean;
  recovery: readonly FailureRecoveryFlag[];
};

/**
 * Base guidance per runtime class, aligned with `RuntimeFailurePolicy`:
 * retryable classes are exactly rate_limited / provider_unavailable / network
 * (plus malformed_response, retryable per phase U1 spec — a broken reply is
 * transient). Credential failures are blocked and never silently switched.
 */
const CLASS_POLICY: Readonly<Record<RuntimeFailureClass, FailurePresentationPolicy>> = {
  authentication: { severity: 'blocked', retryable: false, recovery: ['runSetup', 'checkConfig'] },
  authorization: { severity: 'blocked', retryable: false, recovery: ['runSetup', 'checkConfig'] },
  not_found: { severity: 'blocked', retryable: false, recovery: ['switchProvider', 'checkConfig'] },
  rate_limited: { severity: 'recoverable', retryable: true, recovery: ['retry'] },
  invalid_request: { severity: 'blocked', retryable: false, recovery: ['editMessage'] },
  provider_unavailable: {
    severity: 'recoverable',
    retryable: true,
    recovery: ['retry', 'switchProvider', 'runDoctor'],
  },
  network: { severity: 'recoverable', retryable: true, recovery: ['retry'] },
  malformed_response: { severity: 'error', retryable: true, recovery: ['retry'] },
  // Caller aborts are recoverable by construction: send the request again.
  aborted: { severity: 'recoverable', retryable: true, recovery: ['retry'] },
  unknown: { severity: 'error', retryable: false, recovery: ['runDoctor'] },
};

const OPERATIONAL_CLASS_POLICY: FailurePresentationPolicy = {
  severity: 'error',
  retryable: false,
  recovery: ['runDoctor'],
};

/** Per-code guidance overrides where the situation differs from the class default. */
const CODE_POLICY: Readonly<Record<string, FailurePresentationPolicy>> = {
  // Billing quota is exhausted: retrying reproduces it until the account is topped up.
  'rate_limited/quota_exhausted': {
    severity: 'recoverable',
    retryable: false,
    recovery: ['topUpBilling', 'switchProvider'],
  },
  'operational/missing_config': { severity: 'blocked', retryable: false, recovery: ['runSetup', 'checkConfig'] },
  'operational/runtime_not_running': { severity: 'blocked', retryable: false, recovery: ['runDoctor'] },
  'operational/provider_not_configured': {
    severity: 'blocked',
    retryable: false,
    recovery: ['runSetup', 'switchProvider'],
  },
  'operational/permission_required': { severity: 'blocked', retryable: false, recovery: ['checkConfig'] },
  'operational/policy_blocked': { severity: 'blocked', retryable: false, recovery: ['checkConfig'] },
  'operational/invalid_workspace': { severity: 'blocked', retryable: false, recovery: ['runSetup'] },
  'operational/non_interactive_terminal': { severity: 'blocked', retryable: false, recovery: ['runDoctor'] },
  'operational/unexpected': { severity: 'error', retryable: false, recovery: ['runDoctor'] },
};

/** Pure severity/retryable/recovery table lookup for a presentation taxon. */
export function failurePresentationPolicy(
  failureClass: PresentationFailureClass,
  code: string,
): FailurePresentationPolicy {
  const override = CODE_POLICY[`${failureClass}/${code}`];
  if (override) {
    return override;
  }
  if (failureClass === 'operational') {
    return OPERATIONAL_CLASS_POLICY;
  }
  return CLASS_POLICY[failureClass];
}

/**
 * Structural HTTP-status mapping, mirroring the canonical runtime classifier
 * (`classifyByStatus`) plus the U1 presentation refinement 402 →
 * rate_limited/quota_exhausted. 403 maps to `authorization` per the runtime
 * taxonomy's documented semantics, and remaining 4xx map to invalid_request.
 */
function taxonFromHttpStatus(httpStatus: number): { class: RuntimeFailureClass; code: string } {
  if (httpStatus === 401) return { class: 'authentication', code: 'auth' };
  if (httpStatus === 403) return { class: 'authorization', code: 'authorization' };
  if (httpStatus === 402) return { class: 'rate_limited', code: 'quota_exhausted' };
  if (httpStatus === 404) return { class: 'not_found', code: 'model_not_found' };
  if (httpStatus === 429) return { class: 'rate_limited', code: 'rate_limit' };
  if (httpStatus >= 500) return { class: 'provider_unavailable', code: 'overloaded' };
  if (httpStatus >= 400) return { class: 'invalid_request', code: 'invalid_request' };
  return { class: 'unknown', code: 'unknown' };
}

function providerCategoryFromError(error: unknown): ProviderFailureCategory | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const category = (error as { category?: unknown }).category;
  return typeof category === 'string' && (PROVIDER_FAILURE_CATEGORIES as readonly string[]).includes(category)
    ? (category as ProviderFailureCategory)
    : undefined;
}

function httpStatusFromError(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { status?: unknown; statusCode?: unknown };
  for (const candidate of [record.status, record.statusCode]) {
    const parsed = typeof candidate === 'number' ? candidate : Number(candidate);
    if (Number.isInteger(parsed) && parsed >= 400 && parsed < 600) {
      return parsed;
    }
  }
  return undefined;
}

function retryAfterMsFromError(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const raw = (error as { retryAfter?: unknown; retryAfterMs?: unknown }).retryAfterMs
    ?? (error as { retryAfter?: unknown }).retryAfter;
  if (raw === undefined) {
    return undefined;
  }
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9]/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : undefined;
}

function messageFromError(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || '';
  }
  if (!error) {
    return '';
  }
  if (typeof error === 'string') {
    return error;
  }
  return String((error as { message?: unknown })?.message ?? error);
}

const RAW_CAP_MAX_LENGTH = 300;

function capRawLine(rawMessage: string, secretCandidates: readonly string[]): string | undefined {
  // Redact first (belt: formats + explicit live values), then take the first
  // line, then cap — a cap can never resurrect or truncate-open a secret.
  let text = redactSensitiveText(rawMessage);
  text = redactProviderSecrets(text, secretCandidates);
  const firstLine = collapseWhitespaceUnicode(text.split(/\r\n|\r|\n/)[0] ?? '').trim();
  if (!firstLine) {
    return undefined;
  }
  return firstLine.length > RAW_CAP_MAX_LENGTH ? firstLine.slice(0, RAW_CAP_MAX_LENGTH) : firstLine;
}

function secretCandidatesFor(input: FailurePresentationClassificationInput): string[] {
  const candidates = [...(input.secretCandidates ?? [])];
  if (input.apiKeyEnv) {
    // LEI ZERO: the value is only ever used to mask itself out of surfaced
    // text; it is never printed, logged, or stored.
    const liveValue = process.env[input.apiKeyEnv];
    if (liveValue) {
      candidates.push(liveValue);
    }
  }
  return candidates;
}

function failureReference(): string {
  return `err_${randomBytes(4).toString('hex')}`;
}

/**
 * Classification input. Provide whichever signals exist; the chain resolves
 * them in order. `secretCandidates` is a U1 extension mirroring
 * `redactProviderSecrets`' candidates API: extra live secret values to mask
 * out of surfaced text (values are only ever used for masking, never printed).
 *
 * `failureClass` and `operationalCode` are explicit situation signals for
 * callers that already know what went wrong (U5). They sit below the
 * canonical runtime failure in the chain, so the engine stays authoritative,
 * and above the message heuristics, so a caller never has to encode the
 * situation as English wording for the heuristic to guess it back.
 */
export type FailurePresentationClassificationInput = {
  error?: unknown;
  failure?: RuntimeModelFailure;
  /** Detail of the failure when the caller has no Error object to carry it. */
  message?: string;
  /** Runtime failure class already decided by the canonical classifier. */
  failureClass?: RuntimeFailureClass;
  /** Operational situation already known by the caller. */
  operationalCode?: OperationalFailureCode;
  httpStatus?: number;
  providerLabel?: string;
  apiKeyEnv?: string;
  secretCandidates?: readonly string[];
};

/**
 * Classify any error shape into the unified `FailurePresentation` wire
 * contract. Deterministic and side-effect-free except for one sanitized log
 * line under the generated `reference`.
 */
export function classifyFailurePresentation(
  input: FailurePresentationClassificationInput = {},
): FailurePresentation {
  const failure = input.failure
    ?? (input.error instanceof RuntimeModelFailureError ? input.error.failure : undefined);
  const error = input.error;
  const rawMessage = failure?.message || input.message || messageFromError(error);
  const secretCandidates = secretCandidatesFor(input);

  const taxon = resolveTaxon(input, failure, error, rawMessage);
  const policy = failurePresentationPolicy(taxon.class, taxon.code);

  const presentation: FailurePresentation = {
    contractVersion: FAILURE_PRESENTATION_CONTRACT_VERSION,
    taxon: { class: taxon.class, code: taxon.code },
    severity: policy.severity,
    retryable: policy.retryable,
    recovery: [...policy.recovery],
    ...(input.providerLabel ?? failure?.providerId
      ? { providerLabel: input.providerLabel ?? failure?.providerId }
      : {}),
    ...(input.apiKeyEnv ? { apiKeyEnv: input.apiKeyEnv } : {}),
  };

  const resetsAt = resolveResetsAt(taxon.class, failure, error);
  if (resetsAt) {
    presentation.resetsAt = resetsAt;
  }

  const rawCapped = capRawLine(rawMessage, secretCandidates);
  if (rawCapped) {
    presentation.rawCapped = rawCapped;
    presentation.reference = failureReference();
    // One sanitized log line under the reference, for support correlation.
    logger.child('failure-presentation').warn(`[${presentation.reference}] ${rawCapped}`);
  }

  return presentation;
}

function resolveTaxon(
  input: FailurePresentationClassificationInput,
  failure: RuntimeModelFailure | undefined,
  error: unknown,
  rawMessage: string,
): { class: PresentationFailureClass; code: string } {
  // (1) Canonical runtime failure — class already decided; code derived.
  if (failure) {
    return taxonFromFailureClass(failure.failureClass, failure.httpStatus, rawMessage);
  }

  // (2) Explicit runtime class (U5): the caller already classified it.
  if (input.failureClass) {
    const httpStatus = input.httpStatus ?? httpStatusFromError(error);
    return taxonFromFailureClass(input.failureClass, httpStatus, rawMessage);
  }

  // (3) Provider adapter category carried on the error.
  const category = providerCategoryFromError(error);
  if (category) {
    return { ...PROVIDER_FAILURE_TAXON_MAP[category] };
  }

  // (4) Structural HTTP status.
  const httpStatus = input.httpStatus ?? httpStatusFromError(error);
  if (httpStatus !== undefined) {
    return taxonFromHttpStatus(httpStatus);
  }

  // (5) Explicit operational situation (U5): the caller knows the situation.
  if (input.operationalCode) {
    return { class: 'operational', code: input.operationalCode };
  }

  // (6) LAST RESORT: operational heuristics (English tokens, output translated).
  const kind = operationalKindFromMessage(rawMessage);
  return { ...OPERATIONAL_TAXON_BY_KIND[kind] };
}

/**
 * Taxon for a runtime failure class the canonical classifier already
 * decided. The 402 refinement and the network/timeout refinement are
 * presentation-only: the engine stays the sole retry/fallback authority.
 */
function taxonFromFailureClass(
  failureClass: RuntimeFailureClass,
  httpStatus: number | undefined,
  rawMessage: string,
): { class: PresentationFailureClass; code: string } {
  if (httpStatus === 402) {
    // A billing 402 means the plan is out of quota regardless of which class
    // the canonical classifier picked (it maps 402 → invalid_request), so a
    // live-runtime 402 must present the same quota guidance as a raw one.
    return { class: 'rate_limited', code: 'quota_exhausted' };
  }
  if (failureClass === 'network' && operationalKindFromMessage(rawMessage) === 'timeout') {
    return { class: 'network', code: 'timeout' };
  }
  return { class: failureClass, code: RUNTIME_FAILURE_DEFAULT_CODE[failureClass] };
}

function resolveResetsAt(
  failureClass: PresentationFailureClass,
  failure: RuntimeModelFailure | undefined,
  error: unknown,
): string | undefined {
  if (failureClass !== 'rate_limited') {
    return undefined;
  }
  const retryAfterMs = failure?.retryAfterMs ?? retryAfterMsFromError(error);
  if (retryAfterMs === undefined || !Number.isFinite(retryAfterMs) || retryAfterMs < 0) {
    return undefined;
  }
  return new Date(Date.now() + retryAfterMs).toISOString();
}
