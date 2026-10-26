/**
 * TrustDecisionRuntimePort
 *
 * Identity type re-exports plus lazy factories for the security collaborators
 * the guarded trust decision tier constructs: the capability lifecycle service,
 * the permission service, the approval decision cache and the runtime profile
 * service. The re-exported types ARE the originals (no drift is possible) and
 * the factories take the concrete constructor signatures via typeof import.
 */

export type { CapabilityLifecycleService } from '../../domain/ecosystem/application/CapabilityLifecycleService.js';
export type { PermissionService, PermissionMetadataValue } from '../../../src/domain/security/application/services/PermissionService.js';
export type { ApprovalDecisionCacheService } from '../../domain/governance/infrastructure/approvals/ApprovalDecisionCacheService.js';
export type { RuntimeProfileService } from '../../../src/domain/execution/infrastructure/scheduler/RuntimeProfileService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class TrustDecisionRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Trust decision runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'TrustDecisionRuntimePortUnavailableError';
  }
}

type CapabilityLifecycleModule = typeof import('../../domain/ecosystem/application/CapabilityLifecycleService.js');

/** Creates the capability lifecycle service used by the trust decision engine. */
export function createCapabilityLifecycleService(
  ...args: ConstructorParameters<CapabilityLifecycleModule['CapabilityLifecycleService']>
): InstanceType<CapabilityLifecycleModule['CapabilityLifecycleService']> {
  const module = lazyRequire(
    '../../domain/ecosystem/application/CapabilityLifecycleService.js',
    'CapabilityLifecycleService',
  ) as CapabilityLifecycleModule;
  return new module.CapabilityLifecycleService(...args);
}

type PermissionServiceModule = typeof import('../../../src/domain/security/application/services/PermissionService.js');

/** Creates the permission service used by the trust decision engine. */
export function createPermissionService(): InstanceType<PermissionServiceModule['PermissionService']> {
  // Resolved from the repository root, mirroring the type import above.
  const module = lazyRequire(
    '../../../src/domain/security/application/services/PermissionService.js',
    'PermissionService',
  ) as PermissionServiceModule;
  return new module.PermissionService();
}

type ApprovalDecisionCacheModule = typeof import('../../domain/governance/infrastructure/approvals/ApprovalDecisionCacheService.js');

/** Creates the approval decision cache used by the trust decision engine. */
export function createApprovalDecisionCacheService(
  ...args: ConstructorParameters<ApprovalDecisionCacheModule['ApprovalDecisionCacheService']>
): InstanceType<ApprovalDecisionCacheModule['ApprovalDecisionCacheService']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/ApprovalDecisionCacheService.js',
    'ApprovalDecisionCacheService',
  ) as ApprovalDecisionCacheModule;
  return new module.ApprovalDecisionCacheService(...args);
}

type RuntimeProfileModule = typeof import('../../../src/domain/execution/infrastructure/scheduler/RuntimeProfileService.js');

/** Creates the runtime profile service used by the trust decision engine. */
export function createRuntimeProfileService(): InstanceType<RuntimeProfileModule['RuntimeProfileService']> {
  // The runtime profile service moved to the execution bounded context;
  // keep the lazy require aligned with the type import above.
  const module = lazyRequire(
    '../../domain/execution/infrastructure/scheduler/RuntimeProfileService.js',
    'RuntimeProfileService',
  ) as RuntimeProfileModule;
  return new module.RuntimeProfileService();
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new TrustDecisionRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
