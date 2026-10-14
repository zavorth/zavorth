/**
 * Deterministic risk governor for free-text approval decisions.
 *
 * The governor is the single fail-closed authority that decides whether a
 * semantically inferred approval decision may act: no LLM, no heuristics,
 * only fixed rules evaluated over the inferred intent, the pending
 * approval's risk level and the inference confidence.
 *
 * Rules (deterministic, language-agnostic):
 * - LOW/MEDIUM risk: free-text inference may act only at confidence >= 0.85
 *   and always clamps the granted scope to a single-use 'once'.
 * - HIGH/CRITICAL risk: free-text inference is forbidden outright; only
 *   structured surfaces (button taps or explicit /approve commands) decide.
 * - 'session'/'always' scopes are never granted through free-text inference.
 * - REJECT is always allowed at any risk level and confidence: denying is
 *   the safe direction and grants no scope.
 * - INQUIRY and UNKNOWN intents never become decisions: the pending menu
 *   stays live for the structured clarification flow.
 */

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ApprovalIntent = 'APPROVE' | 'REJECT' | 'INQUIRY' | 'UNKNOWN';

export interface RiskGovernorDecision {
  allowed: boolean;
  requiredScope: 'once' | null;
  reason: string;
}

export interface RiskGovernorEvaluationInput {
  riskLevel: RiskLevel;
  proposedIntent: ApprovalIntent;
  confidence: number;
  proposedScope: 'once' | 'session' | 'always' | null;
}

export interface IRiskGovernor {
  evaluate(params: RiskGovernorEvaluationInput): RiskGovernorDecision;
}

/** Free-text inference may only act at or above this confidence. */
const FREE_TEXT_MIN_CONFIDENCE = 0.85;

/** Risk levels where free-text inference may act at all. */
const FREE_TEXT_RISK_LEVELS: ReadonlySet<RiskLevel> = new Set<RiskLevel>(['LOW', 'MEDIUM']);

const INQUIRY_REASON =
  'Free-text inquiry is not a decision; the pending menu stays live and the agent answers the question.';
const UNKNOWN_REASON =
  'Free-text intent could not be resolved; the pending menu stays live and a structured clarification is requested.';
const ALLOWED_REASON = "Free-text decision accepted with scope clamped to 'once'.";
const REJECT_REASON =
  'Free-text rejection is always allowed: denying is the safe direction and grants no scope.';

export class RiskGovernor implements IRiskGovernor {
  public evaluate(params: RiskGovernorEvaluationInput): RiskGovernorDecision {
    const intent = normalizeIntent(params?.proposedIntent);
    if (intent === 'INQUIRY') {
      return { allowed: false, requiredScope: null, reason: INQUIRY_REASON };
    }
    if (intent === 'UNKNOWN') {
      return { allowed: false, requiredScope: null, reason: UNKNOWN_REASON };
    }
    if (intent === 'REJECT') {
      // Denying is always safe: a free-text rejection executes at any risk
      // level and confidence and never grants scope.
      return { allowed: true, requiredScope: null, reason: REJECT_REASON };
    }

    // Unknown risk is treated fail-closed as CRITICAL: inference must never
    // act on a pending approval whose risk was not recorded.
    const riskLevel = normalizeRiskLevel(params?.riskLevel);
    if (!FREE_TEXT_RISK_LEVELS.has(riskLevel)) {
      return {
        allowed: false,
        requiredScope: null,
        reason:
          `${riskLevel}-risk approvals never accept free-text inference; ` +
          'confirm through the approval button or an explicit /approve command.',
      };
    }

    const confidence = normalizeConfidence(params?.confidence);
    if (confidence < FREE_TEXT_MIN_CONFIDENCE) {
      return {
        allowed: false,
        requiredScope: null,
        reason:
          `Free-text confidence ${confidence.toFixed(2)} is below the required ` +
          `${FREE_TEXT_MIN_CONFIDENCE.toFixed(2)}; the pending menu stays live.`,
      };
    }

    // 'session'/'always' are never granted through inference: every accepted
    // free-text decision executes with single-use scope, whatever was proposed.
    return { allowed: true, requiredScope: 'once', reason: ALLOWED_REASON };
  }
}

function normalizeRiskLevel(value: unknown): RiskLevel {
  const normalized = String(value ?? '')
    .trim()
    .toUpperCase();
  if (normalized === 'LOW' || normalized === 'MEDIUM' || normalized === 'HIGH' || normalized === 'CRITICAL') {
    return normalized;
  }
  return 'CRITICAL';
}

function normalizeIntent(value: unknown): ApprovalIntent {
  const normalized = String(value ?? '')
    .trim()
    .toUpperCase();
  if (normalized === 'APPROVE' || normalized === 'REJECT' || normalized === 'INQUIRY' || normalized === 'UNKNOWN') {
    return normalized;
  }
  return 'UNKNOWN';
}

function normalizeConfidence(value: unknown): number {
  const confidence = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(confidence) ? confidence : 0;
}
