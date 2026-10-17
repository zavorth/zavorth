import {
  SpendingBucketSchema,
  type SpendingBucket,
  type BucketConditionalRule,
} from '../model/SpendingBucketRules.js';
import type {
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailType,
} from '../../../contracts/transaction/ZavorthTransactionPlaneContract.js';

/**
 * Result of evaluating a spending bucket against a transaction intent.
 * Purely deterministic: Zero adaptive heuristics, 1 rule = 1 audit sentence.
 */
export interface BucketEvaluationResult {
  readonly allowed: boolean;
  readonly decision: 'allow' | 'require_approval' | 'escalate_to_user_presence' | 'block';
  readonly requiresHumanApproval: boolean;
  readonly requiresUserPresence: boolean;
  readonly preferredRailTypes?: readonly ZavorthValueRailType[];
  readonly blockers: readonly string[];
  readonly auditSentences: readonly string[];
  readonly evaluatedAt: string;
}

export interface SpendingBucketEvaluationOptions {
  readonly now?: Date;
  readonly currentMonthlySpent?: number;
  readonly rehearsal?: ValueRailRehearseResult;
  readonly taintsDetected?: readonly string[];
}

export class InvalidSpendingBucketRuleError extends Error {
  constructor(message: string, public readonly validationErrors?: unknown) {
    super(`[SpendingBucket:FailClosed] ${message}`);
    this.name = 'InvalidSpendingBucketRuleError';
  }
}

