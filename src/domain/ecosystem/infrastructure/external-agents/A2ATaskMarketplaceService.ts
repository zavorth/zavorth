import * as crypto from 'node:crypto';
import type {
  AgentPeerDescriptor,
  TaskAuctionRequest,
  TaskBid,
  TaskExecutionEnvelope,
} from '../../../../contracts/swarm/AgentSwarmMeshContract.js';

export class A2ATaskMarketplaceService {
  public holdAuction(
    task: TaskAuctionRequest,
    availablePeers: readonly AgentPeerDescriptor[],
  ): { winningBid: TaskBid; envelope: TaskExecutionEnvelope } | null {
    // 1. Filter eligible candidates
    const eligible = availablePeers.filter((peer) => {
      if (peer.status !== 'available') return false;
      if (peer.reputationScore < 30) return false;
      return task.requiredCapabilities.every((reqCap) => peer.capabilities.includes(reqCap));
    });

    if (eligible.length === 0) return null;

    // 2. Generate simulated bids from eligible peers
    const bids: TaskBid[] = eligible.map((peer) => {
      const offeredPrice = Math.min(task.maxBudgetSatoshis, peer.pricePerTaskSatoshis);
      const estDuration = Math.min(task.maxTimeoutMs, 2000 + Math.floor(Math.random() * 3000));
      return {
        bidId: `bid_${crypto.randomBytes(6).toString('hex')}`,
        agentId: peer.agentId,
        taskId: task.taskId,
        offeredPriceSatoshis: offeredPrice,
        estimatedDurationMs: estDuration,
        slaGuaranteeMs: Math.floor(estDuration * 1.5),
      };
    });

    // 3. Score and select winner
    bids.sort((a, b) => {
      const peerA = eligible.find((p) => p.agentId === a.agentId)!;
      const peerB = eligible.find((p) => p.agentId === b.agentId)!;

      // Composite score: higher reputation, lower price
      const scoreA = peerA.reputationScore * 0.6 - (a.offeredPriceSatoshis / task.maxBudgetSatoshis) * 40;
      const scoreB = peerB.reputationScore * 0.6 - (b.offeredPriceSatoshis / task.maxBudgetSatoshis) * 40;
      return scoreB - scoreA;
    });

    const winningBid = bids[0];
    const deadline = new Date(Date.now() + winningBid.slaGuaranteeMs).toISOString();

    const envelope: TaskExecutionEnvelope = {
      taskId: task.taskId,
      assignedAgentId: winningBid.agentId,
      deadline,
      maxTokens: 4096,
      verificationCriteria: `Completion of task: "${task.title}" meeting declared SLA.`,
    };

    return { winningBid, envelope };
  }
}
