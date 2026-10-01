import { ApprovalCoordinator } from '../../../../services/approvals/ApprovalCoordinator.js';
import type { ApprovalCoordinatorGatewayPort } from '../../../../services/approvals/ApprovalCoordinator.js';
import { SmartDecisionAdvisor } from '../../../../services/approvals/SmartDecisionAdvisor.js';
import { PeerReviewAdvisoryService } from '../../../../runtime/agent/advisory/PeerReviewAdvisoryService.js';
import { getAgentPermissionService } from '../../../../services/permission/AgentPermissionService.js';
import type { AgentPermissionService } from '../../../../services/permission/AgentPermissionService.js';
import { SurfaceDecisionSpine } from '../../../../services/approvals/SurfaceDecisionSpine.js';

export type SurfaceDecisionAccessGate = (
  input: { userId: string | null },
) => Promise<{ allowed: boolean; reason?: string }>;

export type ComposeSurfaceDecisionSpineInput = {
  readonly accessGate: SurfaceDecisionAccessGate;
  readonly scopeMemory?: Pick<AgentPermissionService, 'respond' | 'evaluate'>;
  readonly smartAdvisor?: Pick<SmartDecisionAdvisor, 'advise'>;
};

function createPassiveApprovalGateway(): ApprovalCoordinatorGatewayPort {
  return {
    findPendingApproval: () => null,
    approve: async () => null,
    reject: async () => null,
    listRuns: () => [],
  };
}

/**
 * Neutral assembly of the single decision spine: any surface composes the
 * coordinator, scope memory, advisor defaults, and its own access gate, then
 * registers its decision ports. Channels own the gate; the spine stays shared.
 */
export function composeSurfaceDecisionSpine(
  input: ComposeSurfaceDecisionSpineInput,
): SurfaceDecisionSpine {
  const scopeMemory = input.scopeMemory ?? getAgentPermissionService({ projectRoot: process.cwd() });
  const smartAdvisor = input.smartAdvisor ?? new SmartDecisionAdvisor({
    permissionService: scopeMemory,
    peerReviewService: new PeerReviewAdvisoryService(),
    enabled: true,
  });

  return new SurfaceDecisionSpine({
    coordinator: new ApprovalCoordinator(createPassiveApprovalGateway()),
    scopeMemory,
    accessGate: input.accessGate,
    smartAdvisor,
  });
}
