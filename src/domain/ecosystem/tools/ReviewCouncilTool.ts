import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import {
  ReviewCouncilService,
  buildReviewCouncilZavorthControlSnapshot,
  loadReviewerRegistry,
  type ReviewCouncilModelCatalog,
  type ReviewCouncilResult,
  type ReviewCouncilSwarmPlanePort,
  type ReviewCouncilZavorthControlSnapshot,
} from '../../execution/infrastructure/review/index.js';
import {
  ReviewCouncilLiveRunner,
  type ReviewCouncilLiveResult,
  type ReviewCouncilLiveRunnerRuntime,
} from '../../execution/infrastructure/review/ReviewCouncilLiveRunner.js';
import { collectGitWorkspaceReviewContext } from '../../execution/infrastructure/review/GitReviewWorkspaceContextCollector.js';
import { DynamicModelCatalogService } from '../../providers/catalog/DynamicModelCatalogService.js';
import { ProviderFactory } from '../../providers/infrastructure/adapters/ProviderFactory.js';
import { ShowWidgetTool } from './ShowWidgetTool.js';
import { PrismTemplateCatalog } from '../../surface/infrastructure/templates/PrismTemplateCatalog.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import { tService } from '../../../i18n/services.js';
import type { WidgetRenderTranscript } from '../../surface/application/services/WidgetRenderTranscript.js';
import type { AgentRunRuntimeEventBus } from '../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

type ModelReference = { providerId: string; modelId: string };

export interface ReviewCouncilWidgetEmitter {
  execute(args: Record<string, unknown>): Promise<string>;
  setEventBus?(eventBus: AgentRunRuntimeEventBus | null): void;
}

export interface ReviewCouncilToolRuntime {
  service?: ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult } | null;
  swarmPlane?: ReviewCouncilSwarmPlanePort | null;
  catalog?: ReviewCouncilModelCatalog | null;
  showWidgetTool?: ReviewCouncilWidgetEmitter | null;
  transcript?: WidgetRenderTranscript | null;
  eventBus?: AgentRunRuntimeEventBus | null;
  runId?: string | null;
  /** Live review path: the reviewers actually run through the swarm plane. */
  liveRunner?: ReviewCouncilLiveRunner | null;
}

/**
 * The model this runtime is actually configured to use. The council prefers
 * it as the reviewer default: a catalog default whose provider is not
 * registered produces reviewers that never run, which is worse than no
 * default at all. The configured provider name is resolved through the same
 * canonical normalization the LLM runtime uses, so the id matches the catalog.
 */