export class SpendingBucketEvaluator {
  /**
   * Deterministically evaluates a transaction intent against a validated spending bucket.
   * Fails closed immediately on any unknown or malformed rule.
   */
  public static evaluate(
    rawBucket: unknown,
    intent: ValueTransactionIntent,
    options: SpendingBucketEvaluationOptions = {},
  ): BucketEvaluationResult {
    // 1. Fail-closed validation of the bucket contract
    const parseResult = SpendingBucketSchema.safeParse(rawBucket);
    if (!parseResult.success) {
      throw new InvalidSpendingBucketRuleError(
        'Invalid spending bucket definition or unknown rule encountered',
        parseResult.error.format(),
      );
    }

    const bucket: SpendingBucket = parseResult.data;
    const now = options.now ?? new Date();
    const currentMonthlySpent = options.currentMonthlySpent ?? 0;
    const rehearsal = options.rehearsal;
    const taintsDetected = options.taintsDetected ?? [];

    const blockers: string[] = [];
    const auditSentences: string[] = [];
    let requiresHumanApproval = false;
    let requiresUserPresence = false;
    let preferredRailTypes: ZavorthValueRailType[] | undefined;

    // --- Level 1: Financial Allowances ---
    const { allowances } = bucket;
    const newTotalMonthly = currentMonthlySpent + intent.amount;

    if (newTotalMonthly > allowances.monthlyLimit) {
      blockers.push('monthly_spending_limit_exceeded');
      auditSentences.push(
        `Monthly spending limit exceeded: attempting ${intent.amount} ${intent.currency}, previously spent ${currentMonthlySpent} ${allowances.currency}, monthly limit is ${allowances.monthlyLimit} ${allowances.currency}.`,
      );
    } else {
      auditSentences.push(
        `Monthly limit check passed: ${newTotalMonthly} of ${allowances.monthlyLimit} ${allowances.currency} utilized.`,
      );
    }

    if (intent.amount > allowances.maxPerTransaction) {
      blockers.push('max_per_transaction_ceiling_exceeded');
      auditSentences.push(
        `Transaction amount ${intent.amount} ${intent.currency} exceeds maximum per-transaction cap of ${allowances.maxPerTransaction} ${allowances.currency}.`,
      );
    } else {
      auditSentences.push(
        `Per-transaction cap check passed: ${intent.amount} <= ${allowances.maxPerTransaction} ${allowances.currency}.`,
      );
    }

    if (intent.amount > allowances.autoApprovalThreshold) {
      requiresHumanApproval = true;
      auditSentences.push(
        `Transaction amount ${intent.amount} ${intent.currency} exceeds auto-approval threshold of ${allowances.autoApprovalThreshold} ${allowances.currency}; explicit human approval required.`,
      );
    } else {
      auditSentences.push(
        `Transaction amount ${intent.amount} ${intent.currency} is within auto-approval threshold of ${allowances.autoApprovalThreshold} ${allowances.currency}.`,
      );
    }

    // --- Level 3: Destination Guardrails (evaluated before Level 2 for security-first precedence) ---
    const { destinationGuardrails } = bucket;

    if (destinationGuardrails.blockedTaints && destinationGuardrails.blockedTaints.length > 0) {
      const matchedTaints = taintsDetected.filter((taint) =>
        destinationGuardrails.blockedTaints?.includes(taint),
      );
      if (matchedTaints.length > 0) {
        blockers.push('blocked_by_security_taint');
        auditSentences.push(
          `Blocked by Sentinel security taint: [${matchedTaints.join(', ')}].`,
        );
      } else {
        auditSentences.push(
          `Security taint verification clear: 0 matched taints against blacklist [${destinationGuardrails.blockedTaints.join(', ')}].`,
        );
      }
    }

    if (destinationGuardrails.allowedDomains && destinationGuardrails.allowedDomains.length > 0) {
      const destination = (intent.domainOrAddress ?? '').toLowerCase().trim();
      const domainAllowed = destinationGuardrails.allowedDomains.some((domain) => {
        const pattern = domain.toLowerCase().trim();
        if (pattern.startsWith('*.')) {
          const suffix = pattern.slice(2);
          return destination === suffix || destination.endsWith(`.${suffix}`);
        }
        return destination === pattern;
      });

      if (!domainAllowed) {
        blockers.push('destination_domain_not_allowed');
        auditSentences.push(
          `Destination domain '${intent.domainOrAddress ?? ''}' is not permitted in bucket '${bucket.name}'. Allowed domains: [${destinationGuardrails.allowedDomains.join(', ')}].`,
        );
      } else {
        auditSentences.push(
          `Destination domain '${intent.domainOrAddress}' verified against allowed domain whitelist.`,
        );
      }
    }

    if (destinationGuardrails.allowedMccs && destinationGuardrails.allowedMccs.length > 0) {
      if (!intent.mcc || !destinationGuardrails.allowedMccs.includes(intent.mcc)) {
        blockers.push('merchant_category_code_not_allowed');
        auditSentences.push(
          `MCC '${intent.mcc ?? 'unspecified'}' is not permitted in bucket '${bucket.name}'. Allowed MCCs: [${destinationGuardrails.allowedMccs.join(', ')}].`,
        );
      } else {
        auditSentences.push(`MCC '${intent.mcc}' verified against allowed merchant category whitelist.`);
      }
    }

    // --- Level 4: Time and Environment Window ---
    const { timeGuardrails } = bucket;

    if (timeGuardrails.enforceUserPresence) {
      requiresUserPresence = true;
      auditSentences.push(
        `Bucket '${bucket.name}' unconditionally enforces UserPresence mode for all transactions.`,
      );
    }

    if (timeGuardrails.operatingWindow) {
      const currentHour = now.getUTCHours();
      const currentDay = now.getUTCDay();
      const { startHourUtc, endHourUtc, allowedDaysOfWeek } = timeGuardrails.operatingWindow;

      const withinHourWindow =
        startHourUtc <= endHourUtc
          ? currentHour >= startHourUtc && currentHour < endHourUtc
          : currentHour >= startHourUtc || currentHour < endHourUtc;

      const withinDayWindow = !allowedDaysOfWeek || allowedDaysOfWeek.includes(currentDay);

      if (!withinHourWindow || !withinDayWindow) {
        if (timeGuardrails.escalateRailOnWindowMismatch) {
          requiresUserPresence = true;
          auditSentences.push(
            `Transaction attempted outside operating window (${startHourUtc}:00-${endHourUtc}:00 UTC, current ${currentHour}:00 UTC); escalating execution mode to UserPresence.`,
          );
        } else {
          blockers.push('outside_operating_window');
          auditSentences.push(
            `Transaction blocked: current time ${currentHour}:00 UTC is outside operating window ${startHourUtc}:00-${endHourUtc}:00 UTC.`,
          );
        }
      } else {
        auditSentences.push(
          `Time window check passed: current time ${currentHour}:00 UTC is within operating window ${startHourUtc}:00-${endHourUtc}:00 UTC.`,
        );
      }
    }

    // --- Level 2: Conditional Rules ---
    for (const rule of bucket.conditionalRules) {
      SpendingBucketEvaluator.evaluateConditionalRule(
        rule,
        intent,
        rehearsal,
        auditSentences,
        blockers,
        (approval) => {
          requiresHumanApproval = requiresHumanApproval || approval;
        },
        (presence) => {
          requiresUserPresence = requiresUserPresence || presence;
        },
        (rails) => {
          preferredRailTypes = rails;
        },
      );
    }

    // Determine aggregate decision status
    const allowed = blockers.length === 0;
    let decision: BucketEvaluationResult['decision'] = 'allow';
    if (!allowed) {
      decision = 'block';
    } else if (requiresUserPresence) {
      decision = 'escalate_to_user_presence';
    } else if (requiresHumanApproval) {
      decision = 'require_approval';
    }

    return {
      allowed,
      decision,
      requiresHumanApproval,
      requiresUserPresence,
      preferredRailTypes,
      blockers: Array.from(new Set(blockers)),
      auditSentences,
      evaluatedAt: now.toISOString(),
    };
  }

