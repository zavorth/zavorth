/**
 * Live council runner: the reviewers actually review.
 *
 * The planning council (`ReviewCouncilService`) answers "who would review
 * this, with which model". This runner answers the operator's real question —
 * "review it" — by closing the loop:
 *
 *   1. plan the roster (same planner, same model assignment);
 *   2. ask the governed approval harness for a read-only mandate;
 *   3. collect the review context through a port (git today, anything else
 *      tomorrow);
 *   4. launch the roster through the swarm scale plane — the one central
 *      path, no parallel swarm — read-only, each reviewer on its own model,
 *      the blind reviewer without the intent briefing;
 *   5. extract findings from each reviewer answer through a strict port;
 *   6. run the governed verification and reconciliation pipeline unchanged.
 *
 * Every step that can fail says so in the report instead of degrading
 * silently: a reviewer that never ran, a reviewer whose answer could not be
 * parsed, an empty context, a missing mandate.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { EvaluateApprovalResult } from '../../../../contracts/approval/UnifiedApprovalContract.js';
import { logger } from '../../../../logger.js';
import { GovernedReviewService } from './GovernedReviewService.js';
import { planReviewCouncil } from './ReviewCouncilPlanner.js';
import { reconcileCouncilFindings } from './ReviewCouncilReconciler.js';
import { decideCouncilFixRound } from './ReviewCouncilFixLoop.js';
import {
  buildReviewerFindingsInstruction,
  parseReviewerFindings,
  type CouncilReviewerFinding,
} from './CouncilReviewerFindingsExtractor.js';
import { reviewRoleToExecutionLane } from './ReviewRoleLanes.js';
import type {
  ReviewCouncilConfig,
  ReviewCouncilFixRound,
  ReviewCouncilModelCatalog,
  ReviewCouncilPlan,
  ReviewCouncilResult,
  ReviewCouncilReviewer,
  ReviewCouncilReviewerReceipt,
} from './ReviewCouncilTypes.js';
import type { ReviewCouncilReviewerDefinition } from './ReviewCouncilRegistry.js';

export const COUNCIL_LIVE_REVIEW_CONTRACT_VERSION = 'council-live-review/1' as const;

export type ReviewWorkspaceContext = {
  files: Array<Record<string, unknown>>;
  diffText: string;
  collectedFromGit: boolean;
  /** False only when no collector was wired at all (the reviewers did not run). */
  attempted?: boolean;
};

export type ReviewWorkspaceContextPort = {
  collect(input: {
    workspace: string;
    baseRef?: string | null;
    targetRef?: string | null;
  }): Promise<ReviewWorkspaceContext>;
};

export type CouncilApprovalGrant = EvaluateApprovalResult;

export type CouncilApprovalPort = {
  evaluateAutoApproval(input: {
    actionName: string;
    sessionId?: string;
    riskLevel?: 'safe' | 'low' | 'medium' | 'high' | 'critical';
  }): Promise<CouncilApprovalGrant>;
};

/**
 * Raises the refused launch as a governed permission request — the request
 * the operator already sees and approves through the permissions surface.
 * Approving it concedes the standing grant the next council run needs, so
 * the question is asked once instead of the council abstaining forever.
 */
export type CouncilPermissionRequest = {
  id: string;
  executor: string;
  kind: string;
  status: string;
};

export type CouncilPermissionRequester = {
  listPending(): Promise<ReadonlyArray<CouncilPermissionRequest>>;
  createRequest(input: {
    executor: string;
    kind: string;
    reason: string;
    requestedBy?: string | null;
  }): Promise<{ id: string }>;
};

/** Action namespace the council reviews under; the operator grants this once. */
export const COUNCIL_LIVE_REVIEW_ACTION_NAME = 'review.council:live-reviewers';

export type SwarmScalePlanePort = {
  launch(input: {
    objective: string;
    agents: Array<{
      agentId: string;
      lane: string;
      title: string;
      instruction: string;
      providerName: string | null;
      modelName: string | null;
    }>;
    executionMode?: string | null;
    allowMutatingTools?: boolean | null;
    approvalId?: string | null;
    maxConcurrency?: number | null;
  }): Promise<unknown>;
};

