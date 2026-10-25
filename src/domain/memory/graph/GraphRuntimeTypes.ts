import type {
  SupervisorGraphDependencies,
  SupervisorGraphResult,
  SupervisorGraphStatus,
} from '../../domain/execution/orchestrator/graph/SupervisorGraph.js';
import type { ChatMessage } from '../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type { ExecutionIntentClassification, ExecutionModeHint } from '../ExecutionIntentClassifierService.js';
import type { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ProviderStrategyDecision } from '../ProviderStrategyService.js';
import type { SkillRoutingDecision } from '../SkillRoutingService.js';
import type { CostBudgetService } from '../../domain/governance/infrastructure/telemetry/CostBudgetService.js';
import type { TelemetryRuntimeService } from '../../domain/governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import type { TokenBudgetService } from '../../domain/governance/infrastructure/telemetry/TokenBudgetService.js';
import type { ToolRuntimeService } from '../tools/ToolRuntimeService.js';
import type { TaskCapabilityDirectives } from '../../shared/runtime/agent/tools/TaskCapabilityDirectives.js';
import type {
  WorkspaceResponseStyle,
  WorkspaceTaskKind,
  WorkspaceTaskSubtype,
} from '../WorkspaceTaskKind.js';

export type GraphRuntimeDecisionTrace = {
  executionRoute: string;
  taskKind: WorkspaceTaskKind;
  taskSubtype: WorkspaceTaskSubtype;
  responseStyle: WorkspaceResponseStyle;
  provider: {
    providerName: string;
    modelName?: string;
    profileId: string | null;
    profileLabel: string | null;
    selectionSource: ProviderStrategyDecision['selectionSource'];
    fallbackOrder: string[];
  };
  skills: {
    primarySkillName: string | null;
    supportingSkillNames: string[];
    matchedBundleTags: string[];
  };
  rationale: string[];
};

export type GraphRuntimeResult = {
  ok: boolean;
  approved: boolean;
  status: SupervisorGraphStatus;
  finalReply: string;
  iterations: number;
  criticFeedback: string | null;
  error: string | null;
  messages: SupervisorGraphResult['messages'];
  traceId: string;
  providerName: string;
  modelName?: string;
  tokenBudget: {
    used: number;
    limit: number;
    withinBudget: boolean;
  };
  costBudget: {
    estimatedCostUsd: number;
    limitUsd: number;
    withinBudget: boolean;
  };
  decisionTrace: GraphRuntimeDecisionTrace;
};

export type GraphRuntimeTaskContext = {
  initialMessages?: ChatMessage[];
  metadata?: Record<string, unknown>;
};

export type GraphExecutionProfile = {
  taskKind: WorkspaceTaskKind;
  taskSubtype: WorkspaceTaskSubtype;
  depthProfile: 'concise' | 'balanced' | 'deep';
  toolingProfile: 'minimal' | 'targeted' | 'evidence_heavy' | 'checkpointed';
  toolSelectionProfile:
    | 'general'
    | 'research'
    | 'research_summary'
    | 'code_readonly'
    | 'code_write'
    | 'automation';
  /**
   * Declarative capability directives for tool curation (F3): the task
   * declares required/excluded capability tags and required categories —
   * never tool names. `selectToolDefinitionsForProfile` crosses them with
   * each tool's declarative metadata.
   */
  toolCapabilityDirectives: TaskCapabilityDirectives;
  deliveryProfile:
    | 'direct'
    | 'summary_first'
    | 'findings_first'
    | 'decision_brief'
    | 'checkpointed'
    | 'diagnostic'
    | 'implementation_ready';
  verificationProfile: 'balanced' | 'strict' | 'evidence_required' | 'stepwise';
  providerName: string;
  modelName?: string;
  allowFallback: boolean;
  fallbackOrder: string[];
  maxIterations: number;
  maxToolRounds: number;
  intentDecision: ExecutionIntentClassification;
  providerDecision: ProviderStrategyDecision;
  skillDecision: SkillRoutingDecision;
};

export type ToolRuntimeLike = Pick<ToolRuntimeService, 'getToolDefinitions' | 'executeTool'>;

export type GraphRuntimeServiceOptions = Omit<SupervisorGraphDependencies, 'llmRuntime' | 'toolRuntime'> & {
  llmRuntime: LlmRuntimeService;
  toolRuntime?: ToolRuntimeLike;
  telemetryRuntime?: TelemetryRuntimeService;
  tokenBudgetService?: TokenBudgetService;
  costBudgetService?: CostBudgetService;
  executionIntentClassifierService?: {
    classify: (input: {
      text?: string | null;
      commandType?: string | null;
      intent?: string | null;
      executor?: string | null;
      taskKind?: WorkspaceTaskKind | null;
      taskSubtype?: WorkspaceTaskSubtype | null;
      modeHint?: ExecutionModeHint;
    }) => ExecutionIntentClassification;
  };
  providerStrategyService?: {
    resolve: (input: {
      taskKind: WorkspaceTaskKind;
      taskSubtype: WorkspaceTaskSubtype;
      configuredProviderName?: string;
      isProviderUsable?: (name: string) => boolean;
      workspaceMemory?: Record<string, unknown> | null | undefined;
    }) => ProviderStrategyDecision;
  };
  skillRoutingService?: {
    recommend: (input: {
      taskGoal: string;
      taskKind: WorkspaceTaskKind;
      taskSubtype: WorkspaceTaskSubtype;
      modeHint?: ExecutionModeHint;
      maxSupportingSkills?: number;
    }) => SkillRoutingDecision;
  };
};
