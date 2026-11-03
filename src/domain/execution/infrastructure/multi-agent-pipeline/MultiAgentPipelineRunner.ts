import type { Context } from 'grammy';
import type { ExecutionResult } from '../../../../contracts/runtime/ExecutionContract.js';
import type { Task } from '../../../../contracts/core/TaskContract.js';
import type { SddAgentRole } from '../../../workspace/application/SddFeatureWorkspaceService.js';
import type { WorkflowRunSnapshot, WorkflowWorkspaceContext } from '../../application/WorkflowRunService.js';
import type {
  PipelineGateway,
  PipelineSddOrchestrator,
  PipelineTaskManager,
  WorkflowStage,
} from './MultiAgentPipelineTypes.js';
import type { MultiAgentPipelinePresentation } from './MultiAgentPipelinePresentation.js';
import type { MultiAgentPipelineTaskSupport } from './MultiAgentPipelineTaskSupport.js';
import type { MultiAgentWorkflowPlannerService } from './MultiAgentWorkflowPlannerService.js';

/**
 * Workflow surface reply port â€” structural, declared locally in the execution
 * domain. The composition root binds the canonical channel implementation
 * (services/MultiAgentPipeline.ts), so execution never imports another domain
 * directly (architecture-boundary rule).
 */
export type TelegramWorkflowSurfaceReceiptStatus =
  | 'allowed'
  | 'allowed_with_redaction'
  | 'require_user_confirmation'
  | 'require_admin_policy'
  | 'denied'
  | 'blocked'
  | 'done'
  | 'failed';

export type WorkflowOperationalSurfaceReplyInput = {
  id: string;
  intent: 'receipt' | 'generic' | 'status' | 'help';
  title: string;
  summary: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  text: string;
  receipt?: {
    id: string;
    title: string;
    status: TelegramWorkflowSurfaceReceiptStatus;
    reason: string;
    policyProfile?: string | null;
    redacted?: boolean;
    riskBlocked?: boolean;
    metadata?: Record<string, unknown>;
  };
};

export type WorkflowStageSurfaceReplyInput = {
  workflowRunId: string;
  workflowName: string;
  stageId: string;
  stageLabel: string;
  taskId: string | null | undefined;
  title: string;
  summary: string;
  text: string;
  status: TelegramWorkflowSurfaceReceiptStatus;
  reason: string;
  metadata?: Record<string, unknown>;
};

export type WorkflowSurfaceReplyPort = {
  replyWorkflowOperationalSurfaceResponse: (
    ctx: Context,
    input: WorkflowOperationalSurfaceReplyInput,
  ) => Promise<void>;
  replyWorkflowStageSurfaceResponse: (
    ctx: Context,
    input: WorkflowStageSurfaceReplyInput,
  ) => Promise<void>;
};
import { asErrorLike } from '../../../../utils/errorLike.js';

type MultiAgentPipelineRunnerDeps = {
  executionGateway: PipelineGateway;
  workflowRuns: {
    markStageStarted: (
      run: WorkflowRunSnapshot,
      stageId: string,
      objective: string,
      handoffSummary: string | null,
      taskId: string,
    ) => void;
    markStageInterrupted: (
      run: WorkflowRunSnapshot,
      stageId: string,
      status: 'approval_pending' | 'blocked' | 'failed',
      reason: string,
    ) => void;
    markStageCompleted: (
      run: WorkflowRunSnapshot,
      stageId: string,
      result: ExecutionResult,
      summary: string,
    ) => void;
    buildCompletionSummary: (run: WorkflowRunSnapshot) => {
      lead: string;
      details: string[];
    };
  };
  taskManager: PipelineTaskManager | null;
  sddOrchestrator: PipelineSddOrchestrator;
  workflowPlanner: MultiAgentWorkflowPlannerService;
  presentation: MultiAgentPipelinePresentation;
  taskSupport: MultiAgentPipelineTaskSupport;
  surfaceReplies: WorkflowSurfaceReplyPort;
};

export class MultiAgentPipelineRunner {
  constructor(private readonly deps: MultiAgentPipelineRunnerDeps) {}

