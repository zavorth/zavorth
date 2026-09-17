/**
 * Autonomous Agent Swarm & A2A Task Marketplace Contracts (F18.4).
 *
 * Defines the peer protocols, decentralized SLA auctions, execution envelopes,
 * and cryptographic swarm receipts.
 */

export interface AgentPeerDescriptor {
  readonly agentId: string;
  readonly name: string;
  readonly endpoint: string;
  readonly capabilities: readonly string[];
  readonly pricePerTaskSatoshis: number;
  readonly maxConcurrency: number;
  reputationScore: number; // 0..100
  status: 'available' | 'busy' | 'quarantined' | 'offline';
}

export interface TaskAuctionRequest {
  readonly taskId: string;
  readonly title: string;
  readonly description: string;
  readonly requiredCapabilities: readonly string[];
  readonly maxBudgetSatoshis: number;
  readonly maxTimeoutMs: number;
}

export interface TaskBid {
  readonly bidId: string;
  readonly agentId: string;
  readonly taskId: string;
  readonly offeredPriceSatoshis: number;
  readonly estimatedDurationMs: number;
  readonly slaGuaranteeMs: number;
}

export interface TaskExecutionEnvelope {
  readonly taskId: string;
  readonly assignedAgentId: string;
  readonly deadline: string;
  readonly maxTokens: number;
  readonly verificationCriteria: string;
}

export interface TaskExecutionResult {
  readonly taskId: string;
  readonly agentId: string;
  readonly status: 'success' | 'sla_breach' | 'failure';
  readonly output: unknown;
  readonly executionTimeMs: number;
  readonly tokensUsed: number;
  readonly proofHash: string;
  readonly wasReplaced?: boolean;
}

export interface SwarmConsolidationReceipt {
  readonly receiptId: string;
  readonly missionId: string;
  readonly taskResults: readonly TaskExecutionResult[];
  readonly totalSatoshisSpent: number;
  readonly agentsUsed: readonly string[];
  readonly replacedAgentsCount: number;
  readonly receiptHash: string;
  readonly completedAt: string;
}
