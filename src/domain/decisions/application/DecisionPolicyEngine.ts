import type {
  DecisionOption,
  DecisionPolicyInput,
  DecisionPolicyResult,
} from '../../../contracts/decision/DecisionContract.js';

export interface DecisionPolicyRule {
  readonly id: string;
  readonly matches: (input: DecisionPolicyInput) => boolean;
  readonly outcome: 'auto_allow' | 'ask' | 'deny';
  readonly reason: string;
  readonly options?: readonly DecisionOption[];
}

export const DEFAULT_CONSTRAINED_APPROVAL_OPTIONS: readonly DecisionOption[] = [
  {
    id: 'approve',
    label: 'Approve',
    style: 'success',
    scope: 'once',
  },
  {
    id: 'reject',
    label: 'Reject',
    style: 'danger',
  },
];

export class DecisionPolicyEngine {
  readonly #rules: readonly DecisionPolicyRule[];

  constructor(rules: readonly DecisionPolicyRule[] = []) {
    this.#rules = rules;
  }

  evaluate(input: DecisionPolicyInput): DecisionPolicyResult {
    const { candidate } = input;
    const hasActionPayload = candidate.questions.some((q) =>
      q.options.some((opt) => opt.actionPayload !== undefined),
    );
    const requiresConstrained =
      candidate.optionSource === 'constrained' ||
      candidate.execution?.required === true ||
      candidate.riskLevel === 'high' ||
      candidate.riskLevel === 'critical' ||
      candidate.purpose === 'transaction' ||
      candidate.purpose === 'spend' ||
      hasActionPayload;

    for (const rule of this.#rules) {
      if (!rule.matches(input)) continue;
      const optionSource = requiresConstrained ? 'constrained' : candidate.optionSource;
      const options =
        optionSource === 'constrained'
          ? (rule.options ?? DEFAULT_CONSTRAINED_APPROVAL_OPTIONS)
          : (candidate.questions[0]?.options ?? []);
      return {
        outcome: rule.outcome,
        optionSource,
        options,
        reason: rule.reason,
      };
    }

    const optionSource = requiresConstrained ? 'constrained' : candidate.optionSource;
    const options =
      optionSource === 'constrained'
        ? DEFAULT_CONSTRAINED_APPROVAL_OPTIONS
        : (candidate.questions[0]?.options ?? []);

    return {
      outcome: 'ask',
      optionSource,
      options,
      reason: requiresConstrained
        ? 'Policy requires constrained confirmation for high-risk or execution-backed action.'
        : 'Default policy asks human operator.',
    };
  }
}
