import type { ScheduledTask } from '../../../../../shared/infrastructure/storage/SchedulerRepository.js';
import {
  parseTaskScopeTags,
  TASK_RISK_LEVELS,
  SCHEDULER_BUDGET_WORKSPACE,
  SCHEDULER_DISPATCH_TOOL,
  type SchedulerBudgetGate,
  type SchedulerProofLedger,
} from './SchedulerContracts.js';
import { parseTaskGuardrails } from './SchedulerComputation.js';
import { logger } from '../../../../../logger.js';

export type SchedulerRunGateDecision =
  | { blocked: false }
  | { blocked: true; reason: string };

/**
 * Entry gate for a dispatch. A task carrying a signed governed scope presents
 * as low risk; an unapproved task presents as medium; an explicit risk_level on
 * the task wins over both. High or critical risk without a governed envelope
 * never dispatches. The gate consults the shared budget coordinator, so
 * scheduled runs spend from the same daily allowance as interactive work —
 * never a private budget.
 */
export function evaluateRunGate(
  task: ScheduledTask,
  budgetGate: SchedulerBudgetGate | null,
): SchedulerRunGateDecision {
  if (!budgetGate) {
    return { blocked: false };
  }
  const guardrails = parseTaskGuardrails(
    task.guardrail_json,
    task.command,
    task.schedule,
    task.created_by || 'system',
  );
  const explicitRisk = String(task.risk_level || '').trim().toLowerCase();
  const riskLevel = TASK_RISK_LEVELS.has(explicitRisk)
    ? explicitRisk
    : guardrails.governedScheduledTask
      ? 'low'
      : 'medium';

  if ((riskLevel === 'high' || riskLevel === 'critical') && !guardrails.governedScheduledTask) {
    return { blocked: true, reason: `risk boundary: ${riskLevel} risk requires an approval envelope before dispatch` };
  }

  const evaluation = budgetGate.evaluateResourceAccess({
    subjectId: `scheduled-task:${task.id}`,
    workspaceId: SCHEDULER_BUDGET_WORKSPACE,
    toolName: SCHEDULER_DISPATCH_TOOL,
    riskLevel,
    dimension: 'shellCommands',
    amount: 1,
  });
  if (evaluation.allowed && !evaluation.requiresApproval) {
    return { blocked: false };
  }
  return { blocked: true, reason: `budget boundary: ${evaluation.reason}` };
}

export type BrakeReceiptInput = {
  runId: string | null;
  title: string;
  summary: string;
  status: 'ok' | 'failed' | 'pending' | 'info';
  riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
  metadata?: Record<string, unknown>;
};

/**
 * Receipt sink for the engine's brakes. Every brake (dry-run preview, budget
 * block, breaker pause, dead-letter) lands in the one proof ledger. A ledger
 * that throws must never take a run down with it.
 */
export function appendBrakeReceipt(proofLedger: SchedulerProofLedger | null, input: BrakeReceiptInput): void {
  if (!proofLedger) {
    return;
  }
  try {
    proofLedger.append({
      runId: input.runId,
      kind: 'system',
      surface: 'scheduler',
      title: input.title,
      summary: input.summary,
      status: input.status,
      riskLevel: input.riskLevel,
      approvalId: null,
      artifacts: [],
      source: 'scheduler-engine',
      metadata: input.metadata,
    });
  } catch (error: unknown) {
    logger.warn('[SchedulerService] proof ledger append failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** A scope freeze brakes every task carrying one of its tags. */
export function isTaskScopeFrozen(task: ScheduledTask, frozenScopes: readonly string[]): boolean {
  if (frozenScopes.length === 0) {
    return false;
  }
  return parseTaskScopeTags(task).some(tag => frozenScopes.includes(tag));
}