/**
 * ExecutionRuntimePort
 *
 * Identity type re-exports plus lazy factories for the concrete collaborators
 * the guarded execution domain tier (src/domain/execution/**\/application)
 * constructs: the operational state db and the two impact estimators. The
 * re-exported types ARE the originals (no drift is possible), and the
 * factories take ConstructorParameters of the concrete classes so their
 * signatures cannot drift either. The concrete modules stay in their roots.
 */

export type { TaskPlaneService } from '../../services/TaskPlaneService.js';
export type {
  ZavorthOperationalStateDbService,
  ZavorthOperationalReceipt,
} from '../../services/ZavorthOperationalStateDbService.js';
export type { CapabilityImpactEstimatorService } from '../../services/CapabilityImpactEstimatorService.js';
export type { CompanionImpactEstimatorService } from '../../services/CompanionImpactEstimatorService.js';
export type { DesktopResourcePlaneService } from '../../services/DesktopResourcePlaneService.js';
export type { CapabilityLifecycleService } from '../../services/CapabilityLifecycleService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class ExecutionRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Execution runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'ExecutionRuntimePortUnavailableError';
  }
}

type OperationalStateDbModule = typeof import('../../services/ZavorthOperationalStateDbService.js');

/** Creates the operational state db used to persist routine receipts and events. */
export function createOperationalStateDb(
  runtime: ConstructorParameters<OperationalStateDbModule['ZavorthOperationalStateDbService']>[0],
): InstanceType<OperationalStateDbModule['ZavorthOperationalStateDbService']> {
  const module = lazyRequire(
    '../../services/ZavorthOperationalStateDbService.js',
    'ZavorthOperationalStateDbService',
  ) as OperationalStateDbModule;
  return new module.ZavorthOperationalStateDbService(runtime);
}

type CapabilityImpactEstimatorModule = typeof import('../../services/CapabilityImpactEstimatorService.js');

/** Creates the capability impact estimator used by the resource planner. */
export function createCapabilityImpactEstimator(
  runtime?: ConstructorParameters<CapabilityImpactEstimatorModule['CapabilityImpactEstimatorService']>[0],
): InstanceType<CapabilityImpactEstimatorModule['CapabilityImpactEstimatorService']> {
  const module = lazyRequire(
    '../../services/CapabilityImpactEstimatorService.js',
    'CapabilityImpactEstimatorService',
  ) as CapabilityImpactEstimatorModule;
  return new module.CapabilityImpactEstimatorService(runtime);
}

type CompanionImpactEstimatorModule = typeof import('../../services/CompanionImpactEstimatorService.js');

/** Creates the companion impact estimator used by the resource planner. */
export function createCompanionImpactEstimator(): InstanceType<CompanionImpactEstimatorModule['CompanionImpactEstimatorService']> {
  const module = lazyRequire(
    '../../services/CompanionImpactEstimatorService.js',
    'CompanionImpactEstimatorService',
  ) as CompanionImpactEstimatorModule;
  return new module.CompanionImpactEstimatorService();
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ExecutionRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
