import crypto from 'node:crypto';
import type {
  MctsActionCandidate,
  MctsNode,
  MctsSimulationResult,
} from '../../contracts/mission/MctsTrajectoryPlannerContract.js';

export interface MctsPlannerOptions {
  readonly explorationConstant?: number; // c in UCB1, default sqrt(2) ~ 1.414
  readonly defaultIterations?: number;
}

export class MctsTrajectoryPlanner {
  private readonly c: number;
  private readonly defaultIterations: number;

  constructor(options: MctsPlannerOptions = {}) {
    this.c = options.explorationConstant ?? 1.41421356;
    this.defaultIterations = options.defaultIterations ?? 50;
  }

  public planTrajectory(
    rootActionName: string,
    candidates: readonly MctsActionCandidate[],
    iterations: number = this.defaultIterations,
  ): MctsSimulationResult {
    if (candidates.length === 0) {
      throw new Error('MCTS Planner requires at least one action candidate.');
    }

    const nodes = new Map<string, MctsNode>();

    // 1. Initialize Root Node
    const rootNode: MctsNode = {
      nodeId: 'node_root',
      actionName: rootActionName,
      actionParams: {},
      childIds: [],
      visits: 0,
      totalReward: 0,
      averageReward: 0,
      riskScore: 0,
      estimatedTokens: 0,
      ucb1Score: Infinity,
    };
    nodes.set(rootNode.nodeId, rootNode);

    // 2. Expand Root with candidates
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const childId = `node_cand_${i}_${crypto.randomBytes(4).toString('hex')}`;
      const childNode: MctsNode = {
        nodeId: childId,
        actionName: cand.actionName,
        actionParams: cand.actionParams,
        parentId: rootNode.nodeId,
        childIds: [],
        visits: 0,
        totalReward: 0,
        averageReward: 0,
        riskScore: cand.riskScore,
        estimatedTokens: cand.estimatedTokens,
        ucb1Score: Infinity,
      };
      nodes.set(childId, childNode);
      rootNode.childIds.push(childId);
    }

    // 3. Run MCTS Iterations (Selection, Expansion, Rollout, Backpropagation)
    for (let iter = 0; iter < iterations; iter++) {
      // Step A: Selection via UCB1
      const selectedChild = this.selectBestUcbChild(rootNode, nodes);

      // Step B: Simulation / Rollout
      const candidateInfo = candidates.find((c) => c.actionName === selectedChild.actionName)!;
      const rolloutReward = this.simulateRollout(candidateInfo);

      // Step C: Backpropagation
      selectedChild.visits += 1;
      selectedChild.totalReward += rolloutReward;
      selectedChild.averageReward = selectedChild.totalReward / selectedChild.visits;

      rootNode.visits += 1;
      rootNode.totalReward += rolloutReward;
      rootNode.averageReward = rootNode.totalReward / rootNode.visits;

      // Update UCB1 for all children of root
      for (const cid of rootNode.childIds) {
        const cnode = nodes.get(cid)!;
        cnode.ucb1Score = this.computeUcb1(cnode, rootNode.visits);
      }
    }

    // 4. Select Best Node based on highest average reward / lowest risk
    let bestChild = nodes.get(rootNode.childIds[0])!;
    for (const cid of rootNode.childIds) {
      const node = nodes.get(cid)!;
      if (node.averageReward > bestChild.averageReward) {
        bestChild = node;
      }
    }

    // 5. Recommend Topology based on risk and reward distribution
    const recommendedTopology = this.inferTopology(bestChild, candidates);
    const planId = `plan_mcts_${crypto.randomBytes(6).toString('hex')}`;

    return {
      selectedNode: bestChild,
      bestTrajectory: [rootNode, bestChild],
      totalSimulations: iterations,
      projectedSuccessProbability: Math.min(1.0, Math.max(0.0, bestChild.averageReward)),
      recommendedTopology,
      planId,
    };
  }

  private selectBestUcbChild(parent: MctsNode, nodes: Map<string, MctsNode>): MctsNode {
    let best = nodes.get(parent.childIds[0])!;
    for (const cid of parent.childIds) {
      const child = nodes.get(cid)!;
      if (child.visits === 0) return child; // Unvisited first
      if (child.ucb1Score > best.ucb1Score) {
        best = child;
      }
    }
    return best;
  }

  private simulateRollout(candidate: MctsActionCandidate): number {
    // Reward is baseSuccessProbability discounted by riskScore
    const riskDiscount = 1 - candidate.riskScore * 0.7;
    const noise = (Math.random() - 0.5) * 0.1;
    return Math.max(0, Math.min(1, candidate.baseSuccessProbability * riskDiscount + noise));
  }

  private computeUcb1(node: MctsNode, parentVisits: number): number {
    if (node.visits === 0) return Infinity;
    const exploitation = node.averageReward;
    const exploration = this.c * Math.sqrt(Math.log(parentVisits) / node.visits);
    return exploitation + exploration;
  }

  private inferTopology(
    bestChild: MctsNode,
    candidates: readonly MctsActionCandidate[],
  ): 'fanout' | 'adversarial' | 'tournament' | 'loop' {
    if (bestChild.riskScore > 0.55) {
      return 'adversarial';
    }
    const highQualityCandidates = candidates.filter((c) => c.baseSuccessProbability > 0.75);
    if (highQualityCandidates.length >= 2) {
      return 'tournament';
    }
    if (candidates.length > 1 && bestChild.riskScore < 0.25) {
      return 'fanout';
    }
    return 'loop';
  }
}
