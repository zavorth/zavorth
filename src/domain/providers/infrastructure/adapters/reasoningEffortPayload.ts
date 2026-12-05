/**
 * Map Zavorth ProviderChatOptions.reasoningEffort into provider request bodies.
 */

import type { ProviderChatOptions } from '../../domain/ports/ILanguageModelProvider.js';

export type OpenAiStyleReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'adaptive'
  | 'enabled';

/**
 * Fields suitable for OpenAI-compatible chat.completions (and many aggregators).
 * - reasoning_effort: OpenAI o-series / GPT-5 / compatible
 * - Some hosts ignore unknown fields; safe to spread when defined.
 */
export function buildOpenAiReasoningEffortBody(
  options?: ProviderChatOptions | null,
): Record<string, unknown> {
  const effort = normalizeEffort(options?.reasoningEffort);
  if (!effort || effort === 'none') {
    return {};
  }
  const openAiEffort =
    effort === 'max'
      ? 'xhigh'
      : effort === 'adaptive' || effort === 'enabled'
        ? 'medium'
        : effort;
  return {
    reasoning_effort: openAiEffort,
  };
}

/**
 * Anthropic-style thinking budget hints (when using extended thinking APIs).
 * Returned as optional metadata; callers attach if the adapter supports thinking.
 */
export function buildAnthropicThinkingHint(
  options?: ProviderChatOptions | null,
): { type: 'enabled'; budget_tokens: number } | { type: 'adaptive' } | null {
  const raw = String(options?.reasoningEffort || '').trim().toLowerCase();
  if (raw === 'adaptive') {
    return { type: 'adaptive' };
  }
  const effort = normalizeEffort(options?.reasoningEffort);
  if (!effort || effort === 'none' || effort === 'minimal' || effort === 'low') return null;
  const budget =
    effort === 'medium'
      ? 4_000
      : effort === 'high'
        ? 10_000
        : 16_000; // xhigh / max
  return { type: 'enabled', budget_tokens: budget };
}

/**
 * Thinking shape used by the legacy adapter contract (`CompletionOptions.thinking`).
 * The protocol contract only carries an effort level, so budgets collapse into
 * the nearest effort the provider payloads understand.
 */
export type ThinkingOptions = {
  enabled?: boolean;
  budgetTokens?: number;
  effort?: string;
};

/**
 * Collapse the legacy thinking options into a canonical reasoning effort.
 * Returns `undefined` when the caller asked for no reasoning at all.
 */
export function reasoningEffortFromThinkingOptions(
  thinking?: ThinkingOptions | null,
): OpenAiStyleReasoningEffort | undefined {
  if (!thinking) {
    return undefined;
  }
  if (thinking.enabled === false) {
    return 'none';
  }
  const fromEffort = normalizeEffort(thinking.effort);
  if (fromEffort) {
    return fromEffort;
  }
  const budget = Number(thinking.budgetTokens);
  if (Number.isFinite(budget) && budget > 0) {
    if (budget >= 8_000) return 'high';
    if (budget >= 3_000) return 'medium';
    return 'low';
  }
  return thinking.enabled === true ? 'medium' : undefined;
}

export function normalizeEffort(
  value: unknown,
): OpenAiStyleReasoningEffort | null {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return null;
  if (raw === 'none' || raw === 'off') return 'none';
  if (raw === 'minimal') return 'minimal';
  if (raw === 'low' || raw === 'light') return 'low';
  if (raw === 'medium' || raw === 'standard' || raw === 'mid') return 'medium';
  if (raw === 'high' || raw === 'deep') return 'high';
  if (raw === 'xhigh' || raw === 'max' || raw === 'ultra' || raw === 'ultra-code') return 'xhigh';
  return null;
}
