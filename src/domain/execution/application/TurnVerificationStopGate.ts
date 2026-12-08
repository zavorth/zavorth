export interface VerificationEvidenceRecord {
  readonly command: string;
  readonly passed: boolean;
  readonly timestampMs: number;
}

export interface TurnStopGateInput {
  readonly mutatedFilePaths: readonly string[];
  readonly lastCodeMutationAtMs: number;
  readonly verificationEvidence: readonly VerificationEvidenceRecord[];
  readonly priorNudgeCount: number;
  readonly maxNudges?: number | undefined;
}

export interface TurnStopGateDecision {
  readonly allowStop: boolean;
  readonly reason: string;
  readonly nudgeMessage?: string | undefined;
}

const NON_CODE_EXTENSIONS = new Set(['.md', '.txt', '.rst', '.adoc', '.csv', '.svg', '.png', '.jpg']);

function isCodeFilePath(filePath: string): boolean {
  const normalized = filePath.trim().toLowerCase();
  const lastDot = normalized.lastIndexOf('.');
  if (lastDot < 0) return true;
  const ext = normalized.slice(lastDot);
  return !NON_CODE_EXTENSIONS.has(ext);
}

/**
 * Pure Verify-on-Stop gate: prevents an agent turn from terminating after mutating code files
 * without fresh passing verification evidence (typecheck, lint, build, or test), while bounding
 * nudges so the runtime can never loop indefinitely.
 */
export function evaluateTurnVerificationStopGate(input: TurnStopGateInput): TurnStopGateDecision {
  const maxNudges = Math.max(1, input.maxNudges ?? 2);
  const mutatedCodeFiles = input.mutatedFilePaths.filter(isCodeFilePath);

  if (mutatedCodeFiles.length === 0) {
    return { allowStop: true, reason: 'No code files were mutated during this turn.' };
  }

  const hasFreshPassingEvidence = input.verificationEvidence.some(
    (ev) => ev.passed && ev.timestampMs >= input.lastCodeMutationAtMs,
  );
  if (hasFreshPassingEvidence) {
    return { allowStop: true, reason: 'Fresh passing verification evidence recorded after last edit.' };
  }

  if (input.priorNudgeCount >= maxNudges) {
    return {
      allowStop: true,
      reason: `Verification nudge budget exhausted (${input.priorNudgeCount}/${maxNudges}).`,
    };
  }

  return {
    allowStop: false,
    reason: 'Code files were modified without fresh passing verification evidence.',
    nudgeMessage: `Before concluding, run typecheck, lint, or tests to verify changes in: ${mutatedCodeFiles.slice(0, 5).join(', ')}.`,
  };
}
