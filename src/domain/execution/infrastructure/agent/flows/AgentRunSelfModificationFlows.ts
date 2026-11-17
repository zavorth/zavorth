import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
} from '../UniversalAgentRuntimeTypes.js';
import {
  type AgentRunFlowHost,
  normalizeText,
  normalizeStringList,
  recordOrNull,
  type SelfModificationActionOperation,
  type SelfModificationActionRequest,
} from './AgentRunSpecializedFlowUtils.js';
import type { SelfModificationPreviewResult } from '../../../../../domain/governance/infrastructure/self-modification/SelfModificationCommandTypes.js';

export interface IAgentRunSelfModificationFlows {
  createSelfModificationPreviewIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null>;

  createSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null;

  serializeSelfModificationPreview(
    preview: SelfModificationPreviewResult,
  ): Record<string, unknown>;

  buildSelfModificationPreviewReply(
    preview: SelfModificationPreviewResult,
    summary: string,
  ): string;

  acknowledgeApprovedSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null>;

  buildSelfModificationActionProposalReply(
    action: SelfModificationActionRequest,
    approvalId: string,
  ): string;

  resolveSelfModificationActionRequest(
    input: UniversalAgentRequest,
  ): SelfModificationActionRequest | null;

  resolveSelfModificationActionTargetId(
    input: UniversalAgentRequest,
    operation: SelfModificationActionOperation,
  ): string;

  extractSelfModificationTargetIdFromText(
    text: string,
    operation: SelfModificationActionOperation,
  ): string;
}

export class AgentRunSelfModificationFlows implements IAgentRunSelfModificationFlows {
  private readonly host: AgentRunFlowHost;

  public constructor(host: AgentRunFlowHost) {
    this.host = host;
  }

  public async createSelfModificationPreviewIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    if (!this.host.shouldCreateSelfModificationPreview(input, run) || !this.host.selfModificationService) {
      return null;
    }

    const goal = normalizeText(input.text, run.input);
    const requestedBy = normalizeText(input.userId, run.userId);
    const preview = await this.host.selfModificationService.createGoalPreview(goal, requestedBy);
    const now = this.host.now().toISOString();
    const previewId = normalizeText(preview.previewId);
    const summary = normalizeText(
      preview.summary,
      preview.success ? 'Selfmod preview prepared by the supervised runtime.'
        : 'Selfmod preview blocked by the supervised runtime.',
    );

