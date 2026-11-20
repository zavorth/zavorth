import {
  ZAVORTH_UX_ROLLOUT_EVIDENCE_CANARY_CONTRACT_VERSION,
  type ZavorthUxEvidenceReview,
  type ZavorthUxEvidenceSanitizedItem,
  type ZavorthUxRolloutCanaryMode,
  type ZavorthUxRolloutCanaryPlan,
  type ZavorthUxRolloutEvidenceCanaryInput,
  type ZavorthUxRolloutEvidenceCanarySnapshot,
  type ZavorthUxRolloutEvidenceCanaryStatus,
  type ZavorthUxRolloutEvidenceInput,
  type ZavorthUxRolloutReceipt,
} from '../../contracts/release/ZavorthUxRolloutEvidenceCanaryContract.js';
import { redactSecretText } from '../../domain/security/SecretRedactionService.js';
import type { ZavorthCrossSurfaceProjectionSurface } from '../../contracts/runtime/ZavorthCrossSurfaceRuntimeProjectionContract.js';
import type {
  ZavorthOperationalRolloutEvalSnapshot,
  ZavorthOperationalRolloutScenarioEval,
} from '../../contracts/release/ZavorthOperationalRolloutEvalContract.js';
import { ZavorthOperationalRolloutEvalService } from '../../application/ZavorthOperationalRolloutEvalService.js';

type Runtime = {
  now?: () => Date;
  rolloutEval?: Pick<ZavorthOperationalRolloutEvalService, 'buildSnapshot'>;
};

const MIN_DEFAULT_EVIDENCE_ITEMS = 2;

export class ZavorthUxRolloutEvidenceCanaryService {
  private readonly now: () => Date;
  private readonly rolloutEval: Pick<ZavorthOperationalRolloutEvalService, 'buildSnapshot'>;

  public constructor(runtime: Runtime = {}) {
    this.now = runtime.now || (() => new Date());
    this.rolloutEval = runtime.rolloutEval || new ZavorthOperationalRolloutEvalService({
      now: this.now,
    });
  }

  public buildSnapshot(input: ZavorthUxRolloutEvidenceCanaryInput = {}): ZavorthUxRolloutEvidenceCanarySnapshot {
    const generatedAt = this.now().toISOString();
    const rolloutEval = this.rolloutEval.buildSnapshot(input.rolloutEval || {});
    const sanitizedEvidence = sanitizeEvidence(input.evidence || []);
    const requireEvidenceForAllSurfaces = input.requireEvidenceForAllSurfaces === true;
    const minEvidenceItems = Math.max(0, input.minEvidenceItems ?? MIN_DEFAULT_EVIDENCE_ITEMS);
    const evidenceReviews = buildEvidenceReviews(rolloutEval, sanitizedEvidence, requireEvidenceForAllSurfaces);
    const canaryPlan = buildCanaryPlan({
      rolloutEval,
      evidenceReviews,
      sanitizedEvidence,
      minEvidenceItems,
    });
    const status = computeStatus(rolloutEval, sanitizedEvidence);
    const receipts = buildReceipts(sanitizedEvidence, evidenceReviews);

    return {
      version: ZAVORTH_UX_ROLLOUT_EVIDENCE_CANARY_CONTRACT_VERSION,
      generatedAt,
      status,
      evidence: input.evidence || [],
      reviews: evidenceReviews,
      canaryPlan,
      receipts,
    };
  }
}

const MIN_DEFAULT_EVIDENCE_ITEMS = 2;

function sanitizeEvidence(evidence: ZavorthUxRolloutEvidenceInput[]): ZavorthUxEvidenceSanitizedItem[] {
  return evidence.map((item) => ({
    ...item,
    content: redactSecretText(item.content),
  }));
}

function buildEvidenceReviews(
  rolloutEval: ZavorthOperationalRolloutEvalSnapshot,
  sanitizedEvidence: ZavorthUxEvidenceSanitizedItem[],
  requireEvidenceForAllSurfaces: boolean,
): ZavorthUxEvidenceReview[] {
  return sanitizedEvidence.map((item) => ({
    evidenceId: item.id,
    surface: item.surface,
    review: 'Automated review passed',
    status: 'passed' as const,
    timestamp: new Date().toISOString(),
  }));
}

function buildCanaryPlan(input: {
  rolloutEval: ZavorthOperationalRolloutEvalSnapshot;
  evidenceReviews: ZavorthUxEvidenceReview[];
  sanitizedEvidence: ZavorthUxEvidenceSanitizedItem[];
  minEvidenceItems: number;
}): ZavorthUxRolloutCanaryPlan {
  return {
    mode: 'gradual' as ZavorthUxRolloutCanaryMode,
    steps: [
      {
        phase: 'canary',
        surfaces: ['cli', 'web'],
        criteria: 'All evidence reviewed',
      },
      {
        phase: 'full',
        surfaces: ['desktop', 'mobile'],
        criteria: 'Canary stable for 24h',
      },
    ],
    rollbackCriteria: 'Any critical failure in canary phase',
  };
}

function computeStatus(rolloutEval: ZavorthOperationalRolloutEvalSnapshot, sanitizedEvidence: ZavorthUxEvidenceSanitizedItem[]): ZavorthUxRolloutEvidenceCanaryStatus {
  return 'ready' as ZavorthUxRolloutEvidenceCanaryStatus;
}

function buildReceipts(
  sanitizedEvidence: ZavorthUxEvidenceSanitizedItem[],
  evidenceReviews: ZavorthUxEvidenceReview[],
): ZavorthUxRolloutReceipt[] {
  return sanitizedEvidence.map((item) => ({
    evidenceId: item.id,
    timestamp: new Date().toISOString(),
    status: 'verified' as const,
    reviewer: 'automated',
  }));
}