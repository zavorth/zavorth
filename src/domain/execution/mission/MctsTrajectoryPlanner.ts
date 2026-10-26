import crypto from 'node:crypto';
import type {
  MctsActionCandidate,
  MctsNode,
  MctsSimulationResult,
} from '../../../contracts/mission/MctsTrajectoryPlannerContract.js';
import { StepLevelProcessRewardModel } from './StepLevelProcessRewardModel.js';
import { InterleavedSandboxVerifier, type SandboxRunner } from './InterleavedSandboxVerifier.js';

export interface MctsPlannerOptions {
  readonly explorationConstant?: number;
  readonly defaultIterations?: number;
  readonly rewardModel?: StepLevelProcessRewardModel;
  readonly sandboxRunner?: SandboxRunner | null;
}

export class MctsTrajectoryPlanner {
  private readonly c: number;
  private readonly defaultIterations: number;
  private readonly rewardModel: StepLevelProcessRewardModel;
  private readonly sandboxVerifier: InterleavedSandboxVerifier;
  private prunedBranches = 0;

  constructor(options: MctsPlannerOptions = {}) {
    this.c = options.explorationConstant ?? 1.41421356;
    this.defaultIterations = options.defaultIterations ?? 50;
    this.rewardModel = options.rewardModel ?? new StepLevelProcessRewardModel();
    this.sandboxVerifier = new InterleavedSandboxVerifier(options.sandboxRunner ?? null);
  }

  public async planTrajectory(
    rootActionName: string,
    candidates: readonly MctsActionCandidate[],
    iterations: number = this.defaultIterations,
  ): Promise<MctsSimulationResult> {
    this.prunedBranches = 0;
    if (candidates.length === 0) {
      throw new Error('MCTS Planner requires at least one action candidate.');
    }

    const nodes = new Map<string, MctsNode>();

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

    const admissible: MctsActionCandidate[] = [];
    for (const candidate of candidates) {
      const reward = this.rewardModel.rewardStep({
        actionName: candidate.actionName,
        actionParams: candidate.actionParams,
        riskScore: candidate.riskScore,
        paramsWellFormed: true,
      });
      if (reward.shouldPrune) {
        this.prunedBranches += 1;
        continue;
      }
      admissible.push(candidate);
    }

    if (admissible.length === 0) {
      throw new Error('MCTS Planner: every candidate failed admission (pruned).');
    }

    for (let i = 0; i < admissible.length; i++) {
      const cand = admissible[i]!;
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

    for (let iter = 0; iter < iterations; iter++) {
      const selectedChild = this.selectBestUcbChild(rootNode, nodes);
      const candidateInfo = admissible.find((c) => c.actionName === selectedChild.actionName)
        ?? admissible[iter % admissible.length]!;

      const modelReward = this.simulateRollout(candidateInfo);
      const grounded = await this.sandboxVerifier.assess({
        actionName: candidateInfo.actionName,
        actionParams: candidateInfo.actionParams,
        modelReward,
      });
      const rolloutReward = grounded.groundedReward;

      selectedChild.visits += 1;
      selectedChild.totalReward += rolloutReward;
      selectedChild.averageReward = selectedChild.totalReward / selectedChild.visits;

      rootNode.visits += 1;
      rootNode.totalReward += rolloutReward;
      rootNode.averageReward = rootNode.totalReward / rootNode.visits;

      for (const cid of rootNode.childIds) {
        const cnode = nodes.get(cid);
        if (cnode) {
          cnode.ucb1Score = this.computeUcb1(cnode, rootNode.visits);
        }
      }
    }

    let bestChild = nodes.get(rootNode.childIds[0])!;
    for (const cid of rootNode.childIds) {
      const node = nodes.get(cid);
      if (node && node.averageReward > bestChild.averageReward) {
        bestChild = node;
      }
    }

    const recommendedTopology = this.inferTopology(bestChild, admissible);
    const planId = `plan_mcts_${crypto.randomBytes(6).toString('hex')}`;

    return {
      selectedNode: bestChild,
      bestTrajectory: [rootNode, bestChild],
      totalSimulations: iterations,
      projectedSuccessProbability: Math.min(1.0, Math.max(0.0, bestChild.averageReward)),
      recommendedTopology,
      planId,
      prunedBranchesCount: this.prunedBranches,
    };
  }

  public getPrunedBranchesCount(): number {
    return this.prunedBranches;
  }

  private selectBestUcbChild(parent: MctsNode, nodes: Map<string, MctsNode>): MctsNode {
    let best = nodes.get(parent.childIds[0])!;
    for (const cid of parent.childIds) {
      const child = nodes.get(cid);
      if (!child) continue;
      if (child.ucb1Score > best.ucb1Score) best = child;
    }
    return best;
  }

  private computeUcb1(node: MctsNode, parentVisits: number): number {
    if (node.visits === 0) return Infinity;
    const exploitation = node.averageReward;
    const exploration = this.c * Math.sqrt(Math.log(parentVisits) / node.visits);
    const riskPenalty = node.riskScore * 0.25;
    return exploitation + exploration - riskPenalty;
  }

  private simulateRollout(candidate: MctsActionCandidate): number {
    let reward = candidate.baseSuccessProbability;
    reward = reward * (1 - candidate.riskScore * 0.5);
    reward += 0.02 * Math.random();
    return Math.min(1.0, Math.max(0.0, reward));
  }

  private inferTopology(
    bestNode: MctsNode,
    candidates: readonly MctsActionCandidate[],
  ): 'fanout' | 'adversarial' | 'tournament' | 'loop' {
    const avgRisk = candidates.reduce((acc, c) => acc + c.riskScore, 0) / candidates.length;
    if (avgRisk > 0.6) return 'adversarial';
    if (bestNode.riskScore > 0.4) return 'tournament';
    const highVariance = candidates.some((c) => c.baseSuccessProbability > 0.8 && c.riskScore > 0.5);
    if (highVariance) return 'tournament';
    return 'fanout';
  }
}
