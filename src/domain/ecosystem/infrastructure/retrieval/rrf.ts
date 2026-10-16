/**
 * Reciprocal Rank Fusion + relative statistical cutoff for hybrid capability
 * retrieval (Frente de Modernização do Retrieval). Shared by the local and
 * remote adapters — pure functions, zero dependencies, deterministic.
 */

/** Canonical RRF constant (k = 60, per the standard formulation). */
export const RRF_K = 60;

/**
 * Fuses ranked id lists (best-first, no ties assumed) via Reciprocal Rank
 * Fusion: RRF_Score(d) = Σ 1 / (k + rank_m(d)), rank starting at 1.
 * Returns best-first matches with normalized scores in [0, 1].
 */
export function fuseRankingsWithRrf(
  rankings: readonly (readonly string[])[],
): Array<{ capabilityId: string; fusedScore: number; legsContributed: number }> {
  const fused = new Map<string, { score: number; legs: number }>();
  for (const ranking of rankings) {
    ranking.forEach((capabilityId, index) => {
      const entry = fused.get(capabilityId) || { score: 0, legs: 0 };
      entry.score += 1 / (RRF_K + index + 1);
      entry.legs += 1;
      fused.set(capabilityId, entry);
    });
  }
  const maxPossible = rankings.length * (1 / (RRF_K + 1));
  return Array.from(fused.entries())
    .map(([capabilityId, entry]) => ({
      capabilityId,
      fusedScore: maxPossible > 0 ? entry.score / maxPossible : 0,
      legsContributed: entry.legs,
    }))
    .sort((left, right) => right.fusedScore - left.fusedScore || left.capabilityId.localeCompare(right.capabilityId));
}

/**
 * Relative Top-K cutoff (the legacy fixed-threshold eradication): keeps
 * matches whose fused score stays within an insignificance ratio of the
 * leader. When the ranking is empty or the leader is supported by a single
 * leg while the runner-up is statistically indistinguishable, the leader is
 * treated as noise and the result is empty — tools are never injected by
 * statistical accident.
 */
export function applyRelativeCutoff(
  fused: ReadonlyArray<{ capabilityId: string; fusedScore: number; legsContributed: number }>,
  options: { insignificanceRatio?: number; minFusedFloor?: number } = {},
): Array<{ capabilityId: string; fusedScore: number; legsContributed: number }> {
  if (fused.length === 0) return [];
  const insignificanceRatio = options.insignificanceRatio ?? 0.5;
  const minFusedFloor = options.minFusedFloor ?? 0.02;

  const leader = fused[0];
  if (!leader || leader.fusedScore < minFusedFloor) return [];

  const kept: Array<{ capabilityId: string; fusedScore: number; legsContributed: number }> = [];
  for (const candidate of fused) {
    if (candidate.fusedScore >= leader.fusedScore * insignificanceRatio) {
      kept.push(candidate);
    } else {
      break;
    }
  }

  // Statistical insignificance guard: a leader supported by a single leg with
  // an indistinguishable runner-up is noise, not signal.
  if (leader.legsContributed < 2 && fused.length > 1) {
    const runnerUp = fused[1];
    if (runnerUp && Math.abs(leader.fusedScore - runnerUp.fusedScore) < minFusedFloor) {
      return [];
    }
  }
  return kept;
}
