/**
 * Pure plan-selection policy shared by reflection orchestrators:
 * prefers the least-invasive viable strategy, deterministic order.
 */

export type SelectablePlanStrategy = 'conservative' | 'balanced' | 'minimal-surgical';

export type SelectablePlan = {
  planId: string;
  strategy: SelectablePlanStrategy;
};

export function selectSafestViablePlan<T extends SelectablePlan>(
  candidates: readonly T[],
  viablePlanIds: ReadonlySet<string>,
): T | null {
  const viable = candidates.filter((candidate) => viablePlanIds.has(candidate.planId));
  return (
    viable.find((candidate) => candidate.strategy === 'minimal-surgical')
    || viable.find((candidate) => candidate.strategy === 'conservative')
    || viable[0]
    || null
  );
}
