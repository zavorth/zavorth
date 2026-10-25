/**
 * Context Engine barrel export.
 *
 * Exposes ContextEngine, skill loading, episodic memory, and the explicit
 * LegacyUnifiedGatewayAdapter compatibility fallback.
 */

export { ContextEngine, type ContextEvent, type ContextWindow, type ContextEngineDecision } from '../../../../domain/execution/context-engine/ContextEngine.js';
export {
  LegacyUnifiedGatewayAdapter,
  type LegacyGatewayIncomingEvent,
  type LegacyGatewayResult,
  type GatewayIncomingEvent,
  type GatewayResult,
} from '../../../../domain/execution/context-engine/LegacyUnifiedGatewayAdapter.js';
export { SkillScanner, type SkillManifest } from '../../../../domain/execution/context-engine/SkillScanner.js';
/**
 * @deprecated F4-3b unification: the bridge loader class was eliminated.
 * Use `CanonicalSkillLoader` from `domain/ecosystem/skills` — the single
 * canonical skill loader. This alias only preserves the public surface
 * through the deprecation cycle.
 */
export { CanonicalSkillLoader as SkillLoader } from '../../../../domain/ecosystem/skills/CanonicalSkillLoader.js';
/**
 * @deprecated F4-3b unification: shape-compatible successor is
 * `CognitiveFirewallSkillMap` from `CognitiveFirewallSkillProjection`.
 */
export type { CognitiveFirewallSkillMap as SkillLoadResult } from '../../../../domain/ecosystem/skills/CognitiveFirewallSkillProjection.js';
export { EpisodicMemoryBridge, type EpisodicMemoryBridgeConfig, type ConsolidatedEpisode, type RecallResult } from '../../../../domain/execution/context-engine/EpisodicMemoryBridge.js';

