import { CONTRACTS } from '../registry.js';
import type { ZavorthUniversalSkillBridgeSnapshot } from '../skill/ZavorthUniversalSkillBridgeRuntimeContract.js';
import type { ZavorthInvocationReceipt } from './ZavorthInvocationReceiptContract.js';
import type {
  ZavorthSubagentRuntimeSnapshot,
  ZavorthSubagentRuntimeMode,
} from './ZavorthSubagentRuntimeContract.js';
import type { ZavorthSubagentAutoInvocationTelemetry } from './ZavorthSubagentAutoInvocationContract.js';
import type { ZavorthSandboxLifecyclePlan } from '../sandbox/ZavorthSandboxLifecycleContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_NATURAL_INVOCATION_CONTRACT_VERSION = CONTRACTS.ZAVORTH_NATURAL_INVOCATION;

export type ZavorthNaturalInvocationAction =
  | 'answer_directly'
  | 'use_skill'
  | 'absorb_skill_preview'
  | 'absorb_skill_apply'
  | 'spawn_subagent'
  | 'spawn_team'
  | 'large_absorption'
  | 'sandbox_lifecycle'
  | 'ask_approval'
  | 'deny';

export type ZavorthNaturalInvocationStatus =
  | 'ready'
  | 'planned'
  | 'approval-required'
  | 'denied'
  | 'ambiguous';

export type ZavorthNaturalInvocationCandidate = {
  id: string;
  label: string;
  kind: 'skill' | 'subagent' | 'team' | 'absorption' | 'sandbox_lifecycle' | 'direct';
  confidence: number;
  reason: string;
  requiresApproval: boolean;
};

export type ZavorthNaturalInvocationSurfaceCommand = {
  id: string;
  command: string;
  label: string;
  description: string;
  channels: Array<'cli' | typeof CHANNEL_IDS.telegram | typeof CHANNEL_IDS.discord | 'whatsapp' | 'signal' | 'imessage' | 'web' | string>;
  interactiveWhenSupported: boolean;
  fallbackText: string;
  requiresApproval: boolean;
};

export type ZavorthNaturalInvocationPlan = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_NATURAL_INVOCATION_CONTRACT_VERSION;
  source: 'ZavorthNaturalInvocationRouter';
  status: ZavorthNaturalInvocationStatus;
  channel: string;
  actorId: string | null;
  requestText: string;
  primaryAction: ZavorthNaturalInvocationAction;
  actions: ZavorthNaturalInvocationAction[];
  confidence: number;
  candidates: ZavorthNaturalInvocationCandidate[];
  selectedSkillName: string | null;
  selectedSubagentMode: ZavorthSubagentRuntimeMode | null;
  selectedRoleIds: string[];
  subagentAutoInvocation: ZavorthSubagentAutoInvocationTelemetry | null;
  sourcePath: string | null;
  approval: {
    required: boolean;
    reason: string | null;
    approvalId: string | null;
  };
  safety: {
    policyBrokerRequired: true;
    skillContentIsUntrustedByDefault: true;
    importedSkillsAreInstructionsOnly: true;
    liveUseRequiresApproval: true;
    workspaceMutationRequiresApproval: true;
    sensitiveNetworkRequiresApproval: true;
  };
  execution: {
    subagentRuntime: ZavorthSubagentRuntimeSnapshot | null;
    skillBridge: ZavorthUniversalSkillBridgeSnapshot | null;
    sandboxLifecycle: ZavorthSandboxLifecyclePlan | null;
  };
  surfaceCommands: ZavorthNaturalInvocationSurfaceCommand[];
  receipts: ZavorthInvocationReceipt[];
  narrative: {
    headline: string;
    summary: string;
    nextAction: string;
  };
  availableCapabilitiesCatalogue?: string | null;
  commands: {
    invoke: 'npm run zavorth:natural-invocation -- --text "<request>"';
    invokeJson: 'npm run zavorth:natural-invocation:json -- --text "<request>"';
    check: 'npm run zavorth:natural-invocation:check --silent';
    nextAction: 'Runtime gateway - Absorption Materialization And Bridge Handoff';
  };
};
