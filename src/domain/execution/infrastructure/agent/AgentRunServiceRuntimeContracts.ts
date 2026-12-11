/**
 * Agent run service runtime contracts.
 *
 * Public runtime dependency bag (AgentRunServiceRuntime), runtime event bus
 * contracts, execution options, steering input and the self-modification /
 * watch-mode runtime ports of the agent run service, plus the structural
 * swarm-scale adapter ports the service narrows the canonical runtimes to.
 */

import type {
  AgentRunSteeringStream,
} from './flows/AgentRunSteeringStream.js';
import type { AgentRunFlows } from './flows/AgentRunFlows.js';
import type {
  AgentRunEvidenceCollectorId,
  AgentRunEvidenceWorker,
} from './flows/AgentRunEvidencePipeline.js';
import type { AgentRunIntelligenceFabricMode } from './flows/AgentRunIntelligenceFabricCanary.js';
import type { ArchitecturalGuardianService } from '../../application/ArchitecturalGuardianService.js';
import type { DecisionCausalityService } from '../../../memory/application/DecisionCausalityService.js';
import type { FailureSemanticsRegistry } from './flows/FailureSemanticsRegistry.js';
import type { RunBudgetPolicy } from './flows/RunBudgetPolicy.js';
import type { ToolExposurePolicy } from './ToolExposurePolicy.js';
import type { ExecutionEscalationPolicy } from './ExecutionEscalationPolicy.js';
import type { ReplyPipeline } from '../reply/ReplyPipeline.js';
import type {
  CanonicalSessionContextAssembler,
  LightweightRunProfileClassifier,
} from './context/index.js';
import type { AgentRunRiskHooks } from './security/AgentRunRiskHooks.js';
import type { AgentRunAuditHooks } from './security/AgentRunAuditHooks.js';
import type { TrustSliderPolicyService } from '../../../../shared/runtime/uni/TrustSliderPolicyService.js';
import type { CapabilityLoopGovernanceService } from './CapabilityLoopGovernanceService.js';
import type { AgentRunModelPickerContractService } from './AgentRunFactory.js';
import type { NaturalCapabilityDiscoveryService } from './NaturalCapabilityDiscoveryService.js';
import type { NaturalFirstApprovalSafetyService } from './NaturalFirstApprovalSafetyService.js';
import type { SafetyNarrativeService } from './SafetyNarrativeService.js';
import type { NaturalFirstMemoryContinuityService } from './NaturalFirstMemoryContinuityService.js';
import type { UniversalPreviewModeService } from './UniversalPreviewModeService.js';
import type { MemoryWithReceiptsService } from './MemoryWithReceiptsService.js';
import type { CapabilityNegotiationService } from './CapabilityNegotiationService.js';
import type { ToolRehearsalService } from './ToolRehearsalService.js';
import type { AgentSelfConfigService } from './AgentSelfConfigService.js';
import type { ArtifactMemoryService } from './ArtifactMemoryService.js';
import type { CapabilityAutopilotService } from './CapabilityAutopilotService.js';
import type { AgentTeamCompilerService } from './AgentTeamCompilerService.js';
import type { CrossChannelContinuityService } from './CrossChannelContinuityService.js';
import type { AskBeforeAssumptionPolicyService } from './AskBeforeAssumptionPolicyService.js';
import type { ProviderMeshConsolidationService } from './ProviderMeshConsolidationService.js';
import type {
  UniversalIntentTrustEnforcementService,
} from './UniversalIntentTrustEnforcementService.js';
import type { RunArtifactReceiptReplayService } from './RunArtifactReceiptReplayService.js';
import type { ProductizationEvidenceService } from './ProductizationEvidenceService.js';
import type { ProductEntryRuntimeService } from './ProductEntryRuntimeService.js';
import type { ReleaseInstallerRollbackPathService } from './ReleaseInstallerRollbackPathService.js';
import type { PublicSiteDocsDemoSyncService } from './PublicSiteDocsDemoSyncService.js';
import type { FeedbackTelemetryProductLoopService } from './FeedbackTelemetryProductLoopService.js';
import type { PublicAdoptionPilotLoopService } from './PublicAdoptionPilotLoopService.js';
import type { IntegrationShowcasePartnerSurfaceService } from './IntegrationShowcasePartnerSurfaceService.js';
import type { ReleaseAdoptionReadinessService } from './ReleaseAdoptionReadinessService.js';
import type { ReleaseCandidatePreCanaryGateService } from './ReleaseCandidatePreCanaryGateService.js';
import type { BlueprintCompletionGateService } from './BlueprintCompletionGateService.js';
import type { ProviderEvaluationService } from './ProviderEvaluationService.js';
import type { SkillMcpQuarantineService } from './SkillMcpQuarantineService.js';
import type { AgentRunAutomaticSkillInvocationService } from './AgentRunAutomaticSkillInvocationService.js';
import type { ZavorthLlmBrainService } from '../../../providers/application/services/ZavorthLlmBrainService.js';
import type { SkillPromotionGate } from '../../../ecosystem/application/SkillPromotionGate.js';
import type { ZavorthNativeAutonomySpineService } from '../../../platform-ecosystem/application/ZavorthNativeAutonomySpineService.js';
import type { ZavorthIntelligenceFabricLearningService } from '../../../ecosystem/application/ZavorthIntelligenceFabricLearningService.js';
import type { ZavorthIntelligenceFabricService } from '../../../workspace/application/ZavorthIntelligencePipelineService.js';
import type { ZavorthMutationPlaneService } from '../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { LearnedKnowledgePlaneService } from '../../../../domain/memory/learned-knowledge/index.js';
import type { ProfileManifestService } from '../../../workspace/application/ProfileManifestService.js';
import type { SelfModificationCommandService } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { ComputerUseWatchModeService } from '../../../../application/services/ComputerUseWatchModeService.js';
import type {
  UniversalAgentExecutionAuthority,
  UniversalAgentExecutor,
  UniversalAgentRequest,
  UniversalAgentRun,
} from './UniversalAgentRuntimeTypes.js';
import type { UniversalAgentLlmRuntime } from './flows/AgentRunLlmRuntimeExecutor.js';
import type { UniversalAgentToolRuntime } from './flows/AgentRunToolRuntimeHandsExecutor.js';
import type { ToolCall, ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  LlmRunOptions,
  LlmRuntimeResult,
} from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { DynamicHierarchySwarmService } from '../DynamicHierarchySwarmService.js';
import type { SwarmScalePlaneService } from '../SwarmScalePlaneService.js';

