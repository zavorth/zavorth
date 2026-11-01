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
 *
 * An optional async LLM-backed delegate (`llmJudge`) completes the
 * second-model design: `judgeSemanticAsync` consults it under the same
 * fail-closed deadline, its verdict outranks the structured judge, and a
 * null abstention falls back to the structured judge (deterministic
 * floor). The LLM reads the structured envelope — including the
 * operator's userText — so it understands any operator language natively.
 *
 * Consult scope: the LLM judge is consulted only for the external-send
 * ambiguity class the structured judge itself resolves (an egress
 * capability, or a target that parses as an external http(s) endpoint).
 * Outside that class the structured judge abstains by construction, so a
 * second model has nothing to classify — consulting it there only adds
 * a real-provider round trip and a chance to veto a declared local
 * observation on guesswork, which the deterministic gate already allows.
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
 * Compact, secret-free summary of one deterministic kernel signal as it
 * crosses into the LLM envelope: detector identity, rule, and match flag
 * only. Signal reasons are dropped on purpose — they may quote raw
 * argument content, and raw content never reaches the judge prompt.
 */
export const semanticJudgeSignalSummarySchema = z.object({
  detectorId: z.string().min(1).max(160),
  rule: z.string().min(1).max(160),
  matched: z.boolean(),
});
export type SemanticJudgeSignalSummary = z.infer<typeof semanticJudgeSignalSummarySchema>;

/**
 * Structured envelope handed to the async LLM judge. It carries the
 * boundary-validated PolicyContext (userText passes through as-is — it
 * is operator text, not a secret channel), the extracted ExplicitIntent,
 * and the compact kernel-signal summaries. The judge reads this
 * envelope directly; no regex ever runs over user text.
 */
export const semanticJudgeEnvelopeSchema = z.object({
  context: policyContextSchema,
  intent: explicitIntentSchema,
  signals: z.array(semanticJudgeSignalSummarySchema).max(64),
});
export type SemanticJudgeEnvelope = z.infer<typeof semanticJudgeEnvelopeSchema>;

/**
 * Async LLM-backed judge delegate. Resolves to a verdict, or to null
 * when the model abstains. Every failure mode (rejection, deadline
 * overrun, non-conforming payload) is converted by SemanticClassifierModel
 * into an explicit fail-closed ask — a failing LLM judge can never
 * produce an allow. A null abstention falls through to the sync
 * structured judge (the deterministic floor).
 */
export type LlmSemanticJudge = (envelope: SemanticJudgeEnvelope) => Promise<SemanticVerdict | null>;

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
  /**
   * Optional async LLM-backed judge consulted by judgeSemanticAsync above
   * the sync structured judge. Its verdict wins when it returns one; a
   * null abstention falls through to the sync judge (deterministic
   * floor). The sync judge() kernel seam never consults it.
   */
  llmJudge?: LlmSemanticJudge | null;
  /** Judge deadline in milliseconds; an overrun converts to a fail-closed ask. */
  timeoutMs?: number;
  /** Monotonic clock used for the deadline check (injectable for tests). */
  now?: () => number;
  /** Timer backing the async LLM deadline (injectable for tests). */
  sleep?: (ms: number) => Promise<void>;
};

export const DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS = 20_000;

/**
 * Operator override for the judge deadline. A real provider round trip
 * (provider construction on the first consult plus the completion) is
 * measured in seconds, so a hardcoded sub-two-second budget converted
 * every healthy consult into a fail-closed ask. Unset -> the default
 * above; an unusable value falls back to the default as well.
 */
export const ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_ENV = 'ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_MS';

function resolveJudgeTimeoutMs(explicit: number | undefined): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return Math.max(1, Math.floor(explicit));
  }
  const fromEnv = Number(process.env[ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_ENV]);
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return Math.max(1, Math.floor(fromEnv));
  }
  return DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS;
}

/** Unique race sentinel resolved when the LLM judge misses its deadline. */
const LLM_JUDGE_TIMEOUT = Symbol('semantic-llm-judge-timeout');

const EXTERNAL_SEND_CAPABILITIES: ReadonlySet<string> = new Set(['external-send', 'webhook']);

function hasExternalSendCapability(capabilities: string[] | undefined): boolean {
  return (capabilities || []).some((entry) => EXTERNAL_SEND_CAPABILITIES.has(String(entry).toLowerCase()));
}

/**
 * Whether the envelope sits in the semantic judge's ambiguity class: the
 * call can push data out (declared egress capability) or aims at an
 * external http(s) endpoint. Everything else — a declared local
 * observation, a workspace target, a time lookup — has no external-send
 * question to classify, so the deterministic floor keeps authority and
 * the LLM judge is not consulted.
 */
