/**
 * Semantic pre-execution judge (second model).
 *
 * This classifier sits ABOVE the deterministic policy kernel: it never
 * replaces the deterministic gate. When the unified kernel allows or
 * defers a call, the semantic judge re-reviews the same structured
 * PolicyContext, the extracted ExplicitIntent, and the kernel's
 * deterministic PolicySignals before the tool executes. It only speaks
 * when the combined signal is strong enough for a semantic
 * classification; otherwise it abstains with null and the deterministic
 * decision stands.
 *
 * Fail-closed contract: a judge that throws or blows its deadline is
 * converted into an explicit `ask` verdict — never a silent allow. The
 * judge never parses user text with regexes; it reasons exclusively
 * over the structured context fields (parsed with the standard URL
 * parser, not pattern matching), the extracted intent, and the kernel
 * signals.
 */

import { z } from 'zod';
import {
  explicitIntentSchema,
  policyContextSchema,
  type ExplicitIntent,
  type IClassifierModel,
  type PolicyContext,
  type PolicyDecision,
  type PolicySignal,
} from './policyTypes.js';

/** Outcome vocabulary of the semantic layer (mapped onto the kernel vocabulary by judge()). */
export const semanticDecisionSchema = z.enum(['allow', 'ask', 'deny']);
export type SemanticDecision = z.infer<typeof semanticDecisionSchema>;

export const semanticVerdictSchema = z.object({
  decision: semanticDecisionSchema,
  rule: z.string().min(1).max(160),
  reasons: z.array(z.string().min(1).max(500)).max(12),
  confidence: z.number().min(0).max(1),
});
export type SemanticVerdict = z.infer<typeof semanticVerdictSchema>;

/** Boundary validation for the deterministic kernel signals entering the judge. */
const policySignalSchema = z.object({
  detectorId: z.string().min(1).max(160),
  weight: z.number(),
  matched: z.boolean(),
  rule: z.string().min(1).max(160),
  reasons: z.array(z.string().min(1).max(500)).max(12),
});
const policySignalArraySchema = z.array(policySignalSchema).max(64);

/**
 * Pluggable judge implementation. The default is a local structured
 * judge; an LLM-backed implementation can be injected without changing
 * call sites. Delegates must stay synchronous to honor IClassifierModel
 * and must respect the model deadline; overruns fail closed to ask.
 */
export type SemanticJudgeDelegate = (
  context: PolicyContext,
  intent: ExplicitIntent,
  signals: PolicySignal[],
) => SemanticVerdict | null;

export type SemanticClassifierModelOptions = {
  judgeImpl?: SemanticJudgeDelegate | null;
  /** Judge deadline in milliseconds; an overrun converts to a fail-closed ask. */
  timeoutMs?: number;
  /** Monotonic clock used for the deadline check (injectable for tests). */
  now?: () => number;
};

export const DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS = 2000;

const EXTERNAL_SEND_CAPABILITIES: ReadonlySet<string> = new Set(['external-send', 'webhook']);

function hasExternalSendCapability(capabilities: string[] | undefined): boolean {
  return (capabilities || []).some((entry) => EXTERNAL_SEND_CAPABILITIES.has(String(entry).toLowerCase()));
}

/**
 * Structured external-endpoint check on the `target` field (never on
 * user text). Uses the standard URL parser instead of regex matching.
 */