export type AgentRunServiceRuntime = {
  now?: () => Date;
  idFactory?: (prefix: string) => string;
  runtimeEventBus?: AgentRunRuntimeEventBus | null;
  evidenceWorkerMode?: 'inline' | 'async-heavy' | 'worker-first-heavy';
  evidenceWorker?: AgentRunEvidenceWorker | null;
  asyncEvidenceCollectorIds?: AgentRunEvidenceCollectorId[];
  executor?: UniversalAgentExecutor | null;
  llmRuntime?: UniversalAgentLlmRuntime | null;
  swarmHierarchyService?: SwarmHierarchyRuntime | null;
  swarmScalePlaneService?: SwarmScalePlaneRuntime | null;
  selfModificationService?: SelfModificationRuntime | null;
  watchModeService?: WatchModeRuntime | null;
  toolRuntime?: UniversalAgentToolRuntime | null;
  toolPolicy?: ToolExposurePolicy;
  runBudgetPolicy?: RunBudgetPolicy | null;
  failureSemanticsRegistry?: FailureSemanticsRegistry | null;
  executionEscalationPolicy?: ExecutionEscalationPolicy | null;
  replyPipeline?: ReplyPipeline;
  contextAssembler?: CanonicalSessionContextAssembler | null;
  guardian?: Pick<ArchitecturalGuardianService, 'inspectRun' | 'describePending'> | null;
  causality?: Pick<DecisionCausalityService, 'recordDecision' | 'describePendingNotices'> | null;
  runProfileClassifier?: LightweightRunProfileClassifier | null;
  learnedKnowledgePlaneService?: LearnedKnowledgePlaneService | null;
  riskHooks?: AgentRunRiskHooks | null;
  auditHooks?: AgentRunAuditHooks | null;
  trustSliderPolicy?: TrustSliderPolicyService | null;
  capabilityLoopGovernance?: CapabilityLoopGovernanceService | null;
  modelPickerContractService?: AgentRunModelPickerContractService | null;
  naturalCapabilityDiscovery?: NaturalCapabilityDiscoveryService | null;
  naturalFirstApprovalSafety?: NaturalFirstApprovalSafetyService | null;
  naturalFirstMemoryContinuity?: NaturalFirstMemoryContinuityService | null;
  universalPreviewMode?: UniversalPreviewModeService | null;
  profileManifestService?: Pick<ProfileManifestService, 'compileProfileById'> | null;
  safetyNarrative?: SafetyNarrativeService | null;
  memoryWithReceipts?: MemoryWithReceiptsService | null;
  capabilityNegotiation?: CapabilityNegotiationService | null;
  toolRehearsal?: ToolRehearsalService | null;
  selfingZavorthControl?: AgentSelfConfigService | null;
  agentSelfConfig?: AgentSelfConfigService | null;
  artifactMemory?: ArtifactMemoryService | null;
  capabilityAutopilot?: CapabilityAutopilotService | null;
  agentTeamCompiler?: AgentTeamCompilerService | null;
  crossChannelContinuity?: CrossChannelContinuityService | null;
  askBeforeAssumptionPolicy?: AskBeforeAssumptionPolicyService | null;
  providerMeshConsolidation?: ProviderMeshConsolidationService | null;
  universalIntentTrustEnforcement?: UniversalIntentTrustEnforcementService | null;
  runArtifactReceiptReplay?: RunArtifactReceiptReplayService | null;
  productizationEvidence?: ProductizationEvidenceService | null;
  productEntryRuntime?: ProductEntryRuntimeService | null;
  releaseInstallerRollbackPath?: ReleaseInstallerRollbackPathService | null;
  publicSiteDocsDemoSync?: PublicSiteDocsDemoSyncService | null;
  feedbackTelemetryProductLoop?: FeedbackTelemetryProductLoopService | null;
  publicAdoptionPilotLoop?: PublicAdoptionPilotLoopService | null;
  integrationShowcasePartnerSurface?: IntegrationShowcasePartnerSurfaceService | null;
  releaseAdoptionReadiness?: ReleaseAdoptionReadinessService | null;
  releaseCandidatePreCanaryGate?: ReleaseCandidatePreCanaryGateService | null;
  blueprintCompletionGate?: BlueprintCompletionGateService | null;
  providerArena?: ProviderEvaluationService | null;
  providerEvaluation?: ProviderEvaluationService | null;
  skillMcpQuarantine?: SkillMcpQuarantineService | null;
  autoSkillInvocation?: Pick<AgentRunAutomaticSkillInvocationService, 'apply'> | null;
  llmBrain?: Pick<ZavorthLlmBrainService, 'buildRunSnapshot'> | null;
  skillPromotionGate?: Pick<
    SkillPromotionGate,
    'materializeCandidate' | 'dryPreviewFromIntent' | 'preview' | 'apply' | 'reject'
  > | null;
  nativeAutonomySpine?: Pick<ZavorthNativeAutonomySpineService, 'buildSnapshot'> | null;
  defaultProviderLabel?: string;
  defaultModelLabel?: string;
  intelligenceFabric?: Pick<ZavorthIntelligenceFabricService, 'buildShadowSnapshot'> | null;
  intelligenceFabricLearning?: Pick<ZavorthIntelligenceFabricLearningService, 'recordSnapshot'> | null;
  mutationPlaneService?: Pick<ZavorthMutationPlaneService, 'createPlan' | 'readPlan' | 'approvePlan' | 'markApplied'> | null;
  intelligenceFabricMode?: AgentRunIntelligenceFabricMode | null;
  steeringStream?: AgentRunSteeringStream | null;
  memoryPlaneService?: {
    recordMemoryGrounded(key: string): Promise<unknown>;
    recordMemoryUnhelpful(key: string): Promise<unknown>;
  } | null;
  onRunCreated?: (run: UniversalAgentRun, request: UniversalAgentRequest) => void;
  onRunCompleted?: (run: UniversalAgentRun, request: UniversalAgentRequest, replyText: string) => void;
  flows?: AgentRunFlows;
};

