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
export * from './ModeEventType.js';
export * from './ModeEventBus.js';
export * from './ModeState.js';
export * from './SessionModeStore.js';
export * from './JsonFileSessionModeStore.js';
export * from './ModeSwitchService.js';
export * from './ModeSurfaceAdapter.js';
export * from './ModeRepository.js';
export * from './ModeRuntime.js';
export * from './ModeAuthoringService.js';
export * from './integration/index.js';
export { CORE_PLAN_SPEC } from './native/core-plan.js';
export { CORE_BUILD_SPEC } from './native/core-build.js';
export { CORE_ORCHESTRATOR_SPEC } from './native/core-orchestrator.js';
export { CliModeSurface } from './surfaces/cli-mode-surface.js';
export { DesktopModeSurface } from './surfaces/desktop-mode-surface.js';
export { WebModeSurface } from './surfaces/web-mode-surface.js';
export { TelegramModeSurface } from './surfaces/telegram-mode-surface.js';