  public async continueWorkflow(
    ctx: Context,
    run: WorkflowRunSnapshot,
    stages: WorkflowStage[],
    startIndex: number,
    stageResults: ExecutionResult[],
    workspaceContext?: WorkflowWorkspaceContext | null,
  ): Promise<void> {
    for (let index = startIndex; index < stages.length; index += 1) {
      const stage = stages[index];
      await this.replyWorkflowNotice(
        ctx,
        run,
        stage,
        `Stage ${index + 1}/${stages.length}`,
        stage.label,
        this.deps.presentation.formatStageIntro(stage, index, stages.length),
      );
      const handoffSummary = stageResults.length > 0
        ? this.deps.workflowPlanner.summarizeResult(stageResults[stageResults.length - 1]) : null;
      const existingStage = run.phases.find((entry) => entry.id === stage.id);
      const shouldReuseObjective = Boolean(existingStage?.objective)
        && ((startIndex > 0 && index === startIndex) || run.workflow_name === 'sdd');
      const stageObjectiveBase = shouldReuseObjective
        ? String(existingStage?.objective || '')
        : stage.buildObjective({
            originalObjective: run.objective,
            previousResults: stageResults,
            workspaceContext,
          });
      const stageObjective = shouldReuseObjective
        ? stageObjectiveBase
        : this.deps.presentation.decorateObjectiveWithWorkspaceContext(stageObjectiveBase, workspaceContext);
      const result = await this.runStage(
        ctx,
        stage,
        stageObjective,
        run.workspace,
        run,
        index,
        handoffSummary ?? existingStage?.handoff_summary ?? null,
        workspaceContext,
      );
      if (!result) {
        await this.deps.surfaceReplies.replyWorkflowOperationalSurfaceResponse(
          ctx,
          {
            id: `workflow-${run.workflow_run_id}-pause`,
            intent: 'receipt',
            title: 'Workflow pausado',
            summary: `Run: ${run.workflow_run_id}`,
            tone: 'warning',
            text: this.deps.presentation.formatWorkflowPauseOrFailure(run),
            receipt: {
              id: run.workflow_run_id,
              title: `${run.workflow_name} workflow`,
              status: 'require_user_confirmation',
              reason: 'Workflow paused before completion.',
              policyProfile: 'workflow-runtime',
              redacted: true,
              riskBlocked: false,
            },
          },
        );
        return;
      }
      stageResults.push(result);
    }

    const finalResult = stageResults[stageResults.length - 1];
    await this.deps.surfaceReplies.replyWorkflowOperationalSurfaceResponse(
      ctx,
      {
        id: `workflow-${run.workflow_run_id}-complete`,
        intent: 'receipt',
        title: 'Workflow completed',
        summary: this.deps.presentation.describeWorkflow(run.workflow_name),
        tone: 'success',
        text: this.deps.presentation.formatWorkflowCompletion(run.workflow_name, finalResult, run),
        receipt: {
          id: run.workflow_run_id,
          title: `${run.workflow_name} workflow`,
          status: 'done',
          reason: 'All available stages were processed.',
          policyProfile: 'workflow-runtime',
          redacted: true,
          riskBlocked: false,
        },
      },
    );
  }

  public resolveResumeStageIndex(run: WorkflowRunSnapshot, requestedStageId?: string | null): number {
    const requested = String(requestedStageId || '').trim();
    if (requested) {
      return run.phases.findIndex((stage) => stage.id === requested);
    }

    const resumableStatus = new Set<WorkflowRunSnapshot['phases'][number]['status']>([
      'approval_pending',
      'blocked',
      'failed',
      'running',
      'pending',
    ]);
    return run.phases.findIndex((stage) => resumableStatus.has(stage.status));
  }

  public buildHistoricalResults(run: WorkflowRunSnapshot, untilStageIndex: number): ExecutionResult[] {
    return run.phases
      .filter((stage) => stage.index < untilStageIndex && stage.status === 'completed')
      .sort((left, right) => left.index - right.index)
      .map((stage) => this.toHistoricalExecutionResult(run, stage));
  }

