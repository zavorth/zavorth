import { Context } from 'grammy';
import { ParsedCommand } from '../../../../../../domain/channels/application/commands/ChannelCommandParser.js';
import { Task } from '@zavorth/contracts/core/TaskContract.js';
import { RouteIntent } from '../../../../../../domain/execution/orchestrator/IntentRouter.js';
import { RiskClassification } from '../../../../../../domain/execution/orchestrator/RiskClassifier.js';
import { StateMachine } from '../../../../../../domain/execution/orchestrator/StateMachine.js';
import { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { SecurityAuditLogger } from '../../../../../../domain/security/application/services/SecurityAuditLogger.js';
import type { OperatorModeService } from '../../../../../../application/services/OperatorModeService.js';
import { TaskResponseEnvelopeService } from '../../../../../execution/application/TaskResponseEnvelopeService.js';
import { UserFacingResponseService } from '../../../../../../application/services/UserFacingResponseService.js';
import { WorkspaceProfileService } from '../../../../../workspace/application/WorkspaceProfileService.js';
import { WorkspaceOperationalMemoryService } from '../../../../../memory/application/services/WorkspaceOperationalMemoryService.js';
import type {
  WorkflowRunCreateOptions,
  WorkflowWorkspaceContext,
} from '../../../../../execution/application/WorkflowRunService.js';
import type { TrustClassification } from '@zavorth/domain/security/TrustedBoundary.js';
import { TelegramTaskApprovalGateService } from './TelegramTaskApprovalGateService.js';
import { TelegramTaskAutoRouteService } from './TelegramTaskAutoRouteService.js';
import { TelegramTaskDispatchService } from './TelegramTaskDispatchService.js';
import {
  TelegramTaskPreparationService,
  type TelegramTaskPreparationInput,
} from './TelegramTaskPreparationService.js';
import { TaskSurfaceSecurityService } from '../../../../../execution/application/TaskSurfaceSecurityService.js';

import { TelegramTaskWorkflowRoutingService } from './TelegramTaskWorkflowRoutingService.js';
import { buildTaskEventSurfaceResponse } from '../../../../../../shared/infrastructure/channels/surface-bridge/ChannelSurfaceResponseBuilders.js';
import { replyWithTelegramSurfaceResponse } from '../TelegramSurfaceResponseSender.js';
import { logger } from '../../../../../../logger.js';
import { asErrorLike } from '../../../../../../utils/errorLike.js';
type AttachRecentContextFn = (task: Task) => Promise<void>;
type RouteIntentFn = (parsed: ParsedCommand) => RouteIntent;
type RiskClassifierFn = (parsed: ParsedCommand, route: RouteIntent) => RiskClassification;
type TrustClassifierFn = (text: string, input: TelegramTaskPreparationInput) => TrustClassification;
type PersistTaskFn = (task: Task) => void;
type DefaultWorkspaceResolver = (commandType: string) => string;
type PayloadExtractor = (task: Task) => string;

type ExecutionControllerLike = {
  handlePlan(ctx: Context, task: Task): Promise<void>;
  executeImmediate(ctx: Context, task: Task, isDryRun: boolean): Promise<void>;
};

type ZavorthBridgeControllerLike = {
  handleTaskExecution(ctx: Context, task: Task, payload: string): Promise<void>;
};

type NaturalConversationIngressLike = (
  ctx: Context,
  task: Task,
  messageText: string,
  inlineData?: Array<{ mimeType: string; data: string }>,
) => Promise<void>;

type VideoHandlerLike = {
  containsSupportedVideoUrl(text: string): boolean;
  prepareFromText(
    text: string,
  ): Promise<{ messageText: string; inlineData?: Array<{ mimeType: string; data: string }> } | null>;
};

type WorkflowControllerLike = {
  handleNamedWorkflow(
    ctx: Context,
    workflow: string,
    objective: string,
    workspace?: string,
    workspaceContext?: WorkflowWorkspaceContext | null,
    launchOptions?: WorkflowRunCreateOptions,
  ): Promise<void>;
};

export type TelegramTaskOrchestrationControllerDeps = {
  taskManager: TaskManager;
  logRepo: LogRepository;
  auditLogger: SecurityAuditLogger;
  attachRecentContext: AttachRecentContextFn;
  routeIntent: RouteIntentFn;
  classifyRisk: RiskClassifierFn;
  classifyTrust: TrustClassifierFn;
  persistTask: PersistTaskFn;
  getDefaultWorkspace: DefaultWorkspaceResolver;
  extractTaskPayload: PayloadExtractor;
  operatorModeService: OperatorModeService;
  workspaceProfileService: WorkspaceProfileService;
  workspaceOperationalMemoryService: WorkspaceOperationalMemoryService;
  executionController: ExecutionControllerLike;
  zavorthBridgeController: ZavorthBridgeControllerLike;
  naturalConversationIngress: NaturalConversationIngressLike;
  videoHandler: VideoHandlerLike;
  workflowController: WorkflowControllerLike;
};

export class TelegramTaskOrchestrationController {
  private readonly approvalGateService: TelegramTaskApprovalGateService;
  private readonly autoRouteService: TelegramTaskAutoRouteService;
  private readonly dispatchService: TelegramTaskDispatchService;
  private readonly preparationService: TelegramTaskPreparationService;
  private readonly surfaceSecurityService: TaskSurfaceSecurityService;
  private readonly workflowRoutingService: TelegramTaskWorkflowRoutingService;

  constructor(private deps: TelegramTaskOrchestrationControllerDeps) {
    this.approvalGateService = new TelegramTaskApprovalGateService({
      logRepo: this.deps.logRepo,
      operatorModeService: this.deps.operatorModeService,
      persistTask: this.deps.persistTask,
      taskManager: this.deps.taskManager,
    });
    this.surfaceSecurityService = new TaskSurfaceSecurityService({
      fallbackPlatform: 'telegram',
      riskyPublicPlatforms: ['discord'],
    });
    this.workflowRoutingService = new TelegramTaskWorkflowRoutingService();
    this.preparationService = new TelegramTaskPreparationService({
      getDefaultWorkspace: this.deps.getDefaultWorkspace,
      workspaceProfileService: this.deps.workspaceProfileService,
      workspaceOperationalMemoryService: this.deps.workspaceOperationalMemoryService,
      requiresHighRiskPin: (task) => this.approvalGateService.requiresHighRiskPin(task),
      resolveWorkspaceLearnedRoute: (parsed, route, advice) =>
        this.workflowRoutingService.resolveWorkspaceLearnedRoute(parsed, route, advice),
      buildWorkspaceRouteOutcome: (task, route, advice, learnedRoute) =>
        this.workflowRoutingService.buildWorkspaceRouteOutcome(task, route, advice, learnedRoute),
    });
    this.autoRouteService = new TelegramTaskAutoRouteService({
      zavorthBridgeController: this.deps.zavorthBridgeController,
      naturalConversationIngress: this.deps.naturalConversationIngress,
      executionController: this.deps.executionController,
      videoHandler: this.deps.videoHandler,
      workflowController: this.deps.workflowController,
      persistTask: this.deps.persistTask,
      maybeHoldForApproval: (ctx, task, classification, executorLabel, routingReason, forceApproval = false) =>
        this.approvalGateService.maybeHoldForApproval(ctx, task, classification, executorLabel, routingReason, forceApproval),
      describeExecutor: (executor) => this.describeExecutor(executor),
      buildWorkflowLaunchOptions: (task) => this.workflowRoutingService.buildWorkflowLaunchOptions(task),
      buildWorkspaceRouteOutcome: (task, route, advice, learnedRoute) =>
        this.workflowRoutingService.buildWorkspaceRouteOutcome(task, route, advice, learnedRoute),
    });
    this.dispatchService = new TelegramTaskDispatchService({
      executionController: this.deps.executionController,
      zavorthBridgeController: this.deps.zavorthBridgeController,
      workflowController: this.deps.workflowController,
      autoRouteService: this.autoRouteService,
      maybeHoldForApproval: (ctx, task, classification, executorLabel, routingReason, forceApproval = false) =>
        this.approvalGateService.maybeHoldForApproval(ctx, task, classification, executorLabel, routingReason, forceApproval),
      describeExecutor: (executor) => this.describeExecutor(executor),
      extractTaskPayload: (task) => this.deps.extractTaskPayload(task),
      buildWorkflowLaunchOptions: (task) => this.workflowRoutingService.buildWorkflowLaunchOptions(task),
    });
  }

  public async handleTaskMessage(ctx: Context, input: TelegramTaskPreparationInput): Promise<Task> {
    const { chatId, userId, text, parsed } = input;
    const task = this.deps.taskManager.createPendingTask(
      chatId,
      userId,
      text,
      parsed.normalized_message,
      parsed.command_type,
      input.source || 'telegram',
      this.preparationService.buildSurfaceMetadata(input),
    );

    try {
      this.deps.taskManager.advanceState(task, 'parsed');
      this.deps.auditLogger.logInput(task.task_id, userId, text, parsed.command_type).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });

      const trustClassification = this.deps.classifyTrust(text, input);
      if (!trustClassification.can_generate_execution) {
        this.deps.auditLogger
          .logSecurityBlock(task.task_id, `Trusted Boundary: ${trustClassification.reason}`)
          .catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });
        this.deps.logRepo.log(
          'warn',
          'TrustedBoundary',
          `Input blocked for execution: ${trustClassification.reason}`,
        );
        task.error_summary = trustClassification.reason;
        const userFacingText = `I blocked this request for security.\n\nReason: ${trustClassification.reason}`;
        TaskResponseEnvelopeService.capture(
          task,
          'security_block',
          userFacingText,
          TaskResponseEnvelopeService.buildSecurityBlock(task, trustClassification.reason),
        );
        this.deps.persistTask(task);
        this.deps.taskManager.advanceState(task, 'failed');
        this.deps.logRepo.log('warn', 'ResponseEnvelope', TaskResponseEnvelopeService.buildSecurityBlock(task, trustClassification.reason), {
          taskId: task.task_id,
          kind: 'security_block',
        });
        await this.replyTaskEvent(ctx, task, {
          event: 'security_block',
          title: 'Request Blocked For Security',
          summary: trustClassification.reason,
          text: userFacingText,
          status: 'blocked',
          reason: trustClassification.reason,
          riskBlocked: true,
        });
        return task;
      }

      await this.deps.attachRecentContext(task);

      const route = this.deps.routeIntent(parsed);
      const initialClassification = this.deps.classifyRisk(parsed, route);
      const surfaceSecurity = this.surfaceSecurityService.inspect(input, text);
      const {
        classification,
        workspaceRoutingAdvice,
        learnedRoute,
        surfaceForceApproval,
      } = await this.preparationService.prepareTaskState({
        task,
        input,
        parsed,
        route,
        userId,
        classification: initialClassification,
        surfaceSecurity,
      });
      this.deps.persistTask(task);

      const workflowWorkspaceContext = this.workflowRoutingService.buildWorkflowWorkspaceContext(task);
      await this.dispatchService.dispatchTaskMessage({
        ctx,
        task,
        text,
        inlineData: input.inlineData,
        parsed,
        route,
        classification,
        learnedRoute,
        workflowWorkspaceContext,
        workspaceRoutingAdvice,
        surfaceForceApproval,
      });
      return task;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const errorMessage = error instanceof Error ? err.message : String(error);
      this.deps.logRepo.log('error', 'BotGateway', `Error processing task: ${errorMessage}`);
      if (!StateMachine.isTerminal(task.status)) {
        this.deps.taskManager.advanceState(task, 'failed');
      }
      const userFacingText = UserFacingResponseService.formatPreparationFailure(errorMessage);
      const operationalText = TaskResponseEnvelopeService.buildPreparationFailure(task, errorMessage);
      TaskResponseEnvelopeService.capture(task, 'preparation_failure', userFacingText, operationalText);
      this.deps.persistTask(task);
      this.deps.logRepo.log('error', 'ResponseEnvelope', operationalText, {
        taskId: task.task_id,
        kind: 'preparation_failure',
      });
      await this.replyTaskEvent(ctx, task, {
        event: 'preparation_failure',
        title: 'Failed to prepare task',
        summary: errorMessage,
        text: userFacingText,
        status: 'failed',
        reason: errorMessage,
        riskBlocked: false,
      });
      return task;
    }
  }

  private async replyTaskEvent(
    ctx: Context,
    task: Task,
    input: {
      event: string;
      title: string;
      summary: string;
      text: string;
      status: 'blocked' | 'failed';
      reason: string;
      riskBlocked: boolean;
    },
  ): Promise<void> {
    await replyWithTelegramSurfaceResponse(
      ctx,
      buildTaskEventSurfaceResponse({
        taskId: task.task_id,
        event: input.event,
        title: input.title,
        summary: input.summary,
        text: input.text,
        status: input.status,
        reason: input.reason,
        riskBlocked: input.riskBlocked,
        metadata: {
          commandType: task.command_type,
          source: task.source,
          status: task.status,
        },
      }),
    );
  }

  private describeExecutor(executor: string): string {
    switch ((executor || '').toLowerCase()) {
      case 'codex':
        return 'Codex';
      case 'external_executor':
        return 'ExternalExecutor';
      case 'gemini_cli':
      case 'gemini':
        return 'Gemini CLI';
      case 'web_research':
        return 'Pesquisa web estruturada';
      case 'aistudio':
        return 'Google AI Studio';
      case 'jules':
        return 'Jules';
      case 'stitch':
        return 'Google Stitch';
      case 'zavorthBridge':
        return 'ZavorthBridge';
      default:
        if (String(executor || '').startsWith('workflow:')) {
          return `workflow ${String(executor).replace(/^workflow:/, '').trim()}`;
        }
        return executor || 'the default executor';
    }
  }
}
