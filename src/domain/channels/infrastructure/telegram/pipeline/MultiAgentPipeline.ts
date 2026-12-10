import { Context } from 'grammy';
import { SddOrchestratorService } from '../../../../execution/application/SddOrchestratorService.js';
import {
  WorkflowRunService,
  type WorkflowRunCreateOptions,
  type WorkflowKind,
  type WorkflowWorkspaceContext,
} from '../../../../execution/application/WorkflowRunService.js';
import { createMultiAgentExecutionGateway } from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelineGateway.js';
import { MultiAgentWorkflowPlannerService } from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentWorkflowPlannerService.js';

import { MultiAgentPipelinePresentation } from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelinePresentation.js';
import { MultiAgentPipelineRunner } from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelineRunner.js';
import { MultiAgentPipelineTaskSupport } from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelineTaskSupport.js';
import type {
  PipelineGateway,
  PipelineRuntime,
  WorkflowStage,
} from '../../../../../../src/domain/execution/infrastructure/multi-agent-pipeline/MultiAgentPipelineTypes.js';
import {
  replyWorkflowOperationalSurfaceResponse,
  replyWorkflowStageSurfaceResponse,
} from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramWorkflowSurfaceResponses.js';

import { classifyFailurePresentation } from '../../../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import {
  composeFailurePresentation,
  composeResetsAtLine,
  failurePresentationLabel,
} from '../../../../../../src/domain/surface/application/failure-presentation/FailurePresentationService.js';
import { logger } from '../../../../../logger.js';

export class MultiAgentPipeline {
  private readonly executionGateway: PipelineGateway;
  private readonly workflowRuns: WorkflowRunService;
  private readonly taskManager: PipelineRuntime['taskManager'] | null;
  private readonly sddOrchestrator: NonNullable<PipelineRuntime['sddOrchestrator']>;
  private readonly workflowPlanner: MultiAgentWorkflowPlannerService;
  private readonly presentation: MultiAgentPipelinePresentation;
  private readonly taskSupport: MultiAgentPipelineTaskSupport;
  private readonly runner: MultiAgentPipelineRunner;

  constructor(executionGateway?: PipelineGateway, runtime: PipelineRuntime = {}) {
    this.executionGateway = executionGateway || createMultiAgentExecutionGateway();
    this.workflowRuns = runtime.workflowRuns || new WorkflowRunService();
    this.taskManager = runtime.taskManager || null;
    this.sddOrchestrator = runtime.sddOrchestrator || new SddOrchestratorService();
    this.workflowPlanner = new MultiAgentWorkflowPlannerService({
      sddOrchestrator: this.sddOrchestrator,
    });
    this.presentation = new MultiAgentPipelinePresentation({
      workflowPlanner: this.workflowPlanner,
      workflowRuns: this.workflowRuns,
    });
    this.taskSupport = new MultiAgentPipelineTaskSupport({
      workflowRuns: this.workflowRuns,
      presentation: this.presentation,
    });
    this.runner = new MultiAgentPipelineRunner({
      executionGateway: this.executionGateway,
      workflowRuns: this.workflowRuns,
      taskManager: this.taskManager,
      sddOrchestrator: this.sddOrchestrator,
      workflowPlanner: this.workflowPlanner,
      presentation: this.presentation,
      taskSupport: this.taskSupport,
      surfaceReplies: {
        replyWorkflowOperationalSurfaceResponse,
        replyWorkflowStageSurfaceResponse,
      },
    });
  }

  public async runReviewPipeline(ctx: Context, objective: string, workspace: string): Promise<void> {
    await this.runWorkflow(ctx, 'review', objective, workspace);
  }

  public async runSddLoop(
    ctx: Context,
    featureId: string,
    workspace: string,
    workspaceContext?: WorkflowWorkspaceContext | null,
    options: WorkflowRunCreateOptions = {},
  ): Promise<void> {
    if (this.sddOrchestrator.isKnownFeature && !this.sddOrchestrator.isKnownFeature(featureId)) {
      await ctx.reply(
        [
          `Feature ${featureId} does not exist in the official SDD workspace yet.`,
          'Create spec/plan/tasks via scaffold first before running /workflow sdd on it.',
        ].join('\n'),
      );
      return;
    }

    const workOrder = this.sddOrchestrator.inspect(featureId);
    const phase = this.workflowPlanner.buildSddWorkflowStage(workOrder, workspaceContext);
    const objective = `Run the SDD loop for feature ${workOrder.featureId}.`;

    await this.runWorkflow(
      ctx,
      'sdd',
      objective,
      workspace,
      workspaceContext,
      {
        ...options,
        trigger: {
          ...(options.trigger || {}),
          task_kind: 'sdd_loop',
          task_subtype: workOrder.nextRole,
          feature_id: workOrder.featureId,
        },
      },
      [phase],
    );
  }

