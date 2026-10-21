/**
 * Adapter that binds the platform's unified approval harness to the provider
 * authoring approval port, and closes the chat-first loop: when the operator
 * approves the drafted provider in the conversation, the artifact is published.
 *
 * The provider domain stays free of a governance dependency: it only knows the
 * port contract. This adapter is the composition point where the decision
 * window is opened, and where the decision is read back.
 *
 * It lives in the shared composition layer on purpose: the CLI, the universal
 * command registry, the agent tool and every surface reach the same approval
 * gate through it.
 */

import { randomUUID } from 'node:crypto';
import { getUnifiedApprovalHarness } from '../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { getSystemLifecycleBus } from '../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import {
  ProviderAuthoringService,
  type ProviderAuthoringApprovalPort,
} from '../../../domain/providers/infrastructure/authoring/ProviderAuthoringService.js';

/** Action name registered with the unified approval harness. */
export const PROVIDER_AUTHORING_PUBLISH_ACTION = 'provider.author.publish';

/**
 * The approval id carries the provider it belongs to, so a decision can be
 * routed back to the right candidate without a side registry.
 */
function buildApprovalId(providerId: string): string {
  return `provider-author:${providerId}:${randomUUID()}`;
}

function parseProviderId(approvalId: string): string | null {
  const parts = approvalId.split(':');
  if (parts.length < 3 || parts[0] !== 'provider-author' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export function createProviderAuthoringApprovalPort(): ProviderAuthoringApprovalPort {
  return {
    requestApproval(input): string {
      const harness = getUnifiedApprovalHarness();
      const approvalId = buildApprovalId(input.providerId);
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

/**
 * Closes the chat-first loop: an approval decision publishes the provider the
 * decision belongs to. The listener is the only path that publishes without a
 * human running a second command, and it only reacts to an explicit "allow"
 * on the authoring action.
 */
export function bindProviderAuthoringApprovalListener(
  deps: { authoringService?: ProviderAuthoringService } = {},
): () => void {
  const bus = getSystemLifecycleBus();
  return bus.subscribe('approval:decided', (event) => {
    if (event.actionName !== PROVIDER_AUTHORING_PUBLISH_ACTION) {
      return;
    }
    if (event.choice !== 'allow') {
      return;
    }
    const providerId = parseProviderId(event.approvalId);
    if (!providerId) {
      return;
    }
    const service = deps.authoringService || new ProviderAuthoringService({
      approval: createProviderAuthoringApprovalPort(),
    });
    void service
      .activateAuthoredProvider({ providerId, approvalId: event.approvalId })
      .catch(() => undefined);
  });
}
