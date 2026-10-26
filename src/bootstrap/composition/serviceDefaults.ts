import { configureMessageActionRegistryDefaults } from '../../domain/surface/application/surface-response/MessageActionRegistry.js';
import { configureTaskLifecycleDefaults } from '../../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import { configureSkillMorphogenesisDefaults } from '../../domain/ecosystem/skills/skills/SkillMorphogenesisService.js';
import { loadPolicies } from './policies.js';

/**
 * Composition-root wiring: translates environment-derived policies into the
 * startup defaults each service exposes. Domain and application layers never
 * read env or hardcode tuning values themselves.
 */
export function applyServiceDefaults(
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  const policies = loadPolicies(env);
  configureMessageActionRegistryDefaults({
    maxRegisteredActions: policies.registry.maxRegisteredActions,
    defaultActionTtlMs: policies.registry.defaultActionTtlMs,
  });
  configureTaskLifecycleDefaults({
    transitionDebounceMs: policies.lifecycle.transitionDebounceMs,
  });
  configureSkillMorphogenesisDefaults({
    minOccurrences: policies.morphogenesis.minOccurrences,
  });
}
