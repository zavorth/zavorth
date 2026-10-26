import { Context } from 'grammy';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { ExecutionGateway } from '../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { AuditLogger } from '../../../../../observability/monitoring/AuditLogger.js';
import { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { SmartOutputService } from '../../../../../../../src/domain/channels/infrastructure/telegram/presentation/SmartOutputService.js';
import { TaskResponseEnvelopeService } from '../../../../../execution/application/TaskResponseEnvelopeService.js';
import { UserFacingResponseService } from '../../../../../../application/services/UserFacingResponseService.js';
import type { PolicyViolation } from '../../../../../../domain/security/PolicyEngine.js';
import { logger } from '../../../../../../logger.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
import { FallbackRouter } from '../../../../../../domain/execution/agents/FallbackRouter.js';

type PersistTaskFn = (task: Task) => void;

export type TelegramExecutionPlanningServiceDeps = {
  taskManager: TaskManager;
  logRepo: LogRepository;
  executionGateway: ExecutionGateway;
  auditLogger: AuditLogger;
  persistTask: PersistTaskFn;
};

export class TelegramExecutionPlanningService {
  constructor(private readonly deps: TelegramExecutionPlanningServiceDeps) {}

  public async handlePlan(ctx: Context, task: Task): Promise<void> {
    this.deps.taskManager.advanceState(task, 'planned');
    try {
      const plan = await FallbackRouter.planWithRedundancy(task, this.deps.logRepo);
      task.actions_planned = plan.steps;
      task.risk_level = plan.risk_level;
      task.requires_approval = plan.requires_approval;
      task.executor_used = plan.executor_recommendation;
      this.deps.persistTask(task);

      const policyEngine = this.deps.executionGateway.getPolicyEngine();
      const evaluation = policyEngine.evaluate(plan);
      const currentTier = this.deps.executionGateway.getActiveGuard().getTier();

      this.deps.auditLogger.logPolicyEvaluation(
        task.task_id,
        plan.plan_id,
        plan.risk_level,
        currentTier,
        evaluation,
      ).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });

      if (!evaluation.allowed) {
        const userFacingText = UserFacingResponseService.formatPlanBlocked(
          task,
          evaluation.violations.map((violation: PolicyViolation) => violation.detail),
        );
        const operationalText = TaskResponseEnvelopeService.buildPlanBlocked(
          task,
          evaluation.violations.map((violation: PolicyViolation) => violation.detail),
        );
        TaskResponseEnvelopeService.capture(task, 'plan_blocked', userFacingText, operationalText);
        this.deps.persistTask(task);
        this.deps.logRepo.log('warn', 'ResponseEnvelope', operationalText, {
          taskId: task.task_id,
          kind: 'plan_blocked',
        });
        await SmartOutputService.reply(ctx, userFacingText);
        return;
      }

      const warningText =
        evaluation.warnings.length > 0
          ? `\nSecurity warnings: ${evaluation.warnings.map((warning: PolicyViolation) => warning.detail).join('; ')}`
          : '';

      const normalizedWarningText = warningText ? warningText.replace(/^;\s*/, '') : '';
      const userFacingText = UserFacingResponseService.formatPlanReady(
        task,
        plan,
        normalizedWarningText,
      );
      const operationalText = TaskResponseEnvelopeService.buildPlanReady(
        task,
        plan,
        normalizedWarningText,
      );
      TaskResponseEnvelopeService.capture(task, 'plan_ready', userFacingText, operationalText);
      this.deps.persistTask(task);
      this.deps.logRepo.log('info', 'ResponseEnvelope', operationalText, {
        taskId: task.task_id,
        kind: 'plan_ready',
      });

      await SmartOutputService.reply(ctx, userFacingText);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      this.deps.taskManager.advanceState(task, 'failed');
      const message = error instanceof Error ? err.message : String(error);
      task.error_summary = message;
      this.deps.persistTask(task);
      const userFacingText = `I could not build a plan right now.\n\nReason: ${message}`;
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
}
