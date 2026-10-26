import { v4 as uuidv4 } from 'uuid';
import { config } from '../../../../../../shared/config/index.js';
import { ExecutionRequest } from '../../../../../../contracts/runtime/ExecutionContract.js';
import type { Plan } from '../../../../../../contracts/core/PlanContract.js';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { ZavorthBridgeCliAdapter } from '../../../../../../domain/execution/agents/ZavorthBridgeCliAdapter.js';
import { CodexCliAdapter } from '../../../../../../domain/execution/agents/CodexCliAdapter.js';
import { ExternalAgentGatewayExecutorAdapter } from '../../../../../../domain/execution/infrastructure/executors/ExternalAgentGatewayExecutorAdapter.js';
import { resolveExternalAgentGateway } from '../../../../../../domain/execution/infrastructure/executors/resolveExternalAgentGateway.js';
import { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';
import { logger } from '../../../../../../logger.js';
import {
  EXTERNAL_EXECUTOR_ID,
  EXTERNAL_EXECUTOR_LABEL,
  getExternalExecutorTimeoutSeconds,
} from '../../../../../../domain/channels/application/commands/ExternalExecutorIdentity.js';
import type { TierGuardLike } from '../../../../../../domain/security/SecurityTierGuard.js';

type StoreExecutionResultFn = (task: Task, result: unknown) => void;
type FormatExecutionOutputFn = (label: string, workspace: string, result: unknown) => string;
type PolicyEngineLike = {
  isCommandBlocked(command: string): boolean;
};

export type TelegramExecutionDirectServiceDeps = {
  auditLogger: AuditLogger;
  executionGateway: ExecutionGateway;
  storeExecutionResult: StoreExecutionResultFn;
  formatExecutionOutput: FormatExecutionOutputFn;
};

export class TelegramExecutionDirectService {
  constructor(private readonly deps: TelegramExecutionDirectServiceDeps) {}

  public async executeZavorthBridge(task: Task, payload: string): Promise<{ output: string; success: boolean }> {
    const adapter = new ZavorthBridgeCliAdapter();
    const result = await adapter.executePrompt(task, payload, task.workspace);
    return {
      output: [
        'Real ZavorthBridge invoked.',
        `Mode: ${result.metadata?.delivery_mode === 'companion-reuse' ? 'active session reused' : 'app opened by CLI'}`,
        `Workspace: ${task.workspace}`,
        `Preferred model: ${result.metadata?.preferred_model || 'not set'}`,
        `Handoff: ${result.metadata.handoff_file}`,
        `Tracking: ${result.metadata.tracking_file}`,
        `Zavorth will track real ZavorthBridge artifacts and use ${result.metadata.response_file} only as fallback.`,
      ].join('\n'),
      success: result.success,
    };
  }

  public async executeCodexDirect(
    task: Task,
    payload: string,
    tierGuard: TierGuardLike,
  ): Promise<{ output: string; success: boolean }> {
    if (tierGuard.getOperationBlockReason('exec') !== null) {
      return {
        output: `Insufficient security tier to run Codex.\nCurrent tier: ${tierGuard.getTier()}\nMinimum required: execute\n\nUse /mode execute to enable it.`,
        success: false,
      };
    }

    const adapter = new CodexCliAdapter();
    const result = await adapter.executePrompt(task, payload, task.workspace);
    return {
      output: this.deps.formatExecutionOutput('Codex CLI', task.workspace || config.defaultWorkspace, result),
      success: result.success,
    };
  }

  public async executeExternalExecutorDirect(
    task: Task,
    payload: string,
    isDryRun: boolean,
    tierGuard: TierGuardLike,
  ): Promise<{ output: string; success: boolean }> {
    if (tierGuard.getOperationBlockReason('exec') !== null) {
      return {
        output: `Insufficient security tier to run ${EXTERNAL_EXECUTOR_LABEL}.\nCurrent tier: ${tierGuard.getTier()}\nMinimum required: execute\n\nUse /mode execute to enable it.`,
        success: false,
      };
    }

    const agentGateway = resolveExternalAgentGateway();
    if (!agentGateway) {
      throw new Error('External agent gateway is not available for direct execution.');
    }
    const executor = new ExternalAgentGatewayExecutorAdapter({
      profileId: 'external-executor',
      gateway: agentGateway,
      executorName: 'external_executor',
    });
    const available = await executor.isAvailable();
    if (!available) {
      return {
        output: `${EXTERNAL_EXECUTOR_LABEL} is unavailable on this host.\nCheck WSL, the external executor PATH, and runtime variables before trying again.`,
        success: false,
      };
    }

    const workspace = task.workspace || config.defaultWorkspace;
    const request: ExecutionRequest = {
      execution_id: `${task.task_id}-external`,
      task_id: task.task_id,
      executor: EXTERNAL_EXECUTOR_ID,
      workspace,
      objective: payload || task.normalized_message || 'Execute the task delegated by Zavorth.',
      instructions: payload ? [payload] : [],
      allowed_paths: [workspace],
      blocked_paths: [],
      allowed_commands: [],
      blocked_commands: [],
      timeout_seconds: getExternalExecutorTimeoutSeconds(),
      dry_run: isDryRun,
      requires_backup: false,
      metadata: {
        task_command_type: task.command_type,
      },
    };

    const result = await executor.execute(request);
    task.executor_used = EXTERNAL_EXECUTOR_ID;
    return {
      output: this.deps.formatExecutionOutput(EXTERNAL_EXECUTOR_LABEL, workspace, result),
      success: result.success,
    };
  }

  public async executeLocalShell(
    task: Task,
    command: string,
    workspace: string,
    isDryRun: boolean,
    tierGuard: TierGuardLike,
    policyEngine: PolicyEngineLike,
  ): Promise<{ output: string; success: boolean }> {
    if (!isDryRun && tierGuard.getOperationBlockReason('exec') !== null) {
      return {
        output: `Insufficient security tier to run shell commands.\nCurrent tier: ${tierGuard.getTier()}\nMinimum required: execute\n\nUse /mode execute to enable it.`,
        success: false,
      };
    }

    if (!isDryRun && policyEngine.isCommandBlocked(command)) {
      this.deps.auditLogger.logSecurityBlock(task.task_id, `Command blocked by policy: ${command}`).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });
      return {
        output: `Command blocked by security policy.\nCommand: ${command}\n\nThis command is listed in security-policy.json block rules.`,
        success: false,
      };
    }

    const decision = await this.deps.executionGateway.submit(
      task,
      this.buildDirectShellPlan(task, command, workspace),
      isDryRun,
    );

    if (isDryRun) {
      return {
        output: decision.allowed
          ? `Simulation completed.\nWorkspace: ${workspace}\nCommand: ${command}`
          : `ExecutionGateway blocked the simulation.\nReason: ${decision.reason}`,
        success: decision.allowed,
      };
    }

    if (!decision.allowed || !decision.execution_result) {
      return {
        output: `ExecutionGateway blocked execution.\nReason: ${decision.reason}`,
        success: false,
      };
    }

    this.deps.storeExecutionResult(task, decision.execution_result);
    return {
      output: this.deps.formatExecutionOutput('Local shell', workspace, decision.execution_result),
      success: decision.execution_result.success,
    };
  }

  private buildDirectShellPlan(task: Task, command: string, workspace: string): Plan {
    return {
      plan_id: `direct-shell-${task.task_id}-${uuidv4()}`,
      task_id: task.task_id,
      objective: command,
      context: 'Direct Telegram shell request routed through ExecutionGateway.',
      assumptions: [],
      executor_recommendation: 'local',
      workspace_recommendation: workspace,
      risk_level: Number(task.risk_level) || 1,
      requires_approval: task.requires_approval && task.approval_status !== 'approved',
      steps: [
        {
          step_id: 'direct-shell-1',
          type: 'exec',
          description: command,
          tool: null,
          args: null,
          command,
          file_targets: [],
          expected_output: null,
          sensitive: false,
        },
      ],
      validation_steps: [],
      success_condition: 'Command exits successfully.',
      rollback_condition: null,
      notes: ['Routed through ExecutionGateway; no direct LocalExecutor bypass.'],
    };
  }
}
