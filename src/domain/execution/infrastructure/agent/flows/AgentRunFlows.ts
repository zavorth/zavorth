/**
 * Agent run flows contract (ADR-001).
 *
 * Defines the typed interface for specialized flows composed into AgentRunService.
 */

import type { IAgentRunEvidenceFlows } from './AgentRunEvidenceFlows.js';
import type { IAgentRunWatchModeFlows } from './AgentRunWatchModeFlows.js';

export interface AgentRunFlows {
  evidence: IAgentRunEvidenceFlows;
  watchMode: IAgentRunWatchModeFlows;
}
