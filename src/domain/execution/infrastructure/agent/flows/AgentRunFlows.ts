/**
 * Agent run flows contract (ADR-001).
 *
 * Defines the typed interface for specialized flows composed into AgentRunService.
 */

import type { IAgentRunEvidenceFlows } from './AgentRunEvidenceFlows.js';
import type { IAgentRunWatchModeFlows } from './AgentRunWatchModeFlows.js';
import type { IAgentRunSelfModificationFlows } from './AgentRunSelfModificationFlows.js';
import type { IAgentRunSwarmFlows } from '../AgentRunSwarmFlows.js';
import type { IAgentRunPlanningFlows } from './AgentRunPlanningFlows.js';

export interface AgentRunFlows {
  evidence: IAgentRunEvidenceFlows;
  watchMode: IAgentRunWatchModeFlows;
  selfModification: IAgentRunSelfModificationFlows;
  swarm: IAgentRunSwarmFlows;
  planning: IAgentRunPlanningFlows;
}
