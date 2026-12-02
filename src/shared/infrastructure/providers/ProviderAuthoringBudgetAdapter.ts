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
    ...(options.profile ? { profile: options.profile as never } : {}),
  });

  const effectiveMaxCents = contract.budget.effectiveMaxCents;
  let spentCents = 0;

  return {
    effectiveMaxCents,
    recordUsage(usage): number {
      const costUsd = DynamicCostEstimator.estimateCost(usage.modelId || 'default', {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        ...(usage.cacheReadTokens !== undefined ? { cacheReadTokens: usage.cacheReadTokens } : {}),
        ...(usage.cacheWriteTokens !== undefined ? { cacheWriteTokens: usage.cacheWriteTokens } : {}),
      });
      if (costUsd !== null) {
        spentCents += Math.round(costUsd * 100);
      }
      return spentCents;
    },
    isExhausted(): boolean {
      return contract.budget.stopWhenExceeded && spentCents >= effectiveMaxCents;
    },
  };
}
