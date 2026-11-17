import type { WatchModeRunSnapshot } from '../../../../../application/services/ComputerUseWatchModeService.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalApprovalRequest,
} from '../UniversalAgentRuntimeTypes.js';
import {
  type AgentRunFlowHost,
  normalizeText,
  recordOrNull,
  type WatchModeVisualRequest,
} from './AgentRunSpecializedFlowUtils.js';

export interface IAgentRunWatchModeFlows {
  createWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null;

  acknowledgeApprovedWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null>;

  serializeWatchModeRun(run: WatchModeRunSnapshot): Record<string, unknown>;

  buildWatchModeVisualProposalReply(
    request: WatchModeVisualRequest,
    approvalId: string,
  ): string;

  resolveWatchModeVisualRequest(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): WatchModeVisualRequest | null;

  resolveWatchModeTargetWindow(
    input: UniversalAgentRequest,
    watchMode: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): string;

  isWatchModePolicyAllowlisted(
    metadata: Record<string, unknown> | undefined,
    watchMode: Record<string, unknown> | null,
    policy: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): boolean;
}

export class AgentRunWatchModeFlows implements IAgentRunWatchModeFlows {
  public constructor(private readonly host: AgentRunFlowHost) {}

  public createWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    const request = this.host.resolveWatchModeVisualRequest(input, run);
    if (!request) {
      return null;
    }

    const now = this.host.now().toISOString();
    const baseProposal = {
      source: 'AgentRunService',
      target: 'watch-mode',
      capabilityId: 'computer_use.visual_action',
      toolId: request.toolId,
      objective: request.objective,
      targetWindow: request.targetWindow || null,
      policyAllowlisted: request.policyAllowlisted,
      policySource: request.policySource,
      strictApprovalRequired: true,
      directExecution: false,
      startRunCalled: false,
      computerUseAgentCalled: false,
    };

