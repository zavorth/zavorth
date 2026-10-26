/**
 * Domain — Modes (Phase 1 core).
 *
 * One declarative contract (ModeSpec), one versioned catalog (ModeRegistry),
 * one resolution path (ModeResolver), one composition formula
 * (ModePolicyComposer), and one stable capability vocabulary
 * (CapabilityCatalog). Surfaces consume the contract; none of them owns mode
 * logic.
 */
export * from '../../../packages/code/shared/src/modes/index.js';
export * from './integration/index.js';
