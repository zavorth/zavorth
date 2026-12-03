import { atom } from 'nanostores';
import type { TokenBreakdown, ContextUsageRatio } from './types.js';
import {
  $activeReasoningTelemetry,
  resolveModelPricingRates,
} from './tokenomicsStore.js';

const DEFAULT_CONTEXT_LIMIT = 200_000;

function createEmptyBreakdown(contextLimitTokens = DEFAULT_CONTEXT_LIMIT): TokenBreakdown {
  return {
    systemPromptTokens: 0,
    toolsTokens: 0,
    memoryTokens: 0,
    conversationTokens: 0,
    totalTokens: 0,
    contextLimitTokens,
  };
}

/** Live token breakdown backed by real gateway telemetry (starts at zero). */
export const tokenBreakdownStore = atom<TokenBreakdown>(createEmptyBreakdown());

function syncFromTelemetry(): void {
  const telemetry = $activeReasoningTelemetry.get();
  if (!telemetry) return;

  const limit = resolveModelPricingRates(telemetry.model).contextWindowTokens;
  const current = tokenBreakdownStore.get();
  const conversationTokens = Math.max(0, telemetry.usage.inputTokens + telemetry.usage.outputTokens);
  const memoryTokens = Math.max(0, telemetry.usage.cacheReadTokens);
  const totalTokens = Math.max(
    telemetry.usage.totalTokens,
    current.systemPromptTokens + current.toolsTokens + memoryTokens + conversationTokens,
  );

  tokenBreakdownStore.set({
    systemPromptTokens: current.systemPromptTokens,
    toolsTokens: current.toolsTokens,
    memoryTokens,
    conversationTokens,
    totalTokens,
    contextLimitTokens: limit,
  });
}

$activeReasoningTelemetry.listen(() => {
  syncFromTelemetry();
});

/** Computes percentage used and threshold warnings for the context window meter. */
export function calculateUsageRatio(breakdown: TokenBreakdown): ContextUsageRatio {
  if (breakdown.contextLimitTokens <= 0 || breakdown.totalTokens <= 0) {
    return {
      percentUsed: 0,
      isWarning: false,
      isCritical: false,
    };
  }
  const percentUsed = Math.min(100, Math.round((breakdown.totalTokens / breakdown.contextLimitTokens) * 100));
  return {
    percentUsed,
    isWarning: percentUsed >= 70,
    isCritical: percentUsed >= 90,
  };
}

/** Updates token breakdown components and recalculates totalTokens. */
export function updateTokenBreakdown(partial: Partial<TokenBreakdown>): void {
  const current = tokenBreakdownStore.get();
  const updated = { ...current, ...partial };
  const totalTokens =
    updated.systemPromptTokens +
    updated.toolsTokens +
    updated.memoryTokens +
    updated.conversationTokens;
  tokenBreakdownStore.set({
    ...updated,
    totalTokens,
  });
}

/** Resets the token meter back to zero for clean session switches or tests. */
export function resetTokenMeter(contextLimitTokens = DEFAULT_CONTEXT_LIMIT): void {
  tokenBreakdownStore.set(createEmptyBreakdown(contextLimitTokens));
}

export const TokenMeterStoreResetForTests = (): void => {
  resetTokenMeter();
};
