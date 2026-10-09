/**
 * SkillsRuntimePort
 *
 * Identity type re-exports plus lazy factories for the skill services the
 * guarded ecosystem domain tier constructs: the bridge registry, the source
 * registry and the trust policy service. The re-exported types ARE the
 * originals (no drift is possible) and the factories take the concrete
 * constructor signatures via typeof import.
 */

export type { UniversalSkillBridgeRegistryService } from '../../services/UniversalSkillBridgeRegistryService.js';
export type { SkillSourceRegistryService } from '../../services/SkillSourceRegistryService.js';
export type { SkillTrustPolicyService } from '../../services/SkillTrustPolicyService.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class SkillsRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Skills runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'SkillsRuntimePortUnavailableError';
  }
}

type SkillSourceRegistryModule = typeof import('../../services/SkillSourceRegistryService.js');

/** Creates the skill source registry used by the bridge registry. */
export function createSkillSourceRegistryService(
  input: ConstructorParameters<SkillSourceRegistryModule['SkillSourceRegistryService']>[0],
): InstanceType<SkillSourceRegistryModule['SkillSourceRegistryService']> {
  const module = lazyRequire(
    '../../services/SkillSourceRegistryService.js',
    'SkillSourceRegistryService',
  ) as SkillSourceRegistryModule;
  return new module.SkillSourceRegistryService(input);
}

type SkillTrustPolicyModule = typeof import('../../services/SkillTrustPolicyService.js');

/** Creates the skill trust policy service used by the bridge registry. */
export function createSkillTrustPolicyService(
  input: ConstructorParameters<SkillTrustPolicyModule['SkillTrustPolicyService']>[0],
): InstanceType<SkillTrustPolicyModule['SkillTrustPolicyService']> {
  const module = lazyRequire(
    '../../services/SkillTrustPolicyService.js',
    'SkillTrustPolicyService',
  ) as SkillTrustPolicyModule;
  return new module.SkillTrustPolicyService(input);
}

type UniversalSkillBridgeRegistryModule = typeof import('../../services/UniversalSkillBridgeRegistryService.js');

/** Creates the universal skill bridge registry used by the expansion service. */
export function createUniversalSkillBridgeRegistryService(
  input: ConstructorParameters<UniversalSkillBridgeRegistryModule['UniversalSkillBridgeRegistryService']>[0],
): InstanceType<UniversalSkillBridgeRegistryModule['UniversalSkillBridgeRegistryService']> {
  const module = lazyRequire(
    '../../services/UniversalSkillBridgeRegistryService.js',
    'UniversalSkillBridgeRegistryService',
  ) as UniversalSkillBridgeRegistryModule;
  return new module.UniversalSkillBridgeRegistryService(input);
}

function lazyRequire(specifier: string, target: string): unknown {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new SkillsRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}
