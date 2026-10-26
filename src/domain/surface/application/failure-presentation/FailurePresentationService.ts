/**
 * Deterministic copy service for the unified failure presentation (phase U1).
 *
 * Turns a `FailurePresentation` into human-facing copy exclusively through
 * the i18n facade — never by composing strings by hand. Copy keys derive
 * deterministically from the taxon, with a fixed fallback chain:
 *
 *   errors.presentation.<class>.<code>.<field>
 *     → errors.presentation.<class>.default.<field>   (code → class)
 *     → errors.presentation.unknown.default.<field>   (corrupted-catalog belt)
 *
 * Interpolation is closed: `{provider}` (the label, or the localized
 * `providerFallback` when no label exists), `{command}` (the first recovery
 * command, or 'zavorth doctor'), `{resetsAt}` (wire data; curated copy keeps
 * ISO timestamps out of prose on purpose). Redaction is applied to every
 * dynamic value that can reach a surface.
 *
 * LEI ZERO: `apiKeyEnv` carries an environment variable NAME only — never a
 * value. No secret is composed, printed, or stored by this service.
 */
import {
  RECOVERY_FLAG_COMMANDS,
  type FailurePresentation,
  type FailureRecoveryFlag,
} from '../../../../contracts/surface/FailurePresentationContract.js';
import type { SurfaceBlock } from '../../../../contracts/surface/SurfaceResponseContract.js';
import { getI18nService } from '../../../../i18n/index.js';
import { redactSensitiveText } from '../../../../domain/security/SensitiveDataGuard.js';

/** The failure-block member of the `SurfaceBlock` union. */
export type FailureSurfaceBlock = Extract<SurfaceBlock, { kind: 'failure' }>;

/**
 * Line-label keys for rendering a failure presentation (phase U2, gate
 * finding L4). Localized under `errors.presentation.labels.<field>`.
 */
export type FailurePresentationLabelField =
  | 'whatHappened'
  | 'likelyCause'
  | 'nextStep'
  | 'try'
  | 'details'
  | 'resetsAt';

/** English belt when the labels key is missing from every catalog. */
const LABEL_BELT: Readonly<Record<FailurePresentationLabelField, string>> = {
  whatHappened: 'What happened',
  likelyCause: 'Likely cause',
  nextStep: 'Next step',
  try: 'Try',
  details: 'Details',
  resetsAt: 'Limit resets at {resetsAt} (in {until})',
};

/**
 * Resolve one line label through the i18n facade. Pure: reads the facade
 * with the ambient (or explicitly requested) locale and never mutates it.
 */
export function failurePresentationLabel(
  field: FailurePresentationLabelField,
  options: { locale?: string } = {},
): string {
  const i18n = getI18nService();
  return i18n.t(`errors.presentation.labels.${field}`, {
    locale: options.locale,
    fallback: LABEL_BELT[field],
  });
}

/**
 * Interpolation belt (phase U2, gate finding L7): every value fed into a
 * `{placeholder}` must be free of `{`/`}` so a label like 'Evil {command} Co'
 * can never be re-substituted by a later interpolation pass, and must be
 * redacted so a provider label carrying a live secret value is masked
 * before it can reach any surface.
 */
function closeInterpolationValue(value: string, options: { redact?: boolean } = {}): string {
  const redacted = options.redact ? redactSensitiveText(value) : String(value ?? '');
  return redacted.replaceAll('{', '').replaceAll('}', '');
}

