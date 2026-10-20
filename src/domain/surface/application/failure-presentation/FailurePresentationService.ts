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
import { redactSensitiveText } from '../../../../security/SensitiveDataGuard.js';

/** The failure-block member of the `SurfaceBlock` union. */
export type FailureSurfaceBlock = Extract<SurfaceBlock, { kind: 'failure' }>;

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
  const vars: Record<string, string> = {
    provider: presentation.providerLabel ?? (providerFallback !== MISSING_COPY ? providerFallback : 'the provider'),
    command: tryCommands[0] ?? 'zavorth doctor',
    resetsAt: presentation.resetsAt ?? '',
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
