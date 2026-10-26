import {
  SpendingBucketEvaluator,
  InvalidSpendingBucketRuleError,
} from '../../../src/domain/value-hub/evaluator/SpendingBucketEvaluator.js';
import type { SpendingBucket } from '../../../src/domain/value-hub/model/SpendingBucketRules.js';
import type {
  ValueTransactionIntent,
  ValueRailRehearseResult,
} from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('SpendingBucketRules & Evaluator (Bounded Context: domain/value-hub)', () => {
  const baseBucket: SpendingBucket = {
    id: 'bucket.infra',
    name: 'Cloud Infrastructure & Compute',
    description: 'Monthly cloud provider and API compute allocations',
    allowances: {
      monthlyLimit: 1000.0,
      maxPerTransaction: 300.0,
      autoApprovalThreshold: 50.0,
      currency: 'USD',
    },
    conditionalRules: [
      {
        kind: 'amount_below',
        threshold: 25.0,
        currency: 'USD',
        action: 'allow',
      },
      {
        kind: 'amount_above',
        threshold: 200.0,
        currency: 'USD',
        action: 'require_approval',
      },
      {
        kind: 'fee_above',
        maxFee: 5.0,
        currency: 'USD',
        action: 'block',
      },
      {
        kind: 'prefer_liquidity',
        preferredRailTypes: ['bank', 'card'],
        action: 'prioritize',
      },
    ],
    destinationGuardrails: {
      allowedDomains: ['aws.amazon.com', '*.cloud.google.com', 'api.openai.com'],
      allowedMccs: ['5734', '7372'],
      blockedTaints: ['phishing', 'sanctioned_destination', 'high_chargeback'],
    },
    timeGuardrails: {
      operatingWindow: {
        startHourUtc: 8,
        endHourUtc: 20,
        allowedDaysOfWeek: [1, 2, 3, 4, 5], // Monday - Friday
      },
      escalateRailOnWindowMismatch: true,
      enforceUserPresence: false,
    },
    strategy: 'lowest-fee',
  };

  const baseIntent: ValueTransactionIntent = {
    actionKind: 'api-credit-purchase',
    amount: 40.0,
    currency: 'USD',
    recipient: 'OpenAI LLC',
    domainOrAddress: 'api.openai.com',
    mcc: '7372',
    bucketId: 'bucket.infra',
  };

  const cleanRehearsal: ValueRailRehearseResult = {
    viable: true,
    estimatedFee: 0.85,
    feeCurrency: 'USD',
    balanceSufficient: true,
    networkHealthy: true,
    simulatedAt: '2026-10-17T12:00:00.000Z',
    quoteId: 'quote-test-1',
  };

  const weekdayWorkingHours = new Date('2026-10-19T14:30:00.000Z'); // Monday 14:30 UTC

  it('should evaluate an allowed transaction within limits and generate 1-sentence audit lines', () => {
    const result = SpendingBucketEvaluator.evaluate(baseBucket, baseIntent, {
      now: weekdayWorkingHours,
      currentMonthlySpent: 200.0,
      rehearsal: cleanRehearsal,
      taintsDetected: [],
    });

    expect(result.allowed).toBe(true);
    expect(result.decision).toBe('allow');
    expect(result.requiresHumanApproval).toBe(false);
    expect(result.requiresUserPresence).toBe(false);
    expect(result.blockers).toHaveLength(0);
    expect(result.preferredRailTypes).toEqual(['bank', 'card']);

    // Check that each audit sentence is structured and declarative
    expect(result.auditSentences.length).toBeGreaterThanOrEqual(4);
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Monthly limit check passed: 240 of 1000 USD utilized.'),
        expect.stringContaining('Per-transaction cap check passed: 40 <= 300 USD.'),
        expect.stringContaining('Transaction amount 40 USD is within auto-approval threshold of 50 USD.'),
        expect.stringContaining("Destination domain 'api.openai.com' verified against allowed domain whitelist."),
        expect.stringContaining("MCC '7372' verified against allowed merchant category whitelist."),
        expect.stringContaining("Rule 'prefer_liquidity' applied: prioritizing rail types [bank, card]."),
      ]),
    );
  });

  it('should fail-closed immediately on unknown DSL or invented rule kinds', () => {
    const invalidBucket = {
      ...baseBucket,
      conditionalRules: [
        {
          kind: 'arbitrary_eval_code',
          code: 'if (amount > 10) return allow;',
        },
      ],
    };

    expect(() =>
      SpendingBucketEvaluator.evaluate(invalidBucket, baseIntent),
    ).toThrow(InvalidSpendingBucketRuleError);

    expect(() =>
      SpendingBucketEvaluator.evaluate(invalidBucket, baseIntent),
    ).toThrow(/failclosed/i);
  });

  it('should fail-closed on invalid allowance ceilings where auto-approval exceeds max per transaction', () => {
    const invalidBucket = {
      ...baseBucket,
      allowances: {
        monthlyLimit: 1000.0,
        maxPerTransaction: 100.0,
        autoApprovalThreshold: 200.0, // Invalid: exceeds maxPerTransaction
        currency: 'USD',
      },
    };

    expect(() =>
      SpendingBucketEvaluator.evaluate(invalidBucket, baseIntent),
    ).toThrow(InvalidSpendingBucketRuleError);
  });

  it('should block transactions exceeding the monthly bucket allowance', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, amount: 150.0 },
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 900.0, // 900 + 150 = 1050 > 1000
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('monthly_spending_limit_exceeded');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Monthly spending limit exceeded: attempting 150 USD, previously spent 900 USD, monthly limit is 1000 USD.'),
      ]),
    );
  });

  it('should block transactions exceeding the maximum single-transaction ceiling', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, amount: 350.0 }, // > 300 cap
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('max_per_transaction_ceiling_exceeded');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Transaction amount 350 USD exceeds maximum per-transaction cap of 300 USD.'),
      ]),
    );
  });

  it('should require explicit human approval when transaction exceeds auto-approval threshold', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, amount: 75.0 }, // 75 > 50 threshold, but <= 300 max
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 100.0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.allowed).toBe(true);
    expect(result.decision).toBe('require_approval');
    expect(result.requiresHumanApproval).toBe(true);
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Transaction amount 75 USD exceeds auto-approval threshold of 50 USD; explicit human approval required.'),
      ]),
    );
  });

  it('should block transactions when Sentinel taint is detected', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      baseIntent,
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
        taintsDetected: ['phishing'],
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('blocked_by_security_taint');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Blocked by Sentinel security taint: [phishing].'),
      ]),
    );
  });

  it('should block transactions targeting domains outside whitelist', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, domainOrAddress: 'unauthorized-merchant.com' },
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('destination_domain_not_allowed');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Destination domain 'unauthorized-merchant.com' is not permitted in bucket 'Cloud Infrastructure & Compute'"),
      ]),
    );
  });

  it('should allow wildcard domain matching for allowed subdomains', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, domainOrAddress: 'europe-west1.cloud.google.com' },
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.blockers).not.toContain('destination_domain_not_allowed');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Destination domain 'europe-west1.cloud.google.com' verified against allowed domain whitelist."),
      ]),
    );
  });

  it('should block transactions with unauthorized Merchant Category Code (MCC)', () => {
    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      { ...baseIntent, mcc: '7995' }, // Betting / Gambling
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('merchant_category_code_not_allowed');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining("MCC '7995' is not permitted in bucket 'Cloud Infrastructure & Compute'"),
      ]),
    );
  });

  it('should escalate execution to UserPresence when outside operating hours without bypassing guardrails', () => {
    const nightTimeUtc = new Date('2026-10-19T23:30:00.000Z'); // 23:30 UTC outside 08:00-20:00

    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      baseIntent,
      {
        now: nightTimeUtc,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    // Outside operating window escalates to user presence
    expect(result.allowed).toBe(true);
    expect(result.decision).toBe('escalate_to_user_presence');
    expect(result.requiresUserPresence).toBe(true);
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Transaction attempted outside operating window (8:00-20:00 UTC, current 23:00 UTC); escalating execution mode to UserPresence.'),
      ]),
    );
  });

  it('should block when rehearse fee exceeds fee_above ceiling', () => {
    const highFeeRehearsal: ValueRailRehearseResult = {
      ...cleanRehearsal,
      estimatedFee: 12.50, // > 5.0 maxFee
    };

    const result = SpendingBucketEvaluator.evaluate(
      baseBucket,
      baseIntent,
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: highFeeRehearsal,
      },
    );

    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('rehearsal_fee_ceiling_exceeded');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Rule 'fee_above' triggered: fee 12.5 exceeds ceiling 5 -> action: block."),
      ]),
    );
  });

  it('should support escalate_to_user_presence rule trigger', () => {
    const bucketWithEscalation: SpendingBucket = {
      ...baseBucket,
      conditionalRules: [
        {
          kind: 'escalate_to_user_presence',
          reason: 'High financial exposure threshold reached',
          triggerCondition: 'always',
        },
      ],
    };

    const result = SpendingBucketEvaluator.evaluate(
      bucketWithEscalation,
      baseIntent,
      {
        now: weekdayWorkingHours,
        currentMonthlySpent: 0,
        rehearsal: cleanRehearsal,
      },
    );

    expect(result.requiresUserPresence).toBe(true);
    expect(result.decision).toBe('escalate_to_user_presence');
    expect(result.auditSentences).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Rule 'escalate_to_user_presence' triggered: High financial exposure threshold reached (condition: always)."),
      ]),
    );
  });
});