export type AgentRunRuntimeEventType =
  | 'agent.run.created'
  | 'agent.policy.evaluated'
  | 'agent.approval.requested'
  | 'agent.execution.started'
  | 'agent.execution.completed'
  | 'agent.execution.failed'
  | 'agent.run.completed'
  | 'agent.stream.lifecycle'
  | 'agent.stream.tool'
  | 'agent.stream.assistant'
  | 'agent.skill.evolution.candidate'
  | 'agent.adapter.proof.required'
  | 'agent.widget.stream'
  | 'agent.widget.render'
  | 'agent.widget.state'
  | 'agent.widget.state_changed'
  | 'agent.widget.error'
  | 'agent.session.compacted'
  | 'agent.subsession.reported'
  | 'agent.budget.stall_detected'
  | 'agent.budget.cancelled'
  | 'agent.steps.updated';

export type AgentRunRuntimeEventBus = {
  emit: (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>;
  subscribe?: (listener: (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void) => void | (() => void);
  snapshot?: () => unknown;
};

export type AgentRunExecutionOptions = {
  executor?: UniversalAgentExecutor | null;
  toolRuntime?: UniversalAgentToolRuntime | null;
  /** Optional AbortSignal (voice barge-in / client cancel) */
  signal?: AbortSignal | null;
  authority?: UniversalAgentExecutionAuthority | null;
};

export type AgentRunSteeringInput = {
  text: string;
  source?: string | null;
  sessionId?: string | null;
  queueItemId?: string | null;
  replaceTargetId?: string | null;
  backoffMs?: number | null;
  maxAttempts?: number | null;
  metadata?: Record<string, unknown> | null;
};

export type SelfModificationRuntime = Pick<SelfModificationCommandService, 'createGoalPreview' | 'applyPreview' | 'rollbackChangeSet'>;
export type WatchModeRuntime = Pick<ComputerUseWatchModeService, 'startRun'>;

export type SwarmHierarchyRuntime = Pick<DynamicHierarchySwarmService, 'launchHierarchy'>
  & Partial<Pick<DynamicHierarchySwarmService, 'launchHierarchyAndWait'>>;
export type SwarmScalePlaneRuntime = Pick<SwarmScalePlaneService, 'launch' | 'resume' | 'listRuns' | 'getRun'>;

/**
 * Structural ports mirroring SwarmScalePlaneService's private runtime contracts
 * (its LlmRuntimeLike/ToolRuntimeLike are not exported). The adapters in the
 * service narrow the canonical agent runtimes to these shapes without unsafe
 * casts.
 */
export type SwarmScaleChatMessagePort = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: ToolCall[];
};

export type SwarmScaleLlmRuntimePort = {
  chatDetailed(
    messages: SwarmScaleChatMessagePort[],
    tools: ToolDefinition[],
    options: LlmRunOptions,
  ): Promise<LlmRuntimeResult>;
};

export type SwarmScaleToolRuntimePort = {
  getToolDefinitions(): ToolDefinition[];
  executeTool(toolName: string, args: unknown): Promise<string>;
};