export type CouncilFindingsExtractor = (input: {
  reviewerId: string;
  output: string;
}) => ReturnType<typeof parseReviewerFindings>;

export type ReviewCouncilLiveStatus = 'executed' | 'approval-required' | 'no-reviewers';

export type ReviewCouncilLiveReviewerReport = {
  reviewerId: string;
  label: string;
  providerId: string;
  modelId: string;
  resolution: string;
  lane: string;
  parseStatus: 'findings' | 'no-findings' | 'unparseable' | 'not-run';
  findingCount: number;
  detail: string;
};

export type ReviewCouncilLiveReport = {
  contractVersion: typeof COUNCIL_LIVE_REVIEW_CONTRACT_VERSION;
  status: ReviewCouncilLiveStatus;
  approvalId: string | null;
  approvalReason: string | null;
  /** Permission request raised for the launch, when the operator can grant it. */
  permissionRequestId: string | null;
  swarmRunId: string | null;
  collectedFromGit: boolean;
  /**
   * Distinguishes "the reviewers never ran, so nothing was collected" from
   * "git reported no change" and from "git could not be read". An empty
   * context means very different things in each case.
   */
  contextStatus: 'not-collected' | 'collected' | 'git-unavailable';
  contextFileCount: number;
  reviewers: ReviewCouncilLiveReviewerReport[];
  findingsFromReviewers: number;
};

export type ReviewCouncilLiveRunnerRuntime = {
  reviewService?: GovernedReviewService;
  workspaceContext?: ReviewWorkspaceContextPort | null;
  swarmPlane?: SwarmScalePlanePort | null;
  approvalHarness?: CouncilApprovalPort | null;
  permissionRequester?: CouncilPermissionRequester | null;
  findingsExtractor?: CouncilFindingsExtractor;
  maxLiveWorkers?: number;
};

const COUNCIL_PERMISSION_EXECUTOR = 'review.council';
const COUNCIL_PERMISSION_KIND = 'live-reviewers';

export type ReviewCouncilLiveRequest = {
  objective: string;
  workspace?: string | null;
  baseRef?: string | null;
  targetRef?: string | null;
  reviewers: ReviewCouncilReviewer[];
  councilConfig?: ReviewCouncilConfig | null;
  councilCatalog?: ReviewCouncilModelCatalog | null;
  maxDebateRounds?: number | null;
  fixRound?: ReviewCouncilFixRound | null;
  sessionId?: string | null;
  approvalId?: string | null;
};

export type ReviewCouncilLiveResult = ReviewCouncilResult & { live: ReviewCouncilLiveReport };

type PlaneAgentResult = {
  agentId: string;
  status: string;
  output?: string | null;
  error?: string | null;
};

const MAX_REVIEWER_OUTPUT_CHARS = 400;

export class ReviewCouncilLiveRunner {
  private readonly reviewService: GovernedReviewService;
  private readonly workspaceContext: ReviewWorkspaceContextPort | null;
  private readonly swarmPlane: SwarmScalePlanePort | null;
  private readonly approvalHarness: CouncilApprovalPort | null;
  private readonly permissionRequester: CouncilPermissionRequester | null;
  private readonly findingsExtractor: CouncilFindingsExtractor;
  private readonly maxLiveWorkers: number;

  public constructor(runtime: ReviewCouncilLiveRunnerRuntime = {}) {
    this.reviewService = runtime.reviewService || new GovernedReviewService();
    this.workspaceContext = runtime.workspaceContext ?? null;
    this.swarmPlane = runtime.swarmPlane ?? null;
    this.approvalHarness = runtime.approvalHarness ?? null;
    this.permissionRequester = runtime.permissionRequester ?? null;
    this.findingsExtractor = runtime.findingsExtractor || parseReviewerFindings;
    this.maxLiveWorkers = Math.max(1, Math.floor(runtime.maxLiveWorkers ?? 5));
  }

