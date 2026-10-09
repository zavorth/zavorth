/**
 * Universal agent runtime type vocabulary.
 *
 * Type-only re-exports of the canonical runtime declarations so guarded domain
 * tiers can depend on them from an allowed root. Identity is preserved by the
 * re-export; the channel value lives in UniversalAgentChannelsContract.
 */

export type * from '../../runtime/agent/UniversalAgentRuntimeTypes.js';
export type { AgentRunExecutionOptions } from '../../runtime/agent/AgentRunService.js';
