/**
 * SkillsRuntimePort
 *
 * Identity type re-exports plus factories for the skill services the
 * ecosystem context owns: the bridge registry (application tier), the
 * source registry and the trust policy service (infrastructure tier,
 * because they read the config root). All collaborators are imported
 * directly from this context; no legacy root is ever reached.
 */

import { UniversalSkillBridgeRegistryService } from "../../../../domain/ecosystem/application/services/UniversalSkillBridgeRegistryService.js";
import { SkillSourceRegistryService } from '../../infrastructure/skills/SkillSourceRegistryService.js';
import { SkillTrustPolicyService } from '../../infrastructure/skills/SkillTrustPolicyService.js';

export type { UniversalSkillBridgeRegistryService, SkillSourceRegistryService, SkillTrustPolicyService };

/** Raised when a lazily reached runtime module cannot be loaded. */
export class SkillsRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Skills runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'SkillsRuntimePortUnavailableError';
  }
}

/** Creates the skill source registry used by the bridge registry. */
export function createSkillSourceRegistryService(
  input: ConstructorParameters<typeof SkillSourceRegistryService>[0],
): SkillSourceRegistryService {
  return new SkillSourceRegistryService(input);
}

/** Creates the skill trust policy service used by the bridge registry. */
export function createSkillTrustPolicyService(
  input: ConstructorParameters<typeof SkillTrustPolicyService>[0],
): SkillTrustPolicyService {
  return new SkillTrustPolicyService(input);
}

/** Creates the universal skill bridge registry used by the expansion service. */
export function createUniversalSkillBridgeRegistryService(
  input: ConstructorParameters<typeof UniversalSkillBridgeRegistryService>[0],
): UniversalSkillBridgeRegistryService {
  return new UniversalSkillBridgeRegistryService(input);
}
