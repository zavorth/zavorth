import { CONTRACTS } from '../registry.js';
export const ZAVORTH_SOURCE_AGENT_RUNTIME_BRIDGE_CONTRACT_VERSION = CONTRACTS.ZAVORTH_SOURCE_AGENT_RUNTIME_BRIDGE;

export type SourceAgentRuntimeToolPolicyMode =
  | 'disabled'
  | 'read-only'
  | 'configured';

export type SourceAgentRuntimePackageName = string;

export type SourceAgentRuntimeBridgeStatus =
  | 'ready'
  | 'disabled'
  | 'missing'
  | 'owner_decision_required'
  | 'blocked';

export type SourceAgentRuntimeUsageKind =
  | 'direct-provider-sdk'
  | 'direct-vertex-sdk'
  | 'claude-agent-sdk-runtime'
  | 'transitive-acp-runtime'
  | 'claude-code-cli-backend'
  | 'acp-bridge'
  | 'lockfile-only'
  | 'unknown';

export type SourceAgentRuntimeDirectness =
  | 'direct'
  | 'indirect'
  | 'lockfile-only'
  | 'not-present';

export type SourceAgentRuntimeBridgePackSnapshot = {
  contractVersion: string;
  status: 'passed' | 'failed';
};

export type SourceAgentRuntimeToolRisk =
  | 'safe'
  | 'attention'
  | 'danger'
  | 'unknown';

export type SourceAgentRuntimeToolDecision =
  | 'allow'
  | 'deny'
  | 'approval_required';

export type SourceAgentRuntimeToolPolicyDecisionReceipt = {
  toolName: string;
  aliases: string[];
  risk: SourceAgentRuntimeToolRisk;
  decision: SourceAgentRuntimeToolDecision;
  approvalRequired: boolean;
  approvalGranted: boolean;
  reason: string;
};

export type SourceAgentRuntimeToolPolicyDoctorSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_SOURCE_AGENT_RUNTIME_BRIDGE_CONTRACT_VERSION;
  status: 'passed' | 'failed';
  mode: SourceAgentRuntimeToolPolicyMode;
  requestedTools: string[];
  approvedToolIds: string[];
  decisions: SourceAgentRuntimeToolPolicyDecisionReceipt[];
  summary: {
    allowed: number;
    denied: number;
    approvalRequired: number;
    dangerousToolsWithoutApproval: number;
    readOnlyToolsAllowed: number;
  };
  policy: {
    noFreeToolExecution: true;
    writesAndShellRequireApproval: boolean;
    deniedToolsRemainDeniedInCanUseTool: true;
    artifactFirstReceipts: true;
  };
};
