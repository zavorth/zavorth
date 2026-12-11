import { z } from 'zod';
import type { ConversationId, OrgId, UserId } from '../../../packages/gateway-client-core/src/protocol.js';
import type { SurfaceBlock } from '../surface/SurfaceResponseContract.js';
import { CONTRACTS } from '../registry.js';

export const DECISION_CONTRACT_VERSION = CONTRACTS.DECISION;

export type SurfaceResponseBlock = SurfaceBlock;

export const DECISION_STATES = [
  'draft',
  'pending',
  'answered',
  'denied',
  'expired',
  'cancelled',
  'executing',
  'completed',
  'failed',
  'uncertain',
] as const;

export type DecisionState = (typeof DECISION_STATES)[number];

export const DecisionStateZod = z.enum(DECISION_STATES);

export const DECISION_PURPOSES = [
  'approval',
  'clarification',
  'solution_picker',
  'batch_permissions',
  'custom_config',
  'spend',
  'transaction',
  'generic',
] as const;

export type DecisionPurpose = (typeof DECISION_PURPOSES)[number];

export const DecisionPurposeZod = z.enum(DECISION_PURPOSES);

/** Controls who is allowed to author options for this decision. */
export const DECISION_OPTION_SOURCES = ['authored', 'constrained'] as const;

export type DecisionOptionSource = (typeof DECISION_OPTION_SOURCES)[number];

export const DecisionOptionSourceZod = z.enum(DECISION_OPTION_SOURCES);

export const DECISION_RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const;

export type DecisionRiskLevel = (typeof DECISION_RISK_LEVELS)[number];

export const DecisionRiskLevelZod = z.enum(DECISION_RISK_LEVELS);

export const DECISION_SCOPES = ['once', 'session', 'duration', 'always', 'host'] as const;

export type DecisionScope = (typeof DECISION_SCOPES)[number];

export const DecisionScopeZod = z.enum(DECISION_SCOPES);

export const DECISION_OPTION_STYLES = ['primary', 'secondary', 'success', 'danger'] as const;

export type DecisionOptionStyle = (typeof DECISION_OPTION_STYLES)[number];

export const DecisionOptionZod = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1),
  description: z.string().optional(),
  style: z.enum(DECISION_OPTION_STYLES).optional(),
  isRecommended: z.boolean().optional(),
  scope: DecisionScopeZod.optional(),
  actionPayload: z.record(z.string(), z.unknown()).optional(),
  riskLevel: DecisionRiskLevelZod.optional(),
  suggestedDurationMinutes: z.number().int().positive().optional(),
});

export interface DecisionOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly style?: DecisionOptionStyle;
  readonly isRecommended?: boolean;
  readonly scope?: DecisionScope;
  readonly actionPayload?: Readonly<Record<string, unknown>>;
  readonly riskLevel?: DecisionRiskLevel;
  readonly suggestedDurationMinutes?: number;
}

export const DecisionQuestionZod = z.object({
  id: z.string().trim().min(1),
  question: z.string().trim().min(1),
  isMultiSelect: z.boolean(),
  options: z.array(DecisionOptionZod),
  allowWriteIn: z.boolean(),
  writeInPlaceholder: z.string().optional(),
});

export interface DecisionQuestion {
  readonly id: string;
  readonly question: string;
  readonly isMultiSelect: boolean;
  readonly options: readonly DecisionOption[];
  readonly allowWriteIn: boolean;
  readonly writeInPlaceholder?: string;
}

export const DecisionAnswerZod = z.object({
  questionId: z.string().trim().min(1),
  selectedOptionIds: z.array(z.string().trim().min(1)),
  writeInText: z.string().optional(),
  answeredBy: z.string().trim().min(1),
  answeredAt: z.number().int().nonnegative(),
  revision: z.number().int().positive(),
});

export interface DecisionAnswer {
  readonly questionId: string;
  readonly selectedOptionIds: readonly string[];
  readonly writeInText?: string;
  readonly answeredBy: UserId;
  readonly answeredAt: number;
  readonly revision: number;
}

export const DecisionReceiptZod = z.object({
  id: z.string().trim().min(1),
  decisionId: z.string().trim().min(1),
  kind: z.enum(['decision', 'execution']),
  outcome: DecisionStateZod,
  summary: z.string().trim().min(1),
  actor: z.string().trim().min(1),
  at: z.number().int().nonnegative(),
});

export interface DecisionReceipt {
  readonly id: string;
  readonly decisionId: string;
  readonly kind: 'decision' | 'execution';
  readonly outcome: DecisionState;
  readonly summary: string;
  readonly actor: string;
  readonly at: number;
}

export const DecisionExecutionSpecZod = z.object({
  required: z.boolean(),
  idempotencyKey: z.string().trim().min(1),
  executorRef: z.string().trim().min(1),
});

export interface DecisionExecutionSpec {
  readonly required: boolean;
  readonly idempotencyKey: string;
  readonly executorRef: string;
}

export const DecisionApproversZod = z.object({
  role: z.string().trim().min(1).optional(),
  people: z.array(z.string().trim().min(1)).optional(),
});

export interface DecisionApprovers {
  readonly role?: string;
  readonly people?: readonly UserId[];
}

