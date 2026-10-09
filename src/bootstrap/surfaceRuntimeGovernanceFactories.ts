/**
 * Surface runtime governance orchestrator.
 *
 * Thin composition root: the registrations live in focused modules (core
 * governance and the distributed relay) so this file stays within its wiring
 * ceiling. The public function keeps its name and call order — core
 * registrations run before the relay restores its persisted state, exactly
 * as the previous single-file layout did.
 */

import { registerSurfaceRuntimeCoreGovernanceFactories } from './surfaceRuntimeCoreGovernanceFactories.js';
import { registerSurfaceRuntimeDistributedRelayFactories } from './surfaceRuntimeDistributedRelayFactories.js';

export function registerSurfaceRuntimeGovernanceFactories(): void {
  registerSurfaceRuntimeCoreGovernanceFactories();
  registerSurfaceRuntimeDistributedRelayFactories();
}