  private async runStage(
    ctx: Context,
    stage: WorkflowStage,
    objective: string,
    workspace: string,
    run: WorkflowRunSnapshot,
    stageIndex: number,
    handoffSummary: string | null,
    workspaceContext?: WorkflowWorkspaceContext | null,
  ): Promise<ExecutionResult | null> {
    const task = this.deps.taskSupport.createTask(
      run.workflow_name,
      objective,
      workspace,
      stage,
      run,
      stageIndex,
      handoffSummary,
      workspaceContext,
    );
    const plan = this.deps.taskSupport.createPlan(
      task,
      objective,
      workspace,
      stage,
      run,
      handoffSummary,
      workspaceContext,
    );
    this.deps.taskManager?.saveTask(task);
    this.deps.workflowRuns.markStageStarted(run, stage.id, objective, handoffSummary, task.task_id);

    try {
      const decision = await this.deps.executionGateway.submit(task, plan, false);
      return this.handleDecision(ctx, decision, stage, run, task);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      task.error_summary = err.message;
      task.result_summary = null;
      this.deps.taskManager?.advanceState(task, 'failed', {
        reason: 'workflow_stage_failed',
        actor: 'workflow',
        metadataPatch: {
          workflow_pause_reason: err.message,
        },
      });
      this.deps.workflowRuns.markStageInterrupted(run, stage.id, 'failed', err.message);
      await this.replyWorkflowStageEvent(ctx, run, stage, task.task_id, {
        title: 'Stage failed',
        summary: err.message,
        text: `Could not complete step ${stage.label}.\n\nReason: ${err.message}`,
        status: 'failed',
        reason: err.message,
      });
      return null;
    }
  }

  private async handleDecision(
    ctx: Context,
    decision: Awaited<ReturnType<PipelineGateway['submit']>>,
    stage: WorkflowStage,
    run: WorkflowRunSnapshot,
    task: Task,
  ): Promise<ExecutionResult | null> {
    if (decision.requires_confirmation) {
      task.requires_approval = true;
      task.result_summary = decision.reason || null;
      this.deps.taskManager?.advanceState(task, 'waiting_approval', {
        reason: 'workflow_stage_approval_required',
        actor: 'workflow',
        metadataPatch: {
          workflow_pause_reason: decision.reason,
          workflow_pause_kind: 'approval_required',
        },
      });
      this.deps.workflowRuns.markStageInterrupted(run, stage.id, 'approval_pending', decision.reason);
      await this.replyWorkflowStageEvent(ctx, run, stage, task.task_id, {
        title: 'Stage waiting for approval',
        summary: decision.reason,
        text: [
          `Step ${stage.label} ficou waiting for approval.`,
          '',
          `Reason: ${decision.reason}`,
          'After approval, the flow can continue from here.',
        ].join('\n'),
        status: 'require_user_confirmation',
        reason: decision.reason,
      });
      return null;
    }

    if (!decision.allowed || !decision.execution_result) {
      task.error_summary = decision.reason;
      task.result_summary = null;
      this.deps.taskManager?.advanceState(task, 'failed', {
        reason: 'workflow_stage_blocked',
        actor: 'workflow',
        metadataPatch: {
          workflow_pause_reason: decision.reason,
          workflow_pause_kind: 'blocked',
        },
      });
      this.deps.workflowRuns.markStageInterrupted(run, stage.id, 'blocked', decision.reason);
      await this.replyWorkflowStageEvent(ctx, run, stage, task.task_id, {
        title: 'Stage blocked',
        summary: decision.reason,
        text: [
          `Stage ${stage.label} was blocked before run.`,
          '',
          `Reason: ${decision.reason}`,
        ].join('\n'),
        status: 'blocked',
        reason: decision.reason,
      });
      return null;
    }

    if (!decision.execution_result.success) {
      const errorMsg =
        decision.execution_result.error_message ||
        decision.execution_result.stderr ||
        decision.reason ||
        'Timeout failure or unknown error.';
      this.deps.taskSupport.applyExecutionResult(task, decision.execution_result, errorMsg);
      this.deps.taskManager?.advanceState(task, 'failed', {
        reason: 'workflow_stage_failed',
        actor: 'workflow',
        metadataPatch: {
          workflow_pause_reason: errorMsg,
          workflow_pause_kind: 'failed',
        },
      });
      this.deps.workflowRuns.markStageInterrupted(run, stage.id, 'failed', errorMsg);
      await this.replyWorkflowStageEvent(ctx, run, stage, task.task_id, {
        title: 'Stage failed',
        summary: errorMsg,
        text: [
          `Step ${stage.label} failed.`,
          '',
          `Reason: ${errorMsg}`,
        ].join('\n'),
        status: 'failed',
        reason: errorMsg,
      });
      return null;
    }

    const summary = this.deps.workflowPlanner.summarizeResult(decision.execution_result);
    this.deps.taskSupport.applyExecutionResult(task, decision.execution_result, summary);
    if (run.workflow_name === 'sdd') {
      await this.syncSddWorkOrderAfterCompletion(ctx, run, stage, summary);
    }
    this.deps.taskManager?.advanceState(task, 'completed', {
      reason: 'workflow_stage_completed',
      actor: 'workflow',
    });
    this.deps.workflowRuns.markStageCompleted(run, stage.id, decision.execution_result, summary);
    await this.replyWorkflowStageEvent(ctx, run, stage, task.task_id, {
      title: 'Stage completed',
      summary,
      text: `Stage completed: ${stage.label}.`,
      status: 'done',
      reason: summary,
    });

    return decision.execution_result;
  }

