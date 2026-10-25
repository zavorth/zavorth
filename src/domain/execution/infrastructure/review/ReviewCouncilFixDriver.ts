import type { GovernedReviewPatchRequest } from './GovernedReviewTypes.js';
import type { ReviewCouncilRunRequest } from './ReviewCouncilService.js';
import { ReviewCouncilService } from './ReviewCouncilService.js';
import type {
  ReviewCouncilFixItem,
  ReviewCouncilResult,
} from './ReviewCouncilTypes.js';

/**
 * Applies fixes for one council round.
 *
 * The driver never writes code itself: it hands the fix brief to this seam and
 * expects the patch requests that resulted from it. Operators write patches,
 * agents write patches, tools write patches — the loop is identical.
 */
export type ReviewCouncilFixApplier = (
  brief: ReviewCouncilFixItem[],
  round: number,
) => Promise<GovernedReviewPatchRequest[]> | GovernedReviewPatchRequest[];

/**
 * Applies one approved patch batch through the governed action executor.
 */
export type ReviewCouncilPatchExecutor = (input: {
  patches: GovernedReviewPatchRequest[];
  approvalId: string | null;
  dryRun?: boolean;
}) => Promise<{ applied: number; blocked: boolean }>;

export type ReviewCouncilFixDriverResult = {
  rounds: ReviewCouncilResult[];
  final: ReviewCouncilResult;
  appliedPatches: number;
  blockedByPolicy: boolean;
  summary: string;
};

/**
 * Drives the council fix loop to a terminal state.
 *
 * Each round: council runs; approved finishes; a revise with operator approval
 * hands the fix brief to the applier, applies the resulting patches through
 * the governed executor, and re-runs the council with the previous severities
 * so the loop stops when severity stops declining. No approval, no fix round:
 * the loop reports instead of mutating.
 */
export async function runCouncilFixLoop(input: {
  request: ReviewCouncilRunRequest;
  councilService?: ReviewCouncilService;
  approvalId?: string | null;
  applier: ReviewCouncilFixApplier;
  executePatches?: ReviewCouncilPatchExecutor | null;
  maxRounds?: number | null;
}): Promise<ReviewCouncilFixDriverResult> {
  const service = input.councilService ?? new ReviewCouncilService();
  const rounds: ReviewCouncilResult[] = [];
  let previousSurvivingSeverities: ReviewCouncilResult['reconciliation']['survivingSeverities'] | null = null;
  let appliedPatches = 0;
  let blockedByPolicy = false;
  let round = 1;
  const maxRounds = input.maxRounds ?? 5;

  for (;;) {
    const result = service.run({
      ...input.request,
      fixRound: {
        round,
        previousSurvivingSeverities,
        approvalAvailable: Boolean(input.approvalId),
        maxRounds,
      },
    });
    rounds.push(result);

    if (result.fix.action === 'complete' || result.fix.action === 'stop') {
      return {
        rounds,
        final: result,
        appliedPatches,
        blockedByPolicy,
        summary: `Council fix loop finished after ${round} round(s): ${result.fix.action} — ${result.fix.reason}`,
      };
    }

    const patches = await input.applier(result.fixBrief, round);
    if (patches.length === 0) {
      return {
        rounds,
        final: result,
        appliedPatches,
        blockedByPolicy,
        summary: `Council fix loop stopped: no patches were produced for round ${round}.`,
      };
    }

    if (input.executePatches) {
      const execution = await input.executePatches({
        patches,
        approvalId: input.approvalId ?? null,
      });
      appliedPatches += execution.applied;
      blockedByPolicy = blockedByPolicy || execution.blocked;
      if (execution.blocked) {
        return {
          rounds,
          final: result,
          appliedPatches,
          blockedByPolicy,
          summary: `Council fix loop stopped: patch execution was blocked by policy at round ${round}.`,
        };
      }
    }

    previousSurvivingSeverities = result.reconciliation.survivingSeverities;
    round += 1;
  }
}
