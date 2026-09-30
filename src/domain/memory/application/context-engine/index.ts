/**
 * Context Engine barrel export.
 *
 * Exposes ContextEngine, skill loading, episodic memory, and the explicit
 * LegacyUnifiedGatewayAdapter compatibility fallback.
 */

export { ContextEngine, type ContextEvent, type ContextWindow, type ContextEngineDecision } from '../../../../context-engine/ContextEngine.js';
export {
  LegacyUnifiedGatewayAdapter,
  type LegacyGatewayIncomingEvent,
  type LegacyGatewayResult,
  type GatewayIncomingEvent,
  type GatewayResult,
} from '../../../../context-engine/LegacyUnifiedGatewayAdapter.js';
export { SkillScanner, type SkillManifest } from '../../../../context-engine/SkillScanner.js';
export { SkillLoader, type SkillLoadResult } from '../../../../context-engine/SkillLoader.js';
export { EpisodicMemoryBridge, type EpisodicMemoryBridgeConfig, type ConsolidatedEpisode, type RecallResult } from '../../../../context-engine/EpisodicMemoryBridge.js';

