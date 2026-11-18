/**
 * Mission completion is never granted from executor narrative alone.
 * Independent verification AND deterministic shell/test quality gates must pass
 * before status can become `completed`.
 */

import { spawn } from 'node:child_process';
import type {
  ZavorthMissionDefinition,
  ZavorthMissionEvidence,
  ZavorthMissionStatus,
  ZavorthMissionVerificationReceipt,
} from '../../../contracts/runtime/ZavorthMissionContract.js';
import type {
  ShellQualityCheckInput,
  ShellQualityCheckOutcome,
  ShellQualityGateVerdict,
} from '../../shared/ports/executionPorts.js';
import { validateZavorthMissionDefinition, verifyZavorthMission } from './ZavorthMissionVerificationService.js';

export type ShellCommandExecutor = (
  check: ShellQualityCheckInput,
) => Promise<ShellQualityCheckOutcome>;

export type MissionCompletionGateInput = {
  missionId: string;
  definition: unknown;
  evidence: unknown[];
  /** Status the caller wants to set (e.g. completed). */
  proposedStatus: ZavorthMissionStatus | string;
  verifiedAt?: string;
  qualityGateOutcomes?: readonly ShellQualityCheckOutcome[];
  qualityGateVerdict?: ShellQualityGateVerdict | null;
};

export type MissionCompletionGateResult = {
  allowedStatus: ZavorthMissionStatus | string;
  verification: ZavorthMissionVerificationReceipt | null;
  blocked: boolean;
  reason: string;
  qualityGate?: ShellQualityGateVerdict | null;
};

const TAIL_LIMIT_CHARS = 2000;
const FAILED_STATUS_VALUES = new Set(['failed', 'fail', 'error', 'timed_out', 'timeout', 'blocked']);

function tailText(value: string, limit = TAIL_LIMIT_CHARS): string {
  if (value.length <= limit) return value;
  return value.slice(-limit);
}

