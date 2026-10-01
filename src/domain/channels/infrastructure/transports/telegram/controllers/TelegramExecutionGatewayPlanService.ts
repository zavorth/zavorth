import { v4 as uuidv4 } from 'uuid';
import { config } from '../../../../../../config/index.js';
import { Task } from '../../../../../../contracts/TaskContract.js';
import { Plan } from '../../../../../../contracts/PlanContract.js';
import { WorkspaceProfileService } from '../../../../../../services/WorkspaceProfileService.js';
import type { WorkspaceProfile } from '../../../../../../services/WorkspaceProfileService.js';
import { WorkspaceOperationalMemoryService } from '../../../../../../runtime/context/WorkspaceOperationalMemoryService.js';
import { asRecordLike } from '../../../../../../utils/metadataAccess.js';
import {
  EXTERNAL_EXECUTOR_ID,
  EXTERNAL_EXECUTOR_LABEL,
  getRuntimeAdapterRoleFromMetadata,
  isExternalCommand,
  isExternalExecutor,
} from '../../../../../../channels/commands/ExternalExecutorIdentity.js';

export class TelegramExecutionGatewayPlanService {
  private readonly workspaceProfileService = new WorkspaceProfileService();
  private readonly workspaceOperationalMemoryService = new WorkspaceOperationalMemoryService();

  public buildExplicitExecutionPlan(task: Task, isDryRun: boolean, payload: string): Plan {
    const workspace = task.workspace || this.getDefaultWorkspace(task.command_type);
    const workspaceProfile = asRecordLike(task.metadata?.workspace_profile);
    const workspaceOperationalMemory = asRecordLike(task.metadata?.workspace_operational_memory);
    const objective =
      payload || task.raw_message || task.normalized_message || 'Execute the explicitly requested task.';
    const resolvedExecutor = this.resolveGatewayExecutorName(
      String(task.executor_used || task.metadata?.auto_route_executor || task.metadata?.route_executor_preference || '').trim(),
    );
    let executor = 'local';

    if (task.command_type === '/run' || task.command_type === '/dryrun') {
      executor = 'local';
    } else if (resolvedExecutor !== 'local') {
      executor = resolvedExecutor;
    } else if (task.command_type === '/codex') {
      executor = 'codex';
    } else if (isExternalCommand(task.command_type)) {
      executor = EXTERNAL_EXECUTOR_ID;
    } else if (task.command_type === '/gemini') {
      executor = 'gemini_cli';
    } else if (task.command_type === '/aistudio') {
      executor = 'aistudio';
    } else if (task.command_type === '/stitch') {
      executor = 'stitch';
    } else if (task.command_type === '/jules') {
      executor = 'jules';
    }

    return {
      plan_id: uuidv4(),
      task_id: task.task_id,
      objective,
      context: task.metadata?.auto_route_executor ? `Auto-routed Telegram flow (${task.command_type})`
        : `Explicit Telegram flow (${task.command_type})`,
      assumptions: [
        'The user requested explicit execution through a command.',
        `The approved workspace for this execution is ${workspace}.`,
        workspaceProfile?.summary ? `Workspace summary: ${workspaceProfile.summary}` : null,
        workspaceOperationalMemory?.summary ? `Recent operational memory: ${workspaceOperationalMemory.summary}` : null,
      ].filter(Boolean) as string[],
      executor_recommendation: executor,
      workspace_recommendation: workspace,
      risk_level: task.risk_level,
      requires_approval: isDryRun ? false : task.requires_approval,
      steps: [
        {
          step_id: `${task.task_id}-step-1`,
          type: 'exec',
          description: objective,
          tool: null,
          args: null,
          command: objective,
          file_targets: [workspace],
          expected_output: 'Execution summary and generated artifacts.',
          sensitive: task.risk_level >= 2,
        },
      ],
      validation_steps: [],
      success_condition: 'Executor completes the task without violating policy.',
      rollback_condition: null,
      notes: [
        `Source: ${task.command_type}`,
        ...this.workspaceProfileService.buildPlanNotes(workspaceProfile as WorkspaceProfile | null),
        ...this.workspaceOperationalMemoryService.buildPlanNotes(workspaceOperationalMemory),
      ],
    };
  }

  public getExecutionLabel(executor: string): string {
    switch (executor) {
      case 'web_research':
        return 'Web research';
      case 'codex':
        return 'Codex CLI';
      case EXTERNAL_EXECUTOR_ID:
        return EXTERNAL_EXECUTOR_LABEL;
      case 'gemini_cli':
        return 'Gemini CLI';
      case 'aistudio':
        return 'Google AI Studio';
      case 'stitch':
        return 'Google Stitch';
      case 'jules':
        return 'Jules';
      default:
        return 'Shell local';
    }
  }

  public resolveGatewayExecutorName(executor: string): string {
    switch (executor) {
      case 'web_research':
      case 'research':
      case 'deep_research':
        return 'web_research';
      case 'local_executor':
      case 'local':
        return 'local';
      case 'codex':
        return 'codex';
      case 'gemini':
      case 'gemini_cli':
      case 'gemini-cli':
        return 'gemini_cli';
      case 'aistudio':
      case 'ai_studio':
      case 'google_ai_studio':
      case 'google-ai-studio':
        return 'aistudio';
      case 'jules':
      case 'jules_api':
      case 'jules-api':
        return 'jules';
      case 'stitch':
      case 'stitch_sdk':
      case 'stitch-sdk':
        return 'stitch';
      default:
        if (isExternalExecutor(executor)) {
          return EXTERNAL_EXECUTOR_ID;
        }
        return 'local';
    }
  }

  public resolveRuntimeAdapterRole(task: Task): string {
    return getRuntimeAdapterRoleFromMetadata(task.metadata);
  }

  private getDefaultWorkspace(commandType: string): string {
    switch (commandType) {
      case '/codex':
      case '/gemini':
      case '/stitch':
      case '/jules':
      case '/ag':
      case '/bridge':
        return config.defaultWorkspace;
      default:
        return isExternalCommand(commandType) ? config.defaultWorkspace : 'core';
    }
  }
}
