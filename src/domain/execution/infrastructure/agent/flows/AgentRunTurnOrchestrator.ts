/**
 * Agent run turn orchestrator.
 *
 * The single public `run()` turn flow of the agent run service: core-diet
 * baseline, plugin before_turn hook, intelligence-fabric draft/canary gates,
 * the pre-execution preview/proposal cascade (universal preview, natural-first
 * memory continuity and approval safety, agentic managed-agent preview,
 * swarm escalation, self-modification preview/action, watch-mode visuals,
 * capability negotiation, tool rehearsal, natural-first fallback, automatic
 * skill invocation), the policy-kernel approval gate, executor dispatch with
 * runtime-event streaming, LLM brain maturity, capability-loop governance and
 * the after_turn hook in the finally block.
 */

import { runPluginOsHook } from '../../../../ecosystem/application/PluginOsHookPipelineAccess.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { normalizeText, recordOrNull } from './AgentRunValueHelpers.js';
import type {
  AgentRunExecutionOptions,
  AgentRunService,
} from '../AgentRunService.js';
import type {
  UniversalAgentExecutorResult,
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
} from '../UniversalAgentRuntimeTypes.js';

export async function executeAgentRunTurn(
  service: AgentRunService,
  input: UniversalAgentRequest,
  options: AgentRunExecutionOptions = {},
): Promise<UniversalAgentRunResult> {
  const baseline = service.metadataEvidenceHelpers.startCoreDietBaseline();
  let run: UniversalAgentRun | null = null;
  let finalAssistantText = '';
  try {
    const prepared = await service.corePipeline.prepare(input, baseline);
    run = prepared.run;
    const activeRun = run;
    service.onRunCreated?.(activeRun, input);
    await runPluginOsHook({
      event: 'agent.before_turn',
      workspace: String(input.workspace || activeRun.workspace || '').trim() || null,
      context: {
        runId: activeRun.id,
        status: activeRun.status,
        title: activeRun.title || null,
        channel: activeRun.channel,
      },
    });
    const draftApply = service.applyIntelligenceFabricDraftGuidanceIfRequested(activeRun, input);
    if (draftApply) {
      return draftApply;
    }
    service.applyIntelligenceFabricCanary(activeRun, input, options);
    if (prepared.blockedResult) {
      return prepared.blockedResult;
    }
    const budgetDecision = prepared.budgetDecision;
    if (!budgetDecision.allowed) {
      const now = service.now().toISOString();
      activeRun.status = 'completed';
      activeRun.summary = budgetDecision.summary;
      activeRun.updatedAt = now;
      activeRun.events.push({
        id: service.idFactory('agent-event'),
        runId: activeRun.id,
        kind: 'status',
        title: 'Minimum budget applied',
        detail: budgetDecision.summary,
        status: 'done',
        createdAt: now,
        metadata: budgetDecision.metadata,
      });
      service.metadataEvidenceHelpers.timeCoreDietStage(activeRun, baseline, 'budget-short-circuit-evidence', () => (
        service.evidencePipeline.applyBudgetShortCircuit({
          run: activeRun,
          request: input,
          generatedAt: now,
        })
      ));
      return service.replyPipeline.buildResult({
        run: activeRun,
        text: budgetDecision.summary,
      });
    }

    const universalPreview = service.createUniversalPreviewResultIfRequested(run, input);
    if (universalPreview) {
      return universalPreview as UniversalAgentRunResult;
    }

    const memoryContinuity = service.createNaturalFirstMemoryContinuityIfNeeded(run, input);
    if (memoryContinuity) {
      return memoryContinuity;
    }

    service.applyNaturalFirstApprovalSafety(run, input);

    const managedAgentPreview = service.createAgenticManagedAgentPreviewIfNeeded(run);
    if (managedAgentPreview) {
      return managedAgentPreview;
    }

    const swarmProposal = service.createSwarmEscalationProposalIfNeeded(run, input);
    if (swarmProposal) {
      return swarmProposal as UniversalAgentRunResult;
    }

    try {
      const selfModificationPreview = await service.createSelfModificationPreviewIfNeeded(run, input);
      if (selfModificationPreview) {
        return selfModificationPreview as UniversalAgentRunResult;
      }
    } catch (error: unknown) {return service.buildFailureResult(run, error, 'selfmod');
    }

    const selfModificationActionProposal = service.createSelfModificationActionProposalIfNeeded(run, input);
    if (selfModificationActionProposal) {
      return selfModificationActionProposal as UniversalAgentRunResult;
    }

    const watchModeVisualProposal = service.createWatchModeVisualProposalIfNeeded(run, input);
    if (watchModeVisualProposal) {
      return watchModeVisualProposal as UniversalAgentRunResult;
    }

    const capabilityNegotiationProposal = service.createCapabilityNegotiationProposalIfNeeded(run, input);
    if (capabilityNegotiationProposal) {
      return capabilityNegotiationProposal as UniversalAgentRunResult;
    }

    const toolRehearsalProposal = service.createToolRehearsalProposalIfNeeded(run, input);
    if (toolRehearsalProposal) {
      return toolRehearsalProposal as UniversalAgentRunResult;
    }

    const naturalFirstApprovalFallback = service.createNaturalFirstApprovalFallbackIfNeeded(run, input);
    if (naturalFirstApprovalFallback) {
      return naturalFirstApprovalFallback;
    }

    await service.applyAutomaticSkillInvocationIfNeeded(run, input);

    const preExecutionReview = service.metadataEvidenceHelpers.timeCoreDietStage(activeRun, baseline, 'policy-kernel-pre-execution', () => (
      service.policyKernel.reviewPreExecution(activeRun)
    ));
    const approvalEvent = preExecutionReview.approval;
    if (approvalEvent) {
      run.events.push(approvalEvent.event);
      run.approvals.push(approvalEvent.approval);
      run.status = 'waiting_approval';
      run.summary = 'Execution requires approval before touching sensitive tools.';
      run.updatedAt = service.now().toISOString();
      service.applyCapabilityLoopGovernance(run, input);
      const narrative = service.applySafetyNarrative(run);
      await service.publishRuntimeEvent(run, 'agent.approval.requested', {
        approvalId: approvalEvent.approval.id,
        risk: approvalEvent.approval.risk,
        toolExposureMode: run.toolExposure.mode,
      });
      return service.replyPipeline.buildResult({
        run,
        text: [
          'I need your approval to continue safely.',
        '',
        narrative.userMessage,
      ].join('\n'),
    });
  }

    let executorResult: UniversalAgentExecutorResult;
    try {
      await service.publishRuntimeEvent(run, 'agent.execution.started', {
        executor: options.executor ? 'override' : service.executor ? 'configured' : 'runtime-resolution',
        toolExposureMode: run.toolExposure.mode,
      });
      await service.publishRuntimeEvent(run, 'agent.stream.lifecycle', {
        phase: 'executor-started',
        title: 'Generation started',
        summary: 'The governed executor accepted the run and is preparing the assistant response.',
        streamStatus: 'running',
        providerNativeTokenStreaming: false,
      });
      executorResult = await service.execute(run, input, options);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      await service.publishRuntimeEvent(run, 'agent.execution.failed', {
        source: 'executor',
        error: error instanceof Error ? err.message : String(error),
      });
      return service.buildFailureResult(run, error, 'executor');
    }
    service.applyExecutorResult(run, executorResult);
    const replyText = normalizeText(
      executorResult.replyText,
      run.status === 'completed'
        ? run.summary
        : 'The request was recorded safely.',
    );
    finalAssistantText = replyText;
    const assistantStream = recordOrNull(executorResult.metadata?.llmRuntimeStream);
    if (assistantStream?.assistantStreamEmitted === true) {
      await service.publishAssistantReplyStreamDone(run, replyText, {
        source: 'executor-result-finalization',
        providerNativeTokenStreaming: assistantStream.providerNativeTokenStreaming === true,
        nativeStreamFinalizedByExecutorResult: true,
        providerName: assistantStream.providerName || null,
        modelName: assistantStream.modelName || null,
      });
    } else {
      await service.publishAssistantReplyStream(run, replyText, {
        source: 'executor-result',
        providerNativeTokenStreaming: false,
      });
    }
    const llmBrain = service.applyLlmBrainMaturity(run, input, executorResult);
    await service.publishLlmBrainRuntimeEvents(run, llmBrain, input);
    await service.publishRuntimeEvent(run, 'agent.execution.completed', {
      status: run.status,
      eventCount: run.events.length,
      artifactCount: run.artifacts.length,
      memorySignalCount: run.memorySignals.length,
    });
    service.applyCapabilityLoopGovernance(run, input);

    service.onRunCompleted?.(run, input, replyText);
    await service.applyNativeAutonomySpine(run, input, finalAssistantText || run.summary);

      return service.replyPipeline.buildResult({
        run,
        text: replyText,
      });
    } finally {
      if (run) {
        await service.corePipeline.finalize(run, baseline);
        if (!run.metadata.nativeAutonomySpine) {
          await service.applyNativeAutonomySpine(run, input, finalAssistantText || run.summary);
        }
        await runPluginOsHook({
          event: 'agent.after_turn',
          workspace: String(input.workspace || run.workspace || '').trim() || null,
          context: {
            runId: run.id,
            status: run.status,
            summary: run.summary || null,
            eventCount: run.events.length,
          },
        });
      }
    }
  }