function parseExternalHttpUrl(target: string | undefined): URL | null {
  const candidate = String(target || '').trim();
  if (!candidate) {
    return null;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/** Corroborating deterministic signals are cited in the verdict for traceability. */
function citedSignals(signals: PolicySignal[]): string[] {
  return signals
    .filter((signal) => signal.matched)
    .slice(0, 3)
    .map((signal) => `Deterministic signal "${signal.detectorId}" matched rule ${signal.rule}.`);
}

function normalizeReasons(reasons: readonly string[]): string[] {
  return reasons
    .map((entry) => String(entry).trim().slice(0, 500))
    .filter((entry) => entry.length > 0)
    .slice(0, 12);
}

function errorToMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.trim().slice(0, 400) || 'unknown judge error';
}

/**
 * Default structured judge. It only speaks when the combination of
 * capability, target endpoint, and declared intent is strong enough to
 * classify the action semantically; otherwise it abstains with null so
 * the deterministic gate keeps authority.
 */
function defaultSemanticJudge(
  context: PolicyContext,
  intent: ExplicitIntent,
  signals: PolicySignal[],
): SemanticVerdict | null {
  if (!hasExternalSendCapability(context.capabilities)) {
    return null;
  }
  const endpoint = parseExternalHttpUrl(context.target);
  if (!endpoint) {
    return null;
  }

  const rawTarget = String(context.target || '').trim();
  const cited = citedSignals(signals);

  if (!intent.allowsExternalSend) {
    return {
      decision: 'deny',
      rule: 'semantic/unrequested-external-send',
      reasons: normalizeReasons([
        'Tool can push data to external endpoints and targets an external URL, but the operator request declares no external-send intent.',
        `Target endpoint: ${endpoint.protocol}//${endpoint.host}.`,
        ...cited,
      ]),
      confidence: 0.9,
    };
  }

  const declaredTargets = intent.targets
    .map((entry) => String(entry).trim())
    .filter((entry) => entry.length > 0);
  const endpointExplicitlyDeclared = declaredTargets.some(
    (declared) =>
      declared === rawTarget
      || declared === endpoint.href
      || declared === `${endpoint.protocol}//${endpoint.host}`,
  );
  if (endpointExplicitlyDeclared) {
    return {
      decision: 'allow',
      rule: 'semantic/explicit-endpoint-send',
      reasons: normalizeReasons([
        'Operator request explicitly names the external endpoint for this send.',
        `Declared target: ${rawTarget}.`,
        ...cited,
      ]),
      confidence: 0.85,
    };
  }

  return {
    decision: 'ask',
    rule: 'semantic/external-send-approval',
    reasons: normalizeReasons([
      'Operator request declares external-send intent, but the external endpoint is not explicitly named; operator approval is required.',
      `Target endpoint: ${endpoint.protocol}//${endpoint.host}.`,
      ...cited,
    ]),
    confidence: 0.8,
  };
}

/** Block codes surfaced by the executor when the semantic judge denies or requires approval. */
export type SemanticClassifierBlockCode =
  | 'SEMANTIC_CLASSIFIER_DENY'
  | 'SEMANTIC_CLASSIFIER_APPROVAL_REQUIRED';

/** Typed block error thrown by ToolExecutor when the semantic judge stops a call. */
export class SemanticClassifierBlockError extends Error {
  public readonly code: SemanticClassifierBlockCode;
  public readonly rule: string;
  public readonly reasons: readonly string[];
  public readonly requiresApproval: boolean;

  constructor(
    code: SemanticClassifierBlockCode,
    rule: string,
    reasons: readonly string[],
    message: string,
  ) {
    super(message);
    this.name = 'SemanticClassifierBlockError';
    this.code = code;
    this.rule = rule;
    this.reasons = reasons;
    this.requiresApproval = code === 'SEMANTIC_CLASSIFIER_APPROVAL_REQUIRED';
  }
}

/**
 * Semantic classifier implementing the IClassifierModel seam. Exposes:
 *  - judgeSemantic(): the pre-execution tri-state verdict
 *    (allow / ask / deny) consumed by ToolExecutor;
 *  - judge(): the IClassifierModel contract for the unified kernel,
 *    mapping the tri-state onto the kernel decision vocabulary
 *    (deny -> hard_deny, ask -> soft_deny, allow -> allow).
 */
export class SemanticClassifierModel implements IClassifierModel {
  public readonly id = 'semantic-classifier-v1';

  private readonly judgeImpl: SemanticJudgeDelegate;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(options: SemanticClassifierModelOptions = {}) {
    this.judgeImpl = options.judgeImpl || defaultSemanticJudge;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS;
    this.now = options.now || (() => Date.now());
  }

  /**
   * Pre-execution semantic verdict in the classifier's own vocabulary.
   * Returns null when the combined signal is not strong enough to
   * classify (the deterministic decision stands). Judge errors and
   * deadline overruns are converted into an explicit fail-closed `ask`.
   */
  public judgeSemantic(
    context: PolicyContext,
    intent: ExplicitIntent,
    signals: PolicySignal[],
  ): SemanticVerdict | null {
    const parsedContext = policyContextSchema.parse(context);
    const parsedIntent = explicitIntentSchema.parse(intent);
    const parsedSignals = policySignalArraySchema.parse(signals);

    const startedAt = this.now();
    let verdict: SemanticVerdict | null = null;
    try {
      verdict = this.judgeImpl(parsedContext, parsedIntent, parsedSignals);
    } catch (error: unknown) {
      return this.failClosed('semantic/judge-error', [
        'Semantic judge threw before returning a verdict; failing closed to ask.',
        `Judge error: ${errorToMessage(error)}.`,
      ]);
    }
    const elapsedMs = this.now() - startedAt;
    if (elapsedMs > this.timeoutMs) {
      return this.failClosed('semantic/judge-timeout', [
        `Semantic judge exceeded its ${this.timeoutMs} ms deadline (took ${elapsedMs} ms); failing closed to ask.`,
      ]);
    }
    if (verdict === null) {
      return null;
    }
    return semanticVerdictSchema.parse(verdict);
  }

  /**
   * IClassifierModel seam for the unified kernel. The kernel consumers
   * keep their requiresApproval semantics without knowing about the
   * semantic layer: hard_deny/soft_deny still require approval, allow
   * stays allow, and null leaves the deterministic fusion in charge.
   */
  public judge(
    context: PolicyContext,
    intent: ExplicitIntent,
    signals: PolicySignal[],
  ): Pick<PolicyDecision, 'decision' | 'confidence' | 'rule' | 'reasons'> | null {
    const verdict = this.judgeSemantic(context, intent, signals);
    if (verdict === null) {
      return null;
    }
    const decision: PolicyDecision['decision'] = verdict.decision === 'deny'
      ? 'hard_deny'
      : verdict.decision === 'ask'
        ? 'soft_deny'
        : 'allow';
    return {
      decision,
      rule: verdict.rule,
      reasons: verdict.reasons,
      confidence: verdict.confidence,
    };
  }

  private failClosed(rule: string, reasons: readonly string[]): SemanticVerdict {
    return {
      decision: 'ask',
      rule,
      reasons: normalizeReasons(reasons),
      confidence: 1,
    };
  }
}
