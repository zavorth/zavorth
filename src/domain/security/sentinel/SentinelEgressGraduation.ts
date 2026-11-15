/**
 * Graduated egress response.
 *
 * A refusal is information, and information deserves a response that matches
 * its weight. Refusing once and blocking on the spot makes the gate a trap for
 * a legitimate misconfiguration; refusing forever makes it a log nobody reads.
 * So the response escalates: record, restrict, block - and a request is never
 * blocked on its first refusal.
 *
 * The mode is the operator's dial. `observe` records what would be refused and
 * changes nothing; `restrict` and `enforce` act, with the threshold between
 * them. Nothing is born blocking.
 *
 * The gate is what applies this; this module is only what decides.
 */

import type { EgressDecision, EgressEnforcementMode } from './EgressPolicy.js';

export type EgressEnforcementLevel = 'off' | 'observe' | 'restrict' | 'enforce';

export type EgressResponseAction = 'allow' | 'restrict' | 'block';

export interface GraduatedEgressResponse {
  readonly action: EgressResponseAction;
  /** Whether this response escalated above the previous one. */
  readonly escalated: boolean;
  /** How many refusals to carry into the next decision. */
  readonly nextRefusals: number;
  /** Why, in terms an operator can act on. */
  readonly explanation: string;
}

export interface EgressGraduationInput {
  readonly decision: EgressDecision;
  readonly level: EgressEnforcementLevel;
  /** How many refusals this identity has accumulated, before this one. */
  readonly recentRefusals?: number;
}

/** How many refusals each escalation needs, for the identity being judged. */
const RESTRICT_AFTER = 2;
const BLOCK_AFTER = 6;

export function graduatedEgressResponse(
  input: EgressGraduationInput,
): GraduatedEgressResponse {
  const { decision, level } = input;
  const recentRefusals = input.recentRefusals ?? 0;

  if (decision.allowed) {
    return {
      action: 'allow',
      escalated: false,
      nextRefusals: 0,
      explanation: decision.reason,
    };
  }

  // The operator dial. Observing records without acting; the rest act.
  if (level === 'off' || level === 'observe') {
    return {
      action: 'allow',
      escalated: false,
      nextRefusals: recentRefusals + 1,
      explanation: level === 'off'
        ? `would refuse: ${decision.reason}`
        : `observed refusal (${recentRefusals + 1} so far): ${decision.reason}`,
    };
  }

  const afterThisOne = recentRefusals + 1;

  if (afterThisOne >= BLOCK_AFTER) {
    return {
      action: 'block',
      escalated: true,
      nextRefusals: afterThisOne,
      explanation: `blocked after ${afterThisOne} refusals: ${decision.reason}`,
    };
  }

  if (afterThisOne >= RESTRICT_AFTER) {
    return {
      action: 'restrict',
      escalated: recentRefusals < RESTRICT_AFTER,
      nextRefusals: afterThisOne,
      explanation: `restricted after ${afterThisOne} refusals: ${decision.reason}`,
    };
  }

  return {
    action: 'allow',
    escalated: false,
    nextRefusals: afterThisOne,
    explanation: `refusal recorded (${afterThisOne}): ${decision.reason}`,
  };
}

/** Maps the configured two-value dial onto the graduated levels. */
export function toEgressEnforcementLevel(mode: 'observe' | 'enforce'): EgressEnforcementLevel {
  return mode === 'enforce' ? 'enforce' : 'observe';
}

export type { EgressEnforcementMode };
