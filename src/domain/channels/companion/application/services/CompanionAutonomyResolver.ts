import {
  COMPANION_NAME,
  DEFAULT_COMPANION_ENVELOPE,
  type AutonomyActionClass,
  type AutonomyDecision,
  type CompanionAutonomyEnvelope,
  type CompanionModeState,
} from '../../contracts/CompanionModeContracts.js';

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
