import type { ConversationId, MessageId, OrgId, UserId } from '@zavorth/gateway-client-core';

export type ApprovalItemStatus = 'pending' | 'approved' | 'rejected' | 'expired';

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

export interface ConversationApprovalItem {
  readonly id: string;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly action: string;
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
