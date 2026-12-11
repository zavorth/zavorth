import type {
  AgentPermissionService,
  ApprovalCoordinatorGatewayPort,
  SmartDecisionAdvisor,
  SurfaceDecisionSpine,
} from '../../../../contracts/runtime/DecisionSpineRuntimePort.js';
import {
  createApprovalCoordinator,
  createPeerReviewAdvisoryService,
  createSmartDecisionAdvisor,
  createSurfaceDecisionSpine,
  resolveAgentPermissionService,
} from '../../../../contracts/runtime/DecisionSpineRuntimePort.js';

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
 * Neutral assembly of the single decision spine — every surface composes the
 * coordinator, scope memory, advisor defaults, and its own access gate, then
 * registers its decision ports. Channels own the gate; the spine stays shared.
 */
export function composeSurfaceDecisionSpine(
  input: ComposeSurfaceDecisionSpineInput,
): SurfaceDecisionSpine {
  const scopeMemory = input.scopeMemory ?? resolveAgentPermissionService({ projectRoot: process.cwd() });
  const smartAdvisor = input.smartAdvisor ?? createSmartDecisionAdvisor({
    permissionService: scopeMemory,
    peerReviewService: createPeerReviewAdvisoryService(),
    enabled: true,
  });

  return createSurfaceDecisionSpine({
    coordinator: createApprovalCoordinator(createPassiveApprovalGateway()),
    scopeMemory,
    accessGate: input.accessGate,
    smartAdvisor,
  });
}