  public async run(input: ReviewCouncilLiveRequest): Promise<ReviewCouncilLiveResult> {
    const workspace = String(input.workspace || process.cwd());
    
    // Convert live runner reviewers to registry definition format for the planner
    const definitions: ReviewCouncilReviewerDefinition[] = input.reviewers.map((reviewer) => ({
      id: reviewer.reviewerId,
      name: reviewer.role.label,
      objective: reviewer.role.objective,
      kind: 'bug-review' as const, // default kind
      blind: !reviewer.receivesIntentBriefing,
      model: reviewer.model.providerId ? `${reviewer.model.providerId}/${reviewer.model.modelId}` : undefined,
      enabled: true,
      tags: [],
    }));

    const plan = planReviewCouncil({
      definitions,
      resolvedModels: input.councilConfig?.resolvedModels ?? null,
      pinnedModelIds: input.councilConfig?.pinnedModelIds ?? null,
      catalog: input.councilCatalog ?? null,
      authorModel: input.councilConfig?.author ?? null,
      ...(input.councilConfig?.preferredDefault ? { preferredDefault: input.councilConfig.preferredDefault } : {}),
    });

    const live = this.emptyReport();
    if (plan.reviewers.length === 0) {
      live.status = 'no-reviewers';
      return this.withReview(input, plan, [], live, []);
    }

    const approval = await this.resolveApproval(input);
    live.approvalId = approval.approvalId;
    if (!approval.authorized) {
      live.status = 'approval-required';
      live.approvalReason = approval.reason;
      live.permissionRequestId = approval.permissionRequestId;
      return this.withReview(input, plan, [], live, []);
    }
    if (!approval.approvalId) {
      live.status = 'approval-required';
      live.approvalReason = 'the approval grant did not include an approval identifier';
      return this.withReview(input, plan, [], live, []);
    }

    const context = await this.collectContext(input, workspace);
    live.collectedFromGit = context.collectedFromGit;
    live.contextFileCount = context.files.length;
    live.contextStatus = context.collectedFromGit
      ? 'collected'
      : context.attempted
        ? 'git-unavailable'
        : 'not-collected';

    if (!approval.authorized) {
      return this.withReview(input, plan, [], live, [], {
        diffText: context.diffText,
        files: context.files,
      });
    }

    const planeResult = await this.launchReviewers(input, plan, context, approval.approvalId!, live);
    const extraction = this.extractFindings(planeResult.agents, plan, live);

    return this.withReview(input, plan, extraction.findings, live, extraction.receipts, {
      diffText: context.diffText,
      files: context.files,
    });
  }

  private async resolveApproval(input: ReviewCouncilLiveRequest): Promise<{
    authorized: boolean;
    approvalId: string | null;
    reason: string | null;
    permissionRequestId: string | null;
  }> {
    const operatorId = String(input.approvalId || '').trim();
    if (operatorId) {
      return {
        authorized: true,
        approvalId: operatorId,
        reason: 'operator-supplied approval id',
        permissionRequestId: null,
      };
    }
    if (!this.approvalHarness) {
      // No harness wired: the run stays planning-only rather than launching
      // reviewers on an ungoverned assumption.
      return {
        authorized: false,
        approvalId: null,
        reason: 'no approval harness is available to authorize the read-only reviewer launch',
        permissionRequestId: null,
      };
    }
    const grant = await this.approvalHarness.evaluateAutoApproval({
      actionName: COUNCIL_LIVE_REVIEW_ACTION_NAME,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      riskLevel: 'low',
    });
    if (!grant.autoApproved) {
      // Ask, do not guess: raise the refusal as a permission request the
      // operator already sees and approves through the permissions surface,
      // so the council stops abstaining with no path forward.
      return {
        authorized: false,
        approvalId: null,
        reason: grant.reason || 'no active mandate authorizes the read-only reviewer launch',
        permissionRequestId: await this.requestPermission(grant.reason),
      };
    }
    return {
      authorized: true,
      // A grant without a receipt is still a grant: the receipt id is
      // traceability, never the authorization itself.
      approvalId: grant.receipt?.approvalId ?? null,
      reason: grant.reason || 'read-only mandate active',
      permissionRequestId: null,
    };
  }

