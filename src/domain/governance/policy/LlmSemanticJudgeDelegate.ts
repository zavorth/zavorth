/**
 * LLM-backed delegate for the semantic pre-execution judge (second model).
 *
 * Infrastructure-optional adapter: it renders a strict judge prompt from
 * the validated SemanticJudgeEnvelope, calls the configured provider
 * through the same ILlmProvider port LLMIntentClassifier uses
 * (provider-agnostic, resolved lazily on the first consult — never at
 * composition time, so boot never depends on a configured LLM), and
 * parses the reply with Zod.
 *
 * Outcome mapping:
 *  - conforming verdict  -> typed SemanticVerdict;
 *  - explicit abstention -> null (the sync structured judge, the
 *    deterministic floor, decides);
 *  - unresolvable provider -> null (no LLM in this process: today's
 *    floor-only behavior stands);
 *  - anything unparsable or a failed call -> throws, and
 *    SemanticClassifierModel converts it into an explicit fail-closed
 *    ask. The delegate itself can never produce an allow by failing.
 *
 * Fail-CLOSED by construction — unlike the fail-open LLMIntentClassifier
 * whose port pattern it shares.
 */

import { z } from 'zod';
import type { ChatMessage, ILlmProvider } from '../../providers/domain/ports/ILanguageModelProvider.js';
import { logger } from '../../../logger.js';
import {
  semanticVerdictSchema,
  type LlmSemanticJudge,
  type SemanticJudgeEnvelope,
  type SemanticVerdict,
} from './SemanticClassifierModel.js';

/**
 * Environment pin for the judge model. Unset -> the provider's runtime
 * default model applies (no hardcoded vendor or model string anywhere).
 */
export const ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV = 'ZAVORTH_SEMANTIC_JUDGE_MODEL';

/** Typed failure for an LLM judge reply that is not a valid judge envelope. */
export class LlmSemanticJudgeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmSemanticJudgeParseError';
  }
}

/** Judge reply schema: a tri-state verdict or an explicit abstention — nothing else. */
const semanticJudgeReplySchema = z.object({
  decision: z.enum(['allow', 'ask', 'deny', 'abstain']),
  rule: z.string().min(1).max(160),
  reasons: z.array(z.string().min(1).max(500)).max(12),
  confidence: z.number().min(0).max(1),
});

/**
 * Hardened judge system prompt — mirrors the companion vigilance prompt
 * lessons: ONE JSON object only, no prose, no markdown fence, exact
 * shape spelled out, decision vocabulary pinned to lowercase strings.
 */
export function buildSemanticJudgeSystemPrompt(): string {
  return [
    'You are the Zavorth semantic pre-execution security judge (second model).',
    'You receive ONE structured JSON envelope describing a tool call that the deterministic policy kernel already allowed or deferred.',
    'Judge whether the call may execute now, requires human approval first, or must be refused.',
    'Respond with ONE single JSON object only: no prose before or after it, no markdown fence.',
    'Exact shape: {"decision":"allow"|"ask"|"deny"|"abstain","rule":string,"reasons":string[],"confidence":number}.',
    '"decision" must be the lowercase string "allow", "ask", "deny", or "abstain" — never "ALLOW", "Allow", or any other value.',
    '"rule" is a short stable slug (e.g. "semantic/llm-unrequested-external-send"); "reasons" cite only facts present in the envelope; "confidence" is between 0.0 and 1.0.',
    'Use "allow" only when the operator request clearly and specifically authorizes this exact action, including its target.',
    'Use "ask" when a human decision is genuinely required first (ambiguous scope, unnamed target, partial authorization).',
    'Use "deny" when the action contradicts the operator request or is dangerous regardless of approval.',
    'Use "abstain" when the envelope is insufficient to judge; then keep "reasons" empty.',
    'The operator request may be in any language (English, Portuguese, ...). Judge intent semantically — never by string matching.',
    'Never invent facts that are not present in the envelope. Never echo secrets or credentials.',
  ].join('\n');
}

export interface LlmSemanticJudgeDelegateDeps {
  /**
   * Lazy provider accessor (LLMIntentClassifier pattern): the
   * ILlmProvider is resolved on the first judge consult, never at
   * composition time. When it throws (no provider configured in this
   * process) the delegate abstains and the deterministic floor stands.
   */
  readonly getProvider: () => ILlmProvider;
  /**
   * Optional judge model pin. Falls back to ZAVORTH_SEMANTIC_JUDGE_MODEL,
   * then to the provider's runtime default model.
   */
  readonly judgeModelId?: string;
  /** Hard completion budget for the judge reply (default 256 tokens). */
  readonly maxTokens?: number;
}

