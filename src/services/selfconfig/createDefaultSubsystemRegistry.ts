import { SubsystemRegistry } from './SubsystemRegistry.js';
import { TaskRouteSubsystem } from './TaskRouteSubsystem.js';
import type { TaskRouteService } from '../llm/TaskRouteService.js';

export function createDefaultSubsystemRegistry(options?: {
  routeService?: TaskRouteService;
  scopeId?: string;
}): SubsystemRegistry {
  const registry = new SubsystemRegistry();
  registry.register(new TaskRouteSubsystem(options || {}));
  return registry;
}
