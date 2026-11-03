import { Context, InlineKeyboard } from 'grammy';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { PermissionRequest } from '../../../../../../contracts/core/PermissionRequest.js';
import { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';
import { StateMachine } from '../../../../../../domain/execution/orchestrator/StateMachine.js';
import { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { SmartOutputService } from '../../../../../../../src/domain/channels/infrastructure/telegram/presentation/SmartOutputService.js';
import { TaskResponseEnvelopeService } from '../../../../../execution/application/TaskResponseEnvelopeService.js';
import { logger } from '../../../../../../logger.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';

type ExecuteTaskFn = (task: Task, isDryRun: boolean) => Promise<{ output: string; success: boolean }>;
type CaptureExecutionEnvelopeFn = (task: Task, userFacingText: string, success: boolean) => void;
type SendTaskArtifactsFn = (ctx: Context, task: Task) => Promise<void>;
type PersistTaskFn = (task: Task) => void;
type PermissionKeyboardBuilder = (permission: PermissionRequest) => InlineKeyboard;

export type TelegramExecutionLifecycleServiceDeps = {
  taskManager: TaskManager;
  auditLogger: AuditLogger;
  executionGateway: ExecutionGateway;
  logRepo: LogRepository;
  permissionService: {
    getRequest(id: string): Promise<PermissionRequest | null | undefined>;
  };
  persistTask: PersistTaskFn;
  buildPermissionKeyboard: PermissionKeyboardBuilder;
  executeTask: ExecuteTaskFn;
  captureExecutionEnvelope: CaptureExecutionEnvelopeFn;
  sendTaskArtifacts: SendTaskArtifactsFn;
};

export class TelegramExecutionLifecycleService {
  constructor(private readonly deps: TelegramExecutionLifecycleServiceDeps) {}

  public async resumeTaskExecution(ctx: Context, task: Task): Promise<void> {
    const { output, success } = await this.deps.executeTask(task, false);
    if (task.status === 'running') {
      this.deps.taskManager.advanceState(task, success ? 'completed' : 'failed');
    }
    this.deps.captureExecutionEnvelope(task, output, success);
    await SmartOutputService.reply(ctx, output, {
      includeDeleteAction: false,
      reply_markup: this.buildPostExecutionKeyboard(task),
    });
    await this.deps.sendTaskArtifacts(ctx, task);
  }

  public async executeImmediate(ctx: Context, task: Task, isDryRun: boolean): Promise<void> {
    this.deps.taskManager.advanceState(task, 'running');

    try {
      const { output, success } = await this.deps.executeTask(task, isDryRun);
      if (task.status === 'running') {
        this.deps.taskManager.advanceState(task, success ? 'completed' : 'failed');
      }
      this.deps.captureExecutionEnvelope(task, output, success);

      this.deps.auditLogger.logEvent({
        timestamp: new Date().toISOString(),
        event_type: 'EXECUTION_COMPLETED',
        task_id: task.task_id,
        user_id: task.user_id,
        user_input: '',
        intent: task.intent,
        plan_id: null,
        risk_level: task.risk_level,
        policy_decision: 'ALLOWED',
        policy_violations: null,
        operational_mode: this.deps.executionGateway.getActiveGuard().getTier(),
        executor: task.executor_used || 'local',
        execution_success: success,
        execution_summary: success ? 'Execution completed successfully' : 'Execution failed',
        metadata: { dry_run: isDryRun },
      }).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });

      if (task.status === 'waiting_approval' && task.metadata?.pendingPermissionId) {
        const permission = await this.deps.permissionService.getRequest(String(task.metadata.pendingPermissionId));
        if (permission) {
          await SmartOutputService.reply(ctx, output, {
            reply_markup: this.deps.buildPermissionKeyboard(permission),
            includeDeleteAction: false,
          });
          return;
        }
      }

      await SmartOutputService.reply(ctx, output, {
        includeDeleteAction: false,
        reply_markup: this.buildPostExecutionKeyboard(task),
      });
      await this.deps.sendTaskArtifacts(ctx, task);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      if (!StateMachine.isTerminal(task.status)) {
        this.deps.taskManager.advanceState(task, 'failed');
      }
      const message = error instanceof Error ? err.message : String(error);
      task.error_summary = message;
      this.deps.persistTask(task);
      this.deps.auditLogger.logSecurityBlock(task.task_id, `Execution failed: ${message}`).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });
      const userFacingText = `I could not execute this task right now.\n\nReason: ${message}`;
      const operationalText = TaskResponseEnvelopeService.buildPreparationFailure(task, message);
      TaskResponseEnvelopeService.capture(task, 'preparation_failure', userFacingText, operationalText);
      this.deps.persistTask(task);
      this.deps.logRepo.log('error', 'ResponseEnvelope', operationalText, {
        taskId: task.task_id,
        kind: 'preparation_failure',
      });
      await SmartOutputService.reply(ctx, userFacingText);
    }
  }

  /**
   * Inline undo when the executor reported rollback_available.
   * Callback is handled by TelegramPermissionController.handleTaskCallback (task:undo:<id>).
   */
  private buildPostExecutionKeyboard(task: Task): InlineKeyboard | undefined {
    if (!task.rollback_available || !task.task_id) {
      return undefined;
    }
    return new InlineKeyboard().text('Desfazer', `task:undo:${task.task_id}`);
  }
}
