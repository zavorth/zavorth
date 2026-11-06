/**
 * Doctor of the memory plane — the vocabulary of the findings it reports.
 *
 * The doctor never asks the operator to govern memory: it reads what the
 * system wrote, states what is wrong, and repairs what can be repaired
 * without a human. A finding is data, not a message: the surface renders it,
 * the receipts record it.
 *
 * Every status is honest about what was actually observed. A check that could
 * not run is absent from the findings and named in `skipped`; it is never
 * reported as healthy.
 */

/** The checks the doctor runs over the memory plane. */
export type MemoryDoctorCheckId =
  /** One session wrote to more than one scope: the anchor drifted. */
  | 'scope-drift'
  /** A scope whose identity cannot be read, or a project that never came back. */
  | 'orphan-scope'
  /** The same fact stored in more than one scope. */
  | 'semantic-overlap'
  /** A fact of one project living in the personal profile. */
  | 'profile-project-fact'
  /** A fact whose classification was not confident enough to be trusted. */
  | 'low-confidence-classification'
  /** The composite index and the scope columns of the memory table. */
  | 'scope-index-health'
  /** A memory without a provenance receipt, or a receipt without a scope. */
  | 'missing-provenance'
  /** A scope with memories but without a collection in the vector vault. */
  | 'mnemos-scope-collection'
  /** A fact of the personal profile nothing has used for longer than the
   * grace period: the shared scope keeps declaring a fact nobody needs. */
  | 'stale-personal-fact';

export type MemoryDoctorStatus = 'ok' | 'warning' | 'error';

export type MemoryDoctorFinding = {
  readonly id: MemoryDoctorCheckId;
  readonly status: MemoryDoctorStatus;
  readonly title: string;
  /** What was observed, in one sentence. */
  readonly detail: string;
  /** The facts behind the finding: counts, ids, scopes. */
  readonly evidence: Readonly<Record<string, unknown>>;
  /** What the operator (or the system) can do about it. */
  readonly remediation: string | null;
  /** True when the repair already ran for this finding. */
  readonly repaired: boolean;
};

export type MemoryDoctorSummary = {
  readonly total: number;
  readonly passed: number;
  readonly warnings: number;
  readonly failures: number;
  readonly repaired: number;
};

export type MemoryDoctorReport = {
  readonly checkedAt: string;
  readonly findings: readonly MemoryDoctorFinding[];
  readonly summary: MemoryDoctorSummary;
  /** What the repair changed, when a repair ran. */
  readonly repairs: readonly MemoryDoctorRepair[];
  /**
   * The checks that could not run because the facts were unreachable. A
   * skipped check is never reported as healthy: it is simply absent from the
   * findings, and the report says which ones were not verified.
   */
  readonly skipped: readonly MemoryDoctorCheckId[];
};

/** One repair the doctor performed, with the receipt of what it did. */
export type MemoryDoctorRepair = {
  readonly checkId: MemoryDoctorCheckId;
  readonly action: string;
  readonly scopeId: string | null;
  readonly detail: string;
};

/** The overall health of the memory plane. */
export const memoryDoctorOverallStatus = (
  findings: readonly MemoryDoctorFinding[],
): 'healthy' | 'degraded' | 'critical' => {
  if (findings.some((finding) => finding.status === 'error')) {
    return 'critical';
  }
  if (findings.some((finding) => finding.status === 'warning')) {
    return 'degraded';
  }
  return 'healthy';
};

export const summarizeMemoryDoctor = (
  findings: readonly MemoryDoctorFinding[],
): MemoryDoctorSummary => ({
  total: findings.length,
  passed: findings.filter((finding) => finding.status === 'ok').length,
  warnings: findings.filter((finding) => finding.status === 'warning').length,
  failures: findings.filter((finding) => finding.status === 'error').length,
  repaired: findings.filter((finding) => finding.repaired).length,
});
