import type {
  ZavorthGovernedSubagentProfile,
  ZavorthGovernedSubagentProfileId,
} from '../../../contracts/runtime/ZavorthGovernedSubagentContract.js';
import type { SecurityPolicyBrokerDecision } from '../../../domain/security/SecurityPolicyBroker.js';
import type {
  ZavorthSubagentRuntimeExecutionMode,
  ZavorthSubagentRuntimeLimits,
  ZavorthSubagentRuntimeMode,
} from '../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import type { RuntimeRisk } from './ZavorthSubagentRuntimeHelpers.js';
import { normalizeNullable, positiveInteger } from './ZavorthSubagentRuntimeHelpers.js';
import {
  createSubagentApprovalBoundary,
  createSubagentBudget,
  createSubagentCapabilityScope,
  createSubagentResultReceipt,
  type SubagentResultReceipt,
} from '../infrastructure/agent/subagents/index.js';
import type {
  ZavorthLiveSubagentExecutionResult,
  ZavorthLiveSubagentExecutionService,
} from '../../../services/ZavorthLiveSubagentExecutionService.js';
import type { ZavorthSubagentRuntimeCommandInput } from './ZavorthSubagentRuntimeService.js';

export function pickSubagentProfiles(
  profiles: ZavorthGovernedSubagentProfile[],
  roleIds: ZavorthGovernedSubagentProfileId[],
): ZavorthGovernedSubagentProfile[] {
  const selected = roleIds
    .map((roleId) => profiles.find((profile) => profile.id === roleId))
    .filter((profile): profile is ZavorthGovernedSubagentProfile => Boolean(profile));
  return selected.length > 0 ? selected : profiles.filter((profile) => profile.id === 'planner');
}

export function buildSubagentReceipt(input: {
  profile: ZavorthGovernedSubagentProfile;
  runId: string;
  policy: SecurityPolicyBrokerDecision;
  approvalId: string | null;
  risk: RuntimeRisk;
  limits: ZavorthSubagentRuntimeLimits;
  status: 'planned' | 'completed';
}): SubagentResultReceipt {
  const readOnly = !input.risk.requiresApproval;
  const scope = createSubagentCapabilityScope({
    roleId: input.profile.id,
    mode: readOnly ? 'read_only' : input.profile.scopeMode,
    allowedTools: readOnly ? [] : input.profile.allowedToolIds,
    allowedPaths: [],
    deniedPaths: input.profile.deniedPaths,
    requiresApproval: !readOnly,
    policyTags: ['zavorth-subagent-runtime', `policy:${input.policy.action}`],
    metadata: {
      source: 'ZavorthSubagentRuntimeService',
      runId: input.runId,
    },
  });
  const budget = createSubagentBudget({
    maxToolCalls: readOnly ? 0 : input.limits.maxToolCalls,
    maxWallClockMs: input.limits.maxWallClockMs,
    maxOutputBytes: input.limits.maxOutputChars,
    metadata: {
      maxPromptChars: input.limits.maxPromptChars,
      maxFileReads: input.limits.maxFileReads,
      maxFileWrites: input.limits.maxFileWrites,
      maxNetworkCalls: input.limits.maxNetworkCalls,
      maxCostUsd: input.limits.maxCostUsd,
    },
  });
  const approvalBoundary = createSubagentApprovalBoundary({
    scope,
    budget,
    requiresApproval: !readOnly,
    inheritedApprovalId: input.approvalId,
    risk: input.risk.requiresApproval ? 'attention' : 'safe',
    approvalReason: readOnly
      ? 'Explicit read-only subagent request can run without new approval.'
      : 'Subagent operation requested sensitive capability and requires approval.',
    metadata: {
      policyReceiptId: input.policy.receipt.receiptId,
    },
  });
  return createSubagentResultReceipt({
    id: `zavorth-subagent-runtime:${input.runId}:${input.profile.id}`,
    roleId: input.profile.id,
    status: input.status,
    summary: `${input.profile.label} handled governed ${input.status} runtime boundary.`,
    scope,
    budget,
    approvalBoundary,
    risks: input.risk.reasons,
    metadata: {
      source: 'ZavorthSubagentRuntimeService',
      policyReceiptId: input.policy.receipt.receiptId,
    },
  });
}

export async function maybeExecuteLiveWorkers(
  liveSubagents: Pick<ZavorthLiveSubagentExecutionService, 'executeTeam'>,
  input: {
    input: ZavorthSubagentRuntimeCommandInput;
    executionMode: ZavorthSubagentRuntimeExecutionMode;
    runId: string;
    parentRunId: string | null;
    sessionId: string;
    task: string;
    mode: ZavorthSubagentRuntimeMode;
    channel: string;
    actorId: string | null;
    profiles: ZavorthGovernedSubagentProfile[];
    limits: ZavorthSubagentRuntimeLimits;
  },
): Promise<ZavorthLiveSubagentExecutionResult | null> {
  if (input.executionMode === 'governed-in-process') {
    return null;
  }
  if (input.executionMode !== 'live-llm' && input.executionMode !== 'dry-live') {
    return null;
  }
  return liveSubagents.executeTeam({
    executionMode: input.executionMode,
    runId: input.runId,
    parentRunId: input.parentRunId,
    sessionId: input.sessionId,
    task: input.task,
    mode: input.mode,
    channel: input.channel,
    actorId: input.actorId,
    profiles: input.profiles,
    providerName: normalizeNullable(input.input.providerName),
    modelName: normalizeNullable(input.input.modelName),
    dynamicRoles: input.input.dynamicRoles ?? null,
    workerModels: input.input.workerModels ?? null,
    maxWorkers: Math.min(
      positiveInteger(input.input.maxLiveWorkers, input.profiles.length || 1),
      input.limits.maxChildren,
    ),
    maxOutputChars: input.limits.maxOutputChars,
    maxToolCalls: input.limits.maxToolCalls,
    maxWallClockMs: input.limits.maxWallClockMs,
    maxOutputBytes: input.limits.maxOutputChars,
  });
}
