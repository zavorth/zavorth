/**
 * Typed host contracts and utilities for specialized flow classes.
 * Flow instances receive the host (AgentRunService) via constructor
 * and access host services and runtime state with concrete types.
 */
import type { UniversalAgentRequest } from '../UniversalAgentRuntimeTypes.js';
import type { AgentRunService } from '../AgentRunService.js';
import { normalizeText, recordOrNull } from './AgentRunValueHelpers.js';

export type AgentRunFlowHost = AgentRunService;

export { normalizeText, recordOrNull } from './AgentRunValueHelpers.js';

export type SelfModificationActionOperation = 'apply' | 'rollback';
export type SelfModificationActionRequest = {
  operation: SelfModificationActionOperation;
  toolId: 'selfmod.apply' | 'selfmod.rollback';
  targetId: string;
  targetField: 'previewId' | 'changeId';
  targetLabel: 'preview' | 'changeset';
};

export type WatchModeVisualRequest = {
  toolId: 'watchmode.control';
  objective: string;
  targetWindow: string;
  siteUrl: string | null;
  policyAllowlisted: boolean;
  policySource: string;
};

export function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(new Set(value.map((item) => normalizeText(item)).filter(Boolean)));
}

export function hasRequestedTool(input: Pick<UniversalAgentRequest, 'requestedTools'>, toolId: string): boolean {
  const normalized = normalizeText(toolId).toLowerCase();
  return Array.isArray(input.requestedTools)
    && input.requestedTools.some((tool) => normalizeText(tool).toLowerCase() === normalized);
}

