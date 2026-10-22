/**
 * Domain — Modes (Phase 1 core).
 *
 * One declarative contract (ModeSpec), one versioned catalog (ModeRegistry),
 * one resolution path (ModeResolver), one composition formula
 * (ModePolicyComposer), and one stable capability vocabulary
 * (CapabilityCatalog). Surfaces consume the contract; none of them owns mode
 * logic.
 */
export * from './SecurityTier.js';
export * from './ModeId.js';
export * from './ModeSpec.js';
export * from './ModeSpecValidator.js';
export * from './CapabilityCatalog.js';
export * from './EffectiveMode.js';
export * from './ModeRegistry.js';
export * from './ModeResolver.js';
export * from './ModePolicyComposer.js';
export { CORE_PLAN_SPEC } from './native/core-plan.js';
export { CORE_BUILD_SPEC } from './native/core-build.js';
export { CORE_ORCHESTRATOR_SPEC } from './native/core-orchestrator.js';
