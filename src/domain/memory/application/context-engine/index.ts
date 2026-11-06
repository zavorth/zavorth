/**
 * Context Engine barrel export.
 *
 * Exposes ContextEngine, skill loading, episodic memory, and the ingress of
 * the unified gateway.
 */

export { ContextEngine, type ContextEvent, type ContextWindow, type ContextEngineDecision } from './ContextEngine.js';
export {
  UnifiedGatewayAdapter,
  type GatewayIncomingEvent,
  type GatewayResult,
} from './UnifiedGatewayAdapter.js';
export { SkillScanner, type SkillManifest } from './SkillScanner.js';
export { EpisodicMemoryBridge, type EpisodicMemoryBridgeConfig, type ConsolidatedEpisode, type RecallResult } from './EpisodicMemoryBridge.js';