    if (!request.policyAllowlisted || !request.targetWindow) {
      const reason = !request.policyAllowlisted ? 'policy-allowlist-required'
        : 'target-window-required';
      const summary = !request.policyAllowlisted ? 'Visual Watch Mode blocked: explicit policy/allowlist is missing.'
        : 'Visual Watch Mode blocked: targetWindow is required for visual action.';

      run.status = 'failed';
      run.summary = summary;
      run.updatedAt = now;
      run.metadata = {
        ...run.metadata,
        watchModeVisualProposal: {
          ...baseProposal,
          blocked: true,
          blockedReason: reason,
          approvalCreated: false,
        },
      };
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'planning',
        title: 'Visual Watch Mode Blocked',
        detail: summary,
        status: 'failed',
        createdAt: now,
        metadata: {
          ...baseProposal,
          blocked: true,
          blockedReason: reason,
          approvalCreated: false,
        },
      });

      this.host.applyCapabilityLoopGovernance(run, input);
      const narrative = this.host.applySafetyNarrative(run, now);
      return this.host.replyPipeline.buildResult({
        run,
        text: [
          'No visual action was executed.',
          '',
          narrative.userMessage,
        ].join('\n'),
      });
    }

    const approval: UniversalApprovalRequest = {
      id: this.host.idFactory('approval'),
      runId: run.id,
      title: 'Approve supervised visual Watch Mode',
      reason: `Visual request for ${request.targetWindow} requires approval before starting Watch Mode/Computer Use.`,
      risk: 'danger',
      status: 'pending',
      createdAt: now,
    };

    run.status = 'waiting_approval';
    run.summary = 'Visual Watch Mode proposal waiting for approval.';
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      watchModeVisualProposal: {
        ...baseProposal,
        approvalId: approval.id,
        approvalCreated: true,
        blocked: false,
      },
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'planning',
      title: 'Proposta de Watch Mode visual',
      detail: `Watch Mode planejado para ${request.targetWindow}.`,
      status: 'pending',
      createdAt: now,
      metadata: {
        ...baseProposal,
        approvalId: approval.id,
      },
    });
    run.approvals.push(approval);
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'approval',
      title: approval.title,
      detail: approval.reason,
      status: 'pending',
      createdAt: now,
      metadata: {
        approvalId: approval.id,
        target: 'watch-mode',
        capabilityId: 'computer_use.visual_action',
        toolId: request.toolId,
        targetWindow: request.targetWindow,
        strictApprovalRequired: true,
        directExecution: false,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, input);
    const narrative = this.host.applySafetyNarrative(run, now);
    return this.host.replyPipeline.buildResult({
      run,
      text: [
        this.host.buildWatchModeVisualProposalReply(request, approval.id),
        '',
        narrative.userMessage,
      ].join('\n'),
    });
  }

  public async acknowledgeApprovedWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    const proposal = recordOrNull(run.metadata?.watchModeVisualProposal);
    if (normalizeText(proposal?.target) !== 'watch-mode') {
      return null;
    }

    const now = this.host.now().toISOString();
    const targetWindow = normalizeText(proposal?.targetWindow, 'visual target not provided');
    const objective = normalizeText(proposal?.objective, run.input);
    const siteUrl = normalizeText(proposal?.siteUrl) || null;

    if (!this.host.watchModeService) {
      const summary = `Watch Mode approval registered for ${targetWindow}; startRun was not called by the natural agent loop.`;
      run.status = 'completed';
      run.summary = summary;
      run.updatedAt = now;
      run.metadata = {
        ...run.metadata,
        watchModeVisualProposal: {
          ...proposal,
          approvedAt: now,
          approvalOnly: true,
          directExecution: false,
          startRunCalled: false,
          computerUseAgentCalled: false,
        },
      };
      run.events.push({
        id: this.host.idFactory('agent-event'),
        runId: run.id,
        kind: 'approval',
        title: 'Watch Mode Approved Without Direct Execution',
        detail: summary,
        status: 'done',
        createdAt: now,
        metadata: {
          target: 'watch-mode',
          capabilityId: 'computer_use.visual_action',
          targetWindow,
          approvalOnly: true,
          directExecution: false,
          startRunCalled: false,
          computerUseAgentCalled: false,
        },
      });

      this.host.applyCapabilityLoopGovernance(run, request);
      return this.host.replyPipeline.buildResult({
        run,
        text: [
          summary,
          'Use the existing owner/trusted Watch Mode flow to start, pause, resume, or stop visual execution.',
        ].join('\n'),
      });
    }

    const watchModeRun = await this.host.watchModeService.startRun({
      targetWindow,
      objective,
      siteUrl,
      requestedBy: normalizeText(run.userId, 'operator'),
      strictApproval: true,
    });
    const summary = `Watch Mode approved and started by the existing service for ${targetWindow}.`;

    run.status = 'completed';
    run.summary = summary;
    run.updatedAt = now;
    run.metadata = {
      ...run.metadata,
      watchModeVisualProposal: {
        ...proposal,
        approvedAt: now,
        approvalOnly: false,
        directExecution: false,
        startRunCalled: true,
        computerUseAgentCalled: true,
        watchModeServiceCalled: true,
        watchModeRun: this.host.serializeWatchModeRun(watchModeRun),
      },
    };
    run.events.push({
      id: this.host.idFactory('agent-event'),
      runId: run.id,
      kind: 'approval',
      title: 'Watch Mode Started',
      detail: summary,
      status: 'done',
      createdAt: now,
      metadata: {
        target: 'watch-mode',
        capabilityId: 'computer_use.visual_action',
        targetWindow,
        watchModeRunId: watchModeRun.runId,
        watchModeRunStatus: watchModeRun.status,
        approvalOnly: false,
        directExecution: false,
        startRunCalled: true,
        computerUseAgentCalled: true,
      },
    });

    this.host.applyCapabilityLoopGovernance(run, request);
    return this.host.replyPipeline.buildResult({
      run,
      text: [
        summary,
        `Run Watch Mode: ${watchModeRun.runId}`,
        `Status: ${watchModeRun.status}`,
        watchModeRun.nextOperatorStep || 'Control the run through the existing owner/trusted Watch Mode flow.',
      ].join('\n'),
    });
  }

  public serializeWatchModeRun(run: WatchModeRunSnapshot): Record<string, unknown> {
    return {
      source: 'ComputerUseWatchModeService',
      runId: run.runId,
      status: run.status,
      targetWindow: run.targetWindow,
      objective: run.objective,
      siteUrl: run.siteUrl || null,
      pendingApprovalCount: run.pendingApprovalCount || 0,
      pendingApprovalId: run.pendingApprovalId || null,
      nextOperatorStep: run.nextOperatorStep || null,
      latestScreenshotPath: run.latestScreenshotPath || null,
      strictApproval: run.strictApproval === true,
      allowlist: run.allowlist || null,
    };
  }

  public buildWatchModeVisualProposalReply(
    request: WatchModeVisualRequest,
    approvalId: string,
  ): string {
    return [
      'Visual Watch Mode proposal prepared.',
      '',
      `Alvo: ${request.targetWindow}`,
      `Objetivo: ${request.objective}`,
      'Waiting for approval. Computer Use was not started by the natural agent loop.',
      `Approval: ${approvalId}`,
    ].join('\n');
  }

  public resolveWatchModeVisualRequest(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): WatchModeVisualRequest | null {
    const responseDecision = recordOrNull(input.metadata?.responseDecision);
    const requestedTools = this.host.collectResolvedToolIds(input, run);
    if (!requestedTools.some((tool: string) => tool === 'watchmode.control')) {
      return null;
    }

    const watchMode = recordOrNull(input.metadata?.watchMode)
      || recordOrNull(input.metadata?.watchmode)
      || recordOrNull(input.metadata?.computerUse)
      || recordOrNull(responseDecision?.watchMode)
      || recordOrNull(responseDecision?.computerUse);
    const policy = recordOrNull(input.metadata?.watchModePolicy)
      || recordOrNull(watchMode?.policy)
      || recordOrNull(responseDecision?.watchModePolicy);

    return {
      toolId: 'watchmode.control',
      objective: normalizeText(watchMode?.objective, normalizeText(responseDecision?.objective, input.text)),
      targetWindow: this.host.resolveWatchModeTargetWindow(input, watchMode, responseDecision),
      siteUrl: normalizeText(watchMode?.siteUrl, normalizeText(responseDecision?.siteUrl)) || null,
      policyAllowlisted: this.host.isWatchModePolicyAllowlisted(input.metadata, watchMode, policy, responseDecision),
      policySource: normalizeText(policy?.source, 'metadata'),
    };
  }

  public resolveWatchModeTargetWindow(
    input: UniversalAgentRequest,
    watchMode: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): string {
    const direct = normalizeText(watchMode?.targetWindow)
      || normalizeText(watchMode?.windowTitle)
      || normalizeText(responseDecision?.targetWindow)
      || normalizeText(input.metadata?.targetWindow);
    if (direct) {
      return direct;
    }

    const normalized = normalizeText(input.text).toLowerCase();
    if (/\b(chrome|browser|navegador|site|web)\b/.test(normalized)) {
      return 'browser';
    }
    if (['desktop', 'screen', 'ui', 'window'].some((term) => normalized.includes(term))) {
      return 'desktop';
    }
    return '';
  }

  public isWatchModePolicyAllowlisted(
    metadata: Record<string, unknown> | undefined,
    watchMode: Record<string, unknown> | null,
    policy: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): boolean {
    const candidates = [
      metadata?.watchModePolicyAllowlisted,
      metadata?.computerUsePolicyAllowlisted,
      watchMode?.policyAllowlisted,
      watchMode?.allowlisted,
      watchMode?.allowedByPolicy,
      watchMode?.executionAllowed,
      policy?.allowlisted,
      policy?.allowedByPolicy,
      policy?.executionAllowed,
      responseDecision?.watchModePolicyAllowlisted,
    ];
    return candidates.some((value) => value === true);
  }
}
