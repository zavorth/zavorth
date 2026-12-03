import type { ConversationId, MessageId, OrgId, UserId } from '@zavorth/gateway-client-core';

export type ApprovalItemStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export type ConversationDecisionState =
  | 'draft'
  | 'pending'
  | 'answered'
  | 'denied'
  | 'expired'
  | 'cancelled'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'uncertain';

export type ApprovalItemExecutionStatus =
  | 'not_started'
  | 'executing'
  | 'succeeded'
  | 'failed'
  | 'unknown'
  | 'indeterminate';

export interface ApprovalSurfaceProjection {
  readonly profileId: string;
  readonly usedNativeButtons: boolean;
  readonly text: string;
}

export interface DecisionOptionItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly isRecommended?: boolean;
  readonly style?: 'primary' | 'secondary' | 'success' | 'danger';
}

export interface DecisionQuestionItem {
  readonly id: string;
  readonly question: string;
  readonly isMultiSelect: boolean;
  readonly options: readonly DecisionOptionItem[];
  readonly allowWriteIn: boolean;
  readonly writeInPlaceholder?: string;
}

export interface DecisionAnswerSubmission {
  readonly questionId: string;
  readonly selectedOptionIds: readonly string[];
  readonly writeInText?: string;
}

export interface ConversationApprovalItem {
  readonly id: string;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly action: string;
  readonly description?: string;
  readonly purpose?: string;
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  readonly revision?: number;
  readonly allowDefer?: boolean;
  readonly source?: 'decision';
  readonly decisionState?: ConversationDecisionState;
  readonly questions?: readonly DecisionQuestionItem[];
  readonly answers?: readonly DecisionAnswerSubmission[];
  readonly requestedBy: string;
  readonly requestedTo: UserId;
  readonly requestedByDisplayName?: string;
  readonly requestedToDisplayName?: string;
  readonly status: ApprovalItemStatus;
  readonly humanWaiting: boolean;
  readonly expiresAt: number | null;
  readonly createdAt: number;
  readonly decidedAt: number | null;
  readonly decidedBy: UserId | null;
  readonly executionStatus?: ApprovalItemExecutionStatus;
  readonly executionError?: string | null;
  readonly executedAt?: number | null;
  readonly stateLabel?: string;
  readonly surfaceProjection?: ApprovalSurfaceProjection;
  readonly surfaceProjectionDegraded?: boolean;
}
