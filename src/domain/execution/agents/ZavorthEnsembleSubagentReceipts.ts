import type { SwarmRole, SwarmSnapshot, SwarmTaskResult } from '../infrastructure/sessions/v2/SwarmOrchestrator.js';
import {
  createSubagentApprovalBoundary,
  createSubagentBudget,
  createSubagentCapabilityScope,
  createSubagentResultReceipt,
  evaluateSubagentBudget,
  type SubagentBudgetInput,
  type SubagentResultReceipt,
  type SubagentResultStatus,
} from '../infrastructure/agent/subagents/index.js';

export function resolveRoleTools(role: SwarmRole): string[] {
  const command = String(role.command || '').trim();
  return command ? [command] : ['swarm-session'];
}

export function mapSubagentStatus(
  result: SwarmTaskResult | undefined,
  snapshot: SwarmSnapshot | null | undefined,
): SubagentResultStatus {
  if (!result) {
    return snapshot?.status === 'failed' || snapshot?.status === 'cancelled' ? 'failed' : 'planned';
  }
  if (result.status === 'IDLE') {
    return 'completed';
  }
  if (result.status === 'TIMEOUT') {
    return 'budget_exceeded';
  }
  if (result.status === 'CANCELLED') {
    return 'blocked';
  }
  return 'failed';
}

export function calculateRoleElapsedMs(result: SwarmTaskResult | undefined): number {
  if (!result?.startedAt || !result.finishedAt) {
    return 0;
  }
  const elapsed = new Date(result.finishedAt).getTime() - new Date(result.startedAt).getTime();
  return Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
}

export function resolveSubagentReceipts(
  roles: SwarmRole[],
  input: {
    objective: string;
    snapshot?: SwarmSnapshot | null;
    receiptSeeds?: SubagentResultReceipt[] | null;
    budgetInput?: SubagentBudgetInput | null;
  },
): SubagentResultReceipt[] {
  const resultsByRole = new Map((input.snapshot?.roles || []).map((result) => [result.roleId, result]));
  const seedsByRole = new Map((input.receiptSeeds || []).map((receipt) => [receipt.roleId, receipt]));

  return roles.map((role) => {
    const result = resultsByRole.get(role.id);
    const seed = seedsByRole.get(role.id);
    const outputBytes = result ? Buffer.byteLength(result.output.join(''), 'utf8') : 0;
    const elapsedMs = calculateRoleElapsedMs(result);
    const budget = createSubagentBudget({
      maxToolCalls: input.budgetInput?.maxToolCalls ?? seed?.budget.maxToolCalls ?? 0,
      maxWallClockMs: input.budgetInput?.maxWallClockMs ?? seed?.budget.maxWallClockMs ?? 120000,
      maxOutputBytes: input.budgetInput?.maxOutputBytes ?? seed?.budget.maxOutputBytes ?? 65536,
      usedToolCalls: seed?.budget.usedToolCalls ?? 0,
      elapsedMs,
      outputBytes,
      policyTags: [
        ...(seed?.budget.policyTags ?? []),
        ...(input.budgetInput?.policyTags ?? []),
        'zavorth-ensemble-subagent-budget',
      ],
      metadata: {
        ...(seed?.budget.metadata ?? {}),
        ...(input.budgetInput?.metadata ?? {}),
        objective: input.objective,
        swarmId: input.snapshot?.swarmId || null,
        roleId: role.id,
        outputBytes,
      },
    });
    const scope =
      seed?.scope ||
      createSubagentCapabilityScope({
        roleId: role.id,
        mode: 'tool_limited',
        allowedTools: resolveRoleTools(role),
        allowedPaths: [],
        requiresApproval: true,
        metadata: {
          objective: input.objective,
          swarmRoleLabel: role.label,
          command: role.command || null,
        },
      });
    const approvalBoundary =
      seed?.approvalBoundary ||
      createSubagentApprovalBoundary({
        scope,
        budget,
        risk: role.command ? 'attention' : 'unknown',
        approvalReason: 'ZavorthEnsemble records the approval boundary before subagent execution.',
        metadata: {
          objective: input.objective,
          swarmRoleLabel: role.label,
          swarmId: input.snapshot?.swarmId || null,
        },
      });
    const budgetDecision = evaluateSubagentBudget(budget);
    const status = budgetDecision.ok ? mapSubagentStatus(result, input.snapshot) : 'budget_exceeded';

    return createSubagentResultReceipt({
      roleId: role.id,
      status,
      summary: result
        ? `Swarm subagent ${role.label} finished with status ${result.status}.`
        : `Swarm subagent ${role.label} registered before execution.`,
      scope,
      budget,
      approvalBoundary,
      budgetDecision,
      artifacts: outputBytes > 0 ? [`swarm-output:${role.id}`] : [],
      risks: approvalBoundary.requiresApproval ? ['approval-boundary-required'] : [],
      policyTags: ['zavorth-ensemble-subagent-receipt'],
      metadata: {
        objective: input.objective,
        swarmId: input.snapshot?.swarmId || null,
        roleLabel: role.label,
        roleStatus: result?.status || null,
        outputBytes,
      },
    });
  });
}
