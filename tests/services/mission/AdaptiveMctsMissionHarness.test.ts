import { AdaptiveMctsMissionHarness } from '../../../src/services/mission/AdaptiveMctsMissionHarness.js';
import { ZavorthDynamicMissionHarnessService } from '../../../src/services/ZavorthDynamicMissionHarnessService.js';
import type { MctsActionCandidate } from '../../../src/contracts/mission/MctsTrajectoryPlannerContract.js';

describe('AdaptiveMctsMissionHarness (F18.5 - MCTS Trajectory & Dynamic Topology)', () => {
  let harness: AdaptiveMctsMissionHarness;

  beforeEach(() => {
    harness = new AdaptiveMctsMissionHarness();
  });

  it('selects the path of highest reward and lowest risk among simulated trajectories', () => {
    const candidates: MctsActionCandidate[] = [
      {
        actionName: 'direct_unsafe_sql_exec',
        actionParams: { mode: 'raw' },
        baseSuccessProbability: 0.9,
        riskScore: 0.85, // High risk of destructive side-effects
        estimatedTokens: 200,
      },
      {
        actionName: 'parameterized_orm_query',
        actionParams: { mode: 'safe_orm' },
        baseSuccessProbability: 0.85,
        riskScore: 0.05, // Extremely safe
        estimatedTokens: 350,
      },
      {
        actionName: 'legacy_table_dump',
        actionParams: { mode: 'dump' },
        baseSuccessProbability: 0.4,
        riskScore: 0.6,
        estimatedTokens: 1200,
      },
    ];

    const result = harness.planMission(
      'mission-db-query',
      'Execute query against user table',
      candidates,
    );

    expect(result.selectedNode).toBeDefined();
    // Parameterized safe query must win over raw SQL due to risk discount in MCTS
    expect(result.selectedNode.actionName).toBe('parameterized_orm_query');
    expect(result.totalSimulations).toBe(50);
    expect(result.projectedSuccessProbability).toBeGreaterThan(0.6);
    expect(result.planId).toMatch(/^plan_mcts_[a-f0-9]{12}$/);
  });

  it('adapts mission topology dynamically from fanout to adversarial upon runtime error', () => {
    const lowRiskCandidates: MctsActionCandidate[] = [
      {
        actionName: 'parallel_fetch_a',
        actionParams: {},
        baseSuccessProbability: 0.6,
        riskScore: 0.1,
        estimatedTokens: 100,
      },
      {
        actionName: 'parallel_fetch_b',
        actionParams: {},
        baseSuccessProbability: 0.6,
        riskScore: 0.1,
        estimatedTokens: 100,
      },
    ];

    // Initial plan resolves to fanout
    const plan = harness.planMission('mission-parallel', 'Fetch telemetry data', lowRiskCandidates);
    expect(plan.recommendedTopology).toBe('fanout');

    const stateBefore = harness.getMissionState('mission-parallel')!;
    expect(stateBefore.currentTopology).toBe('fanout');

    // Simulate unexpected runtime failure
    const receipt = harness.handleRuntimeAnomaly(
      'mission-parallel',
      new Error('Connection reset by remote peer during parallel fanout'),
      0.75,
    );

    expect(receipt.initialTopology).toBe('fanout');
    expect(receipt.adaptedTopology).toBe('adversarial');
    expect(receipt.receiptHash).toHaveLength(64);
    expect(receipt.receiptId).toMatch(/^rcpt-adapt-[a-f0-9]{16}$/);

    const stateAfter = harness.getMissionState('mission-parallel')!;
    expect(stateAfter.currentTopology).toBe('adversarial');
    expect(stateAfter.anomalyDetected).toBe(true);
    expect(stateAfter.consecutiveErrors).toBe(1);
  });

  it('integrates cleanly into ZavorthDynamicMissionHarnessService preview workflow', () => {
    const service = new ZavorthDynamicMissionHarnessService({
      adaptiveMctsHarness: harness,
    });

    expect(service.getAdaptiveMctsHarness()).toBe(harness);

    const snapshot = service.buildPreview({
      objective: 'Optimize database indexes and run safe query analysis',
      mode: 'normal',
      requestedEffects: ['read'],
    });

    expect(snapshot.workflow.mctsSimulation).toBeDefined();
    expect(snapshot.workflow.mctsSimulation?.totalSimulations).toBe(50);
    expect(snapshot.workflow.mctsSimulation?.planId).toMatch(/^plan_mcts_[a-f0-9]{12}$/);
    expect(snapshot.workflow.mctsSimulation?.selectedNode).toBeDefined();
  });
});
