import { CONTRACTS } from '../registry.js';
export const ZAVORTH_EFFORT_CONTROL_CONTRACT_VERSION = CONTRACTS.ZAVORTH_EFFORT_CONTROL;

export type ZavorthEffortLevel = 'low' | 'standard' | 'high' | 'ultra-code';

export type ZavorthInternalEffort = 'light' | 'standard' | 'heavy';

export type ZavorthEffortModelClass = 'cheap' | 'standard' | 'premium';

/** Provider-facing reasoning effort (OpenAI/Anthropic/Codex-style). */
export type ZavorthProviderReasoningEffort =
  | 'none'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh';

export type ZavorthEffortControlSnapshot = {
  contractVersion: typeof ZAVORTH_EFFORT_CONTROL_CONTRACT_VERSION;
  generatedAt: string;
  requestedLevel: string | null;
  effectiveLevel: ZavorthEffortLevel;
  requestPreview: string | null;
  profile: string | null;
  /** Session override context when the effort was resolved for a per-session ladder. */
  session?: {
    sessionId: string;
    requestedLevel: ZavorthEffortLevel | null;
    source: 'session-override';
  } | null;
  runtime: {
    internalEffort: ZavorthInternalEffort;
    operationalReasoningSummary: string;
    exposeChainOfThought: false;
    /** Mapped provider reasoning_effort parameter. */
    providerReasoningEffort: ZavorthProviderReasoningEffort;
  };
  routing: {
    workerModelClass: ZavorthEffortModelClass;
    synthesisModelClass: ZavorthEffortModelClass;
    dynamicWorkflowsRecommended: boolean;
    agentTeamsRecommended: boolean;
    subagentsRecommended: boolean;
    routeReason: string;
  };
  budget: {
    maxCents: number;
    approvalRequiredAboveCents: number;
    maxSubagents: number;
    maxToolCalls: number;
    maxContextWindows: number;
    stopWhenExceeded: true;
  };
  approval: {
    required: boolean;
    reasons: string[];
  };
  safety: {
    noChainOfThoughtExposure: true;
    noPolicyBypass: true;
    costGuardRequired: true;
    dynamicWorkflowBudgetRequired: true;
    liveMutationStillRequiresApproval: true;
    externalIoStillRequiresApproval: true;
    rawSecretsSerialized: false;
  };
  commandPreview: {
    effort: string;
    costGuard: string;
    dynamicWorkflow: string;
    agentTeam: string;
  };
};

export type ZavorthEffortControlInput = {
  level?: unknown;
  request?: unknown;
  profile?: unknown;
  maxCents?: unknown;
  sessionId?: unknown;
};
