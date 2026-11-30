/**
 * Layered system prompt composition: the shared vocabulary and the read model
 * every surface uses to explain what was assembled, at which stage, with which
 * disposition and measured size.
 *
 * The producer stays with the runtime that actually builds the prompt; this
 * module only owns the contract, the defensive normalization and the projection.
 */

export {
  SYSTEM_PROMPT_CACHE_REGIONS,
  SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES,
  SYSTEM_PROMPT_COMPOSITION_MAX_ID_CHARS,
  SYSTEM_PROMPT_COMPOSITION_MAX_STAGES,
  SYSTEM_PROMPT_COMPOSITION_VERSION,
  SYSTEM_PROMPT_CONFLICT_OUTCOMES,
  SYSTEM_PROMPT_DISPOSITIONS,
  SYSTEM_PROMPT_LAYERS,
  SYSTEM_PROMPT_SCOPES,
  SYSTEM_PROMPT_STAGES,
  SYSTEM_PROMPT_SUBMISSIONS,
  systemPromptScopeUnit,
} from './contract.js';
export type {
  SessionSystemPromptCacheRegion,
  SessionSystemPromptComposition,
  SessionSystemPromptCompositionEntry,
  SessionSystemPromptCompositionStage,
  SessionSystemPromptConflict,
  SessionSystemPromptDisposition,
  SessionSystemPromptLayer,
  SessionSystemPromptScope,
  SessionSystemPromptStage,
  SessionSystemPromptSubmission,
} from './contract.js';

export {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  classifyBootstrapInjectionDisposition,
  createSystemPromptComposition,
  isSystemPromptIdentity,
  normalizeSessionSystemPromptComposition,
} from './normalize.js';
export type {
  SystemPromptCompositionEntryInput,
  SystemPromptCompositionStageInput,
} from './normalize.js';

export { buildSystemPromptLineage } from './lineage.js';
export type {
  SystemPromptLineage,
  SystemPromptLineageEntry,
  SystemPromptLineageStage,
} from './lineage.js';

export {
  SESSION_CONTEXT_WEIGHT_MAX_DEFERRED_TOOLS,
  SESSION_CONTEXT_WEIGHT_MAX_FILES,
  SESSION_CONTEXT_WEIGHT_MAX_SKILLS,
  SESSION_CONTEXT_WEIGHT_MAX_TOOLS,
  buildSessionContextWeight,
} from './report.js';
export type {
  SessionContextFileOrigin,
  SessionContextToolSource,
  SessionContextWeight,
  SessionContextWeightDeferredTool,
  SessionContextWeightFile,
  SessionContextWeightSkill,
  SessionContextWeightTool,
} from './report.js';

export {
  CONTEXT_CHARS_PER_TOKEN,
  CONTEXT_CRITICAL_PERCENT,
  CONTEXT_WARNING_PERCENT,
  buildContextBreakdown,
  estimateTokens,
} from './breakdown.js';
export type {
  ContextBreakdown,
  ContextBreakdownCategory,
  ContextBreakdownCategoryId,
  ContextBreakdownEntry,
  ContextBreakdownInput,
} from './breakdown.js';