  private async syncSddWorkOrderAfterCompletion(
    ctx: Context,
    run: WorkflowRunSnapshot,
    stage: WorkflowStage,
    summary: string,
  ): Promise<void> {
    const featureId = String(run.trigger.feature_id || '').trim();
    const role = String(stage.id || '').trim().toLowerCase() as SddAgentRole;
    if (!featureId || (role !== 'spec' && role !== 'planner' && role !== 'execution' && role !== 'review')) {
      return;
    }

    const nextWorkOrder = this.deps.sddOrchestrator.handoff(featureId, {
      role,
      actor: stage.executor,
      summary,
      note: summary,
    });

    await this.deps.surfaceReplies.replyWorkflowOperationalSurfaceResponse(
      ctx,
      {
        id: `workflow-${run.workflow_run_id}-sdd-${role}`,
        intent: 'receipt',
        title: 'SDD updated',
        summary: `Feature: ${featureId}`,
        tone: 'success',
        text: [
          `SDD updated for ${featureId}.`,
          `next role: ${nextWorkOrder.nextRole}`,
          `Lifecycle: ${nextWorkOrder.lifecycle}`,
          nextWorkOrder.currentTask ? `Current task: ${nextWorkOrder.currentTask}` : 'Current task: none',
        ].join('\n'),
        receipt: {
          id: `${run.workflow_run_id}:${stage.id}`,
          title: 'SDD handoff',
          status: 'done',
          reason: summary,
          policyProfile: 'workflow-runtime',
          redacted: true,
          riskBlocked: false,
          metadata: {
            featureId,
            nextRole: nextWorkOrder.nextRole,
            lifecycle: nextWorkOrder.lifecycle,
          },
        },
      },
    );
  }

  private async replyWorkflowNotice(
    ctx: Context,
    run: WorkflowRunSnapshot,
    stage: WorkflowStage,
    title: string,
    summary: string,
    text: string,
  ): Promise<void> {
    await this.deps.surfaceReplies.replyWorkflowOperationalSurfaceResponse(
      ctx,
      {
        id: `workflow-${run.workflow_run_id}-${stage.id}-notice`,
        intent: 'generic',
        title,
        summary,
        tone: 'info',
        text,
      },
    );
  }

  private async replyWorkflowStageEvent(
    ctx: Context,
    run: WorkflowRunSnapshot,
    stage: WorkflowStage,
    taskId: string | null | undefined,
    input: {
      title: string;
      summary: string;
      text: string;
      status: TelegramWorkflowSurfaceReceiptStatus;
      reason: string;
    },
  ): Promise<void> {
    await this.deps.surfaceReplies.replyWorkflowStageSurfaceResponse(
      ctx,
      {
        workflowRunId: run.workflow_run_id,
        workflowName: run.workflow_name,
        stageId: stage.id,
        stageLabel: stage.label,
        taskId,
        title: input.title,
        summary: input.summary,
        text: input.text,
        status: input.status,
        reason: input.reason,
        metadata: {
          executor: stage.executor,
        },
      },
    );
  }

  private toHistoricalExecutionResult(
    run: WorkflowRunSnapshot,
    stage: WorkflowRunSnapshot['phases'][number],
  ): ExecutionResult {
    const timestamp = stage.finished_at || stage.started_at || run.updated_at || run.created_at;
    return {
      execution_id: `${run.workflow_run_id}:${stage.id}`,
      task_id: stage.task_id || `${run.workflow_run_id}:${stage.id}`,
      executor: stage.executor,
      success: true,
      started_at: stage.started_at || timestamp,
      finished_at: stage.finished_at || timestamp,
      actions_executed: [],
      files_read: [],
      files_written: [],
      files_deleted: [],
      commands_executed: [],
      stdout: stage.result_summary || stage.objective || null,
      stderr: null,
      diff_summary: null,
      artifacts: [],
      rollback_available: false,
      error_code: null,
      error_message: null,
      metadata: {
        historical: true,
        workflow_run_id: run.workflow_run_id,
        workflow_stage_id: stage.id,
      },
    };
  }
}
