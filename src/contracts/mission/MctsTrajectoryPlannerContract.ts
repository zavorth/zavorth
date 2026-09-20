/**
 * Adaptive MCTS & Dynamic Mission Planning Contracts (F18.5).
 *
 * Defines the contracts for Monte Carlo Tree Search mental simulations,
 * trajectory evaluation, risk-weighted reward calculation, and adaptive topology shifts.
 */

export interface MctsActionCandidate {
  readonly actionName: string;
  readonly actionParams: Readonly<Record<string, unknown>>;
  readonly baseSuccessProbability: number; // 0..1
  readonly riskScore: number; // 0..1 (higher = more dangerous)
  readonly estimatedTokens: number;
}

export interface MctsNode {
  readonly nodeId: string;
  readonly actionName: string;
  readonly actionParams: Readonly<Record<string, unknown>>;
  readonly parentId?: string;
  readonly childIds: string[];
  visits: number;
  totalReward: number;
  averageReward: number;
  readonly riskScore: number;
  readonly estimatedTokens: number;
  ucb1Score: number;
}

export interface MctsSimulationResult {
  readonly selectedNode: MctsNode;
  readonly bestTrajectory: readonly MctsNode[];
  readonly totalSimulations: number;
  readonly projectedSuccessProbability: number;
  readonly recommendedTopology: 'fanout' | 'adversarial' | 'tournament' | 'loop';
  readonly planId: string;
  /** Nodes dropped before simulation because the step-level reward model rejected them. */
  readonly prunedBranchesCount?: number;
  /** Cognitive effort bucket that governed this simulation, when one was assigned. */
  readonly computeEffort?: string;
  /** Number of nodes whose rollout ended early because physical verification failed. */
  readonly earlyTerminated?: number;
}

export interface MissionTopologyAdaptationReceipt {
  readonly receiptId: string;
  readonly missionId: string;
  readonly initialTopology: 'fanout' | 'adversarial' | 'tournament' | 'loop';
  readonly adaptedTopology: 'fanout' | 'adversarial' | 'tournament' | 'loop';
  readonly triggerReason: string;
  readonly riskDelta: number;
  readonly timestamp: string;
  readonly receiptHash: string;
}
