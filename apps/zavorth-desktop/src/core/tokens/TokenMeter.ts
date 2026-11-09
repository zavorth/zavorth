import { atom } from 'nanostores';
import type { TokenBreakdown, ContextUsageRatio } from './types.js';

export const tokenBreakdownStore = atom<TokenBreakdown>({
  systemPromptTokens: 3850,
  toolsTokens: 1420,
  memoryTokens: 680,
  conversationTokens: 18450,
  totalTokens: 24400,
  contextLimitTokens: 200000,
});

export function calculateUsageRatio(breakdown: TokenBreakdown): ContextUsageRatio {
  const percentUsed = Math.min(100, Math.round((breakdown.totalTokens / breakdown.contextLimitTokens) * 100));
  return {
    percentUsed,
    isWarning: percentUsed >= 70,
    isCritical: percentUsed >= 90,
  };
}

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
