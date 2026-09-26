export const ZAVORTH_SOURCE_AGENT_RUNTIME_BRIDGE_CONTRACT_VERSION = '2026-05-05.gate-2' as const;

export type SourceAgentRuntimeToolPolicyMode =
  | 'disabled'
  | 'read-only'
  | 'configured';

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
