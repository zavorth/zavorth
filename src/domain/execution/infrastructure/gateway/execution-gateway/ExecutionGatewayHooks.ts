import type { ExecutionRequest } from '../../../../../contracts/runtime/ExecutionContract.js';
import type { Plan } from '../../../../../contracts/core/PlanContract.js';
import type { Task } from '../../../../../contracts/core/TaskContract.js';
import type { ToolHookPipelineService } from '../../../../workspace/application/ToolHookPipelineService.js';
import type { TelemetryRuntimeService } from '../../../../governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import { logger } from '../../../../../logger.js';
import { resolveExecutionGatewayWorkspace } from './ExecutionGatewayAliases.js';export async function recordExecutionGatewayTelemetry(
  telemetryRuntime: TelemetryRuntimeService | null,
  traceId: string,
  eventType: string,
  status: string,
  payload: Record<string, unknown>,
): Promise<void> {
  if (!telemetryRuntime) {
    return;
  }

  try {
    await telemetryRuntime.record({
      traceId,
      source: 'execution-gateway',
      eventType,
      status,
      payload,
    });
  } catch (error: unknown) { logger.debug('telemetry should never break execution flow', error); }
}

export function buildExecutionGatewayRuntimeHookContext(input: {
  defaultWorkspace: string | null;
  executorName: string;
  plan: Plan;
  request: ExecutionRequest;
  requestedExecutorName: string;
  task: Task;
  traceId: string;
}): Record<string, unknown> {
  return {
    traceId: input.traceId,
    taskId: input.task.task_id,
    planId: input.plan.plan_id,
    executor: input.executorName,
    requestedExecutor: input.requestedExecutorName,
    workspace: resolveExecutionGatewayWorkspace(input.request.workspace, input.defaultWorkspace),
    riskLevel: input.plan.risk_level,
    requiresApproval: input.plan.requires_approval,
    instructionCount: input.request.instructions.length,
  };
}

export async function runExecutionGatewayRuntimeHook(
  hookPipeline: Pick<ToolHookPipelineService, 'run'>,
  event: 'runtime.before_execute' | 'runtime.after_execute' | 'runtime.exec_failed',
  workspace: string | null,
  context: Record<string, unknown>,
): Promise<{ ok: boolean }> {
  return hookPipeline.run({
    event,
    workspace,
    context,
  });
}

export async function runExecutionGatewayRuntimeFailureHook(
  hookPipeline: Pick<ToolHookPipelineService, 'run'>,
  workspace: string | null,
  context: Record<string, unknown>,
): Promise<void> {
  try {
    await runExecutionGatewayRuntimeHook(hookPipeline, 'runtime.exec_failed', workspace, context);
  } catch (error: unknown) { logger.debug('Observability hooks must not break the gateway decision.', error); }
}
