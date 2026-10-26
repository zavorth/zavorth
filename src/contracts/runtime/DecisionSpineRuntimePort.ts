/**
 * DecisionSpineRuntimePort
 *
 * Identity type re-exports plus lazy factories for the decision-spine
 * collaborators the guarded governance domain tier composes: the agent
 * permission service, the smart decision advisor, the peer review advisory
 * service, the approval coordinator and the surface decision spine itself.
 * The re-exported types ARE the originals (no drift is possible) and the
 * factories take the concrete constructor signatures via typeof import.
 */

export type { AgentPermissionService } from '../../domain/governance/infrastructure/permissions/AgentPermissionService.js';
export type { SmartDecisionAdvisor } from '../../domain/governance/infrastructure/approvals/SmartDecisionAdvisor.js';
export type { ApprovalCoordinatorGatewayPort } from '../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
export type { SurfaceDecisionSpine } from '../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class DecisionSpineRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Decision spine runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'DecisionSpineRuntimePortUnavailableError';
  }
}

type AgentPermissionModule = typeof import('../../domain/governance/infrastructure/permissions/AgentPermissionService.js');

/** Resolves the agent permission service acting as the decision spine scope memory. */
export function resolveAgentPermissionService(
  input: Parameters<AgentPermissionModule['getAgentPermissionService']>[0],
): ReturnType<AgentPermissionModule['getAgentPermissionService']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/permissions/AgentPermissionService.js',
    'getAgentPermissionService',
  ) as AgentPermissionModule;
  return module.getAgentPermissionService(input);
}

type SmartDecisionAdvisorModule = typeof import('../../domain/governance/infrastructure/approvals/SmartDecisionAdvisor.js');

/** Creates the smart decision advisor used by the decision spine. */
export function createSmartDecisionAdvisor(
  input: ConstructorParameters<SmartDecisionAdvisorModule['SmartDecisionAdvisor']>[0],
): InstanceType<SmartDecisionAdvisorModule['SmartDecisionAdvisor']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/SmartDecisionAdvisor.js',
    'SmartDecisionAdvisor',
  ) as SmartDecisionAdvisorModule;
  return new module.SmartDecisionAdvisor(input);
}

type PeerReviewAdvisoryModule = typeof import('../../domain/execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js');

/** Creates the peer review advisory service used by the smart decision advisor. */
export function createPeerReviewAdvisoryService(): InstanceType<PeerReviewAdvisoryModule['PeerReviewAdvisoryService']> {
  const module = lazyRequire(
    '../../domain/execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js',
    'PeerReviewAdvisoryService',
  ) as PeerReviewAdvisoryModule;
  return new module.PeerReviewAdvisoryService();
}

type ApprovalCoordinatorModule = typeof import('../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js');

/** Creates the approval coordinator used by the decision spine. */
export function createApprovalCoordinator(
  input: ConstructorParameters<ApprovalCoordinatorModule['ApprovalCoordinator']>[0],
): InstanceType<ApprovalCoordinatorModule['ApprovalCoordinator']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js',
    'ApprovalCoordinator',
  ) as ApprovalCoordinatorModule;
  return new module.ApprovalCoordinator(input);
}

type SurfaceDecisionSpineModule = typeof import('../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js');

/** Creates the surface decision spine the governance tier composes. */
export function createSurfaceDecisionSpine(
  input: ConstructorParameters<SurfaceDecisionSpineModule['SurfaceDecisionSpine']>[0],
): InstanceType<SurfaceDecisionSpineModule['SurfaceDecisionSpine']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js',
    'SurfaceDecisionSpine',
  ) as SurfaceDecisionSpineModule;
  return new module.SurfaceDecisionSpine(input);
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new DecisionSpineRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