  /**
   * Reuses an outstanding request for this exact action instead of stacking
   * one per run, and reports the id so the operator can approve it.
   */
  private async requestPermission(reason: string | undefined): Promise<string | null> {
    if (!this.permissionRequester) {
      return null;
    }
    try {
      const pending = await this.permissionRequester.listPending();
      const outstanding = pending.find(
        (request) => request.executor === COUNCIL_PERMISSION_EXECUTOR && request.kind === COUNCIL_PERMISSION_KIND,
      );
      if (outstanding) {
        return outstanding.id;
      }
      const created = await this.permissionRequester.createRequest({
        executor: COUNCIL_PERMISSION_EXECUTOR,
        kind: COUNCIL_PERMISSION_KIND,
        reason: reason || 'the council needs approval to launch its read-only reviewers',
      });
      return created.id;
    } catch (error: unknown) {
      logger.warn('[ReviewCouncilLiveRunner] permission request failed', error);
      return null;
    }
  }

  private async collectContext(input: ReviewCouncilLiveRequest, workspace: string) {
    if (!this.workspaceContext) {
      return {
        files: [] as Array<Record<string, unknown>>,
        diffText: '',
        collectedFromGit: false,
        attempted: false,
      };
    }
    try {
      const collected = await this.workspaceContext.collect({
        workspace,
        baseRef: input.baseRef ?? null,
        targetRef: input.targetRef ?? null,
      });
      return { ...collected, attempted: true };
    } catch (error: unknown) {
      logger.warn('[ReviewCouncilLiveRunner] workspace context collection failed', error);
      return {
        files: [] as Array<Record<string, unknown>>,
        diffText: '',
        collectedFromGit: false,
        attempted: true,
      };
    }
  }

