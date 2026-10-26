/**
 * SurfaceRuntimePort
 *
 * Identity type re-exports plus lazy factories and call-throughs for the
 * collaborators the guarded surface domain tier constructs: the kanban
 * dispatcher, the natural setup mutation planner, the matrix adapter
 * vocabulary and the skills yaml gate. The re-exported types ARE the
 * originals (no drift is possible).
 */

export type { KanbanBoardState } from '../../domain/workspace/kanban/ZavorthKanbanBoardService.js';
export type { DiagramRenderResult } from '../../domain/surface/diagram/ZavorthDiagramRendererService.js';
export type { DiffFileSummary } from '../../domain/execution/diff/ZavorthDiffPagerService.js';
export type { SystemPowerStatus, PowerThrottlePolicy } from '../../domain/governance/infrastructure/telemetry/ZavorthSystemPowerService.js';
export type { KanbanCard, KanbanSQLiteDispatcherService } from '../../domain/workspace/KanbanSQLiteDispatcherService.js';
export type { NaturalSetupMutationPlannerService } from '../../domain/infrastructure/application/NaturalSetupMutationPlannerService.js';
export type { NormalizedComposerPayload } from '../../domain/surface/application/services/compose/ComposerPayloadService.js';
export type { TaskLifecycleState } from '../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class SurfaceRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Surface runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'SurfaceRuntimePortUnavailableError';
  }
}

type KanbanSQLiteDispatcherModule = typeof import('../../domain/workspace/KanbanSQLiteDispatcherService.js');

/** Creates the kanban sqlite dispatcher used by the surface route operations. */
export function createKanbanSQLiteDispatcherService(): InstanceType<KanbanSQLiteDispatcherModule['KanbanSQLiteDispatcherService']> {
  const module = lazyRequire(
    '../../domain/workspace/KanbanSQLiteDispatcherService.js',
    'KanbanSQLiteDispatcherService',
  ) as KanbanSQLiteDispatcherModule;
  return new module.KanbanSQLiteDispatcherService();
}

type NaturalSetupMutationPlannerModule = typeof import('../../domain/infrastructure/application/NaturalSetupMutationPlannerService.js');

/** Creates the natural setup mutation planner used by the surface route actions. */
export function createNaturalSetupMutationPlannerService(
  ...args: ConstructorParameters<NaturalSetupMutationPlannerModule['NaturalSetupMutationPlannerService']>
): InstanceType<NaturalSetupMutationPlannerModule['NaturalSetupMutationPlannerService']> {
  const module = lazyRequire(
    '../../domain/infrastructure/application/NaturalSetupMutationPlannerService.js',
    'NaturalSetupMutationPlannerService',
  ) as NaturalSetupMutationPlannerModule;
  return new module.NaturalSetupMutationPlannerService(...args);
}

type SkillsGateModule = typeof import('../../shared/config/skillsGate.js');

/** Reads the skills yaml gate (call-through over the config loader). */
export function readSkillsYamlGate(): ReturnType<SkillsGateModule['loadSkillsYaml']> {
  const module = lazyRequire('../../shared/config/skillsGate.js', 'loadSkillsYaml') as SkillsGateModule;
  return module.loadSkillsYaml();
}

type YamlPrecedenceModule = typeof import('../../shared/config/yamlPrecedence.js');

/** Resolves a config pin preferring yaml over env with a fallback (generic call-through). */
export function isYamlFirstPrecedence<T>(
  yamlValue: T | null | undefined,
  envRaw: string | undefined,
  envVar: string,
  yamlPath: string,
  parseEnv: (raw: string) => T,
  fallback: T,
): T {
  const module = lazyRequire('../../shared/config/yamlPrecedence.js', 'yamlFirst') as YamlPrecedenceModule;
  return module.yamlFirst(yamlValue, envRaw, envVar, yamlPath, parseEnv, fallback);
}

type TaskLifecycleAffordanceModule = typeof import('../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js');

/**
 * Reads the surface-owned task lifecycle affordance singleton (call-through).
 * The orchestrator layer consults anchors and transitions through this port
 * instead of reaching into the surface domain directly.
 */
export function readTaskLifecycleAffordanceOps(): InstanceType<TaskLifecycleAffordanceModule['TaskLifecycleAffordanceService']> {
  const module = lazyRequire(
    '../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js',
    'TaskLifecycleAffordanceService',
  ) as TaskLifecycleAffordanceModule;
  return module.TaskLifecycleAffordanceService.getInstance();
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new SurfaceRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
