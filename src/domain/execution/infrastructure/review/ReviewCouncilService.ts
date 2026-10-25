import { GovernedReviewService } from './GovernedReviewService.js';
import { planReviewCouncil } from './ReviewCouncilPlanner.js';
import { reconcileCouncilFindings } from './ReviewCouncilReconciler.js';
import { decideCouncilFixRound } from './ReviewCouncilFixLoop.js';
import { ReviewActionExecutor, type SwarmScalePlanePort } from './ReviewActionExecutor.js';
import type {
  GovernedReviewAgentRole,
  GovernedReviewRequest,
} from './GovernedReviewTypes.js';
import type {
  ReviewCouncilConfig,
  ReviewCouncilFixItem,
  ReviewCouncilFixRound,
  ReviewCouncilModelCatalog,
  ReviewCouncilResult,
} from './ReviewCouncilTypes.js';
import type { ReviewCouncilReviewerDefinition } from './ReviewCouncilRegistry.js';

export type ReviewCouncilRunRequest = GovernedReviewRequest & {
  /** Reviewer registry (product default merged with workspace override). */
  reviewers: ReviewCouncilReviewerDefinition[];
  councilConfig?: ReviewCouncilConfig | null;
  councilCatalog?: ReviewCouncilModelCatalog | null;
  maxDebateRounds?: number | null;
  fixRound?: ReviewCouncilFixRound | null;
};

/**
 * Runs the multi-reviewer council on top of the governed review pipeline.
 *
 * The planner turns the reviewer registry into the agent plan, the governed
 * review service compiles the team and verifies findings, and the reconciler
 * merges independent flags, queues refutation challenges, and produces the
 * verdict. Read-only throughout: fixes stay approval-gated.
 */
export class ReviewCouncilService {
  private readonly reviewService: GovernedReviewService;

  constructor(runtime: {
    reviewService?: GovernedReviewService;
    swarmPlane?: SwarmScalePlanePort | null;
  } = {}) {
    this.reviewService = runtime.reviewService || new GovernedReviewService({
      actionExecutor: new ReviewActionExecutor({ swarmPlane: runtime.swarmPlane ?? null }),
    });
  }

  public run(request: ReviewCouncilRunRequest): ReviewCouncilResult {
    const plan = planReviewCouncil({
      definitions: request.reviewers,
      resolvedModels: request.councilConfig?.resolvedModels ?? null,
      pinnedModelIds: request.councilConfig?.pinnedModelIds ?? null,
      catalog: request.councilCatalog ?? null,
      authorModel: request.councilConfig?.author ?? null,
    });

    const reviewerIdByRoleId = plan.reviewers.reduce<Record<string, string>>(
      (accumulator, reviewer) => {
        accumulator[reviewer.role.id] = reviewer.reviewerId;
        return accumulator;
      },
      {},
    );

    const review = this.reviewService.run({
      ...request,
      agentPlan: plan.agentPlan,
    });

    const reconciliation = reconcileCouncilFindings({
      findings: [
        ...review.findings,
        ...review.verification.needsHumanReviewFindings,
        ...review.verification.discardedFindings,
      ],
      reviewerIdByRoleId,
      maxDebateRounds: request.maxDebateRounds ?? 1,
    });

    const generatedAt = new Date().toISOString();
    const fix = decideCouncilFixRound({
      round: request.fixRound?.round ?? 1,
      reconciliation,
      previousSurvivingSeverities: request.fixRound?.previousSurvivingSeverities ?? null,
      approvalAvailable: request.fixRound?.approvalAvailable ?? false,
      maxRounds: request.fixRound?.maxRounds ?? null,
    });

    const fixBrief: ReviewCouncilFixItem[] = fix.action === 'request-fixes'
      ? reconciliation.groups
        .filter((group) => group.severity === 'critical' || group.severity === 'high')
        .map((group) => ({
          reviewerId: group.reviewerIds[0] ?? '',
          findingId: group.findings[0]?.id ?? group.id,
          file: group.file,
          line: group.line,
          severity: group.severity,
          title: group.title,
          recommendation: group.findings[0]?.recommendation ?? '',
        }))
      : [];

    return {
      reviewId: review.reviewId,
      review,
      plan,
      reconciliation,
      agentPlan: review.agentPlan as GovernedReviewAgentRole[],
      receipts: [
        {
          id: `council-planned:${review.reviewId}`,
          kind: 'council-planned' as const,
          generatedAt,
          detail: `Council planned ${plan.reviewers.length} reviewers; ${plan.blindReviewerIds.length} blind; ${plan.degraded ? 'model resolution degraded' : 'models resolved'}`,
          reviewerCount: plan.reviewers.length,
        },
        {
          id: `council-reconciled:${review.reviewId}`,
          kind: 'council-reconciled' as const,
          generatedAt,
          detail: reconciliation.summary,
          reviewerCount: plan.reviewers.length,
        },
      ],
      verdict: reconciliation.verdict,
      round: request.fixRound?.round ?? 1,
      fix,
      fixBrief,
      summary: `${review.summary} Council: ${reconciliation.summary} Fix: ${fix.action} (${fix.reason})`,
    };
  }
}