  private async launchReviewers(
    input: ReviewCouncilLiveRequest,
    plan: ReviewCouncilPlan,
    context: { files: Array<Record<string, unknown>>; diffText: string },
    approvalId: string,
    live: ReviewCouncilLiveReport,
  ): Promise<{ agents: PlaneAgentResult[] }> {
    if (!this.swarmPlane) {
      for (const reviewer of plan.reviewers) {
        live.reviewers.push({
          reviewerId: reviewer.reviewerId,
          label: reviewer.role.label,
          providerId: reviewer.model.providerId,
          modelId: reviewer.model.modelId,
          resolution: reviewer.model.resolution,
          lane: reviewRoleToExecutionLane(reviewer.role),
          parseStatus: 'not-run',
          findingCount: 0,
          detail: 'no swarm scale plane is wired, so no reviewer was launched',
        });
      }
      return { agents: [] };
    }

    const files = context.files
      .map((file) => String((file as { path?: unknown }).path ?? ''))
      .filter(Boolean)
      .slice(0, 40);
    const roster = plan.reviewers.map((reviewer) => ({
      agentId: `council-${reviewer.reviewerId}`,
      lane: reviewRoleToExecutionLane(reviewer.role),
      title: reviewer.role.label,
      instruction: buildReviewerFindingsInstruction({
        objective: input.objective,
        roleLabel: reviewer.role.label,
        diffSummary: context.diffText.slice(0, 4000),
        files,
        blind: !reviewer.receivesIntentBriefing,
      }),
      providerName: reviewer.model.providerId || null,
      modelName: reviewer.model.modelId || null,
    }));

    let snapshot: unknown;
    try {
      snapshot = await this.swarmPlane.launch({
        objective: input.objective,
        agents: roster,
        executionMode: 'llm-live',
        allowMutatingTools: false,
        approvalId,
        maxConcurrency: Math.min(this.maxLiveWorkers, roster.length),
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('[ReviewCouncilLiveRunner] reviewer launch failed', error);
      for (const reviewer of plan.reviewers) {
        live.reviewers.push({
          reviewerId: reviewer.reviewerId,
          label: reviewer.role.label,
          providerId: reviewer.model.providerId,
          modelId: reviewer.model.modelId,
          resolution: reviewer.model.resolution,
          lane: reviewRoleToExecutionLane(reviewer.role),
          parseStatus: 'not-run',
          findingCount: 0,
          detail: `reviewer launch failed: ${message}`.slice(0, MAX_REVIEWER_OUTPUT_CHARS),
        });
      }
      return { agents: [] };
    }

    live.swarmRunId = typeof (snapshot as { runId?: unknown })?.runId === 'string'
      ? String((snapshot as { runId?: string }).runId)
      : null;
    const agents = Array.isArray((snapshot as { agents?: unknown })?.agents)
      ? ((snapshot as { agents: PlaneAgentResult[] }).agents)
      : [];
    return { agents };
  }

  private extractFindings(
    planeAgents: PlaneAgentResult[],
    plan: ReviewCouncilPlan,
    live: ReviewCouncilLiveReport,
  ): { findings: CouncilReviewerFinding[]; receipts: ReviewCouncilReviewerReceipt[] } {
    const findings: CouncilReviewerFinding[] = [];
    const receipts: ReviewCouncilReviewerReceipt[] = [];
    const byReviewerId = new Map(plan.reviewers.map((reviewer) => [reviewer.reviewerId, reviewer]));

    for (const agent of planeAgents) {
      const reviewerId = String(agent.agentId || '').replace(/^council-/, '');
      const reviewer = byReviewerId.get(reviewerId);
      if (!reviewer) {
        continue;
      }
      if (agent.status !== 'completed' || !agent.output) {
        live.reviewers.push(this.reportFor(reviewer, 'not-run', 0,
          `reviewer finished with status ${agent.status}: ${String(agent.error || 'no output')}`.slice(0, MAX_REVIEWER_OUTPUT_CHARS)));
        continue;
      }
      const extraction = this.findingsExtractor({ reviewerId, output: String(agent.output) });
      if (extraction.status === 'findings') {
        findings.push(...extraction.findings);
        live.reviewers.push(this.reportFor(reviewer, 'findings', extraction.findings.length,
          `${extraction.findings.length} finding(s) extracted`));
        continue;
      }
      live.reviewers.push(this.reportFor(
        reviewer,
        extraction.status === 'no-findings' ? 'no-findings' : 'unparseable',
        0,
        extraction.reason,
      ));
    }

    // Reviewers the plane never reported stay visible as not-run.
    const reported = new Set(live.reviewers.map((entry) => entry.reviewerId));
    for (const reviewer of plan.reviewers) {
      if (reported.has(reviewer.reviewerId)) {
        continue;
      }
      live.reviewers.push(this.reportFor(reviewer, 'not-run', 0, 'no reviewer result was reported by the swarm plane'));
    }

    live.findingsFromReviewers = findings.length;
    const executed = live.reviewers.filter((entry) => entry.parseStatus !== 'not-run');
    if (executed.length > 0) {
      receipts.push({
        id: `council-reviewer-executed:${digest(live.reviewers.map((entry) => entry.reviewerId).join(','))}`,
        kind: 'council-reviewer-executed',
        generatedAt: new Date().toISOString(),
        detail: `Council executed ${executed.length} reviewer(s) through the swarm scale plane with ${findings.length} finding(s).`,
        reviewerCount: executed.length,
      });
    }
    return { findings, receipts };
  }

  private withReview(
    input: ReviewCouncilLiveRequest,
    plan: ReviewCouncilPlan,
    rawFindings: CouncilReviewerFinding[],
    live: ReviewCouncilLiveReport,
    extraReceipts: ReviewCouncilReviewerReceipt[],
    context?: { diffText: string; files: Array<Record<string, unknown>> },
  ): ReviewCouncilLiveResult {
    const review = this.reviewService.run({
      objective: input.objective,
      workspace: input.workspace ?? null,
      ...(input.targetRef ? { targetRef: input.targetRef } : {}),
      ...(input.baseRef ? { baseRef: input.baseRef } : {}),
      ...(context?.diffText ? { diffSummary: context.diffText.slice(0, 4000) } : {}),
      ...(context?.files.length ? { files: context.files as never } : {}),
      instructions: [
        'Governed read-only council review.',
        'Findings arrive from independent reviewers; the verifier decides what survives.',
      ],
      rawFindings: rawFindings as never,
      agentPlan: plan.agentPlan,
      metadata: {
        source: 'review-council-live',
        approvalId: live.approvalId,
        collectedFromGit: live.collectedFromGit,
      },
    });

    const reconciliation = reconcileCouncilFindings({
      findings: [
        ...review.findings,
        ...review.verification.needsHumanReviewFindings,
        ...review.verification.discardedFindings,
      ],
      reviewerIdByRoleId: plan.reviewers.reduce<Record<string, string>>((accumulator, reviewer) => {
        accumulator[reviewer.role.id] = reviewer.reviewerId;
        return accumulator;
      }, {}),
      maxDebateRounds: input.maxDebateRounds ?? 1,
    });

    const fix = decideCouncilFixRound({
      round: input.fixRound?.round ?? 1,
      reconciliation,
      previousSurvivingSeverities: input.fixRound?.previousSurvivingSeverities ?? null,
      approvalAvailable: input.fixRound?.approvalAvailable ?? false,
      maxRounds: input.fixRound?.maxRounds ?? null,
    });

    // A council that never ran is not a green verdict. When no reviewer
    // executed, the result says so in the verdict, the fix outcome and the
    // summary, so text and widget cannot disagree.
    const executedCount = live.reviewers.filter((entry) => entry.parseStatus !== 'not-run').length;
    const notReviewed = executedCount === 0;
    const verdict: ReviewCouncilResult['verdict'] = notReviewed
      ? 'not-reviewed'
      : reconciliation.verdict;
    const fixOutcome = notReviewed
      ? {
          action: 'stop' as const,
          reason: live.status === 'approval-required'
            ? `no reviewer ran; operator approval is required (${live.approvalReason ?? 'no active mandate'})`
            : 'no reviewer ran, so the council did not review the change',
          blockingCount: 0,
        }
      : fix;

    const fixBrief = fixOutcome.action === 'request-fixes'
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

    const planned: ReviewCouncilReviewerReceipt = {
      id: `council-planned:${review.reviewId}`,
      kind: 'council-planned',
      generatedAt: new Date().toISOString(),
      detail: `Council planned ${plan.reviewers.length} reviewers; ${plan.blindReviewerIds.length} blind; ${plan.degraded ? 'model resolution degraded' : 'models resolved'}`,
      reviewerCount: plan.reviewers.length,
    };
    const reconciled: ReviewCouncilReviewerReceipt = {
      id: `council-reconciled:${review.reviewId}`,
      kind: 'council-reconciled',
      generatedAt: new Date().toISOString(),
      detail: reconciliation.summary,
      reviewerCount: plan.reviewers.length,
    };

    return {
      reviewId: review.reviewId,
      review,
      plan,
      reconciliation,
      agentPlan: review.agentPlan as never,
      receipts: [planned, reconciled, ...extraReceipts],
      verdict,
      round: input.fixRound?.round ?? 1,
      fix: fixOutcome,
      fixBrief,
      summary: `${review.summary} Council: ${notReviewed ? 'no reviewer ran' : reconciliation.summary} Fix: ${fixOutcome.action} (${fixOutcome.reason})`,
      live,
    };
  }

  private emptyReport(): ReviewCouncilLiveReport {
    return {
      contractVersion: COUNCIL_LIVE_REVIEW_CONTRACT_VERSION,
      status: 'executed',
      approvalId: null,
      approvalReason: null,
      permissionRequestId: null,
      swarmRunId: null,
      // Default is the honest one: nothing was collected because nothing ran.
      contextStatus: 'not-collected',
      collectedFromGit: false,
      contextFileCount: 0,
      reviewers: [],
      findingsFromReviewers: 0,
    };
  }

  private reportFor(
    reviewer: ReviewCouncilPlan['reviewers'][number],
    parseStatus: ReviewCouncilLiveReviewerReport['parseStatus'],
    findingCount: number,
    detail: string,
  ): ReviewCouncilLiveReviewerReport {
    return {
      reviewerId: reviewer.reviewerId,
      label: reviewer.role.label,
      providerId: reviewer.model.providerId,
      modelId: reviewer.model.modelId,
      resolution: reviewer.model.resolution,
      lane: reviewRoleToExecutionLane(reviewer.role),
      parseStatus,
      findingCount,
      detail,
    };
  }
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

export function createCouncilReviewId(): string {
  return `gr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
