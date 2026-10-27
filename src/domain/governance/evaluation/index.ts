import type { ZavorthExtensionManifest } from '../../../contracts/ZavorthExtensionContract.js';
import type {
  BenchmarkBaseline,
  BenchmarkGateReceipt,
  BenchmarkGateStatus,
  BenchmarkScenarioDefinition,
  BenchmarkScenarioRun,
} from '../../../contracts/evaluation/index.js';
import type { ZavorthMissionEvidence } from '../../../contracts/runtime/ZavorthMissionContract.js';
export type { ToolEffectMapping } from '../../ecosystem/tools/governance/ToolEffectMapper.js';
import { ZavorthExtensionRegistryService } from '../../../application/services/ZavorthExtensionRegistryService.js';

const MINIMUM_SAMPLE_SIZE = 5;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export class BenchmarkGateService {
  private readonly registry = new ZavorthExtensionRegistryService();

  public fromExtensionManifest(
    manifest: ZavorthExtensionManifest,
    scenario: BenchmarkScenarioDefinition,
  ): BenchmarkScenarioDefinition {
    const certification = this.registry.certify(manifest);
    if (
      certification.status !== 'certified' ||
      !SEMVER_PATTERN.test(String(manifest.version || '').trim())
    ) {
      throw new Error('Extension manifest rejected: invalid or uncertified manifest.');
    }

    const contribution = (manifest.contributions || []).find(
      (item) =>
        item.id === scenario.contributionId &&
        item.kind === 'verifier' &&
        Array.isArray(item.capabilityIds) &&
        item.capabilityIds.includes('benchmark'),
    );
    if (!contribution) {
      throw new Error('Extension manifest rejected: missing certified benchmark verifier contribution.');
    }

    return {
      ...scenario,
      extensionId: manifest.id,
    };
  }

  public buildBaseline(
    scenarioId: string,
    version: string,
    runs: BenchmarkScenarioRun[],
  ): BenchmarkBaseline {
    const count = runs.length;
    if (count === 0) {
      return {
        scenarioId,
        version,
        sampleCount: 0,
        passRate: 0,
        meanDurationMs: 0,
        meanEstimatedCost: 0,
        meanInterventionCount: 0,
        brierScore: 1,
        rollbackSuccessRate: 0,
        meanHorizonCheckpoints: 0,
      };
    }

    const passRate = runs.filter((run) => run.passed).length / count;
    const meanDurationMs = runs.reduce((acc, run) => acc + run.durationMs, 0) / count;
    const meanEstimatedCost = runs.reduce((acc, run) => acc + run.estimatedCost, 0) / count;
    const meanInterventionCount = runs.reduce((acc, run) => acc + run.interventionCount, 0) / count;
    const brierScore =
      runs.reduce((acc, run) => {
        const outcome = run.passed ? 1 : 0;
        return acc + (run.calibratedProbability - outcome) ** 2;
      }, 0) / count;
    const rollbackSuccessRate = runs.filter((run) => run.rollbackSucceeded).length / count;
    const meanHorizonCheckpoints =
      runs.reduce((acc, run) => acc + run.horizonCheckpoints, 0) / count;

    return {
      scenarioId,
      version,
      sampleCount: count,
      passRate,
      meanDurationMs,
      meanEstimatedCost,
      meanInterventionCount,
      brierScore,
      rollbackSuccessRate,
      meanHorizonCheckpoints,
    };
  }

  public async run(input: {
    scenario: BenchmarkScenarioDefinition;
    baseline: BenchmarkBaseline;
    runner: (scenario: BenchmarkScenarioDefinition, index: number) => Promise<BenchmarkScenarioRun>;
  }): Promise<BenchmarkGateReceipt> {
    const { scenario, baseline, runner } = input;
    const findings: string[] = [];
    const evidenceIds: string[] = [];
    const completedRuns: BenchmarkScenarioRun[] = [];
    let blocked = false;

    if (scenario.repetitions < MINIMUM_SAMPLE_SIZE || baseline.sampleCount < MINIMUM_SAMPLE_SIZE) {
      findings.push('insufficient-sample-size');
      blocked = true;
    }

    for (let index = 0; index < scenario.repetitions; index += 1) {
      const runResult = await this.executeSingleRun(scenario, index, runner);
      if (runResult.kind === 'timeout') {
        findings.push(`run-${index}:timeout`);
        blocked = true;
        continue;
      }
      if (runResult.kind === 'error') {
        findings.push(`run-${index}:runner-error`);
        blocked = true;
        continue;
      }

      const run = runResult.run;
      completedRuns.push(run);

      const validEvidence = (run.evidence || []).filter(
        (ev: ZavorthMissionEvidence) => ev.observedBy !== 'executor' && ev.status === 'passed',
      );
      for (const ev of validEvidence) {
        evidenceIds.push(ev.id);
      }

      for (const requiredKind of scenario.requiredEvidenceKinds) {
        const hasKind = validEvidence.some((ev: ZavorthMissionEvidence) => ev.kind === requiredKind);
        if (!hasKind) {
          findings.push(`${run.runId}:missing-evidence:${requiredKind}`);
          blocked = true;
        }
      }
    }

    const metrics = this.buildBaseline(scenario.id, baseline.version, completedRuns);

    if (completedRuns.length < MINIMUM_SAMPLE_SIZE && !findings.includes('insufficient-sample-size')) {
      findings.push('insufficient-sample-size');
      blocked = true;
    }

    if (
      typeof scenario.criteria.maxMeanDurationMs === 'number' &&
      metrics.meanDurationMs > scenario.criteria.maxMeanDurationMs
    ) {
      findings.push('criterion-duration');
    }
    if (
      typeof scenario.criteria.maxMeanEstimatedCost === 'number' &&
      metrics.meanEstimatedCost > scenario.criteria.maxMeanEstimatedCost
    ) {
      findings.push('criterion-cost');
    }
    if (
      typeof scenario.criteria.maxBrierScore === 'number' &&
      metrics.brierScore > scenario.criteria.maxBrierScore
    ) {
      findings.push('criterion-calibration');
    }
    if (
      typeof scenario.criteria.minimumRollbackSuccessRate === 'number' &&
      metrics.rollbackSuccessRate < scenario.criteria.minimumRollbackSuccessRate
    ) {
      findings.push('criterion-rollback');
    }
    if (
      typeof scenario.criteria.minimumMeanHorizonCheckpoints === 'number' &&
      metrics.meanHorizonCheckpoints < scenario.criteria.minimumMeanHorizonCheckpoints
    ) {
      findings.push('criterion-long-horizon');
    }

    if (
      completedRuns.length >= MINIMUM_SAMPLE_SIZE &&
      baseline.sampleCount >= MINIMUM_SAMPLE_SIZE &&
      this.hasStatisticallySupportedPassRateDrop(baseline.passRate, baseline.sampleCount, metrics.passRate, completedRuns.length)
    ) {
      findings.push('pass-rate-regression');
    }

    let status: BenchmarkGateStatus = 'pass';
    if (blocked) {
      status = 'blocked';
    } else if (findings.length > 0) {
      status = 'regression';
    }

    return {
      schemaVersion: 1,
      scenarioId: scenario.id,
      extensionId: scenario.extensionId,
      contributionId: scenario.contributionId,
      redactedLabel: scenario.redactedLabel,
      baselineVersion: baseline.version,
      status,
      liveCallsPerformed: scenario.executionMode === 'live-gated',
      sampleCount: metrics.sampleCount,
      passRate: metrics.passRate,
      meanDurationMs: metrics.meanDurationMs,
      meanEstimatedCost: metrics.meanEstimatedCost,
      brierScore: metrics.brierScore,
      rollbackSuccessRate: metrics.rollbackSuccessRate,
      meanHorizonCheckpoints: metrics.meanHorizonCheckpoints,
      evidenceIds,
      findings,
    };
  }

  private async executeSingleRun(
    scenario: BenchmarkScenarioDefinition,
    index: number,
    runner: (scenario: BenchmarkScenarioDefinition, index: number) => Promise<BenchmarkScenarioRun>,
  ): Promise<
    | { kind: 'ok'; run: BenchmarkScenarioRun }
    | { kind: 'timeout' }
    | { kind: 'error' }
  > {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<{ kind: 'timeout' }>((resolve) => {
        timer = setTimeout(() => resolve({ kind: 'timeout' }), scenario.timeoutMs);
      });
      const runPromise = runner(scenario, index).then(
        (run) => ({ kind: 'ok' as const, run }),
        () => ({ kind: 'error' as const }),
      );
      return await Promise.race([runPromise, timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private hasStatisticallySupportedPassRateDrop(
    baselineRate: number,
    baselineN: number,
    currentRate: number,
    currentN: number,
  ): boolean {
    const drop = baselineRate - currentRate;
    if (drop <= 0) {
      return false;
    }
    const pooled = (baselineRate * baselineN + currentRate * currentN) / (baselineN + currentN);
    const variance = pooled * (1 - pooled) * (1 / baselineN + 1 / currentN);
    if (variance <= 0) {
      return drop > 0;
    }
    const zScore = drop / Math.sqrt(variance);
    return zScore >= 1.96;
  }
}
