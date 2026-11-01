/**
 * One mapping from a governed review role to the execution lane its worker
 * runs in. The council action executor and the live council runner both need
 * it; keeping it in one place prevents the two paths from drifting apart.
 */

import type { GovernedReviewAgentRole } from './GovernedReviewTypes.js';

export function reviewRoleToExecutionLane(role: GovernedReviewAgentRole): string {
  switch (role.kind) {
    case 'context':
      return 'researcher';
    case 'bug-review':
    case 'regression-review':
      return 'critic';
    case 'security-review':
    case 'policy-review':
    case 'verifier':
    default:
      return 'auditor';
  }
}