async function runSingleShellQualityCheckDefault(
  check: ShellQualityCheckInput,
): Promise<ShellQualityCheckOutcome> {
  const startedAt = Date.now();
  const timeoutMs = Math.max(100, check.timeoutMs ?? 30_000);
  const required = check.required ?? true;
  const args = check.args ? [...check.args] : [];

  return new Promise<ShellQualityCheckOutcome>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const finalize = (outcome: Omit<ShellQualityCheckOutcome, 'name' | 'command' | 'required' | 'durationMs'>): void => {
      if (settled) return;
      settled = true;
      resolve({
        name: check.name,
        command: check.command,
        required,
        durationMs: Date.now() - startedAt,
        ...outcome,
      });
    };

    try {
      const child = spawn(check.command, args, {
        cwd: check.cwd,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, timeoutMs);
      timer.unref?.();

      child.stdout?.on('data', (chunk: Buffer) => {
        stdout = tailText(`${stdout}${chunk.toString('utf8')}`, TAIL_LIMIT_CHARS * 2);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = tailText(`${stderr}${chunk.toString('utf8')}`, TAIL_LIMIT_CHARS * 2);
      });

      child.once('error', (error) => {
        clearTimeout(timer);
        finalize({
          passed: false,
          exitCode: null,
          timedOut: false,
          stdoutTail: tailText(stdout),
          stderrTail: tailText(stderr),
          error: error.message,
        });
      });

      child.once('close', (code) => {
        clearTimeout(timer);
        const passed = !timedOut && code === 0;
        finalize({
          passed,
          exitCode: code,
          timedOut,
          stdoutTail: tailText(stdout),
          stderrTail: tailText(stderr),
          ...(timedOut ? { error: `Quality check "${check.name}" timed out after ${timeoutMs}ms.` } : {}),
        });
      });
    } catch (error: unknown) {
      finalize({
        passed: false,
        exitCode: null,
        timedOut: false,
        stdoutTail: tailText(stdout),
        stderrTail: tailText(stderr),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

export function evaluateQualityGateOutcomes(
  outcomes: readonly ShellQualityCheckOutcome[],
): ShellQualityGateVerdict {
  const failedChecks = outcomes.filter((outcome) => outcome.required && !outcome.passed);
  if (failedChecks.length === 0) {
    return {
      passed: true,
      failedChecks: [],
      outcomes,
      reason: outcomes.length === 0 ? 'no_quality_checks_configured' : 'all_required_quality_checks_passed',
    };
  }
  const summary = failedChecks
    .map((check) => {
      const detail = check.timedOut
        ? 'timed_out'
        : check.error
          ? check.error
          : `exitCode=${check.exitCode ?? 'null'}`;
      return `${check.name} (${detail})`;
    })
    .join(', ');
  return {
    passed: false,
    failedChecks,
    outcomes,
    reason: `Deterministic shell/test quality gate blocked completion: ${summary}.`,
  };
}

export async function runShellQualityGates(
  checks: readonly ShellQualityCheckInput[],
  executor: ShellCommandExecutor = runSingleShellQualityCheckDefault,
): Promise<ShellQualityGateVerdict> {
  const outcomes: ShellQualityCheckOutcome[] = [];
  for (const check of checks) {
    outcomes.push(await executor(check));
  }
  return evaluateQualityGateOutcomes(outcomes);
}

function normalizeMetadataQualityOutcomes(meta: Record<string, unknown>): ShellQualityCheckOutcome[] {
  const buckets = [
    meta.qualityGateOutcomes,
    meta.shellChecks,
    meta.testChecks,
    meta.verificationChecks,
    meta.commandChecks,
  ];
  const outcomes: ShellQualityCheckOutcome[] = [];

  for (const bucket of buckets) {
    if (!Array.isArray(bucket)) continue;
    for (let index = 0; index < bucket.length; index += 1) {
      const raw = bucket[index];
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      const exitCode = typeof entry.exitCode === 'number' ? entry.exitCode : null;
      const timedOut = entry.timedOut === true;
      const status = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
      const required = entry.required !== false;
      const explicitPassed = typeof entry.passed === 'boolean' ? entry.passed : undefined;

      const failedByStatus = status ? FAILED_STATUS_VALUES.has(status) : false;
      const failedByExit = exitCode !== null && exitCode !== 0;
      const passed =
        explicitPassed !== undefined
          ? explicitPassed && !timedOut && !failedByExit && !failedByStatus
          : !timedOut && !failedByExit && !failedByStatus;

      outcomes.push({
        name: String(entry.name || entry.id || `check-${index + 1}`),
        command: String(entry.command || entry.cmd || 'check'),
        required,
        passed,
        exitCode,
        timedOut,
        durationMs: typeof entry.durationMs === 'number' ? entry.durationMs : 0,
        stdoutTail: typeof entry.stdoutTail === 'string' ? entry.stdoutTail : '',
        stderrTail: typeof entry.stderrTail === 'string' ? entry.stderrTail : '',
        ...(typeof entry.error === 'string' ? { error: entry.error } : {}),
      });
    }
  }
  return outcomes;
}

function resolveQualityGateVerdictForInput(
  input: Pick<MissionCompletionGateInput, 'qualityGateOutcomes' | 'qualityGateVerdict'>,
): ShellQualityGateVerdict | null {
  if (input.qualityGateVerdict) {
    return input.qualityGateVerdict;
  }
  if (input.qualityGateOutcomes && input.qualityGateOutcomes.length > 0) {
    return evaluateQualityGateOutcomes(input.qualityGateOutcomes);
  }
  return null;
}

/**
 * If the caller proposes `completed`, only allow it when independent verification
 * AND deterministic shell/test quality gates pass.
 */
export function gateMissionCompletion(input: MissionCompletionGateInput): MissionCompletionGateResult {
  const proposed = String(input.proposedStatus || '')
    .trim()
    .toLowerCase();
  if (proposed !== 'completed') {
    return {
      allowedStatus: input.proposedStatus,
      verification: null,
      blocked: false,
      reason: 'non_completed_status_passthrough',
    };
  }

  const qualityGate = resolveQualityGateVerdictForInput(input);
  if (qualityGate && !qualityGate.passed) {
    return {
      allowedStatus: 'blocked',
      verification: null,
      blocked: true,
      reason: qualityGate.reason,
      qualityGate,
    };
  }

  const definitionCheck = validateZavorthMissionDefinition(input.definition);
  if (!definitionCheck.ok) {
    const errors = 'errors' in definitionCheck ? definitionCheck.errors : ['Unknown validation error.'];
    return {
      allowedStatus: 'blocked',
      verification: null,
      blocked: true,
      reason: `Mission cannot complete without a valid definition: ${errors.join(' ')}`,
      qualityGate,
    };
  }

  try {
    const verification = verifyZavorthMission({
      missionId: input.missionId,
      definition: definitionCheck.value,
      evidence: input.evidence || [],
      verifiedAt: input.verifiedAt,
    });
    if (verification.status === 'verified') {
      return {
        allowedStatus: 'completed',
        verification,
        blocked: false,
        reason: 'independent_evidence_verified',
        qualityGate,
      };
    }
    return {
      allowedStatus: verification.status === 'failed' ? 'blocked' : 'ready',
      verification,
      blocked: true,
      reason:
        verification.status === 'failed'
          ? 'Independent evidence reported failure; mission is not completed.'
          : 'Required independent evidence is incomplete; mission stays inconclusive (not completed).',
      qualityGate,
    };
  } catch (error: unknown) {
    return {
      allowedStatus: 'blocked',
      verification: null,
      blocked: true,
      reason: error instanceof Error ? error.message : 'Mission verification failed.',
      qualityGate,
    };
  }
}

/**
 * Executes live deterministic shell/test quality checks before deciding mission completion,
 * blocking false-positive completion claims when any required check fails.
 */
export async function gateMissionCompletionWithQualityGates(
  input: MissionCompletionGateInput & {
    shellChecks?: readonly ShellQualityCheckInput[];
    commandExecutor?: ShellCommandExecutor;
  },
): Promise<MissionCompletionGateResult> {
  const proposed = String(input.proposedStatus || '')
    .trim()
    .toLowerCase();
  if (proposed !== 'completed') {
    return gateMissionCompletion(input);
  }

  const liveVerdict =
    input.shellChecks && input.shellChecks.length > 0
      ? await runShellQualityGates(input.shellChecks, input.commandExecutor)
      : null;
  const recordedOutcomes = input.qualityGateOutcomes ?? [];
  const mergedOutcomes = [
    ...recordedOutcomes,
    ...(liveVerdict ? liveVerdict.outcomes : []),
  ];
  const mergedVerdict =
    mergedOutcomes.length > 0 ? evaluateQualityGateOutcomes(mergedOutcomes) : input.qualityGateVerdict ?? null;

  return gateMissionCompletion({
    ...input,
    qualityGateVerdict: mergedVerdict,
  });
}

/** Convenience for agent runs that carry mission definition + evidence + shell/test checks in metadata. */
export function gateRunCompletionFromMetadata(input: {
  runId: string;
  proposedStatus: string;
  metadata: Record<string, unknown> | null | undefined;
}): MissionCompletionGateResult {
  const meta = input.metadata || {};
  const proposed = String(input.proposedStatus || '')
    .trim()
    .toLowerCase();
  const metadataOutcomes = normalizeMetadataQualityOutcomes(meta);
  const explicitVerdict =
    meta.qualityGateVerdict && typeof meta.qualityGateVerdict === 'object'
      ? (meta.qualityGateVerdict as ShellQualityGateVerdict)
      : metadataOutcomes.length > 0
        ? evaluateQualityGateOutcomes(metadataOutcomes)
        : null;

  if (proposed === 'completed' && explicitVerdict && !explicitVerdict.passed) {
    return {
      allowedStatus: 'blocked',
      verification: null,
      blocked: true,
      reason: explicitVerdict.reason,
      qualityGate: explicitVerdict,
    };
  }

  const definition = meta.missionDefinition || meta.definition || null;
  const evidence = Array.isArray(meta.missionEvidence)
    ? meta.missionEvidence
    : Array.isArray(meta.evidence)
      ? meta.evidence
      : [];
  if (!definition) {
    // Not a governed mission — leave status as proposed once shell/test checks pass.
    return {
      allowedStatus: input.proposedStatus,
      verification: null,
      blocked: false,
      reason: 'no_mission_definition_on_run',
      qualityGate: explicitVerdict,
    };
  }
  return gateMissionCompletion({
    missionId: String(meta.missionId || input.runId),
    definition,
    evidence,
    proposedStatus: input.proposedStatus,
    qualityGateVerdict: explicitVerdict,
  });
}

export async function gateRunCompletionFromMetadataWithQualityGates(input: {
  runId: string;
  proposedStatus: string;
  metadata: Record<string, unknown> | null | undefined;
  shellChecks?: readonly ShellQualityCheckInput[];
  commandExecutor?: ShellCommandExecutor;
}): Promise<MissionCompletionGateResult> {
  const proposed = String(input.proposedStatus || '')
    .trim()
    .toLowerCase();
  const baseResult = gateRunCompletionFromMetadata(input);
  if (proposed !== 'completed' || baseResult.blocked) {
    return baseResult;
  }
  if (!input.shellChecks || input.shellChecks.length === 0) {
    return baseResult;
  }

  const liveVerdict = await runShellQualityGates(input.shellChecks, input.commandExecutor);
  if (!liveVerdict.passed) {
    return {
      allowedStatus: 'blocked',
      verification: baseResult.verification,
      blocked: true,
      reason: liveVerdict.reason,
      qualityGate: liveVerdict,
    };
  }

  return {
    ...baseResult,
    qualityGate: liveVerdict,
  };
}

export type { ZavorthMissionDefinition, ZavorthMissionEvidence };
