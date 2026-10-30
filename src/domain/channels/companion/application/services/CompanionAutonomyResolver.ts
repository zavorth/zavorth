import { z } from 'zod';

/** Thea companion identity. */
export const COMPANION_NAME = 'Thea' as const;

/** Default autonomy envelope (same as legacy companion mode). */
export const DEFAULT_COMPANION_ENVELOPE = {
  observe: 'auto',
  local_write: 'notify',
  local_execute: 'ask',
  external_comm: 'ask',
  monetary: 'ask',
  irreversible: 'ask',
} as const;

/** Autonomy action classes (from legacy companion mode). */
export const AUTONOMY_ACTION_CLASS_SCHEMA = z.enum([
  'observe',
  'local_write',
  'local_execute',
  'external_comm',
  'monetary',
  'irreversible',
]);
export type AutonomyActionClass = z.infer<typeof AUTONOMY_ACTION_CLASS_SCHEMA>;

/** Autonomy decision outcomes. */
export const AUTONOMY_DECISION_SCHEMA = z.enum(['auto', 'notify', 'ask']);
export type AutonomyDecision = z.infer<typeof AUTONOMY_DECISION_SCHEMA>;

/** Autonomy envelope mapping action class → decision. */
export type CompanionAutonomyEnvelope = Record<Exclude<AutonomyActionClass, 'irreversible'>, AutonomyDecision> & {
  irreversible: 'ask';
};

/** Thea companion state (from legacy companion mode, now maps to Spark swarmEnabled). */
export const COMPANION_MODE_STATE_SCHEMA = z.enum(['off', 'active', 'paused']);
export type CompanionModeState = z.infer<typeof COMPANION_MODE_STATE_SCHEMA>;

const SETTABLE_ACTION_CLASSES = ['local_write', 'local_execute', 'external_comm', 'monetary'] as const;

type SettableActionClass = (typeof SETTABLE_ACTION_CLASSES)[number];

const ACTION_CLASS_CARD_LABELS: Record<SettableActionClass, string> = {
  local_write: 'local writes',
  local_execute: 'local execution',
  external_comm: 'external messages',
  monetary: 'money',
};

const CARD_FOOTER = 'Vigilance and the daily brief keep running in every mode.';

export function resolveAutonomy(
  actionClass: AutonomyActionClass,
  mode: CompanionModeState,
  envelope: CompanionAutonomyEnvelope = DEFAULT_COMPANION_ENVELOPE,
): AutonomyDecision {
  if (actionClass === 'observe') {
    return 'auto';
  }
  // Security invariant: irreversible actions always ask a human, in every
  // mode. The envelope is deliberately never consulted for them.
  if (actionClass === 'irreversible') {
    return 'ask';
  }
  if (mode !== 'active') {
    return 'ask';
  }
  return envelope[actionClass];
}

export function describeEnvelopeCard(
  state: CompanionModeState,
  envelope: CompanionAutonomyEnvelope = DEFAULT_COMPANION_ENVELOPE,
): string {
  const lines: string[] = [`${COMPANION_NAME} companion mode: ${state.toUpperCase()}`];

  if (state === 'active') {
    const autoClasses = SETTABLE_ACTION_CLASSES.filter((actionClass) => envelope[actionClass] === 'auto');
    const notifyClasses = SETTABLE_ACTION_CLASSES.filter((actionClass) => envelope[actionClass] === 'notify');
    const askClasses = SETTABLE_ACTION_CLASSES.filter((actionClass) => envelope[actionClass] === 'ask');
    if (autoClasses.length > 0) {
      lines.push(`Auto: ${joinCardLabels(autoClasses)}`);
    }
    if (notifyClasses.length > 0) {
      lines.push(`Drafts only: ${joinCardLabels(notifyClasses)}`);
    }
    const askPrefix = askClasses.length > 0 ? `${joinCardLabels(askClasses)}, ` : '';
    lines.push(`Asks first: ${askPrefix}anything irreversible`);
  } else {
    lines.push('Auto: observation only');
    lines.push(
      `Asks first: ${joinCardLabels(SETTABLE_ACTION_CLASSES)}, anything irreversible`,
    );
  }

  lines.push(CARD_FOOTER);
  return lines.join('\n');
}

function joinCardLabels(classes: readonly SettableActionClass[]): string {
  return classes.map((actionClass) => ACTION_CLASS_CARD_LABELS[actionClass]).join(', ');
}