export const DecisionRequestZod = z
  .object({
    version: z.literal(DECISION_CONTRACT_VERSION),
    id: z.string().trim().min(1),
    orgId: z.string().trim().min(1),
    conversationId: z.string().trim().min(1).optional(),
    correlationId: z.string().trim().min(1),
    purpose: DecisionPurposeZod,
    optionSource: DecisionOptionSourceZod,
    title: z.string().trim().min(1),
    description: z.string().optional(),
    blocks: z.array(z.record(z.string(), z.unknown())).optional(),
    questions: z.array(DecisionQuestionZod).min(1),
    defaultOptionId: z.string().trim().min(1).optional(),
    allowDefer: z.boolean(),
    requestedBy: z.string().trim().min(1),
    approvers: DecisionApproversZod.optional(),
    scope: DecisionScopeZod,
    riskLevel: DecisionRiskLevelZod,
    ownerOnly: z.boolean(),
    expiresAt: z.number().int().positive().nullable(),
    revision: z.number().int().positive(),
    supersedes: z.string().trim().min(1).optional(),
    groupKey: z.string().trim().min(1).optional(),
    priority: z.number().int(),
    execution: DecisionExecutionSpecZod.optional(),
    state: DecisionStateZod,
    answers: z.array(DecisionAnswerZod),
    receipts: z.array(DecisionReceiptZod),
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative(),
  })
  .superRefine((req, ctx) => {
    const requiresConstrained =
      req.execution?.required === true ||
      req.riskLevel === 'high' ||
      req.riskLevel === 'critical' ||
      req.purpose === 'transaction' ||
      req.purpose === 'spend';
    if (requiresConstrained && req.optionSource !== 'constrained') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['optionSource'],
        message:
          'High-risk, execution-backed, spend, and transaction decisions must use optionSource: "constrained".',
      });
    }
    if (req.optionSource === 'authored') {
      for (let qIdx = 0; qIdx < req.questions.length; qIdx += 1) {
        const question = req.questions[qIdx]!;
        for (let oIdx = 0; oIdx < question.options.length; oIdx += 1) {
          if (question.options[oIdx]!.actionPayload !== undefined) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['questions', qIdx, 'options', oIdx, 'actionPayload'],
              message:
                'Authored decisions cannot attach actionPayload to options; use optionSource: "constrained".',
            });
          }
        }
      }
    }
  });

export interface DecisionRequest {
  readonly version: typeof DECISION_CONTRACT_VERSION;
  readonly id: string;
  readonly orgId: OrgId;
  readonly conversationId?: ConversationId;
  readonly correlationId: string;
  readonly purpose: DecisionPurpose;
  readonly optionSource: DecisionOptionSource;
  readonly title: string;
  readonly description?: string;
  readonly blocks?: readonly SurfaceResponseBlock[];
  readonly questions: readonly DecisionQuestion[];
  readonly defaultOptionId?: string;
  readonly allowDefer: boolean;
  readonly requestedBy: string;
  readonly approvers?: DecisionApprovers;
  readonly scope: DecisionScope;
  readonly riskLevel: DecisionRiskLevel;
  readonly ownerOnly: boolean;
  readonly expiresAt: number | null;
  readonly revision: number;
  readonly supersedes?: string;
  readonly groupKey?: string;
  readonly priority: number;
  readonly execution?: DecisionExecutionSpec;
  readonly state: DecisionState;
  readonly answers: readonly DecisionAnswer[];
  readonly receipts: readonly DecisionReceipt[];
  readonly createdAt: number;
  readonly updatedAt: number;
}

export const DECISION_EVENT_TYPES = [
  'decision.requested',
  'decision.updated',
  'decision.answered',
  'decision.executing',
  'decision.completed',
  'decision.failed',
  'decision.uncertain',
  'decision.expired',
  'decision.cancelled',
] as const;

export type DecisionEventType = (typeof DECISION_EVENT_TYPES)[number];

export const DecisionEventZod = z.object({
  id: z.string().trim().min(1),
  seq: z.number().int().positive(),
  orgId: z.string().trim().min(1),
  conversationId: z.string().trim().min(1).optional(),
  type: z.enum(DECISION_EVENT_TYPES),
  decisionId: z.string().trim().min(1),
  revision: z.number().int().positive(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.number().int().nonnegative(),
});

export interface DecisionEvent {
  readonly id: string;
  readonly seq: number;
  readonly orgId: OrgId;
  readonly conversationId?: ConversationId;
  readonly type: DecisionEventType;
  readonly decisionId: string;
  readonly revision: number;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

export interface DecisionPolicyInput {
  readonly candidate: Omit<DecisionRequest, 'state' | 'answers' | 'receipts' | 'version'>;
  readonly actor: {
    readonly orgId: OrgId;
    readonly userId: UserId;
    readonly role?: string;
  };
}

export interface DecisionPolicyResult {
  readonly outcome: 'auto_allow' | 'ask' | 'deny';
  readonly options: readonly DecisionOption[];
  readonly optionSource: DecisionOptionSource;
  readonly reason: string;
  readonly receipt?: DecisionReceipt;
}