/** Humanized pieces of a reset timestamp, e.g. clock '14:32', window '1h 05m'. */
export type HumanizedResetsAt = {
  /** Local clock time of the reset moment, 24h zero-padded 'HH:mm'. */
  clockTime: string;
  /** Compact remaining window: '2d 03h', '1h 05m' or '45m' ('0m' when past). */
  until: string;
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Humanize a reset timestamp for rendering (phase U2, gate finding L3):
 * 'Limit resets at 14:32 (in 1h 05m)' instead of a raw ISO string.
 * Deterministic given a fixed `now` (clock time uses the process timezone;
 * the remaining window is pure arithmetic on the delta). Returns null when
 * the timestamp cannot be parsed — curated copy then stays ISO-free.
 */
export function humanizeResetsAt(resetsAt: string, now: Date = new Date()): HumanizedResetsAt | null {
  const target = new Date(resetsAt);
  if (Number.isNaN(target.getTime())) {
    return null;
  }
  const clockTime = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
  const totalMinutes = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const until = days >= 1
    ? `${days}d ${pad2(hours)}h`
    : hours >= 1
      ? `${hours}h ${pad2(minutes)}m`
      : `${minutes}m`;
  return { clockTime, until };
}

/**
 * Compose the localized 'Limit resets at …' line for a presentation, or
 * null when no parseable `resetsAt` exists. Template + values both resolve
 * through the i18n facade; interpolated values pass the closed-value belt.
 */
export function composeResetsAtLine(
  presentation: FailurePresentation,
  options: { locale?: string; now?: Date } = {},
): string | null {
  if (!presentation.resetsAt) {
    return null;
  }
  const humanized = humanizeResetsAt(presentation.resetsAt, options.now ?? new Date());
  if (!humanized) {
    return null;
  }
  const vars = {
    resetsAt: closeInterpolationValue(humanized.clockTime),
    until: closeInterpolationValue(humanized.until),
  };
  const i18n = getI18nService();
  return i18n.t('errors.presentation.labels.resetsAt', {
    locale: options.locale,
    vars,
    fallback: `Limit resets at ${vars.resetsAt} (in ${vars.until})`,
  });
}

/** Localized, render-ready copy for one failure presentation. */
export type ComposedFailurePresentation = {
  whatHappened: string;
  likelyCause: string;
  nextStep: string;
  /** Real CLI commands for the recovery flags that have a fixed command. */
  tryCommands: string[];
  /** Redacted first line of the underlying error, when one exists. */
  details?: string;
};

export type ComposeFailurePresentationOptions = {
  locale?: string;
};

/** Sentinel the facade returns when a catalog key does not resolve. */
const MISSING_COPY = '\u0000__missing__';

/** Last-resort English copy if even the unknown.default catalog entry is gone. */
const BROKEN_CATALOG_BELT: Readonly<Record<FailureCopyField, string>> = {
  whatHappened: 'The action stopped because of a failure.',
  likelyCause: 'The cause could not be determined.',
  nextStep: 'Run zavorth doctor to diagnose the local setup.',
};

type FailureCopyField = 'whatHappened' | 'likelyCause' | 'nextStep';

/**
 * Pure mapping of recovery flags onto the real CLI commands, in recovery
 * order, deduplicated. Affordance-only flags (retry, editMessage,
 * topUpBilling) contribute no command on purpose.
 */
export function failureTryCommands(presentation: FailurePresentation): string[] {
  const seen = new Set<string>();
  const commands: string[] = [];
  for (const flag of presentation.recovery as readonly FailureRecoveryFlag[]) {
    const command = RECOVERY_FLAG_COMMANDS[flag];
    if (command && !seen.has(command)) {
      seen.add(command);
      commands.push(command);
    }
  }
  return commands;
}

function copyField(
  failureClass: string,
  code: string,
  field: FailureCopyField,
  locale: string | undefined,
  vars: Record<string, string>,
): string {
  const i18n = getI18nService();
  const candidates = [
    `errors.presentation.${failureClass}.${code}.${field}`,
    `errors.presentation.${failureClass}.default.${field}`,
    `errors.presentation.unknown.default.${field}`,
  ];
  for (const key of candidates) {
    const value = i18n.t(key, { locale, vars, fallback: MISSING_COPY });
    if (value !== MISSING_COPY) {
      return value;
    }
  }
  // Belt for a structurally broken catalog: static English, never a raw key.
  return BROKEN_CATALOG_BELT[field];
}

/**
 * Compose localized copy for a failure presentation. Deterministic: same
 * presentation + same locale always yields the same copy. Pure: no locale
 * mutation, no logging, no secret handling beyond masking already-redacted
 * details again (belt).
 */
export function composeFailurePresentation(
  presentation: FailurePresentation,
  options: ComposeFailurePresentationOptions = {},
): ComposedFailurePresentation {
  const locale = options.locale;
  const tryCommands = failureTryCommands(presentation);

  const i18n = getI18nService();
  const providerFallback = i18n.t('errors.presentation.providerFallback', {
    locale,
    fallback: MISSING_COPY,
  });
  // Interpolation belt (phase U2, gate finding L7): the provider label is
  // redacted before it can reach a surface, and every interpolated value is
  // stripped of `{`/`}` so a label containing `{command}` cannot be
  // re-substituted by a later pass.
  const vars: Record<string, string> = {
    provider: closeInterpolationValue(
      presentation.providerLabel ?? (providerFallback !== MISSING_COPY ? providerFallback : 'the provider'),
      { redact: true },
    ),
    command: closeInterpolationValue(tryCommands[0] ?? 'zavorth doctor'),
    resetsAt: closeInterpolationValue(presentation.resetsAt ?? ''),
  };

  const { class: failureClass, code } = presentation.taxon;
  const composed: ComposedFailurePresentation = {
    whatHappened: copyField(failureClass, code, 'whatHappened', locale, vars),
    likelyCause: copyField(failureClass, code, 'likelyCause', locale, vars),
    nextStep: copyField(failureClass, code, 'nextStep', locale, vars),
    tryCommands,
  };

  // Redaction belt: rawCapped left the classifier already redacted; masking
  // again guarantees no composed output can ever carry a live secret.
  const details = presentation.rawCapped ? redactSensitiveText(presentation.rawCapped) : undefined;
  if (details) {
    composed.details = details;
  }

  return composed;
}

/**
 * Project a failure presentation onto the surface-response wire contract:
 * `{ kind: 'failure', presentation, tone: 'danger' }`. Every surface renders
 * failures from this block; no surface composes failure copy by hand.
 */
export function toFailureBlock(presentation: FailurePresentation): FailureSurfaceBlock {
  return {
    kind: 'failure',
    presentation,
    tone: 'danger',
  };
}
