import { SecurityHunk } from './SecurityHunk';

export type ApprovalTier = 'standard' | 'elevated' | 'critical';

export type ApprovalDecision = 'pending' | 'granted' | 'denied';

export class ApprovalRequest {
  public constructor(
    public readonly requestId: string,
    public readonly title: string,
    public readonly description: string,
    public readonly tier: ApprovalTier,
    public readonly decision: ApprovalDecision,
    public readonly requestedAt: string,
    public readonly hunks: ReadonlyArray<SecurityHunk>,
    public readonly resolvedAt?: string,
    public readonly auditSignature?: string,
  ) {}

  public isPending(): boolean {
    return this.decision === 'pending';
  }

  public resolve(decision: 'granted' | 'denied', signature?: string): ApprovalRequest {
    return new ApprovalRequest(
      this.requestId,
      this.title,
      this.description,
      this.tier,
      decision,
      this.requestedAt,
      this.hunks,
      new Date().toISOString(),
      signature ?? this.auditSignature,
    );
  }
}
