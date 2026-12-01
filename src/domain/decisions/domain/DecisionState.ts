import type { DecisionState } from '../../../contracts/decision/DecisionContract.js';
import { DecisionError } from './DecisionErrors.js';

export const TERMINAL_DECISION_STATES: ReadonlySet<DecisionState> = new Set<DecisionState>([
  'denied',
  'expired',
  'cancelled',
  'completed',
  'failed',
  'uncertain',
]);

export const VALID_DECISION_TRANSITIONS: Readonly<Record<DecisionState, readonly DecisionState[]>> = {
  draft: ['pending', 'cancelled'],
  pending: ['answered', 'denied', 'expired', 'cancelled'],
  answered: ['executing', 'completed', 'cancelled'],
  denied: [],
  expired: [],
  cancelled: [],
  executing: ['completed', 'failed', 'uncertain'],
  completed: [],
  failed: [],
  uncertain: [],
};

const RECONCILE_TRANSITIONS: readonly DecisionState[] = ['completed', 'failed'];

export function isTerminalDecisionState(state: DecisionState): boolean {
  return TERMINAL_DECISION_STATES.has(state);
}

export function canTransitionDecisionState(
  from: DecisionState,
  to: DecisionState,
  viaReconcile = false,
): boolean {
  if (viaReconcile) {
    return from === 'uncertain' && RECONCILE_TRANSITIONS.includes(to);
  }
  return VALID_DECISION_TRANSITIONS[from].includes(to);
}

export function assertDecisionTransition(
  from: DecisionState,
  to: DecisionState,
  viaReconcile = false,
): void {
  if (!canTransitionDecisionState(from, to, viaReconcile)) {
    throw new DecisionError(
      'invalid_transition',
      `Invalid decision state transition from '${from}' to '${to}'${viaReconcile ? ' (via reconcile)' : ''}.`,
    );
  }
}
