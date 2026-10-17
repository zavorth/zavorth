import { z } from 'zod';
import type { ZavorthValueRailType } from '../../../contracts/transaction/ZavorthTransactionPlaneContract.js';

/**
 * Spending Bucket Rule Schemas - Transaction Plane v3.2 (Bounded Context: domain/value-hub)
 *
 * Enforces strict, typed spending bucket definitions across 4 granularity levels.
 * Zero free-form DSL: Closed vocabulary only, strictly typed, fail-closed on unknown kinds.
 * English-first codebase and contracts.
 */

export const VALUE_RAIL_TYPES = ['mcp', 'plugin', 'webhook', 'bank', 'card', 'crypto', 'pix'] as const satisfies readonly ZavorthValueRailType[];

/**
 * Level 1: Financial Allowances Schema.
 * Caps and ceilings that govern automated and autonomous spends.
 */
export const FinancialAllowanceLimitsSchema = z
  .object({
    monthlyLimit: z.number().positive('Monthly limit must be positive'),
    maxPerTransaction: z.number().positive('Max per transaction must be positive'),
    autoApprovalThreshold: z.number().min(0, 'Auto-approval threshold cannot be negative'),
    currency: z.string().min(3).max(10, 'Currency code must be 3-10 characters'),
  })
  .strict()
  .refine(
    (data) => data.autoApprovalThreshold <= data.maxPerTransaction,
    {
      message: 'Auto-approval threshold cannot exceed max per transaction ceiling',
      path: ['autoApprovalThreshold'],
    },
  );

export type FinancialAllowanceLimits = z.infer<typeof FinancialAllowanceLimitsSchema>;

/**
 * Level 2: Strict Closed-Vocabulary Conditional Rules.
 * Only explicit kinds are allowed. Any unknown kind results in immediate fail-closed validation error.
 */

export const AmountBelowRuleSchema = z
  .object({
    kind: z.literal('amount_below'),
    threshold: z.number().positive(),
    currency: z.string().min(3).max(10),
    action: z.enum(['allow', 'require_approval', 'prefer_rail', 'escalate_to_user_presence']),
    targetRailType: z.enum(VALUE_RAIL_TYPES).optional(),
  })
  .strict();

export const AmountAboveRuleSchema = z
  .object({
    kind: z.literal('amount_above'),
    threshold: z.number().positive(),
    currency: z.string().min(3).max(10),
    action: z.enum(['require_approval', 'block', 'escalate_to_user_presence']),
  })
  .strict();

export const FeeAboveRuleSchema = z
  .object({
    kind: z.literal('fee_above'),
    maxFee: z.number().min(0),
    currency: z.string().min(3).max(10).optional(),
    percentMax: z.number().min(0).max(100).optional(),
    action: z.enum(['block', 're_route', 'escalate_to_user_presence']),
  })
  .strict();

export const PreferLiquidityRuleSchema = z
  .object({
    kind: z.literal('prefer_liquidity'),
    preferredRailTypes: z.array(z.enum(VALUE_RAIL_TYPES)).min(1, 'Must define at least one preferred rail'),
    action: z.literal('prioritize').default('prioritize'),
  })
  .strict();

export const EscalateToUserPresenceRuleSchema = z
  .object({
    kind: z.literal('escalate_to_user_presence'),
    reason: z.string().min(1, 'Escalation reason is required'),
    triggerCondition: z.enum(['risk_elevated', 'cross_border', 'night_window', 'always']).default('always'),
  })
  .strict();

export const BucketConditionalRuleSchema = z.discriminatedUnion('kind', [
  AmountBelowRuleSchema,
  AmountAboveRuleSchema,
  FeeAboveRuleSchema,
  PreferLiquidityRuleSchema,
  EscalateToUserPresenceRuleSchema,
]);

export type BucketConditionalRule = z.infer<typeof BucketConditionalRuleSchema>;
export type BucketRuleKind = BucketConditionalRule['kind'];

/**
 * Level 3: Destination Guardrails.
 * Explicit domain whitelists, MCC categories, and Sentinel taint blocking.
 */
export const DestinationGuardrailsSchema = z
  .object({
    allowedDomains: z.array(z.string().min(1)).optional(),
    allowedMccs: z.array(z.string().regex(/^\d{4}$/, 'MCC must be a valid 4-digit code')).optional(),
    blockedTaints: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type DestinationGuardrails = z.infer<typeof DestinationGuardrailsSchema>;

/**
 * Level 4: Time and Environment Guardrails.
 * Window of operation; rules ONLY escalate rail mode (e.g. after hours -> force UserPresence), NEVER bypass guardrails.
 */
export const TimeWindowGuardrailsSchema = z
  .object({
    operatingWindow: z
      .object({
        startHourUtc: z.number().int().min(0).max(23),
        endHourUtc: z.number().int().min(0).max(23),
        allowedDaysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
      })
      .strict()
      .optional(),
    escalateRailOnWindowMismatch: z.boolean().default(true),
    enforceUserPresence: z.boolean().default(false),
  })
  .strict();

export type TimeWindowGuardrails = z.infer<typeof TimeWindowGuardrailsSchema>;

/**
 * Rail Selection Strategy.
 * Manual prioritized order or deterministic lowest-fee optimization.
 */
export const BucketRoutingStrategySchema = z.enum(['manual', 'lowest-fee']);
export type BucketRoutingStrategy = z.infer<typeof BucketRoutingStrategySchema>;

/**
 * Complete Spending Bucket Definition Schema.
 */
export const SpendingBucketSchema = z
  .object({
    id: z.string().min(1, 'Bucket ID is required'),
    name: z.string().min(1, 'Bucket name is required'),
    description: z.string().optional(),
    allowances: FinancialAllowanceLimitsSchema,
    conditionalRules: z.array(BucketConditionalRuleSchema).default([]),
    destinationGuardrails: DestinationGuardrailsSchema.default({}),
    timeGuardrails: TimeWindowGuardrailsSchema.default({
      escalateRailOnWindowMismatch: true,
      enforceUserPresence: false,
    }),
    strategy: BucketRoutingStrategySchema.default('lowest-fee'),
    manualRailOrder: z.array(z.string()).optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
  })
  .strict();

export type SpendingBucket = z.infer<typeof SpendingBucketSchema>;
