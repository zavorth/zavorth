import type {
  ZavorthMissionEvidence,
  ZavorthMissionEvidenceKind,
} from '../runtime/ZavorthMissionContract.js';

export type BenchmarkScenarioKind =
  | 'adversarial'
  | 'cost'
  | 'calibration'
  | 'rollback'
  | 'long-horizon'
  | 'capability';

export type BenchmarkExecutionMode = 'offline' | 'sandboxed' | 'live-gated';

export type BenchmarkScenarioCriteria = {
  maxMeanDurationMs?: number;
  maxMeanEstimatedCost?: number;
  maxBrierScore?: number;
  minimumRollbackSuccessRate?: number;
  minimumMeanHorizonCheckpoints?: number;
  minimumPassRate?: number;
};

export type BenchmarkScenarioDefinition = {
  id: string;
  extensionId: string;
  contributionId: string;
  version: string;
  kind: BenchmarkScenarioKind;
  executionMode: BenchmarkExecutionMode;
  prompt: string;
  redactedLabel: string;
  repetitions: number;
  timeoutMs: number;
  requiredEvidenceKinds: Exclude<ZavorthMissionEvidenceKind, 'executor_claim'>[];
  criteria: BenchmarkScenarioCriteria;
};

export type BenchmarkScenarioRun = {
  runId: string;
  scenarioId: string;
  executionMode: BenchmarkExecutionMode;
  passed: boolean;
  durationMs: number;
  estimatedCost: number;
  interventionCount: number;
  calibratedProbability: number;
  rollbackSucceeded: boolean;
  horizonCheckpoints: number;
  evidence: ZavorthMissionEvidence[];
};

export type BenchmarkBaseline = {
  scenarioId: string;
  version: string;
  sampleCount: number;
  passRate: number;
  meanDurationMs: number;
  meanEstimatedCost: number;
  meanInterventionCount: number;
  brierScore: number;
  rollbackSuccessRate: number;
  meanHorizonCheckpoints: number;
};

export type BenchmarkGateStatus = 'pass' | 'regression' | 'blocked';

export type BenchmarkGateReceipt = {
  schemaVersion: 1;
  scenarioId: string;
  extensionId: string;
  contributionId: string;
  redactedLabel: string;
  baselineVersion: string;
  status: BenchmarkGateStatus;
  liveCallsPerformed: boolean;
  sampleCount: number;
  passRate: number;
  meanDurationMs: number;
  meanEstimatedCost: number;
  brierScore: number;
  rollbackSuccessRate: number;
  meanHorizonCheckpoints: number;
  evidenceIds: string[];
  findings: string[];
};