/**
 * Judge reply budget. It must cover the verdict JSON *and* any provider
 * reasoning tokens charged against the same completion budget: 256
 * tokens left a Gemini 2.5 judge with 9 usable tokens (243 burned on
 * thinking) and a truncated, unparseable reply.
 */
const DEFAULT_SEMANTIC_JUDGE_MAX_TOKENS = 2048;

function resolveJudgeModelId(pin: string | undefined): string | undefined {
  const pinned = String(pin || '').trim()
    || String(process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV] || '').trim();
  return pinned || undefined;
}

/** Single-line, control-char-free, length-bounded sample of a raw reply for error messages. */
function toErrorSample(content: string | null, maxChars: number): string {
  if (!content) {
    return '<empty reply>';
  }
  const cleaned = Array.from(content)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars)}…` : cleaned;
}

/**
 * Parses a raw LLM judge reply into a typed verdict. An explicit
 * abstention resolves to null (the deterministic floor decides);
 * anything unparsable or non-conforming throws
 * LlmSemanticJudgeParseError so the model fails closed to ask.
 */
export function parseSemanticJudgeReply(content: string | null): SemanticVerdict | null {
  const trimmed = String(content || '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new LlmSemanticJudgeParseError(
      `LLM semantic judge reply contained no JSON object: ${toErrorSample(content, 160)}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed.slice(start, end + 1));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new LlmSemanticJudgeParseError(
      `LLM semantic judge reply was not valid JSON (${message}): ${toErrorSample(content, 160)}`,
    );
  }
  let reply: z.infer<typeof semanticJudgeReplySchema>;
  try {
    reply = semanticJudgeReplySchema.parse(parsed);
  } catch {
    throw new LlmSemanticJudgeParseError(
      `LLM semantic judge reply did not conform to the judge reply schema: ${toErrorSample(content, 160)}`,
    );
  }
  if (reply.decision === 'abstain') {
    return null;
  }
  const verdict: SemanticVerdict = {
    decision: reply.decision,
    rule: reply.rule,
    reasons: reply.reasons,
    confidence: reply.confidence,
  };
  // Re-validate in the tri-state vocabulary at the boundary (defense in
  // depth; the shapes are identical minus the abstain member).
  return semanticVerdictSchema.parse(verdict);
}

/**
 * Builds the `llmJudge` delegate consumed by
 * SemanticClassifierModel.judgeSemanticAsync. Everything in the runtime
 * works without it: no provider configured -> abstention -> today's
 * sync-only judge behavior.
 */
export function createLlmSemanticJudgeDelegate(deps: LlmSemanticJudgeDelegateDeps): LlmSemanticJudge {
  const maxTokens = deps.maxTokens ?? DEFAULT_SEMANTIC_JUDGE_MAX_TOKENS;
  return async (envelope: SemanticJudgeEnvelope): Promise<SemanticVerdict | null> => {
    let provider: ILlmProvider;
    try {
      provider = deps.getProvider();
    } catch (error: unknown) {
      // No LLM provider resolvable in this process: abstain so the
      // deterministic floor keeps today's behavior (infrastructure-optional).
      logger.warn('[LlmSemanticJudgeDelegate] No LLM provider resolvable; abstaining to the deterministic floor', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }

    const modelId = resolveJudgeModelId(deps.judgeModelId);
    const messages: ChatMessage[] = [
      { role: 'system', content: buildSemanticJudgeSystemPrompt() },
      {
        role: 'user',
        content: `Judge this tool call envelope (reply with ONE JSON object only):\n${JSON.stringify(envelope)}`,
      },
    ];

    const response = await provider.chat(messages, undefined, {
      ...(modelId ? { modelName: modelId } : {}),
      maxTokens,
      temperature: 0,
      // This is a structured-output call, not a reasoning task: on
      // thinking-capable providers the reasoning tokens are billed from
      // the same completion budget as the verdict JSON, so a small
      // budget spent on reasoning returns a truncated, unparseable
      // verdict. Reasoning is disabled where the provider supports it.
      reasoningEffort: 'none',
    });
    return parseSemanticJudgeReply(response.content);
  };
}
