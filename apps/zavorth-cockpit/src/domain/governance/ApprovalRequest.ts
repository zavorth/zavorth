import type { SecurityHunk } from './SecurityHunk';

export type DangerRating = 'safe' | 'caution' | 'high_impact' | 'critical_danger';

export interface ApprovalRequest {
  readonly id: string;
  readonly missionId: string;
  readonly agentId: string;
  readonly actionType: string;
  readonly targetResource: string;
  readonly dangerRating: DangerRating;
  readonly requestedAt: number;
  readonly hunks: readonly SecurityHunk[];
  readonly justification: string;
  readonly status: 'pending' | 'approved' | 'rejected';
  readonly decidedAt?: number;
  readonly feedbackComment?: string;
}
