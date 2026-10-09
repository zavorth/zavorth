/**
 * Goal loop worker vocabulary.
 *
 * The pure task-plane helpers and the agent runner contract moved to the
 * contracts root so the guarded execution domain tier can enforce them without
 * importing a concrete services root; the original module re-exports them for
 * compatibility.
 */

import type { TaskPlaneItem } from '../TaskPlaneContract.js';
import type { TaskPlaneStatus } from '../core/TaskPlaneContract.js';
import type {
  AgentRunExecutionOptions,
  UniversalAgentRequest,
  UniversalAgentRunResult,
} from './AgentRuntimeTypesContract.js';

export type GoalLoopWorkerAgentRunSummary = {
  ok: boolean;
  runId: string | null;
  status: string | null;
  summary: string | null;
  replyText: string | null;
  approvalIds: string[];
};

export type GoalLoopAgentRunner = {
  run(input: UniversalAgentRequest, options?: AgentRunExecutionOptions): Promise<UniversalAgentRunResult>;
};

export function summarizeAgentRun(result: UniversalAgentRunResult): GoalLoopWorkerAgentRunSummary {
  const replyText = result.replies[0]?.text || result.run.summary || null;
  return {
    ok: result.ok,
    runId: result.run.id,
    status: result.run.status,
    summary: result.run.summary || null,
    replyText,
    approvalIds: result.run.approvals.map((approval: { id: string }) => approval.id),
  };
}

export function resolveTaskStatus(result: UniversalAgentRunResult): TaskPlaneStatus {
  if (result.run.status === 'waiting_approval') return 'waiting_approval';
  if (result.run.status === 'failed') return 'failed';
  if (result.run.status === 'cancelled') return 'cancelled';
  return result.ok ? 'done' : 'failed';
}

export function normalize(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function claimExpired(task: TaskPlaneItem, now: Date): boolean {
  if (!task.claim?.leaseUntil) return false;
  const leaseUntil = Date.parse(task.claim.leaseUntil);
  return Number.isFinite(leaseUntil) && leaseUntil <= now.getTime();
}