function resolveRuntimePreferredDefault(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ModelReference | null {
  const providerName = String(env.ZAVORTH_LLM_PROVIDER || env.LLM_PROVIDER || env.ZAVORTH_DEFAULT_PROVIDER || '').trim();
  const modelId = String(env.ZAVORTH_MODEL_ID || env.LLM_MODEL || '').trim();
  if (!providerName || !modelId) {
    return null;
  }
  let providerId = providerName;
  try {
    providerId = ProviderFactory.normalizeProviderName(providerName) || providerName;
  } catch (error) { logger.debug('Unregistered provider name: the catalog confirmation decides whether this preference is usable, so the raw name still travels.', error); }
  return { providerId, modelId };
}

function parseModelReferences(value: unknown): { resolved: Record<string, ModelReference>; unknown: string[] } {
  const resolved: Record<string, ModelReference> = Object.create(null);
  const unknown: string[] = [];
  if (!value || typeof value !== 'object') {
    return { resolved, unknown };
  }
  for (const [reviewerId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (reviewerId === '__proto__' || reviewerId === 'constructor' || reviewerId === 'prototype') {
      continue;
    }
    const text = String(raw ?? '').trim();
    if (!text || text.toLowerCase() === 'auto') {
      continue;
    }
    const separator = text.indexOf('/');
    if (separator > 0 && separator < text.length - 1) {
      resolved[reviewerId] = { providerId: text.slice(0, separator), modelId: text.slice(separator + 1) };
      continue;
    }
    unknown.push(`${reviewerId}:${text}`);
  }
  return { resolved, unknown };
}

/**
 * review_council — the agent-callable council.
 *
 * The assistant resolves model preferences from the conversation ("usa o
 * modelo X do provider Y") and passes concrete references; this tool confirms
 * them against the catalog, degrades what it cannot confirm, and runs the
 * governed council. It is a tool, so it works identically from CLI, TUI, chat,
 * channels, and any future surface that speaks the tool protocol.
 */
export class ReviewCouncilTool extends BaseTool {
  private readonly liveRunner: ReviewCouncilLiveRunner | null;
  public readonly name = 'review_council';

  public readonly description =
    'Runs the multi-reviewer council for a deep review before finishing, committing, or merging: '
    + 'several independent reviewers (one of them blind to the author intent) examine the change, '
    + 'findings are verified against the real code, reconciled, and returned as an approve/revise '
    + 'verdict with a fix brief. Use it when the operator asks for a thorough or second-opinion '
    + 'review, names several reviewers, or wants the council. Pass the model references the '
    + 'assistant resolved from the conversation, e.g. {"security": "openrouter/kimi-k3"}. '
    + 'Actually running the reviewers needs operator approval; when it is missing the council '
    + 'reports the pending approval instead of claiming it reviewed anything.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      request: {
        type: 'string',
        description: 'What to review, in the operator words.',
      },
      models: {
        type: 'object',
        description: 'Optional map of reviewer id to "provider/model" the assistant resolved.',
      },
      fix: {
        type: 'boolean',
        description: 'When true, also return the structured fix brief for surviving findings.',
      },
      target: {
        type: 'string',
        description: "Review target: 'workspace' (default) or 'pr'.",
      },
      pr: {
        type: 'string',
        description: 'Pull request number when target is pr.',
      },
      runId: {
        type: 'string',
        description: 'Optional run or session identifier: used for widget transcript recording and as the session the reviewer launch approval is scoped to.',
      },
      approvalId: {
        type: 'string',
        description: 'Optional approval reference the operator supplies when they explicitly authorize the live reviewer launch for this run.',
      },
    },
    required: ['request'],
  };

  private readonly service: ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult } | null;
  private readonly catalog: ReviewCouncilModelCatalog;
  private showWidgetTool: ReviewCouncilWidgetEmitter | null;
  private transcript: WidgetRenderTranscript | null;
  private eventBus: AgentRunRuntimeEventBus | null;
  private readonly runId: string | null;

  constructor(runtime: ReviewCouncilToolRuntime = {}) {
    super();
    this.liveRunner = runtime.liveRunner ?? null;
    this.catalog = runtime.catalog ?? {
      listProviders: () => DynamicModelCatalogService.getAllProviders().map((provider) => ({
        id: provider.id,
        models: Object.entries(provider.models).map(([modelId, model]) => ({
          id: modelId,
          ...(model.name ? { name: model.name } : {}),
          reasoning: model.reasoning === true,
        })),
      })),
    };
    this.service = runtime.service
      ?? (runtime.swarmPlane ? new ReviewCouncilService({ swarmPlane: runtime.swarmPlane }) : null);
    this.showWidgetTool = runtime.showWidgetTool ?? null;
    this.transcript = runtime.transcript
      ?? (ServiceRegistry.has(ServiceTokens.WidgetRenderTranscript)
        ? ServiceRegistry.get(ServiceTokens.WidgetRenderTranscript)
        : null);
    this.eventBus = runtime.eventBus ?? null;
    this.runId = runtime.runId ?? null;
  }

  public setEventBus(eventBus: AgentRunRuntimeEventBus | null): void {
    this.eventBus = eventBus;
    if (this.showWidgetTool && typeof this.showWidgetTool.setEventBus === 'function') {
      this.showWidgetTool.setEventBus(eventBus);
    }
  }

  public setTranscript(transcript: WidgetRenderTranscript | null): void {
    this.transcript = transcript;
  }

  public getTranscript(): WidgetRenderTranscript | null {
    return this.transcript ?? (ServiceRegistry.has(ServiceTokens.WidgetRenderTranscript)
      ? ServiceRegistry.get(ServiceTokens.WidgetRenderTranscript)
      : null);
  }

  public getShowWidgetTool(): ReviewCouncilWidgetEmitter {
    return this.resolveShowWidgetTool();
  }

  private resolveShowWidgetTool(): ReviewCouncilWidgetEmitter {
    if (this.showWidgetTool) {
      return this.showWidgetTool;
    }
    const widgetTool = new ShowWidgetTool();
    const bus = this.eventBus ?? (ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null);
    if (bus) {
      widgetTool.setEventBus(bus);
    }
    this.showWidgetTool = widgetTool;
    return widgetTool;
  }

  private async presentCouncilWidgets(
    snapshot: ReviewCouncilZavorthControlSnapshot,
    options: { runId: string },
  ): Promise<void> {
    const showWidget = this.resolveShowWidgetTool();

    const metricReport = {
      label: `Council Verdict: ${snapshot.verdict.toUpperCase()}`,
      value: `${snapshot.counters.blockingGroups} blocking / ${snapshot.counters.groups} findings`,
      status: (snapshot.verdict === 'approved' ? 'success' : 'danger') as 'success' | 'danger',
      badge: `Round ${snapshot.round}`,
      subtitle: `${snapshot.counters.reviewers} reviewers (${snapshot.counters.blindReviewers} blind) • ${snapshot.counters.challenges} challenges • ${snapshot.counters.dismissed} dismissed`,
    };

    const findingsRows = snapshot.groups.map((group) => ({
      severity: group.severity,
      title: group.title,
      location: group.location,
      confidence: group.confidence,
      reviewers: group.reviewerIds.join(', '),
    }));

    const tableReport = {
      columns: [
        { key: 'severity', label: 'Severity', format: 'badge' as const },
        { key: 'title', label: 'Finding', format: 'text' as const },
        { key: 'location', label: 'Location', format: 'text' as const },
        { key: 'confidence', label: 'Confidence', format: 'number' as const },
        { key: 'reviewers', label: 'Reviewers', format: 'text' as const },
      ],
      rows: findingsRows,
      summary: snapshot.groups.length === 0 ? 'No findings survived verification.' : undefined,
    };

    const timelineReport = {
      items: [
        {
          id: `round-${snapshot.round}`,
          title: `Round ${snapshot.round}: ${snapshot.verdict.toUpperCase()}`,
          status: (snapshot.verdict === 'approved' ? 'completed' : 'failed') as 'completed' | 'failed',
          description: snapshot.headline,
        },
        {
          id: `fix-${snapshot.round}`,
          title: `Next Action: ${snapshot.fixAction}`,
          status: (snapshot.fixAction === 'complete' ? 'completed' : 'pending') as 'completed' | 'pending',
          description: snapshot.fixReason,
        },
      ],
    };

    const widgetsToEmit = [
      {
        action: 'render',
        widget_id: `widget_council_metrics_${snapshot.reviewId}`,
        title: 'Review Council Verdict',
        template: 'metric-card',
        report: metricReport,
        motion: 'reveal',
      },
      {
        action: 'render',
        widget_id: `widget_council_findings_${snapshot.reviewId}`,
        title: 'Council Verified Findings',
        template: 'data-table',
        report: tableReport,
        motion: 'reveal-stagger',
      },
      {
        action: 'render',
        widget_id: `widget_council_timeline_${snapshot.reviewId}`,
        title: 'Council Fix Loop',
        template: 'timeline-view',
        report: timelineReport,
        motion: 'fade-up',
      },
    ];

    const catalog = PrismTemplateCatalog.getInstance();

    for (const widgetDef of widgetsToEmit) {
      try {
        await showWidget.execute(widgetDef);
      } catch (err: unknown) {
        logger.warn('[ReviewCouncilTool] widget emission failed', { widgetId: widgetDef.widget_id, error: err });
      }

      const activeTranscript = this.transcript
        ?? (ServiceRegistry.has(ServiceTokens.WidgetRenderTranscript)
          ? ServiceRegistry.get(ServiceTokens.WidgetRenderTranscript)
          : null);

      if (activeTranscript) {
        try {
          const textForm = catalog.degradeToText(widgetDef.template, widgetDef.report, widgetDef.title);
          activeTranscript.add(options.runId, textForm);
        } catch (err: unknown) {
          logger.warn('[ReviewCouncilTool] transcript recording failed', { widgetId: widgetDef.widget_id, error: err });
        }
      }
    }
  }

  /**
   * Resolves the default council service with the central swarm plane from the
   * runtime composition root, so the agent loop escalates through the plane
   * without any caller wiring the port explicitly.
   */
  private async resolveDefaultService(): Promise<ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult }> {
    const swarmPlane = await this.resolveSwarmPlane();
    return new ReviewCouncilService({ swarmPlane });
  }

  /**
   * Resolves the live review path with the central swarm plane, the governed
   * approval harness and the read-only git context collector. Returns null
   * only when nothing can be wired, so the caller can say so instead of
   * running a reviewer-less council and calling it a review.
   */
  private async resolveLiveRunner(): Promise<ReviewCouncilLiveRunner | null> {
    const swarmPlane = await this.resolveSwarmPlane();
    if (!swarmPlane) {
      return null;
    }
    let approvalHarness: ReviewCouncilLiveRunnerRuntime['approvalHarness'] = null;
    try {
      const { getUnifiedApprovalHarness } = await import('../../governance/infrastructure/approvals/UnifiedApprovalHarnessService.js');
      const unifiedHarness = getUnifiedApprovalHarness();
      // Adapter to match CouncilApprovalPort interface
      approvalHarness = {
        evaluateAutoApproval: async (input) => {
          const result = await unifiedHarness.evaluateAutoApproval({
            actionName: input.actionName,
            sessionId: input.sessionId,
            riskLevel: input.riskLevel,
            actorContext: undefined,
          });
          return {
            autoApproved: result.autoApproved,
            reason: result.reason,
            receipt: result.receipt ? { id: result.receipt.receiptId } : undefined,
          };
        },
      };
    } catch (error: unknown) {
      logger.warn('[ReviewCouncil] approval harness unavailable; live reviewers stay unlaunched', error);
    }
    return new ReviewCouncilLiveRunner({
      swarmPlane,
      approvalHarness,
      permissionRequester: this.resolvePermissionRequester(),
      workspaceContext: {
        collect: (input) => collectGitWorkspaceReviewContext(input),
      },
    });
  }

  /**
   * Raises the refused launch as a governed permission request — the request
   * the operator already lists and approves through the permissions surface.
   */
  private resolvePermissionRequester(): ReviewCouncilLiveRunnerRuntime['permissionRequester'] {
    try {
      const service = ServiceRegistry.has(ServiceTokens.OperatorSurfacePermissionService)
        ? ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService)
        : null;
      if (!service || typeof (service as { listRequests?: unknown }).listRequests !== 'function') {
        return null;
      }
      const requester = service as unknown as {
        listRequests(status: string, limit: number): Promise<Array<{ permission_id?: string; executor?: string; kind?: string; status?: string }>>;
        createRequest(input: {
          executor: string;
          kind: string;
          reason: string;
          requestedBy?: string | null;
        }): Promise<{ permission_id: string }>;
      };
      return {
        listPending: async () =>
          (await requester.listRequests('pending', 50)).map((request) => ({
            id: String(request.permission_id ?? ''),
            executor: String(request.executor ?? ''),
            kind: String(request.kind ?? ''),
            status: String(request.status ?? ''),
          })),
        createRequest: async (input: {
          executor: string;
          kind: string;
          reason: string;
          requestedBy?: string | null;
        }) => ({
          id: String((await requester.createRequest(input)).permission_id ?? ''),
        }),
      };
    } catch (error: unknown) {
      logger.warn('[ReviewCouncil] permission service unavailable; the council cannot raise an approval request', error);
      return null;
    }
  }

  private async resolveSwarmPlane(): Promise<ReviewCouncilSwarmPlanePort | null> {
    try {
      const { getRuntimeCompositionRoot } = await import('../../execution/infrastructure/agent/RuntimeCompositionRoot.js');
      const { SwarmScalePlaneService } = await import('../../execution/infrastructure/SwarmScalePlaneService.js');
      const plane = new SwarmScalePlaneService({
        llmRuntime: getRuntimeCompositionRoot('tool').getLlmRuntimeService() as unknown as NonNullable<ConstructorParameters<typeof SwarmScalePlaneService>[0]>['llmRuntime'],
        stateFilePath: null,
      });
      return plane as unknown as ReviewCouncilSwarmPlanePort;
    } catch (error: unknown) {
      logger.warn('[ReviewCouncil] swarm plane unavailable; the council cannot run reviewers', error);
      return null;
    }
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const rawRequest = args.request !== undefined && String(args.request).trim() !== ''
      ? String(args.request).trim()
      : (args.target !== undefined && String(args.target).trim() !== '' ? String(args.target).trim() : '');

    if (!rawRequest) {
      return 'Error: the "request" parameter is required.';
    }
    const request = rawRequest;

    try {
      const { resolved, unknown } = parseModelReferences(args.models);
      const catalog = this.catalog;
      const confirmed: Record<string, ModelReference> = {};
      const degraded: string[] = [];
      for (const [reviewerId, reference] of Object.entries(resolved)) {
        const exists = catalog.listProviders().some((provider) =>
          provider.id === reference.providerId
          && provider.models.some((model) => model.id === reference.modelId));
        if (exists) {
          confirmed[reviewerId] = reference;
        } else {
          degraded.push(`${reviewerId}:${reference.providerId}/${reference.modelId}`);
        }
      }

      const service = this.service ?? await this.resolveDefaultService();
      // An explicitly injected runner wins; otherwise the live path is the
      // default, unless this composition already carries a review service —
      // then that service stays in charge instead of silently replacing it.
      const liveRunner = this.liveRunner ?? (this.service ? null : await this.resolveLiveRunner());
      // The registry is the single source of reviewers: the planning service
      // consumes the raw definitions, the live runner consumes planned ones.
      const councilDefinitions = loadReviewerRegistry(process.cwd());
      const councilRunInput = {
        objective: request,
        reviewers: councilDefinitions,
        councilConfig: {
          resolvedModels: confirmed,
          preferredDefault: resolveRuntimePreferredDefault(),
        },
        // The catalog the tool already owns is also the council's
        // deterministic default: without it every reviewer the caller did
        // not pin stays unresolved and the whole run degrades to a
        // reviewer-less council.
        councilCatalog: catalog,
        workspace: process.cwd(),
        targetRef: String(args.target || 'workspace') === 'pr' ? 'github-pr' : 'provided',
        actions: { prTarget: args.pr ? String(args.pr) : null },
        fixRound: args.fix === true ? { round: 1, previousSurvivingSeverities: null, approvalAvailable: true } : null,
      };
      const result: ReviewCouncilResult | ReviewCouncilLiveResult = liveRunner
        ? await liveRunner.run({
            objective: request,
            reviewers: councilDefinitions.map((definition) => ({
              reviewerId: definition.id,
              role: {
                id: `council-${definition.id}`,
                kind: (definition.kind ?? 'bug-review') as 'context' | 'bug-review' | 'security-review' | 'policy-review' | 'regression-review' | 'verifier',
                label: definition.name,
                objective: definition.objective,
                readOnly: true,
                requiresApprovalBeforeMutation: true,
                model: definition.model ? { providerId: definition.model.split('/')[0] ?? 'unknown', modelId: definition.model.split('/')[1] ?? 'unknown', modelName: definition.model } : undefined,
                policyTags: [],
              },
              receivesIntentBriefing: definition.blind !== true,
              model: definition.model
                ? {
                    providerId: definition.model.split('/')[0] ?? 'unknown',
                    modelId: definition.model.split('/')[1] ?? 'unknown',
                    modelName: definition.model,
                    resolution: 'operator-pinned' as const,
                    reducedIndependence: false,
                  }
                : {
                    providerId: 'unknown',
                    modelId: 'unknown',
                    modelName: 'unknown',
                    resolution: 'unresolved' as const,
                    reducedIndependence: true,
                  },
            })),
            councilConfig: councilRunInput.councilConfig,
            councilCatalog: catalog,
            workspace: councilRunInput.workspace,
            targetRef: councilRunInput.targetRef,
            fixRound: councilRunInput.fixRound,
            sessionId: String(args.runId || this.runId || '').trim() || null,
            approvalId: typeof args.approvalId === 'string' ? args.approvalId : null,
          })
        : await service.run(councilRunInput);

      const snapshot = buildReviewCouncilZavorthControlSnapshot(result);
      const effectiveRunId = String(args.runId || this.runId || result.reviewId || 'review-council');
      await this.presentCouncilWidgets(snapshot, { runId: effectiveRunId });

      return formatCouncilReport(result, {
        unknownReferences: [...unknown, ...degraded],
        includeFixBrief: args.fix === true,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[ReviewCouncil] council run failed', error);
      return `Council error: ${error instanceof Error ? err.message : String(error)}`;
    }
  }
}

/** "1 context file" / "3 context files" — never "1 context files". */
function pluralFiles(count: number): string {
  return count === 1 ? '1 context file' : `${count} context files`;
}

function describeContext(live: ReviewCouncilLiveResult['live']): string {
  if (live.contextStatus === 'not-collected') {
    return 'Context: not collected — the reviewers did not run, so no change was read.';
  }
  if (live.contextStatus === 'git-unavailable') {
    return 'Context: could not be collected from git — the change under review is unknown.';
  }
  return live.contextFileCount === 0
    ? 'Context: git reported no changed files.'
    : `Context: ${pluralFiles(live.contextFileCount)} from git.`;
}

function formatCouncilReport(
  result: ReviewCouncilResult | ReviewCouncilLiveResult,
  options: { unknownReferences: string[]; includeFixBrief: boolean },
): string {
  const live = 'live' in result ? result.live : null;
  const blocked = Boolean(live) && result.verdict === 'not-reviewed';
  const lines: string[] = ['Review Council'];

  // A council that never ran leads with the blockage and the single action
  // that unblocks it; the verdict line would only mislead here.
  if (blocked && live) {
    lines.push(
      'Not reviewed: no reviewer ran, so the council did not examine the change.',
      live.status === 'approval-required'
        ? `Operator approval is required before the council can run its reviewers. (${live.approvalReason ?? 'no active mandate authorizes the read-only launch'})`
        : 'The live review path could not run the reviewers.',
    );
    if (live.permissionRequestId) {
      lines.push(
        `A pending approval request is waiting: ${live.permissionRequestId}.`,
        tService('cards.listPending'),
        tService('cards.useButtons', { approve: tService('cards.actions.approve.session'), reject: tService('cards.actions.reject') }),
      );
    }
    lines.push('');
  }

  lines.push(
    `Verdict: ${result.verdict} (round ${result.round})`,
    `Next: ${result.fix.action} — ${result.fix.reason}`,
    '',
  );

  if (live) {
    lines.push(describeContext(live));
    if (live.swarmRunId) {
      lines.push(`Swarm run: ${live.swarmRunId}`);
    }
    lines.push('');
  }

  lines.push(
    'Reviewers:',
    ...result.plan.reviewers.map((reviewer) =>
      `- ${reviewer.role.label}: ${reviewer.model.modelId ? `${reviewer.model.providerId}/${reviewer.model.modelId}` : 'unresolved'} [${reviewer.model.resolution}]${reviewer.receivesIntentBriefing ? '' : ' blind'}`),
    '',
  );

  if (!live) {
    lines.push(
      'Reviewers executed: none — no governed live review path was available, so this is a review plan only, not a review.',
      '',
    );
  } else {
    const executed = live.reviewers.filter((entry) => entry.parseStatus !== 'not-run').length;
    lines.push(`Reviewers executed: ${executed}/${result.plan.reviewers.length}`);
    for (const entry of live.reviewers) {
      const parsed = entry.parseStatus === 'not-run'
        ? `not executed — ${entry.detail}`
        : `${entry.parseStatus} — ${entry.detail}`;
      lines.push(`- ${entry.label}: ${parsed}`);
    }
    lines.push('');
  }

  lines.push('Findings:');

  if (result.reconciliation.groups.length === 0) {
    lines.push('- No findings survived verification.');
  } else {
    for (const group of result.reconciliation.groups.slice(0, 12)) {
      lines.push(
        `- [${group.severity}] ${group.title}`,
        `  Location: ${group.file ? `${group.file}:${group.line ?? 'any'}` : 'workspace'} | Confidence: ${group.confidence}`,
        `  Reviewers: ${group.reviewerIds.join(', ')} (x${group.agreementCount})`,
      );
    }
  }

  if (result.reconciliation.challenges.length > 0) {
    lines.push('', 'Challenges:');
    for (const challenge of result.reconciliation.challenges.slice(0, 6)) {
      lines.push(`- ${challenge.reviewerId}: ${challenge.reason} — ${challenge.counterEvidence}`);
    }
  }

  if (result.reconciliation.dismissed.length > 0) {
    lines.push('', 'Dismissals (with reasons):');
    for (const finding of result.reconciliation.dismissed) {
      lines.push(`- ${finding.reviewerId ?? 'unattributed'}: ${finding.title} — ${finding.reason}`);
    }
  }

  if (options.unknownReferences.length > 0) {
    lines.push('', 'Notes:');
    for (const reference of options.unknownReferences) {
      lines.push(`- ${reference}: not present in the provider catalog; that reviewer uses the catalog default`);
    }
  }

  if (options.includeFixBrief && result.fixBrief.length > 0) {
    lines.push('', 'Fix brief:');
    for (const item of result.fixBrief) {
      lines.push(
        `- [${item.severity}] ${item.title}`,
        `  Location: ${item.file ? `${item.file}:${item.line ?? 'any'}` : 'workspace'}`,
        `  Fix: ${item.recommendation}`,
      );
    }
  }

  lines.push(
    '',
    'Council control snapshot for zavorth_show_widget:',
    '```json',
    JSON.stringify(buildReviewCouncilZavorthControlSnapshot(result)),
    '```',
  );

  return lines.join('\n');
}
