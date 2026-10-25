import { GovernedReviewService } from './GovernedReviewService.js';
import { planReviewCouncil } from './ReviewCouncilPlanner.js';
import { reconcileCouncilFindings } from './ReviewCouncilReconciler.js';
import { decideCouncilFixRound } from './ReviewCouncilFixLoop.js';
import { parseReviewCouncilDirective } from './ReviewCouncilDirective.js';
import type {
  GovernedReviewAgentRole,
  GovernedReviewRequest,
} from './GovernedReviewTypes.js';
import type {
  ReviewCouncilConfig,
  ReviewCouncilFixRound,
  ReviewCouncilLens,
  ReviewCouncilModelCatalog,
  ReviewCouncilResult,
} from './ReviewCouncilTypes.js';

export type ReviewCouncilRunRequest = GovernedReviewRequest & {
  councilConfig?: ReviewCouncilConfig | null;
  councilCatalog: ReviewCouncilModelCatalog;
  maxDebateRounds?: number | null;
  fixRound?: ReviewCouncilFixRound | null;
};

/**
 * Builds a council request from a free-text ask. The person writes
 * "revise isso com o conselho usando opus"; the directive parser splits the
 * council request from the model hint and the engine resolves the rest.
 */
export function councilRequestFromText(input: {
  text: string;
  catalog: ReviewCouncilModelCatalog;
  baseRequest?: Omit<GovernedReviewRequest, 'objective'>;
  maxDebateRounds?: number | null;
}): ReviewCouncilRunRequest | null {
  const directive = parseReviewCouncilDirective(input.text);
  if (!directive.councilRequested) {
    return null;
  }
  return {
    ...(input.baseRequest ?? {}),
    objective: input.text,
    councilCatalog: input.catalog,
    councilConfig: directive.modelHint ? { council: directive.modelHint } : null,
    ...(input.maxDebateRounds === null || input.maxDebateRounds === undefined ? {} : { maxDebateRounds: input.maxDebateRounds }),
  };
}

/**
 * Runs the multi-reviewer council on top of the governed review pipeline.
 *
 * The planner resolves the reviewer roster (lenses, blind reviewer, models),
 * the governed review service compiles the team and verifies findings, and
 * the reconciler merges independent flags, queues refutation challenges, and
 * produces the verdict. Read-only throughout: fixes stay approval-gated.
 */
export class ReviewCouncilService {
  private readonly reviewService: GovernedReviewService;

  constructor(runtime: { reviewService?: GovernedReviewService } = {}) {
    this.reviewService = runtime.reviewService || new GovernedReviewService();
  }

  public run(request: ReviewCouncilRunRequest): ReviewCouncilResult {
    const plan = planReviewCouncil({
      catalog: request.councilCatalog,
      config: request.councilConfig ?? null,
    });

    const lensByRoleId = plan.reviewers.reduce<Record<string, ReviewCouncilLens>>(
      (accumulator, reviewer) => {
        accumulator[reviewer.role.id] = reviewer.lens;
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
      lensByRoleId,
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
          detail: `Council planned ${plan.reviewers.length} reviewers; ${plan.blindReviewerIds.length} blind; ${plan.unavailablePins.length} unavailable pin(s)`,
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
      summary: `${review.summary} Council: ${reconciliation.summary} Fix: ${fix.action} (${fix.reason})`,
    };
  }
}