  private static evaluateConditionalRule(
    rule: BucketConditionalRule,
    intent: ValueTransactionIntent,
    rehearsal: ValueRailRehearseResult | undefined,
    auditSentences: string[],
    blockers: string[],
    setApproval: (val: boolean) => void,
    setPresence: (val: boolean) => void,
    setPreferredRails: (rails: ZavorthValueRailType[]) => void,
  ): void {
    switch (rule.kind) {
      case 'amount_below': {
        if (intent.amount < rule.threshold) {
          auditSentences.push(
            `Rule 'amount_below' matched: amount ${intent.amount} < ${rule.threshold} ${rule.currency} -> action: ${rule.action}.`,
          );
          if (rule.action === 'require_approval') setApproval(true);
          if (rule.action === 'escalate_to_user_presence') setPresence(true);
          if (rule.action === 'prefer_rail' && rule.targetRailType) {
            setPreferredRails([rule.targetRailType]);
          }
        } else {
          auditSentences.push(
            `Rule 'amount_below' evaluated: amount ${intent.amount} >= ${rule.threshold} ${rule.currency} (no action).`,
          );
        }
        break;
      }

      case 'amount_above': {
        if (intent.amount > rule.threshold) {
          auditSentences.push(
            `Rule 'amount_above' matched: amount ${intent.amount} > ${rule.threshold} ${rule.currency} -> action: ${rule.action}.`,
          );
          if (rule.action === 'block') blockers.push('rule_amount_above_blocked');
          if (rule.action === 'require_approval') setApproval(true);
          if (rule.action === 'escalate_to_user_presence') setPresence(true);
        } else {
          auditSentences.push(
            `Rule 'amount_above' evaluated: amount ${intent.amount} <= ${rule.threshold} ${rule.currency} (no action).`,
          );
        }
        break;
      }

      case 'fee_above': {
        const fee = rehearsal?.estimatedFee;
        if (fee !== undefined && fee > rule.maxFee) {
          auditSentences.push(
            `Rule 'fee_above' triggered: fee ${fee} exceeds ceiling ${rule.maxFee} -> action: ${rule.action}.`,
          );
          if (rule.action === 'block') blockers.push('rehearsal_fee_ceiling_exceeded');
          if (rule.action === 'escalate_to_user_presence') setPresence(true);
        } else {
          auditSentences.push(
            `Rule 'fee_above' evaluated: fee ${fee ?? 'unsimulated'} <= max ${rule.maxFee} (passed).`,
          );
        }
        break;
      }

      case 'prefer_liquidity': {
        setPreferredRails([...rule.preferredRailTypes]);
        auditSentences.push(
          `Rule 'prefer_liquidity' applied: prioritizing rail types [${rule.preferredRailTypes.join(', ')}].`,
        );
        break;
      }

      case 'escalate_to_user_presence': {
        setPresence(true);
        auditSentences.push(
          `Rule 'escalate_to_user_presence' triggered: ${rule.reason} (condition: ${rule.triggerCondition}).`,
        );
        break;
      }

      default: {
        // Strict exhaustive fail-closed check
        const _exhaustiveCheck: never = rule;
        throw new InvalidSpendingBucketRuleError(`Unknown rule kind encountered: ${JSON.stringify(_exhaustiveCheck)}`);
      }
    }
  }
}
