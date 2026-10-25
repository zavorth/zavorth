import type {
  GovernedReviewAgentRole,
  GovernedReviewResult,
  GovernedReviewSeverity,
  GovernedReviewVerifiedFinding,
} from './GovernedReviewTypes.js';

export type ReviewCouncilLens =
  | 'correctness'
  | 'security'
  | 'regression'
  | 'policy'
  | 'robustness';

export type ReviewCouncilModelResolution =
  | 'role-pin'
  | 'council-pin'
  | 'automatic';

export type ReviewCouncilModelAssignment = {
  providerId: string;
  modelId: string;
  modelName: string;
  resolution: ReviewCouncilModelResolution;
  reasoningCapable: boolean;
  reducedIndependence: boolean;
};

/**
 * A model preference is what a person actually types: a model hint, with or
 * without the provider, matched against catalog ids and display names, or an
 * explicit automatic request. Plain strings are shorthand for a model hint.
 */
export type ReviewCouncilModelPreference =
  | { kind: 'auto' }
  | { kind: 'model'; model: string };

export type ReviewCouncilModelPreferenceInput =
  | ReviewCouncilModelPreference
  | string
  | null
  | undefined;

export type ReviewCouncilConfig = {
  council?: ReviewCouncilModelPreferenceInput;
  roles?: Partial<Record<ReviewCouncilLens, ReviewCouncilModelPreferenceInput>> | null;
  author?: string | null;
  authorModel?: string | null;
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
  lens: ReviewCouncilLens;
  receivesIntentBriefing: boolean;
  model: ReviewCouncilModelAssignment;
};

export type ReviewCouncilUnavailablePin = {
  scope: ReviewCouncilLens | 'council';
  pin: string;
  reason: string;
};

export type ReviewCouncilPlan = {
  reviewers: ReviewCouncilReviewer[];
  agentPlan: GovernedReviewAgentRole[];
  blindReviewerIds: string[];
  unavailablePins: ReviewCouncilUnavailablePin[];
  resolutionNotes: string[];
  independenceNotes: string[];
  degraded: boolean;
};

export type ReviewCouncilChallengeReason =
  | 'verifier-doubt'
  | 'cross-lens-conflict';

export type ReviewCouncilChallenge = {
  findingId: string;
  challengedRoleId: string;
  lens: ReviewCouncilLens;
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
  lenses: ReviewCouncilLens[];
  agreementCount: number;
  findings: GovernedReviewVerifiedFinding[];
};

export type ReviewCouncilDismissedFinding = {
  findingId: string;
  title: string;
  lens: ReviewCouncilLens | null;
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
  verdict: 'approved' | 'revise';
  round: number;
  fix: ReviewCouncilFixOutcome;
  summary: string;
};

export type ReviewCouncilReviewerReceipt = {
  id: string;
  kind: 'council-planned' | 'council-reconciled';
  generatedAt: string;
  detail: string;
  reviewerCount: number;
};
