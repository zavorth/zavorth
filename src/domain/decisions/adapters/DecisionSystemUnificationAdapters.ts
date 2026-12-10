import type { CreateDecisionInput } from '../application/DecisionService.js';
import type { DecisionQuestion } from '../../../contracts/decision/DecisionContract.js';
import type { ConversationId } from '../../../../packages/gateway-client-core/src/protocol.js';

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
export function adaptInquiryToDecisionInput(
  input: UnifiedInquiryAdapterInput,
): CreateDecisionInput {
  const questions: readonly DecisionQuestion[] = [
    {
      id: 'q1',
      prompt: input.question,
      options: (input.options ?? []).map((opt) => ({
        id: opt.id,
        label: opt.label,
      })),
      allowWriteIn: input.allowFreeText ?? true,
      required: true,
    },
  ];
  return {
    id: input.id,
    orgId: input.orgId,
    conversationId: input.conversationId as ConversationId,
    kind: 'inquiry',
    actionKey: 'inquiry:ask_user',
    title: input.question,
    summary: input.question,
    questions,
    requestedBy: input.requestedBy,
    requestedTo: input.requestedTo,
    metadata: { source: 'interactive_inquiry' },
  };
}

export function adaptPermissionToDecisionInput(
  input: UnifiedPermissionAdapterInput,
): CreateDecisionInput {
  return {
    id: input.id,
    orgId: input.orgId,
    conversationId: input.conversationId as ConversationId,
    kind: 'approval',
    actionKey: `permission:${input.toolName}`,
    title: input.action,
    summary: input.summary,
    requestedBy: input.requestedBy,
    requestedTo: input.requestedTo,
    metadata: { source: 'permission_service', toolName: input.toolName },
  };
}

export function adaptValueTransactionToDecisionInput(
  input: UnifiedValueTransactionAdapterInput,
): CreateDecisionInput {
  return {
    id: input.id,
    orgId: input.orgId,
    conversationId: input.conversationId as ConversationId,
    kind: 'approval',
    actionKey: `value_hub:${input.railId}`,
    title: `Authorize ${input.amount} ${input.currency} via ${input.railId}`,
    summary: `Recipient: ${input.recipient}`,
    requestedBy: input.requestedBy,
    requestedTo: input.requestedTo,
    metadata: {
      source: 'value_hub',
      railId: input.railId,
      amount: input.amount,
      currency: input.currency,
      recipient: input.recipient,
    },
  };
}
