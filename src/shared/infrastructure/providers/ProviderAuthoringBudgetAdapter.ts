/**
 * Adapter that binds the platform's cost guard and cost estimator to the
 * provider authoring budget port.
 *
 * The budget comes from the operator's profile and autonomy level, through
 * the same cost guard the rest of the product uses. The spend is priced with
 * the platform's cost estimator, so cached tokens are billed at the cached
 * rate and a local model costs nothing.
 *
 * It lives in the shared composition layer: the provider domain knows the
 * port, never the pricing implementation.
 */

import { ZavorthModelCostGuardService } from '../../../domain/governance/application/ZavorthModelCostGuardService.js';
import { DynamicCostEstimator } from '../../../domain/governance/pricing/DynamicCostEstimator.js';
import type { ProviderAuthoringBudgetPort } from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';

export type ProviderAuthoringBudgetOptions = {
  /** The authoring request, used by the cost guard to classify the mission. */
  request?: string;
  /** Explicit ceiling in cents; the cost guard resolves the effective one. */
  maxCents?: number;
  /** Profile that owns the budget (personal, developer, ...). */
  profile?: string;
};

export function createProviderAuthoringBudgetPort(
  options: ProviderAuthoringBudgetOptions = {},
): ProviderAuthoringBudgetPort {
  const contract = new ZavorthModelCostGuardService().buildContract({
    request: options.request,
    ...(options.maxCents !== undefined ? { maxCents: options.maxCents } : {}),
    ...(options.profile ? { profile: options.profile } : {}),
  });

  const effectiveMaxCents = contract.budget.effectiveMaxCents;
  let spentUsd = 0;
  let hasUnpricedTurn = false;

  const hasValidUsage = (usage: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly cacheReadTokens?: number;
    readonly cacheWriteTokens?: number;
    readonly reasoningTokens?: number;
  }): boolean => {
    const counts = [
      usage.inputTokens,
      usage.outputTokens,
      usage.cacheReadTokens,
      usage.cacheWriteTokens,
      usage.reasoningTokens,
    ];
    return counts.every(
      (count) => count === undefined
        || (typeof count === 'number' && Number.isInteger(count) && count >= 0),
    );
  };

  return {
    effectiveMaxCents,
    recordUsage(usage): number | null {
      if (!hasValidUsage(usage)) {
        hasUnpricedTurn = true;
        return null;
      }
      const costUsd = DynamicCostEstimator.estimateCost(usage.modelId || 'default', {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        ...(usage.cacheReadTokens !== undefined ? { cacheReadTokens: usage.cacheReadTokens } : {}),
        ...(usage.cacheWriteTokens !== undefined ? { cacheWriteTokens: usage.cacheWriteTokens } : {}),
        ...(usage.reasoningTokens !== undefined ? { reasoningTokens: usage.reasoningTokens } : {}),
      });
      if (costUsd === null) {
        hasUnpricedTurn = true;
        return null;
      }
      spentUsd += costUsd;
      return Math.round(spentUsd * 100);
    },
    isExhausted(): boolean {
      if (hasUnpricedTurn) {
        return true;
      }
      return contract.budget.stopWhenExceeded && spentUsd * 100 >= effectiveMaxCents;
    },
  };
}
