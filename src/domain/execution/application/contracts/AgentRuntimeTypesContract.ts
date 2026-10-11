/**
 * Agent runtime vocabulary types, re-exported from the execution context's
 * agent infrastructure so the guarded application tier never reaches the
 * legacy runtime root.
 */

export type * from '../../infrastructure/agent/UniversalAgentRuntimeTypes.js';
export type { AgentRunExecutionOptions } from '../../infrastructure/agent/AgentRunService.js';
