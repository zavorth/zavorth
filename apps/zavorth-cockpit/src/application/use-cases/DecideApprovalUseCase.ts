import { IGatewayTransportPort } from '../ports/IGatewayTransportPort';
import { TrustLoopAggregate } from '@domain/governance/TrustLoopAggregate';

export class DecideApprovalUseCase {
  public constructor(private readonly gateway: IGatewayTransportPort) {}

  public async execute(
    trustLoop: TrustLoopAggregate,
    requestId: string,
    decision: 'granted' | 'denied',
    reason?: string,
  ): Promise<TrustLoopAggregate> {
    const result = await this.gateway.submitApprovalDecision(requestId, decision, reason);
    if (!result.success) {
      throw new Error(`Failed to commit approval decision for ${requestId}`);
    }
    return trustLoop.resolveApproval(requestId, decision);
  }
}
