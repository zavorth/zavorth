/**
 * Adapter that binds the platform's unified approval harness to the provider
 * authoring approval port.
 *
 * The provider domain stays free of a governance dependency: it only knows the
 * port contract. This adapter is the composition point where the real
 * decision window is opened, and where the operator decision is read back.
 *
 * It lives in the shared composition layer on purpose: the CLI, the universal
 * command registry and every surface reach the same approval gate through it.
 */

import { randomUUID } from 'node:crypto';
import { getUnifiedApprovalHarness } from '../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import type { ProviderAuthoringApprovalPort } from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';

/** Action name registered with the unified approval harness. */
export const PROVIDER_AUTHORING_PUBLISH_ACTION = 'provider.author.publish';

export function createProviderAuthoringApprovalPort(): ProviderAuthoringApprovalPort {
  return {
    requestApproval(input): string {
      const harness = getUnifiedApprovalHarness();
      const approvalId = `provider-author:${randomUUID()}`;
      harness.registerPendingApproval({
        approvalId,
        actionName: PROVIDER_AUTHORING_PUBLISH_ACTION,
        sessionId: input.sessionId || 'default',
        riskLevel: input.riskLevel,
      });
      return approvalId;
    },

    isApproved(approvalId: string): boolean {
      if (!approvalId) {
        return false;
      }
      const harness = getUnifiedApprovalHarness();
      const receipt = harness.getReceipt(approvalId);
      return receipt?.choice === 'allow';
    },
  };
}
