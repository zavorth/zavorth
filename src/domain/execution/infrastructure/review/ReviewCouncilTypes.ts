import type {
  GovernedReviewAgentRole,
  GovernedReviewResult,
  GovernedReviewSeverity,
  GovernedReviewVerifiedFinding,
} from './GovernedReviewTypes.js';

export type ReviewCouncilLens = string;

export type ReviewCouncilModelResolution =
  | 'llm-resolved'
  | 'operator-pinned'
  | 'default'
  | 'unresolved';

export type ReviewCouncilModelAssignment = {
  providerId: string;
  modelId: string;
  modelName: string;
  resolution: ReviewCouncilModelResolution;
  reducedIndependence: boolean;
};

export type ReviewCouncilConfig = {
  /** Model references resolved by the assistant or pinned by the operator, keyed by reviewer id. */
  resolvedModels?: Record<string, { providerId: string; modelId: string } | null> | null;
  pinnedModelIds?: string[] | null;
  author?: string | null;
  /** Model the runtime is configured to use; preferred over the catalog default. */
  preferredDefault?: { providerId: string; modelId: string } | null;
};

export type ReviewCouncilCatalogModel = {
  id: string;
  name?: string;
  reasoning: boolean;
};

export type ReviewCouncilCatalogProvider = {
  id: string;
  models: ReviewCouncilCatalogModel[];
};

export type ReviewCouncilModelCatalog = {
  listProviders(): ReviewCouncilCatalogProvider[];
};

export type ReviewCouncilReviewer = {
  role: GovernedReviewAgentRole;
  reviewerId: string;
  receivesIntentBriefing: boolean;
  model: ReviewCouncilModelAssignment;
};

export type ReviewCouncilPlan = {
  reviewers: ReviewCouncilReviewer[];
  agentPlan: GovernedReviewAgentRole[];
  blindReviewerIds: string[];
  assignments: Record<string, ReviewCouncilModelAssignment>;
  reducedIndependenceNotes: string[];
  degraded: boolean;
};

export type ReviewCouncilChallengeReason =
  | 'verifier-doubt'
  | 'cross-reviewer-conflict';

export type ReviewCouncilChallenge = {
  findingId: string;
  challengedRoleId: string;
  reviewerId: string;
  reason: ReviewCouncilChallengeReason;
  counterEvidence: string;
  challenge: string;
};

export type ReviewCouncilFindingGroup = {
  id: string;
  file: string | null;
  line: number | null;
  title: string;
  severity: GovernedReviewSeverity;
  confidence: number;
  reviewerIds: string[];
  agreementCount: number;
  findings: GovernedReviewVerifiedFinding[];
};

export type ReviewCouncilDismissedFinding = {
  findingId: string;
  title: string;
  reviewerId: string | null;
  reason: string;
};

export type ReviewCouncilReconciliation = {
  groups: ReviewCouncilFindingGroup[];
  challenges: ReviewCouncilChallenge[];
  dismissed: ReviewCouncilDismissedFinding[];
  survivingSeverities: GovernedReviewSeverity[];
  verdict: 'approved' | 'revise';
  maxDebateRounds: number;
  summary: string;
};

export type ReviewCouncilFixRound = {
  round: number;
  previousSurvivingSeverities: GovernedReviewSeverity[] | null;
  approvalAvailable: boolean;
  maxRounds?: number | null;
};

export type ReviewCouncilFixItem = {
  reviewerId: string;
  findingId: string;
  file: string | null;
  line: number | null;
  severity: GovernedReviewSeverity;
  title: string;
  recommendation: string;
};

export type ReviewCouncilFixOutcome =
  | { action: 'request-fixes'; reason: string; blockingCount: number }
  | { action: 'stop'; reason: string; blockingCount: number }
  | { action: 'complete'; reason: string; blockingCount: number };

export type ReviewCouncilResult = {
  reviewId: string;
  review: GovernedReviewResult;
  plan: ReviewCouncilPlan;
  reconciliation: ReviewCouncilReconciliation;
  agentPlan: GovernedReviewAgentRole[];
  receipts: ReviewCouncilReviewerReceipt[];
  /**
   * 'not-reviewed' means no reviewer ran: the council never examined the
   * change. It is not a green verdict and must never be rendered as one.
   */
  verdict: 'approved' | 'revise' | 'not-reviewed';
  round: number;
  fix: ReviewCouncilFixOutcome;
  /** Structured fix instructions handed to whoever applies fixes; empty when nothing survives. */
  fixBrief: ReviewCouncilFixItem[];
  summary: string;
};

export type ReviewCouncilReviewerReceipt = {
  id: string;
  kind: 'council-planned' | 'council-reconciled' | 'council-reviewer-executed';
  generatedAt: string;
  detail: string;
  reviewerCount: number;
};
