import { Context } from 'grammy';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { RiskClassification } from '../../../../../../domain/execution/orchestrator/RiskClassifier.js';
import { HighRiskConfirmationService } from '../../../../../security/application/HighRiskConfirmationService.js';
import { OperatorModeService } from '../../../../../../application/services/OperatorModeService.js';
import { TaskResponseEnvelopeService } from '../../../../../execution/application/TaskResponseEnvelopeService.js';
import { UserFacingResponseService } from '../../../../../../application/services/UserFacingResponseService.js';
import { replyWithTelegramSurfaceResponse } from '../TelegramSurfaceResponseSender.js';
import { buildAgentPermissionApprovalResponse } from '../../../../../../domain/governance/infrastructure/permissions/AgentPermissionApprovalPresentation.js';

type TaskManagerLike = {
  advanceState(
    task: Task,
    status: Task['status'],
    metadata?: { reason?: string; actor?: string },
  ): void;
};

type LogRepoLike = {
  log(level: string, component: string, message: string, metadata?: Record<string, unknown>): void;
};

export type TelegramTaskApprovalGateServiceDeps = {
  logRepo: LogRepoLike;
  operatorModeService: OperatorModeService;
  persistTask: (task: Task) => void;
  taskManager: TaskManagerLike;
};

export class TelegramTaskApprovalGateService {
  private readonly highRiskConfirmation = new HighRiskConfirmationService();

  constructor(private readonly deps: TelegramTaskApprovalGateServiceDeps) {}

  public requiresHighRiskPin(task: Task): boolean {
    return this.highRiskConfirmation.requiresPin(task);
  }

  public async maybeHoldForApproval(
    ctx: Context,
    task: Task,
    classification: RiskClassification,
    executorLabel: string,
    routingReason: string | null,
    forceApproval: boolean = false,
  ): Promise<boolean> {
    const operatorMode = this.deps.operatorModeService.getStatus();
    const operatorModeEnabled = operatorMode.enabled;
    const requiresCheckpoint = task.requires_approval || forceApproval || operatorModeEnabled;

    if (!requiresCheckpoint) {
      return false;
    }

    const highRiskRequiresPin = this.highRiskConfirmation.requiresPin(task);
    task.requires_approval = true;
    task.metadata = {
      ...(task.metadata || {}),
      requiresHighRiskPin: highRiskRequiresPin,
      surface_force_approval: forceApproval,
      operator_mode_gate: operatorModeEnabled
        ? {
            enabled: true,
            updatedAt: operatorMode.updatedAt,
            updatedBy: operatorMode.updatedBy,
          }
        : null,
    };
    this.deps.taskManager.advanceState(task, 'waiting_approval', {
      reason: operatorModeEnabled ? 'operator_mode_gate' : 'risk_gate',
      actor: 'telegram',
    });

    const highRiskText = highRiskRequiresPin
      ? this.highRiskConfirmation.describeRequirement()
      : null;
    const userFacingText = UserFacingResponseService.formatApprovalPrompt(task, executorLabel, classification.reason, {
      operatorMode: operatorModeEnabled,
      highRiskText,
      routingReason,
    });
    const operationalText = TaskResponseEnvelopeService.buildApprovalPrompt(task, executorLabel, classification.reason, {
      operatorMode: operatorModeEnabled,
      routingReason,
    });
    TaskResponseEnvelopeService.capture(task, 'approval_prompt', userFacingText, operationalText);
    this.deps.persistTask(task);
    this.deps.logRepo.log('info', 'ResponseEnvelope', operationalText, {
      taskId: task.task_id,
      kind: 'approval_prompt',
    });

    // Surface-agnostic permission actions (once/session/always/deny).
    // Telegram renders clickable buttons; other surfaces use the same SurfaceResponse.
    const permissionResponse = buildAgentPermissionApprovalResponse({
      approvalId: task.task_id,
      title: 'Approval needed',
      summary: userFacingText,
      riskLabel: highRiskRequiresPin ? 'high'
        : String(classification.reason || task.risk_level || ''),
      callbackPrefix: 'task',
    });
    await replyWithTelegramSurfaceResponse(ctx, permissionResponse, {
      trackApprovalId: task.task_id,
      highRisk: highRiskRequiresPin,
    });
    return true;
  }
}
