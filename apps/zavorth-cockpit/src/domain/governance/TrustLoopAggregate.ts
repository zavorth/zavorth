import { ApprovalRequest } from './ApprovalRequest';
import { GovernanceScore } from './GovernanceScore';

export class TrustLoopAggregate {
  public constructor(
    public readonly pendingApprovals: ReadonlyArray<ApprovalRequest>,
    public readonly resolvedApprovals: ReadonlyArray<ApprovalRequest>,
    public readonly score: GovernanceScore,
    public readonly isAutoApprovalEnabled: boolean,
  ) {}

  public static initialize(): TrustLoopAggregate {
    return new TrustLoopAggregate(
      [],
      [],
      GovernanceScore.calculate(0, 0),
      false,
    );
  }

  public enqueueApproval(request: ApprovalRequest): TrustLoopAggregate {
    const nextPending = [...this.pendingApprovals, request];
    const nextScore = GovernanceScore.calculate(nextPending.length, this.resolvedApprovals.length);
    return new TrustLoopAggregate(
      nextPending,
      this.resolvedApprovals,
      nextScore,
      this.isAutoApprovalEnabled,
    );
  }

  public resolveApproval(requestId: string, decision: 'granted' | 'denied'): TrustLoopAggregate {
    const target = this.pendingApprovals.find((r) => r.requestId === requestId);
    if (!target) {
      return this;
    }

    const resolved = target.resolve(decision);
    const nextPending = this.pendingApprovals.filter((r) => r.requestId !== requestId);
    const nextResolved = [resolved, ...this.resolvedApprovals];
    const nextScore = GovernanceScore.calculate(nextPending.length, nextResolved.length);

    return new TrustLoopAggregate(
      nextPending,
      nextResolved,
      nextScore,
      this.isAutoApprovalEnabled,
    );
  }
}
