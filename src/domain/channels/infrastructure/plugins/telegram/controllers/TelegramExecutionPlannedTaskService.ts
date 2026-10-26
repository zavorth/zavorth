import { v4 as uuidv4 } from 'uuid';
import type { Plan } from '../../../../../../contracts/core/PlanContract.js';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';
import type { ToolRuntimeService } from '../../../../../../domain/ecosystem/tools/tools/ToolRuntimeService.js';
import { logger } from '../../../../../../logger.js';

interface PlannedToolStep {
  type: 'tool';
  tool: string;
  args?: Record<string, unknown>;
}

interface PlannedShellStep {
  type: 'shell';
  command: string;
}


function isToolStep(step: unknown): step is PlannedToolStep {
  return (
    typeof step === 'object' &&
    step !== null &&
    (step as Record<string, unknown>).type === 'tool'
  );
}

function isShellStep(step: unknown): step is PlannedShellStep {
  return (
    typeof step === 'object' &&
    step !== null &&
    (step as Record<string, unknown>).type === 'shell' &&
    typeof (step as Record<string, unknown>).command === 'string'
  );
}

type ToolRuntimeLike = Pick<ToolRuntimeService, 'executeTool'>;

export type TelegramExecutionPlannedTaskServiceDeps = {
  executionGateway: ExecutionGateway;
  auditLogger: AuditLogger;
  toolRuntime?: ToolRuntimeLike;
  storeExecutionResult: (task: Task, result: unknown) => void;
  formatExecutionOutput: (label: string, workspace: string, result: unknown) => string;
};

export class TelegramExecutionPlannedTaskService {
  constructor(private readonly deps: TelegramExecutionPlannedTaskServiceDeps) {}

  public async executePlannedTask(task: Task): Promise<{ output: string; success: boolean }> {
    const policyEngine = this.deps.executionGateway.getPolicyEngine();
    let toolResults = '';

    const toolSteps = task.actions_planned.filter(isToolStep);
    for (const step of toolSteps) {
      if (step.tool && this.deps.toolRuntime) {
        const toolResult = await this.deps.toolRuntime.executeTool(
          step.tool,
          this.enrichToolArgsWithTrace(step.args || {}, task),
        );
        toolResults += `[tool:${step.tool}]\n${toolResult}\n\n`;
      }
    }

    const shellCommands = task.actions_planned
      .filter(isShellStep)
      .map((step) => step.command);

    if (shellCommands.length === 0) {
      return {
        output: toolResults.trim() || 'Plan executed without shell commands.',
        success: true,
      };
    }

    const blockedCommands: string[] = [];
    const allowedCommands: string[] = [];
    for (const command of shellCommands) {
      if (policyEngine.isCommandBlocked(command)) {
        blockedCommands.push(command);
      } else {
        allowedCommands.push(command);
      }
    }

    if (blockedCommands.length > 0) {
      this.deps.auditLogger
        .logSecurityBlock(
          task.task_id,
          `Plan commands blocked by policy: ${blockedCommands.join(', ')}`,
        )
        .catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });

      if (allowedCommands.length === 0) {
        return {
          output: `All plan commands were blocked by security policy.\n\nBlocked:\n${blockedCommands.map((command) => ` ? ${command}`).join('\n')}`,
          success: false,
        };
      }
    }

    const workspace = task.workspace || 'core';
    const decision = await this.deps.executionGateway.submit(
      task,
      this.buildPlannedShellPlan(task, allowedCommands, workspace),
      false,
    );

    if (!decision.allowed || !decision.execution_result) {
      return {
        output: [toolResults.trim(), `ExecutionGateway blocked the planned shell steps.\nReason: ${decision.reason}`]
          .filter(Boolean)
          .join('\n\n'),
        success: false,
      };
    }

    this.deps.storeExecutionResult(task, decision.execution_result);
    const shellOutput = this.deps.formatExecutionOutput('Local plan', workspace, decision.execution_result);

    const blockWarning =
      blockedCommands.length > 0
        ? `\n\nWarnings: ${blockedCommands.length} command(s) were removed from the plan by security policy.`
        : '';

    return {
      output: [toolResults.trim(), shellOutput].filter(Boolean).join('\n\n') + blockWarning,
      success: decision.execution_result.success,
    };
  }

  private buildPlannedShellPlan(task: Task, commands: string[], workspace: string): Plan {
    return {
      plan_id: `planned-shell-${task.task_id}-${uuidv4()}`,
      task_id: task.task_id,
      objective: 'Execute approved planned shell steps.',
      context: 'Telegram planned shell steps routed through ExecutionGateway.',
      assumptions: [],
      executor_recommendation: 'local',
      workspace_recommendation: workspace,
      risk_level: Number(task.risk_level) || 1,
      requires_approval: task.requires_approval && task.approval_status !== 'approved',
      steps: commands.map((command, index) => ({
        step_id: `planned-shell-${index + 1}`,
        type: 'exec',
        description: command,
        tool: null,
        args: null,
        command,
        file_targets: [],
        expected_output: null,
        sensitive: false,
      })),
      validation_steps: [],
      success_condition: 'All planned shell steps exit successfully.',
      rollback_condition: null,
      notes: ['Routed through ExecutionGateway; no direct LocalExecutor bypass.'],
    };
  }

  private enrichToolArgsWithTrace(args: Record<string, unknown>, task: Task): Record<string, unknown> {
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return args;
    }

    const existingMetadata =
      typeof args.metadata === 'object' && args.metadata !== null
        ? (args.metadata as Record<string, unknown>)
        : {};
    const taskMetadata =
      typeof task.metadata === 'object' && task.metadata !== null
        ? (task.metadata as Record<string, unknown>)
        : {};

    return {
      ...args,
      taskId: task.task_id || args.taskId || args.task_id,
      metadata: {
        ...existingMetadata,
        traceId:
          existingMetadata.traceId ||
          existingMetadata.trace_id ||
          taskMetadata.traceId ||
          taskMetadata.trace_id ||
          `task:${task.task_id}`,
      },
    };
  }
}
