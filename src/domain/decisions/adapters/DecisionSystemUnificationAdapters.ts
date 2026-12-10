import type { CreateDecisionInput } from '../application/DecisionService.js';
import { buildDecisionIdempotencyKey } from '../application/DecisionExecutor.js';
import type { DecisionExecutionSpec, DecisionQuestion } from '../../../contracts/decision/DecisionContract.js';
import type { ConversationId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';

export interface UnifiedInquiryAdapterInput {
  readonly id?: string;
  readonly orgId: string;
  readonly conversationId: string;
  readonly question: string;
  readonly options?: readonly { readonly id: string; readonly label: string }[];
  readonly allowFreeText?: boolean;
  readonly requestedBy: string;
  readonly requestedTo: string;
}

export interface UnifiedPermissionAdapterInput {
  readonly id?: string;
  readonly orgId: string;
  readonly conversationId: string;
  readonly action: string;
  readonly toolName: string;
  readonly summary: string;
  readonly requestedBy: string;
  readonly requestedTo: string;
}

export interface UnifiedValueTransactionAdapterInput {
  readonly id?: string;
  readonly orgId: string;
  readonly conversationId: string;
  readonly railId: string;
  readonly amount: number;
  readonly currency: string;
  readonly recipient: string;
  readonly requestedBy: string;
  readonly requestedTo: string;
}

/**
 * Adapts interactive inquiries (ask_user), runtime permission gates, and
 * agnostic Value Hub transaction requests into canonical DecisionService inputs.
 */
/**
 * Adapter decisions complete on their outcome (answer, approval, authorization);
 * the originating caller acts on that outcome. No executor is registered for
 * adapter refs, so marking execution required would fail completion with a
 * pre-execution error instead of delivering the decision.
 */
function adapterExecution(input: {
  orgId: string;
  seed: string;
  executorRef: string;
}): DecisionExecutionSpec {
  return {
    required: false,
    idempotencyKey: buildDecisionIdempotencyKey(input.orgId as OrgId, input.seed),
    executorRef: input.executorRef,
  };
}

export function adaptInquiryToDecisionInput(
  input: UnifiedInquiryAdapterInput,
): CreateDecisionInput {
  const questions: readonly DecisionQuestion[] = [
    {
      id: 'q1',
      question: input.question,
      isMultiSelect: false,
      options: (input.options ?? []).map((opt) => ({
        id: opt.id,
        label: opt.label,
      })),
      allowWriteIn: input.allowFreeText ?? true,
    },
  ];
  return {
    id: input.id,
    conversationId: input.conversationId as ConversationId,
    purpose: 'clarification',
    optionSource: 'authored',
    title: input.question,
    description: input.question,
    questions,
    requestedBy: input.requestedBy,
    approvers: { people: [input.requestedTo as UserId] },
    execution: adapterExecution({
      orgId: input.orgId,
      seed: `${input.id ?? 'inquiry:ask_user'}:${input.requestedBy}:${input.requestedTo}:${input.question}`,
      executorRef: 'inquiry:ask_user',
    }),
  };
}

export function adaptPermissionToDecisionInput(
  input: UnifiedPermissionAdapterInput,
): CreateDecisionInput {
  return {
    id: input.id,
    conversationId: input.conversationId as ConversationId,
    purpose: 'approval',
    optionSource: 'constrained',
    title: input.action,
    description: input.summary,
    questions: [
      {
        id: 'q_permission',
        question: input.action,
        isMultiSelect: false,
        options: [
          { id: 'allow', label: 'Allow', style: 'success' },
          { id: 'deny', label: 'Deny', style: 'danger' },
        ],
        allowWriteIn: false,
      },
    ],
    requestedBy: input.requestedBy,
    approvers: { people: [input.requestedTo as UserId] },
    execution: adapterExecution({
      orgId: input.orgId,
      seed: `${input.id ?? `permission:${input.toolName}`}:${input.requestedBy}:${input.requestedTo}:${input.action}`,
      executorRef: `permission:${input.toolName}`,
    }),
  };
}

export function adaptValueTransactionToDecisionInput(
  input: UnifiedValueTransactionAdapterInput,
): CreateDecisionInput {
  return {
    id: input.id,
    conversationId: input.conversationId as ConversationId,
    purpose: 'transaction',
    optionSource: 'constrained',
    title: `Authorize ${input.amount} ${input.currency} via ${input.railId}`,
    description: `Recipient: ${input.recipient}`,
    questions: [
      {
        id: 'q_tx',
        question: `Authorize ${input.amount} ${input.currency} via ${input.railId}?`,
        isMultiSelect: false,
        options: [
          { id: 'approve', label: 'Authorize', style: 'success' },
          { id: 'reject', label: 'Reject', style: 'danger' },
        ],
        allowWriteIn: false,
      },
    ],
    requestedBy: input.requestedBy,
    approvers: { people: [input.requestedTo as UserId] },
    execution: adapterExecution({
      orgId: input.orgId,
      seed: `${input.id ?? `value_hub:${input.railId}`}:${input.requestedBy}:${input.recipient}:${input.amount}:${input.currency}`,
      executorRef: `value_hub:${input.railId}`,
    }),
  };
}