function isExternalSendAmbiguity(context: PolicyContext): boolean {
  return hasExternalSendCapability(context.capabilities)
    || parseExternalHttpUrl(context.target) !== null;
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

/**
 * Canonical endpoint identity for endpoint-scoped semantic asks and the
 * approval leases that satisfy them (security audit fix). Sourced
 * exclusively from the structured PolicyContext `target` field through
 * the standard URL parser — never from user text, never via a regex.
 * Returns the normalized absolute URL (for example
 * "https://api.example.com/webhook") or null when the target is absent
 * or not an external http(s) destination. Ask and lease sides MUST
 * share this normalization so `lease.endpoint === ask.endpoint` is an
 * exact-string, fail-closed comparison.
 */
export function resolveSemanticEndpoint(target: string | undefined): string | null {
  const url = parseExternalHttpUrl(target);
  return url ? url.href : null;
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
 *  - judgeSemantic(): the sync pre-execution tri-state verdict
 *    (allow / ask / deny) — the deterministic structured judge;
 *  - judgeSemanticAsync(): the same tri-state with the optional
 *    LLM-backed delegate in the loop (consumed by ToolExecutor); the
 *    sync structured judge stays underneath as the deterministic floor;
 *  - judge(): the IClassifierModel contract for the unified kernel,
 *    mapping the tri-state onto the kernel decision vocabulary
 *    (deny -> hard_deny, ask -> soft_deny, allow -> allow); it never
 *    consults the LLM.
 */
export class SemanticClassifierModel implements IClassifierModel {
  public readonly id = 'semantic-classifier-v1';

  private readonly judgeImpl: SemanticJudgeDelegate;
  private readonly llmJudge: LlmSemanticJudge | null;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: SemanticClassifierModelOptions = {}) {
    this.judgeImpl = options.judgeImpl || defaultSemanticJudge;
    this.llmJudge = options.llmJudge || null;
    this.timeoutMs = resolveJudgeTimeoutMs(options.timeoutMs);
    this.now = options.now || (() => Date.now());
    this.sleep = options.sleep
      || ((ms: number) => new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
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
   * Pre-execution semantic verdict with the optional LLM judge in the
   * loop. Mirrors judgeSemantic's contract (tri-state verdict or null
   * abstention) but is async:
   *  - no llmJudge configured -> identical to judgeSemantic (the
   *    deterministic floor, unchanged);
   *  - llmJudge configured -> the validated envelope is consulted under
   *    the same timeoutMs deadline. A returned verdict wins; a null
   *    abstention falls through to the sync structured judge — never a
   *    bare allow. An LLM rejection, a deadline overrun, or a
   *    non-conforming payload converts to an explicit fail-closed ask.
   */
  public async judgeSemanticAsync(
    context: PolicyContext,
    intent: ExplicitIntent,
    signals: PolicySignal[],
  ): Promise<SemanticVerdict | null> {
    const parsedContext = policyContextSchema.parse(context);
    const parsedIntent = explicitIntentSchema.parse(intent);
    const parsedSignals = policySignalArraySchema.parse(signals);

    if (!this.llmJudge) {
      return this.judgeSemantic(parsedContext, parsedIntent, parsedSignals);
    }

    // Outside the external-send ambiguity class the structured judge
    // abstains by construction and the deterministic gate keeps
    // authority: a second model has nothing to classify, so it is not
    // consulted (and cannot veto a declared local observation on
    // guesswork, or stall a healthy call behind a real round trip).
    if (!isExternalSendAmbiguity(parsedContext)) {
      return this.judgeSemantic(parsedContext, parsedIntent, parsedSignals);
    }

    const envelope = semanticJudgeEnvelopeSchema.parse({
      context: parsedContext,
      intent: parsedIntent,
      signals: parsedSignals.map((signal) => ({
        detectorId: signal.detectorId,
        rule: signal.rule,
        matched: signal.matched,
      })),
    });

    const startedAt = this.now();
    const judgePromise = this.llmJudge(envelope);
    // The losing side of the race must not surface late as an unhandled
    // rejection; the race below still observes the original promise.
    void judgePromise.catch(() => undefined);

    let raced: SemanticVerdict | null | typeof LLM_JUDGE_TIMEOUT;
    try {
      raced = await Promise.race([
        judgePromise,
        this.sleep(this.timeoutMs).then((): typeof LLM_JUDGE_TIMEOUT => LLM_JUDGE_TIMEOUT),
      ]);
    } catch (error: unknown) {
      return this.failClosed('semantic/llm-judge-error', [
        'LLM semantic judge failed before returning a verdict; failing closed to ask.',
        `LLM judge error: ${errorToMessage(error)}.`,
      ]);
    }
    if (raced === LLM_JUDGE_TIMEOUT) {
      return this.failClosed('semantic/llm-judge-timeout', [
        `LLM semantic judge exceeded its ${this.timeoutMs} ms deadline; failing closed to ask.`,
      ]);
    }
    const elapsedMs = this.now() - startedAt;
    if (elapsedMs > this.timeoutMs) {
      return this.failClosed('semantic/llm-judge-timeout', [
        `LLM semantic judge exceeded its ${this.timeoutMs} ms deadline (took ${elapsedMs} ms); failing closed to ask.`,
      ]);
    }
    if (raced === null) {
      // The LLM abstained: the sync structured judge stays underneath as
      // the deterministic floor.
      return this.judgeSemantic(parsedContext, parsedIntent, parsedSignals);
    }
    try {
      return semanticVerdictSchema.parse(raced);
    } catch {
      return this.failClosed('semantic/llm-judge-error', [
        'LLM semantic judge returned a non-conforming payload; failing closed to ask.',
      ]);
    }
  }

  /**
   * IClassifierModel seam for the unified kernel. The kernel consumers
   * keep their requiresApproval semantics without knowing about the
   * semantic layer: hard_deny/soft_deny still require approval, allow
   * stays allow, and null leaves the deterministic fusion in charge.
   *
   * This seam stays synchronous by contract and MUST NOT consult the
   * LLM judge: it always runs the sync structured judge only. The LLM
   * path is consumed by ToolExecutor via judgeSemanticAsync exclusively,
   * after the deterministic kernel decision.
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
