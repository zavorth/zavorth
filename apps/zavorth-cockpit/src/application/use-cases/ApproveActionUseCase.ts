import type { AgentRuntimeEventBusPort } from '../ports/AgentRuntimeEventBusPort';
import type { TrustLoopAggregate } from '../../domain/governance/TrustLoopAggregate';

export class ApproveActionUseCase {
  constructor(private readonly eventBus: AgentRuntimeEventBusPort) {}

  public async execute(
    trustLoop: TrustLoopAggregate,
    requestId: string,
    approved: boolean,
    comment?: string,
  ): Promise<void> {
    trustLoop.decide(requestId, approved, comment);
    await this.eventBus.sendApprovalDecision(requestId, approved, comment);
  }
}
