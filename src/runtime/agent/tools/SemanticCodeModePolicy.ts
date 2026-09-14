export interface CodeModeCandidateOperation {
  readonly toolName: string;
  readonly estimatedLatencyMs?: number;
  readonly dependsOnPrevious?: boolean;
}

export interface CodeModePolicyConfig {
  readonly minOperationsForBatch: number;
  readonly networkRoundtripPenaltyMs: number;
  readonly disallowedBatchTools?: readonly string[];
}

export interface CodeModePolicyDecision {
  readonly shouldActivate: boolean;
  readonly reason: string;
  readonly estimatedRoundtripsSaved: number;
  readonly estimatedLatencySavingsMs: number;
  readonly batchToolCount: number;
}

export const DEFAULT_CODE_MODE_POLICY_CONFIG: CodeModePolicyConfig = {
  minOperationsForBatch: 2,
  networkRoundtripPenaltyMs: 350,
  disallowedBatchTools: [],
};

export class SemanticCodeModePolicy {
  public evaluate(
    operations: readonly CodeModeCandidateOperation[],
    config?: Partial<CodeModePolicyConfig>,
  ): CodeModePolicyDecision {
    const resolvedConfig: CodeModePolicyConfig = {
      ...DEFAULT_CODE_MODE_POLICY_CONFIG,
      ...(config || {}),
    };

    const count = operations.length;

    if (count === 0) {
      return {
        shouldActivate: false,
        reason: 'No operations provided for evaluation',
        estimatedRoundtripsSaved: 0,
        estimatedLatencySavingsMs: 0,
        batchToolCount: 0,
      };
    }

    const disallowedSet = new Set(
      (resolvedConfig.disallowedBatchTools ?? []).map((t) => t.toLowerCase().trim()),
    );

    const disallowedFound = operations.find((op) =>
      disallowedSet.has(op.toolName.toLowerCase().trim()),
    );

    if (disallowedFound) {
      return {
        shouldActivate: false,
        reason: `Disallowed batch tool present: '${disallowedFound.toolName}'`,
        estimatedRoundtripsSaved: 0,
        estimatedLatencySavingsMs: 0,
        batchToolCount: count,
      };
    }

    if (count < resolvedConfig.minOperationsForBatch) {
      return {
        shouldActivate: false,
        reason: `Operation volume (${count}) is below minimum threshold (${resolvedConfig.minOperationsForBatch}) for code mode batching`,
        estimatedRoundtripsSaved: 0,
        estimatedLatencySavingsMs: 0,
        batchToolCount: count,
      };
    }

    const estimatedRoundtripsSaved = Math.max(0, count - 1);
    const estimatedLatencySavingsMs =
      estimatedRoundtripsSaved * resolvedConfig.networkRoundtripPenaltyMs;

    const chainedDependenciesCount = operations.filter((op) => op.dependsOnPrevious).length;
    const dependencyNote =
      chainedDependenciesCount > 0
        ? ` with ${chainedDependenciesCount} sequential data dependency link(s)`
        : '';

    return {
      shouldActivate: true,
      reason: `Code mode batching is economically favorable: saves ${estimatedRoundtripsSaved} roundtrips (~${estimatedLatencySavingsMs}ms latency) across ${count} operations${dependencyNote}`,
      estimatedRoundtripsSaved,
      estimatedLatencySavingsMs,
      batchToolCount: count,
    };
  }
}
