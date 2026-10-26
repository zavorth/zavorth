import crypto from 'node:crypto';
import type {
  MctsActionCandidate,
  MctsSimulationResult,
  MissionTopologyAdaptationReceipt,
} from '../../../contracts/mission/MctsTrajectoryPlannerContract.js';
import { MctsTrajectoryPlanner } from './MctsTrajectoryPlanner.js';
import { DualSystemComputeGovernorService, type MissionObservables } from './DualSystemComputeGovernorService.js';

export interface MissionState {
  readonly missionId: string;
  currentTopology: 'fanout' | 'adversarial' | 'tournament' | 'loop';
  consecutiveErrors: number;
  anomalyDetected: boolean;
}

export class AdaptiveMctsMissionHarness {
  private readonly planner: MctsTrajectoryPlanner;
  private readonly governor: DualSystemComputeGovernorService;
  private readonly missions = new Map<string, MissionState>();
  private readonly receipts: MissionTopologyAdaptationReceipt[] = [];

  constructor(planner?: MctsTrajectoryPlanner, governor?: DualSystemComputeGovernorService) {
    this.planner = planner ?? new MctsTrajectoryPlanner();
    this.governor = governor ?? new DualSystemComputeGovernorService();
  }

  public async planMission(
    missionId: string,
    objective: string,
    candidates: readonly MctsActionCandidate[],
    observables?: MissionObservables,
  ): Promise<MctsSimulationResult> {
    const effort = this.governor.assess({
      objectiveText: objective,
      ...observables,
    });
    const simulation = await this.planner.planTrajectory(
      objective,
      candidates,
      effort.allocatedIterations,
    );

    this.missions.set(missionId, {
      missionId,
      currentTopology: simulation.recommendedTopology,
      consecutiveErrors: 0,
      anomalyDetected: false,
    });

    return {
      ...simulation,
      computeEffort: effort.effort,
    };
  }

  public getMissionState(missionId: string): MissionState | null {
    return this.missions.get(missionId) ?? null;
  }

  public handleRuntimeAnomaly(
    missionId: string,
    error: Error,
    riskSpike: number = 0.6,
  ): MissionTopologyAdaptationReceipt {
    const mission = this.missions.get(missionId);
    if (!mission) {
      throw new Error(`Mission "${missionId}" not found in adaptive harness.`);
    }

    const previousTopology = mission.currentTopology;
    mission.consecutiveErrors += 1;
    mission.anomalyDetected = true;

    // Adapt topology: if fanout failed or risk spiked, shift to adversarial review
    let newTopology: 'fanout' | 'adversarial' | 'tournament' | 'loop';
    if (previousTopology === 'fanout') {
      newTopology = 'adversarial';
    } else if (previousTopology === 'adversarial') {
      newTopology = 'loop';
    } else {
      newTopology = 'adversarial';
    }

    mission.currentTopology = newTopology;

    const timestamp = new Date().toISOString();
    const payload = JSON.stringify({
      missionId,
      previousTopology,
      newTopology,
      errorMessage: error.message,
      riskSpike,
      timestamp,
    });
    const receiptHash = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `rcpt-adapt-${receiptHash.slice(0, 16)}`;

    const receipt: MissionTopologyAdaptationReceipt = {
      receiptId,
      missionId,
      initialTopology: previousTopology,
      adaptedTopology: newTopology,
      triggerReason: `Runtime error encountered: "${error.message}". Risk spiked by +${Math.round(riskSpike * 100)}%.`,
      riskDelta: riskSpike,
      timestamp,
      receiptHash,
    };

    this.receipts.push(receipt);
    return receipt;
  }

  public listAdaptationReceipts(): readonly MissionTopologyAdaptationReceipt[] {
    return this.receipts;
  }
}