    run.status = preview.success ? 'completed' : 'failed';
    run.summary = summary;
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      selfModificationPreview: this.serializeSelfModificationPreview(preview),
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'tool',
      title: 'SelfModificationCommandService',
      detail: summary,
      status: preview.success ? 'done' : 'failed',
      createdAt: now,
      metadata: {
        source: 'SelfModificationCommandService',
        operation: 'preview',
        previewId: previewId || null,
        changeCount: preview.changeCount || 0,
        applyServiceCalled: false,
        rollbackServiceCalled: false,
        previewFirst: true,
      },
    });

    if (previewId) {
      run.artifacts.push({
        id: previewId,
        title: 'Selfmod preview',
        kind: 'diff',
        createdAt: now,
        sessionId: run.sessionId,
        status: preview.success ? 'ready' : 'failed',
      });
    }

    this.host.applyCapabilityLoopGovernance(run, input);
    return this.host.replyPipeline.buildResult({
      run,
      text: this.buildSelfModificationPreviewReply(preview, summary),
    });
  }

  public createSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    const action = this.resolveSelfModificationActionRequest(input);
    if (!action) {
      return null;
    }

    const now = this.host.now().toISOString();
    const tool = run.toolExposure.tools.find((candidate) => candidate.id === action.toolId);
    const proposal = {
      source: 'AgentRunService',
      operation: action.operation,
      toolId: action.toolId,
      targetId: action.targetId || null,
      targetField: action.targetField,
      targetLabel: action.targetLabel,
      previewRequired: action.operation === 'apply',
      changesetRequired: action.operation === 'rollback',
      directExecution: false,
      applyServiceCalled: false,
      rollbackServiceCalled: false,
    };

    if (!action.targetId) {
      const summary = `Request for ${action.toolId} needs ${action.targetField} existing before approval.`;
      run.status = 'completed';
      run.summary = summary;
      run.updatedAt = now;
      run.metadata = {
        ...run.metadata,
        selfModificationActionProposal: {
          ...proposal,
          executedAt: null,
          directExecution: false,
          summary,
        },
      };
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'tool',
        title: 'SelfModificationCommandService',
        detail: summary,
        status: 'failed',
        createdAt: now,
        metadata: {
          source: 'SelfModificationCommandService',
          operation: action.operation,
          targetId: null,
          targetField: action.targetField,
        },
      });

      this.host.applyCapabilityLoopGovernance(run, input);
      return this.host.replyPipeline.buildResult({
        run,
        text: [
          summary,
          `Inform ${action.targetField} to generate approval proposal.`,
        ].join('\n'),
      });
    }

    const approval = {
      id: this.host.idFactory('approval'),
      source: 'agent',
      target: 'selfmod',
      decision: 'pending' as const,
      status: 'pending' as const,
      description: `Approval to execute ${action.operation} on ${action.targetLabel} ${action.targetId}.`,
      scope: 'single_turn' as const,
      createdAt: now,
      metadata: {
        operation: action.operation,
        toolId: action.toolId,
        targetId: action.targetId,
        targetField: action.targetField,
        targetLabel: action.targetLabel,
      },
    };

    run.status = 'waiting_approval';
    run.summary = `Waiting for approval to execute ${action.operation} on ${action.targetLabel} ${action.targetId}.`;
    run.updatedAt = now;
    run.approvals.push(approval);
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'approval',
      title: 'Selfmod action approval requested',
      detail: run.summary,
      status: 'waiting',
      createdAt: now,
      metadata: {
        approvalId: approval.id,
        operation: action.operation,
        targetId: action.targetId,
        toolId: action.toolId,
      },
    });

    if (tool) {
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'tool',
        title: 'AgentRunToolExposureGatekeeper',
        detail: `Proposal for ${action.toolId} intercepted before execution.`,
        status: 'blocked',
        createdAt: now,
        metadata: {
          source: 'AgentRunToolExposureGatekeeper',
          toolId: action.toolId,
          exposureMode: run.toolExposure.mode,
        },
      });
    }

    run.metadata = {
      ...run.metadata,
      selfModificationActionProposal: {
        ...proposal,
        approvalId: approval.id,
      },
    };

    this.host.applyCapabilityLoopGovernance(run, input);
    const narrative = this.host.applySafetyNarrative(run, now);
    return this.host.replyPipeline.buildResult({
      run,
      text: [
        narrative,
        this.buildSelfModificationActionProposalReply(action, approval.id),
      ].filter(Boolean).join('\n\n'),
    });
  }

  public serializeSelfModificationPreview(
    preview: SelfModificationPreviewResult,
  ): Record<string, unknown> {
    return {
      source: 'SelfModificationCommandService',
      operation: 'preview',
      success: preview.success,
      mode: preview.mode,
      previewId: preview.previewId || null,
      artifactId: preview.artifactId || preview.previewId || null,
      traceId: preview.traceId || null,
      runId: preview.runId || null,
      sessionId: preview.sessionId || null,
      changeCount: preview.changeCount || 0,
      validationPlan: preview.validationPlan || [],
      applyServiceCalled: false,
      rollbackServiceCalled: false,
      previewFirst: true,
    };
  }

  public buildSelfModificationPreviewReply(
    preview: SelfModificationPreviewResult,
    summary: string,
  ): string {
    const previewId = normalizeText(preview.previewId);
    return [
      preview.success ? 'Selfmod preview prepared by the supervised runtime.'
        : 'Selfmod preview was not applied.',
      '',
      summary,
      previewId ? `Preview: ${previewId}` : '',
      `Modo: ${preview.mode}`,
      `changes planejadas: ${preview.changeCount || 0}`,
      preview.validationPlan?.length ? `Validation sugerida: ${preview.validationPlan.join(', ')}` : '',
      'Apply was not executed. Apply or rollback runs only after an approved selfmod proposal.',
    ].filter(Boolean).join('\n');
  }

  public async acknowledgeApprovedSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    const proposal = recordOrNull(run.metadata?.selfModificationActionProposal);
    const operation = normalizeText(proposal?.operation).toLowerCase();
    if (operation !== 'apply' && operation !== 'rollback') {
      return null;
    }

    const approvalId = normalizeText(proposal?.approvalId);
    const approval = approvalId
      ? run.approvals.find((candidate) => candidate.id === approvalId) || null
      : null;
    if (!approval || approval.status !== 'approved') {
      return null;
    }

    // Single-shot guard: an approved proposal executes/acknowledges exactly once,
    // even if the run resumes again through another approval or workflow retry.
    if (normalizeText(proposal?.executedAt) || normalizeText(proposal?.acknowledgedAt)) {
      return null;
    }

    const targetField = normalizeText(proposal?.targetField, operation === 'apply' ? 'previewId' : 'changeId');
    const targetId = normalizeText(proposal?.targetId);
    const now = this.host.now().toISOString();
    const toolId = normalizeText(proposal?.toolId, `selfmod.${operation}`);
    const requestedBy = normalizeText(request.userId, run.userId);

    if (operation === 'apply' && targetId && this.host.selfModificationService) {
      // The agent approval decision already happened on this surface: the
      // central approval request is resolved to approved right before the
      // supervised runtime executes the mutation.
      const execution = await this.host.selfModificationService.applyPreview(
        targetId,
        requestedBy,
        { surface: 'agent' },
        { approvedBy: requestedBy },
      );
      const executionSummary = normalizeText(
        execution.summary,
        execution.success
          ? `Apply of preview ${targetId} executed by the supervised runtime through the approved approval.`
          : `Apply of preview ${targetId} did not complete in the supervised runtime.`,
      );

      run.status = execution.success ? 'completed' : 'failed';
      run.summary = executionSummary;
      run.updatedAt = now;
      run.metadata = {
        ...run.metadata,
        selfModificationActionProposal: {
          ...proposal,
          approvedAt: now,
          executedAt: now,
          executedViaApproval: true,
          approvalOnly: false,
          directExecution: false,
          applyServiceCalled: true,
          rollbackServiceCalled: false,
          applyResult: {
            source: 'SelfModificationCommandService',
            operation: 'apply',
            success: execution.success === true,
            previewId: execution.previewId || targetId,
            changeId: execution.changeId || null,
            changeCount: execution.changeCount || 0,
            summary: executionSummary,
          },
        },
      };
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'approval',
        title: 'Selfmod action approval acknowledged',
        detail: `Approval of ${toolId} approved for ${targetField} ${targetId}; the approval gate released the supervised execution.`,
        status: 'done',
        createdAt: now,
        metadata: {
          approvalId: approval.id,
          target: 'selfmod',
          operation,
          toolId,
          targetId: targetId || null,
          targetField,
          approvalOnly: false,
          directExecution: false,
          executedViaApproval: true,
        },
      });
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'tool',
        title: 'Selfmod apply executed via approved approval',
        detail: executionSummary,
        status: execution.success ? 'done' : 'failed',
        createdAt: now,
        metadata: {
          source: 'SelfModificationCommandService',
          operation: 'apply',
          toolId,
          approvalId: approval.id,
          executedViaApproval: true,
          directExecution: false,
          previewId: execution.previewId || targetId,
          changeId: execution.changeId || null,
          changeCount: execution.changeCount || 0,
          requestedBy,
          applyServiceCalled: true,
          rollbackServiceCalled: false,
        },
      });

      const artifactId = normalizeText(execution.changeId, normalizeText(execution.previewId, targetId));
      if (artifactId) {
        run.artifacts.push({
          id: artifactId,
          title: 'Selfmod apply',
          kind: 'diff',
          createdAt: now,
          sessionId: run.sessionId,
          status: execution.success ? 'ready' : 'failed',
        });
      }

      this.host.applyCapabilityLoopGovernance(run, request);
      return this.host.replyPipeline.buildResult({
        run,
        text: [
          executionSummary,
          `Preview: ${targetId}`,
          execution.changeId ? `Changeset: ${execution.changeId}` : '',
          `Changes aplicadas: ${execution.changeCount || 0}`,
          execution.success
            ? 'Execution ran through the approved approval inside the supervised runtime.'
            : 'Apply did not complete; review the result before requesting a new preview.',
        ].filter(Boolean).join('\n'),
      });
    }

    if (operation === 'rollback' && targetId && this.host.selfModificationService) {
      // The approved rollback now executes through the same supervised path as
      // apply: the agent approval decision resolves the central request and
      // the real rollback result — including drifted-file conflicts — comes
      // back to the run.
      const execution = await this.host.selfModificationService.rollbackChangeSet(
        targetId,
        requestedBy,
        {},
        { surface: 'agent' },
        { approvedBy: requestedBy },
      );
      const conflicts = Array.isArray(execution.skippedConflicts) ? execution.skippedConflicts : [];
      const executionSummary = normalizeText(
        execution.summary,
        execution.success
          ? `Rollback of change ${targetId} executed by the supervised runtime through the approved approval.`
          : `Rollback of change ${targetId} did not complete in the supervised runtime.`,
      );

      run.status = execution.success ? 'completed' : 'failed';
      run.summary = executionSummary;
      run.updatedAt = now;
      run.metadata = {
        ...run.metadata,
        selfModificationActionProposal: {
          ...proposal,
          approvedAt: now,
          executedAt: now,
          executedViaApproval: true,
          approvalOnly: false,
          directExecution: false,
          applyServiceCalled: false,
          rollbackServiceCalled: true,
          rollbackResult: {
            source: 'SelfModificationCommandService',
            operation: 'rollback',
            success: execution.success === true,
            changeId: execution.changeId || targetId,
            restoredFiles: execution.restoredFiles || 0,
            skippedConflicts: conflicts,
            summary: executionSummary,
          },
        },
      };
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'approval',
        title: 'Selfmod action approval acknowledged',
        detail: `Approval of ${toolId} approved for ${targetField} ${targetId}; the approval gate released the supervised execution.`,
        status: 'done',
        createdAt: now,
        metadata: {
          approvalId: approval.id,
          target: 'selfmod',
          operation,
          toolId,
          targetId: targetId || null,
          targetField,
          approvalOnly: false,
          directExecution: false,
          executedViaApproval: true,
        },
      });
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'tool',
        title: 'Selfmod rollback executed via approved approval',
        detail: executionSummary,
        status: execution.success ? 'done' : 'failed',
        createdAt: now,
        metadata: {
          source: 'SelfModificationCommandService',
          operation: 'rollback',
          toolId,
          approvalId: approval.id,
          executedViaApproval: true,
          directExecution: false,
          changeId: execution.changeId || targetId,
          restoredFiles: execution.restoredFiles || 0,
          skippedConflicts: conflicts,
          requestedBy,
          applyServiceCalled: false,
          rollbackServiceCalled: true,
        },
      });

      this.host.applyCapabilityLoopGovernance(run, request);
      return this.host.replyPipeline.buildResult({
        run,
        text: [
          executionSummary,
          `Change: ${targetId}`,
          `Restored files: ${execution.restoredFiles || 0}`,
          ...conflicts.map((conflict) => `Preserved (content drifted since apply): ${conflict.relativePath}`),
          execution.rollbackReceiptPath ? `Rollback receipt: ${execution.rollbackReceiptPath}` : '',
          execution.success
            ? 'Execution ran through the approved approval inside the supervised runtime.'
            : 'Rollback did not complete; review the result before requesting it again.',
        ].filter(Boolean).join('\n'),
      });
    }

    // Without a resolvable target or service the approval stays
    // acknowledgment-only: recorded for audit, the mutation still requires the
    // owner/trusted flow.
    const summary = operation === 'apply'
      ? `Approval of ${toolId} recorded for ${targetField} ${targetId || 'not provided'}; apply was not executed because the selfmod service or the preview target was unavailable.`
      : `Approval of ${toolId} recorded for ${targetField} ${targetId || 'not provided'}; rollback was not executed because the selfmod service or the change target was unavailable.`;

    run.status = 'completed';
    run.summary = summary;
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      selfModificationActionProposal: {
        ...proposal,
        approvedAt: now,
        acknowledgedAt: now,
        approvalOnly: true,
        directExecution: false,
        applyServiceCalled: false,
        rollbackServiceCalled: false,
      },
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'approval',
      title: 'Selfmod action approval acknowledged',
      detail: summary,
      status: 'done',
      createdAt: now,
      metadata: {
        target: 'selfmod',
        operation,
        toolId,
        targetId: targetId || null,
        targetField,
        approvalOnly: true,
        directExecution: false,
        applyServiceCalled: false,
        rollbackServiceCalled: false,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, request);
    return this.host.replyPipeline.buildResult({
      run,
      text: [
        summary,
        'Use the existing owner/trusted flow to run a mutation when the proposal is ready.',
      ].join('\n'),
    });
  }

  public buildSelfModificationActionProposalReply(
    action: SelfModificationActionRequest,
    approvalId: string,
  ): string {
    return [
      `Proposal for ${action.toolId} prepared.`,
      '',
      `Alvo: ${action.targetField} ${action.targetId}`,
      'Waiting for approval. Apply/rollback was not executed by natural agent loop.',
      `Approval: ${approvalId}`,
    ].join('\n');
  }

  public resolveSelfModificationActionRequest(
    input: UniversalAgentRequest,
  ): SelfModificationActionRequest | null {
    const responseDecision = recordOrNull(input.metadata?.responseDecision);
    const requestedTools = [
      ...(input.requestedTools || []),
      ...normalizeStringList(responseDecision?.requestedTools),
    ].map((tool: string) => normalizeText(tool).toLowerCase());
    const toolId = requestedTools.find((tool: string) => tool === 'selfmod.apply' || tool === 'selfmod.rollback') as
      | SelfModificationActionRequest['toolId']
      | undefined;
    if (!toolId) {
      return null;
    }

    const operation: SelfModificationActionOperation = toolId === 'selfmod.apply' ? 'apply' : 'rollback';
    return {
      operation,
      toolId,
      targetId: this.resolveSelfModificationActionTargetId(input, operation),
      targetField: operation === 'apply' ? 'previewId' : 'changeId',
      targetLabel: operation === 'apply' ? 'preview' : 'changeset',
    };
  }

  public resolveSelfModificationActionTargetId(
    input: UniversalAgentRequest,
    operation: SelfModificationActionOperation,
  ): string {
    const responseDecision = recordOrNull(input.metadata?.responseDecision);
    const args = recordOrNull(responseDecision?.args)
      || recordOrNull(responseDecision?.arguments)
      || recordOrNull(responseDecision?.parameters);
    const selfmod = recordOrNull(input.metadata?.selfmod)
      || recordOrNull(input.metadata?.selfModification)
      || recordOrNull(responseDecision?.selfmod);
    const keys = operation === 'apply'
      ? ['previewId', 'previewID', 'selfmodPreviewId', 'preview']
      : ['changeId', 'changeID', 'changeSetId', 'changesetId', 'changeset'];
    const sources = [input.metadata, selfmod, args, responseDecision];
    for (const source of sources) {
      for (const key of keys) {
        const value = normalizeText(source?.[key]);
        if (value) {
          return value;
        }
      }
    }

    return this.extractSelfModificationTargetIdFromText(input.text, operation);
  }

  public extractSelfModificationTargetIdFromText(
    text: string,
    operation: SelfModificationActionOperation,
  ): string {
    const matches = normalizeText(text).match(/\b[A-Za-z0-9_.:-]+\b/g) || [];
    const generic = operation === 'apply'
      ? new Set(['preview', 'selfmod'])
      : new Set(['change', 'changeset', 'change', 'selfmod']);
    const marker = operation === 'apply' ? 'preview' : 'change';
    const token = matches
      .map((match) => match.replace(/^[.:#-]+|[.:#-]+$/g, ''))
      .find((match) => {
        const lower = match.toLowerCase();
        return lower.includes(marker)
          && !generic.has(lower)
          && /[-_:0-9]/.test(match);
      });
    return normalizeText(token);
  }
}
