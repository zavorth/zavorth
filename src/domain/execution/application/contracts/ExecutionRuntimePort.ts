/**
 * ExecutionRuntimePort
 *
 * Identity type re-exports plus factories for the concrete collaborators
 * the guarded execution application tier constructs. The impact estimators
 * are owned by this context and imported directly; the cross-context
 * collaborators (task plane, operational state db, desktop plane,
 * capability lifecycle) stay behind typeof-import aliases until M13
 * retargets their consumers, so no import statement ever reaches a
 * legacy root from a guarded layer.
 */

import { CapabilityImpactEstimatorService } from '../services/CapabilityImpactEstimatorService.js';
import { CompanionImpactEstimatorService } from '../services/CompanionImpactEstimatorService.js';

export type { CapabilityImpactEstimatorService, CompanionImpactEstimatorService };

type TaskPlaneService = import('../../../../../src/domain/execution/application/services/TaskPlaneService.js').TaskPlaneService;
type ZavorthOperationalStateDbModule = typeof import('../../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js');
type ZavorthOperationalStateDbService = import('../../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js').ZavorthOperationalStateDbService;
type ZavorthOperationalReceipt = import('../../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js').ZavorthOperationalReceipt;
type DesktopResourcePlaneService = import('../../../platform-ecosystem/application/DesktopResourcePlaneService.js').DesktopResourcePlaneService;
type CapabilityLifecycleService = import('../../../ecosystem/application/CapabilityLifecycleService.js').CapabilityLifecycleService;

export type { TaskPlaneService, ZavorthOperationalStateDbService, ZavorthOperationalReceipt, DesktopResourcePlaneService, CapabilityLifecycleService };

/** Raised when a lazily reached runtime module cannot be loaded. */
export class ExecutionRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Execution runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'ExecutionRuntimePortUnavailableError';
  }
}

/** Creates the capability impact estimator used by the resource planner. */
export function createCapabilityImpactEstimator(
  runtime?: ConstructorParameters<typeof CapabilityImpactEstimatorService>[0],
): CapabilityImpactEstimatorService {
  return new CapabilityImpactEstimatorService(runtime);
}

/** Creates the companion impact estimator used by the resource planner. */
export function createCompanionImpactEstimator(): CompanionImpactEstimatorService {
  return new CompanionImpactEstimatorService();
}

/**
 * Factory for the operational state db. The concrete implementation is a
 * cross-context collaborator that stays at the services root until M13;
 * the composition root constructs it and injects it here.
 */
export type OperationalStateDbFactory = (
  runtime: ConstructorParameters<ZavorthOperationalStateDbModule['ZavorthOperationalStateDbService']>[0],
) => ZavorthOperationalStateDbService;

/**
 * @deprecated Construct the operational state db at the composition root
 * and inject it (or an {@link OperationalStateDbFactory}) instead. Retained
 * for legacy surface parity; always throws when called.
 */
export function createOperationalStateDb(
  runtime: ConstructorParameters<ZavorthOperationalStateDbModule['ZavorthOperationalStateDbService']>[0],
): ZavorthOperationalStateDbService {
  throw new ExecutionRuntimePortUnavailableError('ZavorthOperationalStateDbService');
}
