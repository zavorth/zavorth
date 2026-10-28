import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import {
  ReviewCouncilService,
  buildReviewCouncilZavorthControlSnapshot,
  loadReviewerRegistry,
  type ReviewCouncilModelCatalog,
  type ReviewCouncilResult,
  type ReviewCouncilSwarmPlanePort,
} from '../../execution/infrastructure/review/index.js';
import { DynamicModelCatalogService } from '../../providers/catalog/DynamicModelCatalogService.js';

type ModelReference = { providerId: string; modelId: string };

function parseModelReferences(value: unknown): { resolved: Record<string, ModelReference>; unknown: string[] } {
  const resolved: Record<string, ModelReference> = {};
  const unknown: string[] = [];
  if (!value || typeof value !== 'object') {
    return { resolved, unknown };
  }
  for (const [reviewerId, raw] of Object.entries(value as Record<string, unknown>)) {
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
  public readonly name = 'review_council';

  public readonly description =
    'Runs the multi-reviewer council for a deep review before finishing, committing, or merging: '
    + 'several independent reviewers (one of them blind to the author intent) examine the change, '
    + 'findings are verified against the real code, reconciled, and returned as an approve/revise '
    + 'verdict with a fix brief. Use it when the operator asks for a thorough or second-opinion '
    + 'review, names several reviewers, or wants the council. Pass the model references the '
    + 'assistant resolved from the conversation, e.g. {"security": "openrouter/kimi-k3"}.';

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
    },
    required: ['request'],
  };

  private readonly service: ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult } | null;
  private readonly catalog: ReviewCouncilModelCatalog;

  constructor(runtime: {
    service?: ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult } | null;
    swarmPlane?: ReviewCouncilSwarmPlanePort | null;
    catalog?: ReviewCouncilModelCatalog | null;
  } = {}) {
    super();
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
  }

  /**
   * Resolves the default council service with the central swarm plane from the
   * runtime composition root, so the agent loop escalates through the plane
   * without any caller wiring the port explicitly.
   */
  private async resolveDefaultService(): Promise<ReviewCouncilService | { run: (input: Record<string, unknown>) => Promise<ReviewCouncilResult> | ReviewCouncilResult }> {
    let swarmPlane: ReviewCouncilSwarmPlanePort | null = null;
    try {
      const { getRuntimeCompositionRoot } = await import('../../execution/infrastructure/agent/RuntimeCompositionRoot.js');
      const { SwarmScalePlaneService } = await import('../../execution/infrastructure/SwarmScalePlaneService.js');
      const plane = new SwarmScalePlaneService({
        llmRuntime: getRuntimeCompositionRoot('tool').getLlmRuntimeService() as any,
        stateFilePath: null,
      });
      swarmPlane = plane as any;
    } catch (error: unknown) {
      logger.warn('[ReviewCouncil] swarm plane unavailable; using the governed subagent gateway', error);
    }
    return new ReviewCouncilService({ swarmPlane });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const request = String(args.request || '').trim();
    if (!request) {
      return 'Error: the "request" parameter is required.';
    }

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
      const result = await service.run({
        objective: request,
        reviewers: loadReviewerRegistry(process.cwd()),
        councilConfig: { resolvedModels: confirmed },
        workspace: process.cwd(),
        targetRef: String(args.target || 'workspace') === 'pr' ? 'github-pr' : 'provided',
        actions: { prTarget: args.pr ? String(args.pr) : null },
        fixRound: args.fix === true ? { round: 1, previousSurvivingSeverities: null, approvalAvailable: true } : null,
      });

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

function formatCouncilReport(
  result: ReviewCouncilResult,
  options: { unknownReferences: string[]; includeFixBrief: boolean },
): string {
  const lines: string[] = [
    'Review Council',
    `Verdict: ${result.verdict} (round ${result.round})`,
    `Next: ${result.fix.action} — ${result.fix.reason}`,
    '',
    'Reviewers:',
    ...result.plan.reviewers.map((reviewer) =>
      `- ${reviewer.role.label}: ${reviewer.model.modelId ? `${reviewer.model.providerId}/${reviewer.model.modelId}` : 'unresolved'} [${reviewer.model.resolution}]${reviewer.receivesIntentBriefing ? '' : ' blind'}`),
    '',
    'Findings:',
  ];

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