  public async runWorkflow(
    ctx: Context,
    workflow: WorkflowKind,
    objective: string,
    workspace: string,
    workspaceContext?: WorkflowWorkspaceContext | null,
    options: WorkflowRunCreateOptions = {},
    stageOverrides?: WorkflowStage[],
  ): Promise<void> {
    try {
      const phases = stageOverrides || this.workflowPlanner.buildWorkflowStages(workflow, workspaceContext);
      const run = this.workflowRuns.createRun(workflow, objective, workspace, phases, workspaceContext, options);
      await ctx.reply(this.presentation.formatWorkflowIntro(workflow, objective, workspace, phases, run, workspaceContext));
      await this.runner.continueWorkflow(ctx, run, phases, 0, [], workspaceContext);
    } catch (error: unknown) {
      // Phase U4: never expose err.message to the chat — compose the unified
      // failure descriptor into localized copy instead.
      const presentation = classifyFailurePresentation({ error });
      const composed = composeFailurePresentation(presentation);
      const resetsAtLine = composeResetsAtLine(presentation);
      const lines = [
        'Workflow interrupted.',
        `Reason: ${composed.whatHappened}`,
        `${failurePresentationLabel('likelyCause')}: ${composed.likelyCause}`,
        `${failurePresentationLabel('nextStep')}: ${composed.nextStep}`,
        ...(composed.tryCommands.length > 0
          ? [`${failurePresentationLabel('try')}: ${composed.tryCommands.join(' | ')}`]
          : []),
        ...(resetsAtLine ? [resetsAtLine] : []),
        presentation.reference ? [`Reference: ${presentation.reference}`] : [],
      ];
      await ctx.reply(lines.join('\n\n'));
    }
  }

  public async resumeWorkflow(
    ctx: Context,
    workflowRunId: string,
    options: {
      stageId?: string | null;
      workspaceContext?: WorkflowWorkspaceContext | null;
    } = {},
  ): Promise<void> {
    const run = this.workflowRuns.getRun(workflowRunId);
    if (!run) {
      await ctx.reply(`Workflow not found ${workflowRunId}.`);
      return;
    }

    const workspaceContext = options.workspaceContext ?? run.workspace_context ?? null;
    const phases = this.workflowPlanner.buildResumeStages(run, workspaceContext);
    const resumeIndex = this.runner.resolveResumeStageIndex(run, options.stageId);
    if (resumeIndex < 0) {
      await ctx.reply(
        run.status === 'completed'
          ? 'This workflow already finished. There is no pending step to resume.'
          : `Could not find a resumable step for run ${workflowRunId}.`,
      );
      return;
    }

    const phase = phases[resumeIndex];
    const persistedStage = run.phases.find((entry) => entry.id === phase.id) || null;
    const stageVerb = String(persistedStage?.status || '').trim().toLowerCase() === 'completed'
      ? 'Re-running'
      : 'Resuming';
    await ctx.reply(
      [
        `${stageVerb} workflow ${run.workflow_run_id}.`,
        `Flow: ${this.presentation.describeWorkflow(run.workflow_name)}`,
        `Stage: ${phase.label}`,
      ].join('\n'),
    );

    const previousResults = this.runner.buildHistoricalResults(run, resumeIndex);
    await this.runner.continueWorkflow(ctx, run, phases, resumeIndex, previousResults, workspaceContext);
  }

  public async closeWorkflowRun(
    ctx: Context,
    workflowRunId: string,
    options: {
      reason?: string | null;
      surface?: string | null;
    } = {},
  ): Promise<void> {
    const run = this.workflowRuns.getRun(workflowRunId);
    if (!run) {
      await ctx.reply(`Workflow not found ${workflowRunId}.`);
      return;
    }

    if (!['blocked', 'failed'].includes(run.status)) {
      await ctx.reply(`Workflow ${workflowRunId} can only be closed when it is blocked or failed.`);
      return;
    }

    const closed = this.workflowRuns.closeRun({
      workflowRunId,
      reason: options.reason || null,
      surface: options.surface || null,
    });
    if (!closed) {
      await ctx.reply(`Could not stop the workflow ${workflowRunId}.`);
      return;
    }

    await ctx.reply(
      [
        `Workflow ${workflowRunId} closed by the operator.`,
        `Flow: ${this.presentation.describeWorkflow(run.workflow_name)}`,
        options.reason ? `Reason: ${options.reason}` : 'This run no longer appears as a suggested resumption.',
      ].join('\n'),
    );
  }
}
