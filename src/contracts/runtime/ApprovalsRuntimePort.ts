/**
 * ApprovalsRuntimePort
 *
 * Identity type re-exports plus lazy factories and call-throughs for the
 * approvals cluster the guarded channels and surface domain tiers use:
 * the headless permission decision service, the task decision port, the
 * permission registry port, the high risk confirmation service and the
 * post-approval effect helpers. The re-exported types ARE the originals (no
 * drift is possible); the factories and call-throughs keep the concrete
 * signatures via typeof import.
 */

export type { HeadlessPermissionDecisionService } from '../../domain/governance/infrastructure/approvals/HeadlessPermissionDecisionService.js';
export type { TaskDecisionEngine, TaskDecisionPort } from '../../domain/governance/infrastructure/approvals/ports/TaskDecisionPort.js';
export type { PermissionRegistryPort } from '../../domain/governance/infrastructure/approvals/ports/PermissionRegistryPort.js';
export type { PostApprovalEffectResult } from '../../../src/domain/security/application/services/PermissionService.js';
export type { SurfaceDecisionReceipt } from '../../domain/governance/infrastructure/approvals/SurfaceDecisionContract.js';
export type { SurfaceDecisionResolveInput } from '../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';
export type {
  HighRiskConfirmationService,
  HighRiskGateResult,
  HighRiskTask,
} from '../../domain/security/application/HighRiskConfirmationService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class ApprovalsRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Approvals runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'ApprovalsRuntimePortUnavailableError';
  }
}

type TaskDecisionPortModule = typeof import('../../domain/governance/infrastructure/approvals/ports/TaskDecisionPort.js');

/** Creates the task decision port used by the operator decision spine. */
export function createTaskDecisionPort(
  ...args: ConstructorParameters<TaskDecisionPortModule['TaskDecisionPort']>
): InstanceType<TaskDecisionPortModule['TaskDecisionPort']> {
  const module = lazyRequire('../../domain/governance/infrastructure/approvals/ports/TaskDecisionPort.js', 'TaskDecisionPort') as TaskDecisionPortModule;
  return new module.TaskDecisionPort(...args);
}

type PermissionRegistryPortModule = typeof import('../../domain/governance/infrastructure/approvals/ports/PermissionRegistryPort.js');

/** Creates the permission registry port used by the operator decision spine. */
export function createPermissionRegistryPort(
  ...args: ConstructorParameters<PermissionRegistryPortModule['PermissionRegistryPort']>
): InstanceType<PermissionRegistryPortModule['PermissionRegistryPort']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/ports/PermissionRegistryPort.js',
    'PermissionRegistryPort',
  ) as PermissionRegistryPortModule;
  return new module.PermissionRegistryPort(...args);
}

type HighRiskConfirmationModule = typeof import('../../domain/security/application/HighRiskConfirmationService.js');

/** Creates the high risk confirmation service used by the surface approval gates. */
export function createHighRiskConfirmationService(): InstanceType<HighRiskConfirmationModule['HighRiskConfirmationService']> {
  const module = lazyRequire(
    '../../domain/security/application/HighRiskConfirmationService.js',
    'HighRiskConfirmationService',
  ) as HighRiskConfirmationModule;
  return new module.HighRiskConfirmationService();
}

type HeadlessPermissionModule = typeof import('../../domain/governance/infrastructure/approvals/HeadlessPermissionDecisionService.js');

/** Resolves the permission scope word for a surface choice (call-through). */
export function resolveSurfaceChoiceScopeWord(
  ...args: Parameters<HeadlessPermissionModule['surfaceChoiceToPermissionScopeWord']>
): ReturnType<HeadlessPermissionModule['surfaceChoiceToPermissionScopeWord']> {
  const module = lazyRequire(
    '../../domain/governance/infrastructure/approvals/HeadlessPermissionDecisionService.js',
    'surfaceChoiceToPermissionScopeWord',
  ) as HeadlessPermissionModule;
  return module.surfaceChoiceToPermissionScopeWord(...args);
}

type PermissionServiceModule = typeof import('../../../src/domain/security/application/services/PermissionService.js');

/** Formats the post-approval effect reply (call-through). */
export function formatPostApprovalEffectReplyViaPort(
  ...args: Parameters<PermissionServiceModule['formatPostApprovalEffectReply']>
): ReturnType<PermissionServiceModule['formatPostApprovalEffectReply']> {
  const module = lazyRequire('../../domain/security/application/services/PermissionService.js', 'formatPostApprovalEffectReply') as PermissionServiceModule;
  return module.formatPostApprovalEffectReply(...args);
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ApprovalsRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
