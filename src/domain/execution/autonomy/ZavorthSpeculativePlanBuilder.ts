import crypto from 'crypto';
import path from 'path';
import { redactSecretValue } from '../../../domain/security/SecretRedactionService.js';
import type { ZavorthMutationPlan, ZavorthReadinessGate } from '../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { ZavorthMutationPlaneService } from '../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type {
  PrepareZavorthSpeculativeAutonomyInput,
  ZavorthAstContextGraph,
  ZavorthSpeculativeAttempt,
  ZavorthSpeculativeAutoHealingReceipt,
  ZavorthSpeculativeAutonomyResult,
  ZavorthSpeculativeCriticFinding,
  ZavorthSpeculativeSandboxBackendReceipt,
  ZavorthSpeculativeValidationResult,
  WorkspaceCopyStats,
} from './ZavorthSpeculativeAutonomyService.js';

export const DEFAULT_AUTO_HEALING_TIME_BUDGET_MS = 2 * 60 * 1000;
export const MAX_DIFF_CHARS = 100000;
export const MAX_STDIO_CHARS = 12000;

export function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

export function clampText(value: unknown, maxChars = MAX_STDIO_CHARS): string {
  const text = String(value ?? '');
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 20)}\n[truncated]`;
}

export function redactSensitiveText(value: unknown, maxChars = MAX_STDIO_CHARS): string {
  return clampText(redactSecretValue(value), maxChars);
}

export function redactValidationResult(result: ZavorthSpeculativeValidationResult): ZavorthSpeculativeValidationResult {
  return {
    ...result,
    command: redactSensitiveText(result.command, 1200),
    stdout: redactSensitiveText(result.stdout),
    stderr: redactSensitiveText(result.stderr),
  };
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function resolveAutoHealingTimeBudget(value: number | null | undefined): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return DEFAULT_AUTO_HEALING_TIME_BUDGET_MS;
  }
  return Math.max(1_000, Math.min(Math.floor(numeric), 10 * 60 * 1000));
}

export function resolveNullableBudget(value: number | null | undefined): number | null {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : null;
}

export async function resolveAutoHealingStopReason(input: {
  id: string;
  sourceRunId: string | null;
  round: number;
  input: PrepareZavorthSpeculativeAutonomyInput;
  now: () => Date;
  isCancelled: (id: string | null | undefined) => boolean;
  controlState: {
    startedAt: Date;
    maxElapsedMs: number;
    tokenBudget: number | null;
    cancelRequested: boolean;
    timedOut: boolean;
  };
}): Promise<string | null> {
  const elapsedMs = Math.max(0, input.now().getTime() - input.controlState.startedAt.getTime());
  if (elapsedMs > input.controlState.maxElapsedMs) {
    input.controlState.timedOut = true;
    return `Auto-healing interrupted: time budget exceeded (${elapsedMs}ms of ${input.controlState.maxElapsedMs}ms).`;
  }

  const registryCancelled = Boolean(
    input.isCancelled(input.id) || input.isCancelled(input.sourceRunId),
  );
  const callbackCancelled = input.input.shouldCancel
    ? await input.input.shouldCancel({
      runId: input.id,
      sourceRunId: input.sourceRunId,
      round: input.round,
      elapsedMs,
    })
    : false;
  if (registryCancelled || callbackCancelled) {
    input.controlState.cancelRequested = true;
    return 'Auto-healing cancelled by the user before consuming more budget.';
  }
  return null;
}

export function buildAutoHealingReceipt(input: {
  status: ZavorthSpeculativeAutonomyResult['status'];
  finalAttempt: ZavorthSpeculativeAttempt | null;
  attempts: ZavorthSpeculativeAttempt[];
  validationCommands: string[];
  now: () => Date;
  controlState: {
    startedAt: Date;
    maxElapsedMs: number;
    tokenBudget: number | null;
    cancelRequested: boolean;
    timedOut: boolean;
  };
}): ZavorthSpeculativeAutoHealingReceipt {
  const completedAt = input.now();
  const elapsedMs = Math.max(0, completedAt.getTime() - input.controlState.startedAt.getTime());
  const failedValidation = input.finalAttempt?.validationResults.find((result) =>
    result.status === 'failed' || result.status === 'blocked');
  const status: ZavorthSpeculativeAutoHealingReceipt['status'] =
    input.status === 'approved'
      ? 'passed'
      : input.status === 'blocked'
        ? 'blocked'
        : input.status === 'needs_correction'
          ? 'failed'
          : 'failed';
  return {
    status,
    attempt: Math.max(0, input.attempts.length),
    maxAttempts: Math.max(1, input.attempts.length),
    lastErrorSummary: failedValidation
      ? redactSensitiveText(failedValidation.stderr || failedValidation.stdout || failedValidation.command, 800)
      : input.finalAttempt?.summary || null,
    proposedCorrection: input.status === 'needs_correction'
      ? 'Auto-healing exhausted available attempts without validating the final diff.'
      : null,
    validationCommand: input.validationCommands[0] || input.finalAttempt?.validationResults[0]?.command || null,
    startedAt: input.controlState.startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    elapsedMs,
    maxElapsedMs: input.controlState.maxElapsedMs,
    tokenBudget: input.controlState.tokenBudget,
    tokensUsed: null,
    estimatedCostUsd: null,
    cancellable: false,
    cancelRequested: input.controlState.cancelRequested,
    timedOut: input.controlState.timedOut,
  };
}

export function createMutationPlan(input: {
  id: string;
  workspaceRoot: string;
  input: PrepareZavorthSpeculativeAutonomyInput;
  finalAttempt: ZavorthSpeculativeAttempt;
  validationCommands: string[];
  mutationPlane: Pick<ZavorthMutationPlaneService, 'createPlan'> | null;
}): ZavorthMutationPlan | null {
  if (!input.mutationPlane) {
    return null;
  }
  return input.mutationPlane.createPlan({
    domain: 'capability',
    actionId: `super-zavorth-speculative-${input.id}`,
    title: 'Super Zavorth speculative workspace plan',
    summary: input.finalAttempt.summary,
    requestedBy: normalizeText(input.input.requestedBy) || null,
    sourceSurface: normalizeText(input.input.sourceSurface, 'agent-run-llm-runtime'),
    riskLevel: 'medium',
    approvalRequired: input.input.approvalRequired !== false,
    approvalReason: 'Changes were rehearsed in a temporary sandbox and need approval before touching the real workspace.',
    validationPlan: input.validationCommands,
    rollbackPlan: [
      'No changes were applied to the real workspace during the rehearsal.',
      'To cancel, discard the mutation plan and remove the speculative directory registered in the payload.',
    ],
    resourceImpact: {
      diskMb: Math.max(1, Math.ceil(Buffer.byteLength(input.finalAttempt.diffText || '', 'utf8') / (1024 * 1024))),
      processCount: input.finalAttempt.validationResults.length,
      externalExposure: 'none',
      recurring: false,
      notes: [
        `sandboxWorkspace=${input.finalAttempt.sandboxWorkspace}`,
        `sandboxBackend=${input.finalAttempt.sandboxBackend.kind}`,
        `validationExecution=${input.finalAttempt.sandboxBackend.validationExecution}`,
        `diffHash=${input.finalAttempt.diffHash || 'none'}`,
      ],
    },
    readinessGates: [input.finalAttempt.readinessGate],
    payload: {
      kind: 'super-zavorth-speculative-autonomy',
      workspaceRoot: input.workspaceRoot,
      task: redactSensitiveText(input.input.task, 3000),
      sandboxWorkspace: input.finalAttempt.sandboxWorkspace,
      touchedFiles: input.finalAttempt.touchedFiles,
      diffText: redactSensitiveText(input.finalAttempt.diffText, MAX_DIFF_CHARS),
      diffHash: input.finalAttempt.diffHash,
      validationResults: input.finalAttempt.validationResults.map(redactValidationResult),
      sandboxBackend: input.finalAttempt.sandboxBackend,
      astGraph: input.finalAttempt.astGraph,
      critic: input.finalAttempt.critic,
      receipts: [
        'sandbox-only-apply',
        'final-diff-ready',
        'validation-receipts-attached',
        'critic-approved',
      ],
    },
    retentionPolicy: {
      ttlMs: 24 * 60 * 60 * 1000,
      maxBytes: MAX_DIFF_CHARS * 2,
      cleanupOnSuccess: false,
      cleanupOnBoot: false,
      notes: ['Keep rehearsal evidence for review before real apply.'],
    },
  });
}

export function summarizeResult(
  status: ZavorthSpeculativeAutonomyResult['status'],
  finalAttempt: ZavorthSpeculativeAttempt | null,
  mutationPlan: ZavorthMutationPlan | null,
): string {
  if (!finalAttempt) {
    return 'Super Zavorth could not prepare a speculative rehearsal.';
  }
  if (status === 'approved') {
    return mutationPlan ? `Sandbox approved, final diff generated, and plan ${mutationPlan.id} created for approval.`
      : 'Sandbox approved and final diff generated without applying to the real workspace.';
  }
  if (status === 'blocked') {
    return `Sandbox blocked: ${finalAttempt.blockedReasons.join('; ') || finalAttempt.summary}`;
  }
  return `${finalAttempt.summary} ${finalAttempt.critic.findings.map((finding) => finding.summary).join(' ')}`.trim();
}

export function reviewAttempt(input: {
  diffText: string;
  validationResults: ZavorthSpeculativeValidationResult[];
  astGraph: ZavorthAstContextGraph;
  copyStats: WorkspaceCopyStats;
  touchedFiles: string[];
  sandboxBackend: ZavorthSpeculativeSandboxBackendReceipt;
}): ZavorthSpeculativeAttempt['critic'] {
  const findings: ZavorthSpeculativeCriticFinding[] = [];
  if (input.touchedFiles.length === 0 || !input.diffText.trim()) {
    findings.push({
      id: 'empty-diff',
      severity: 'high',
      summary: 'The executor did not produce a material diff that can be approved.',
    });
  }
  for (const result of input.validationResults) {
    if (result.status === 'blocked') {
      findings.push({
        id: `validation-blocked-${sha256(result.command).slice(0, 8)}`,
        severity: 'critical',
        summary: `Validation blocked: ${result.command}.`,
      });
    } else if (result.status === 'failed') {
      findings.push({
        id: `validation-failed-${sha256(result.command).slice(0, 8)}`,
        severity: 'high',
        summary: `Validation failed: ${result.command}.`,
      });
    } else if (result.status === 'skipped') {
      findings.push({
        id: 'validation-skipped',
        severity: 'warning',
        summary: result.stderr || result.stdout || 'Validation recorded as skipped.',
      });
    }
  }
  if (input.astGraph.summary.parseErrorCount > 0) {
    findings.push({
      id: 'ast-parse-errors',
      severity: 'warning',
      summary: `${input.astGraph.summary.parseErrorCount} AST parse error(s) found in context.`,
    });
  }
  if (input.copyStats.skipped.length > 0) {
    findings.push({
      id: 'sandbox-copy-skipped',
      severity: 'info',
      summary: `${input.copyStats.skipped.length} heavy or irrelevant entry/entries were skipped in the sandbox copy.`,
    });
  }
  if (input.sandboxBackend.validationExecution === 'host') {
    findings.push({
      id: 'sandbox-local-copy-backend',
      severity: 'info',
      summary: input.sandboxBackend.detail,
    });
  } else if (input.sandboxBackend.validationExecution === 'container') {
    findings.push({
      id: 'sandbox-container-backend',
      severity: 'info',
      summary: input.sandboxBackend.detail,
    });
  } else if (input.sandboxBackend.validationExecution === 'blocked') {
    findings.push({
      id: 'sandbox-backend-blocked',
      severity: 'critical',
      summary: input.sandboxBackend.detail,
    });
  }
  const approved = findings.every((finding) => ['info', 'warning'].includes(finding.severity));
  return { approved, findings };
}

export function buildReadinessGate(input: {
  attemptId: string;
  status: ZavorthReadinessGate['status'];
  canProceed: boolean;
  warnings?: string[];
  blockers?: string[];
  validationResults: ZavorthSpeculativeValidationResult[];
  now: () => Date;
}): ZavorthReadinessGate {
  return {
    id: `${input.attemptId}-executor-critic`,
    status: input.status,
    canProceed: input.canProceed,
    scope: 'super-zavorth-speculative-autonomy',
    reasons: input.canProceed
      ? ['Final diff was generated in sandbox and the critical reviewer approved the evidence.']
      : ['Speculative diff is not ready for approval/application yet.'],
    warnings: input.warnings || [],
    blockers: input.blockers || [],
    checkedAt: input.now().toISOString(),
    evidence: input.validationResults.map((result, index) => ({
      id: `validation-${index + 1}`,
      label: result.command,
      status: result.status,
      summary: result.status === 'passed'
        ? 'Command completed successfully.'
        : clampText(result.stderr || result.stdout || result.status, 360),
      command: result.command,
      updatedAt: input.now().toISOString(),
    })),
    nextActions: input.canProceed
      ? ['Request plan approval before applying to the real workspace.']
      : ['Fix the executor/code in the sandbox and repeat validation.'],
  };
}

export function buildSpeculativeAutonomyReceipt(input: ZavorthSpeculativeAutonomyResult): Record<string, unknown> {
  return {
    id: input.id,
    status: input.status,
    summary: input.summary,
    mutationPlanId: input.mutationPlan?.id || null,
    autoHealing: input.autoHealing,
    finalAttempt: input.finalAttempt
      ? {
        id: input.finalAttempt.id,
        round: input.finalAttempt.round,
        sandboxWorkspace: input.finalAttempt.sandboxWorkspace,
        touchedFiles: input.finalAttempt.touchedFiles,
        diffHash: input.finalAttempt.diffHash,
        sandboxBackend: input.finalAttempt.sandboxBackend,
        validationResults: input.finalAttempt.validationResults.map((result) => ({
          command: result.command,
          status: result.status,
          exitCode: result.exitCode,
          durationMs: result.durationMs,
          timedOut: result.timedOut === true,
        })),
        critic: input.finalAttempt.critic,
        astSummary: input.finalAttempt.astGraph.summary,
      }
      : null,
    receipts: input.receipts,
  };
}
