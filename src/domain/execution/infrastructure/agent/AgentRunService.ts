/**
 * Agent run service facade.
 *
 * Composition root of the universal agent run: wires the canonical runtimes
 * (executor, LLM, tool runtime, swarm hierarchy/scale planes, self-modification,
 * watch mode), the governed policy kernel, evidence pipeline, reply pipeline
 * and the ~30 evidence collector services, then exposes the public turn API.
 * The heavy turn flow lives in `flows/AgentRunTurnOrchestrator.ts`, the
 * evidence step catalogue in `flows/AgentRunEvidencePipelineAssembly.ts` and
 * the runtime contracts in `AgentRunServiceRuntimeContracts.ts`; the support
 * surfaces (lifecycle, governance, approval governance, runtime events,
 * execution) are delegated to their `flows/*` support modules, and the
 * specialized flows are composed as typed instances via `this.flows.*`
 * conforming to `AgentRunFlows`.
 */

import { ReplyPipeline } from '../reply/ReplyPipeline.js';
import { getSharedComposedCapabilitySearchAdapter } from '../../../ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import {
  DynamicHierarchySwarmService,
} from '../DynamicHierarchySwarmService.js';
import {
  SwarmScalePlaneService,
} from '../SwarmScalePlaneService.js';
import { AgentRunCanonicalContextService } from './AgentRunCanonicalContextService.js';
import {
  AgentRunSteeringStream,
  type AgentRunSteeringStreamAction,
} from './flows/AgentRunSteeringStream.js';
import { AgentRunCorePipeline } from './flows/AgentRunCorePipeline.js';
import type { ArchitecturalGuardianService } from '../../application/ArchitecturalGuardianService.js';
import type { DecisionCausalityService } from '../../../memory/application/DecisionCausalityService.js';
import {
  AgentRunEvidencePipeline,
  type AgentRunEvidenceCollectorId,
  type AgentRunEvidenceWorker,
} from './flows/AgentRunEvidencePipeline.js';
import { AgentRunEvidenceStore } from './flows/AgentRunEvidenceStore.js';
import {
  FailureSemanticsRegistry,
} from './flows/FailureSemanticsRegistry.js';
import { AgentRunFailureResultBuilder } from './flows/AgentRunFailureResultBuilder.js';
import {
  CapabilityNegotiationService,
  type CapabilityNegotiationSnapshot,
} from './CapabilityNegotiationService.js';
import {
  ToolRehearsalService,
  type ToolRehearsalSnapshot,
} from './ToolRehearsalService.js';
import { MemoryWithReceiptsService } from './MemoryWithReceiptsService.js';
import { RunArtifactReceiptReplayService } from './RunArtifactReceiptReplayService.js';
import { AgentRunAuditHooks } from './security/AgentRunAuditHooks.js';
import { logger } from '../../../../logger.js';

import { AgentRunFactory, type AgentRunModelPickerContractService } from './AgentRunFactory.js';
import { NaturalFirstApprovalSafetyService } from './NaturalFirstApprovalSafetyService.js';
import { SafetyNarrativeService } from './SafetyNarrativeService.js';
import { NaturalFirstMemoryContinuityService } from './NaturalFirstMemoryContinuityService.js';
import {
  AgentRunLlmRuntimeExecutor,
  type UniversalAgentLlmRuntime,
} from './flows/AgentRunLlmRuntimeExecutor.js';

import {
  AgentRunToolRuntimeHandsExecutor,
  type UniversalAgentToolRuntime,
} from './flows/AgentRunToolRuntimeHandsExecutor.js';

import {
  AgentRunIntelligenceFabricCanary,
} from './flows/AgentRunIntelligenceFabricCanary.js';

import { AgentRunExecutorBoundary } from './flows/AgentRunExecutorBoundary.js';
import {
  AgentRunMetadataEvidenceHelpers,
  type CoreDietBaselineDraft,
} from './flows/AgentRunMetadataEvidenceHelpers.js';

import { CapabilityLoopGovernanceService } from './CapabilityLoopGovernanceService.js';
import { TrustSliderPolicyService } from '../../../../shared/runtime/uni/TrustSliderPolicyService.js';
import type { TrustSliderLevel, UniversalIntentUserRole } from '../../../../shared/runtime/uni/UniversalIntentContracts.js';
import type {
  TrustSliderPolicyDecision,
} from '../../../../shared/runtime/uni/UniversalIntentContracts.js';
import type { SelfModificationPreviewResult } from '../../../../domain/governance/infrastructure/self-modification/SelfModificationCommandTypes.js';
import type { WatchModeRunSnapshot } from '../../../../application/services/ComputerUseWatchModeService.js';
import type { SelfModificationActionOperation, SelfModificationActionRequest, WatchModeVisualRequest } from './flows/AgentRunSpecializedFlowUtils.js';
import type { ExecutionEscalationDecision } from './ExecutionEscalationPolicy.js';
import type { DynamicHierarchyLaunchResult } from '../DynamicHierarchySwarmService.js';
import type { SwarmScaleSnapshot } from '../SwarmScalePlaneService.js';
import type { SwarmScalePlan } from './AgentRunSwarmFlows.js';
import type { SwarmWorkloadAssessment } from './SwarmWorkloadAssessmentService.js';

import {
  ExecutionEscalationPolicy,
} from './ExecutionEscalationPolicy.js';

import { ProviderEvaluationService } from './ProviderEvaluationService.js';
import { AgentSelfConfigService } from './AgentSelfConfigService.js';
import { ArtifactMemoryService } from './ArtifactMemoryService.js';
import {
  ZavorthLlmBrainService,
} from '../../../providers/application/services/ZavorthLlmBrainService.js';
import type { ZavorthLlmBrainSnapshot } from '../../../../contracts/runtime/ZavorthLlmBrainContract.js';
import type { ZavorthNativeAutonomySpineService } from '../../../platform-ecosystem/application/ZavorthNativeAutonomySpineService.js';
import { SkillPromotionGate } from '../../../ecosystem/application/SkillPromotionGate.js';
import { CapabilityAutopilotService } from './CapabilityAutopilotService.js';
import { AgentTeamCompilerService } from './AgentTeamCompilerService.js';
import { CrossChannelContinuityService } from './CrossChannelContinuityService.js';
import { AskBeforeAssumptionPolicyService } from './AskBeforeAssumptionPolicyService.js';
import { ProviderMeshConsolidationService } from './ProviderMeshConsolidationService.js';
import {
  UniversalIntentTrustEnforcementService,
  type UniversalIntentTrustEnforcementSnapshot,
} from './UniversalIntentTrustEnforcementService.js';

import { ProductizationEvidenceService } from './ProductizationEvidenceService.js';
import { ProductEntryRuntimeService } from './ProductEntryRuntimeService.js';
import { ReleaseInstallerRollbackPathService } from './ReleaseInstallerRollbackPathService.js';
import { PublicSiteDocsDemoSyncService } from './PublicSiteDocsDemoSyncService.js';
import { FeedbackTelemetryProductLoopService } from './FeedbackTelemetryProductLoopService.js';
import { PublicAdoptionPilotLoopService } from './PublicAdoptionPilotLoopService.js';
import { IntegrationShowcasePartnerSurfaceService } from './IntegrationShowcasePartnerSurfaceService.js';
import { ReleaseAdoptionReadinessService } from './ReleaseAdoptionReadinessService.js';
import { ReleaseCandidatePreCanaryGateService } from './ReleaseCandidatePreCanaryGateService.js';
import { BlueprintCompletionGateService } from './BlueprintCompletionGateService.js';
import { RunBudgetPolicy } from './flows/RunBudgetPolicy.js';
import { AgentRunPolicyKernel } from './flows/AgentRunPolicyKernel.js';
import { SkillMcpQuarantineService } from './SkillMcpQuarantineService.js';
import { AgentRunAutomaticSkillInvocationService } from './AgentRunAutomaticSkillInvocationService.js';
import { ToolExposurePolicy } from './ToolExposurePolicy.js';
import {
  CanonicalSessionContextAssembler,
  LightweightRunProfileClassifier,
} from './context/index.js';

import { AgentRunRiskHooks, type AgentRunRiskReviewStage } from './security/AgentRunRiskHooks.js';
import type {
  UniversalAgentExecutor,
  UniversalAgentExecutorResult,
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalAgentSteeringEntry,
} from './UniversalAgentRuntimeTypes.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { normalizeText, recordOrNull } from './flows/AgentRunValueHelpers.js';
import type {
  AgentRunExecutionOptions,
  AgentRunRuntimeEventBus,
  AgentRunRuntimeEventType,
  AgentRunServiceRuntime,
  AgentRunSteeringInput,
  SelfModificationRuntime,
  SwarmHierarchyRuntime,
  SwarmScaleLlmRuntimePort,
  SwarmScalePlaneRuntime,
  SwarmScaleToolRuntimePort,
  WatchModeRuntime,
} from './AgentRunServiceRuntimeContracts.js';
import { AgentRunLifecycleSupport } from './flows/AgentRunLifecycleSupport.js';
import { AgentRunGovernanceSupport } from './flows/AgentRunGovernanceSupport.js';
import { AgentRunApprovalGovernanceSupport } from './flows/AgentRunApprovalGovernanceSupport.js';
import { AgentRunRuntimeEventSupport } from './flows/AgentRunRuntimeEventSupport.js';
import { AgentRunExecutionSupport } from './flows/AgentRunExecutionSupport.js';
import { AgentRunEvidenceFlows } from './flows/AgentRunEvidenceFlows.js';
import { AgentRunWatchModeFlows } from './flows/AgentRunWatchModeFlows.js';
import { AgentRunSelfModificationFlows } from './flows/AgentRunSelfModificationFlows.js';
import { AgentRunSwarmFlows } from './AgentRunSwarmFlows.js';
import { AgentRunPlanningFlows } from './flows/AgentRunPlanningFlows.js';
import type { AgentRunFlows } from './flows/AgentRunFlows.js';
import { executeAgentRunTurn } from './flows/AgentRunTurnOrchestrator.js';
import { createDefaultEvidencePipeline } from './flows/AgentRunEvidencePipelineAssembly.js';

export { normalizeText, recordOrNull } from './flows/AgentRunValueHelpers.js';

export type { UniversalAgentLlmRuntime } from './flows/AgentRunLlmRuntimeExecutor.js';
export type { UniversalAgentToolRuntime } from './flows/AgentRunToolRuntimeHandsExecutor.js';
export type {
  AgentRunServiceRuntime,
  AgentRunRuntimeEventType,
  AgentRunRuntimeEventBus,
  AgentRunExecutionOptions,
  AgentRunSteeringInput,
  SelfModificationRuntime,
  WatchModeRuntime,
} from './AgentRunServiceRuntimeContracts.js';

function defaultIdFactory(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class AgentRunService {
  private readonly __agentRunServiceBrand = true;
  public readonly lifecycleSupport: AgentRunLifecycleSupport;
  public readonly governanceSupport: AgentRunGovernanceSupport;
  public readonly approvalGovernanceSupport: AgentRunApprovalGovernanceSupport;
  public readonly runtimeEventSupport: AgentRunRuntimeEventSupport;
  public readonly executionSupport: AgentRunExecutionSupport;
  public readonly flows: AgentRunFlows;

  readonly now: () => Date;
  readonly idFactory: (prefix: string) => string;
  public runtimeEventBus: AgentRunRuntimeEventBus | null;
  public readonly runtimeEventBusSubscribers: AgentRunRuntimeEventBus[] = [];
  public readonly evidenceWorkerMode: 'inline' | 'async-heavy' | 'worker-first-heavy';
  public readonly evidenceWorker: AgentRunEvidenceWorker | null;
  public readonly asyncEvidenceCollectorIds: AgentRunEvidenceCollectorId[] | null;
  readonly executor: UniversalAgentExecutor | null;
  readonly llmRuntimeExecutor: AgentRunLlmRuntimeExecutor;
  readonly steeringStream: AgentRunSteeringStream;
  public readonly onRunCreated: ((run: UniversalAgentRun, request: UniversalAgentRequest) => void) | null;
  public readonly onRunCompleted: ((run: UniversalAgentRun, request: UniversalAgentRequest, replyText: string) => void) | null;
  public readonly corePipeline: AgentRunCorePipeline<CoreDietBaselineDraft>;
  public readonly executorBoundary: AgentRunExecutorBoundary;
  public readonly swarmHierarchyService: SwarmHierarchyRuntime | null;
  public readonly swarmScalePlaneService: SwarmScalePlaneRuntime | null;
  public selfModificationService: SelfModificationRuntime | null;
  public watchModeService: WatchModeRuntime | null;
  public readonly toolRuntime: UniversalAgentToolRuntime | null;
  public readonly toolRuntimeHandsExecutor: AgentRunToolRuntimeHandsExecutor;
  public readonly toolPolicy: ToolExposurePolicy;
  public readonly runBudgetPolicy: RunBudgetPolicy;
  public readonly policyKernel: AgentRunPolicyKernel;
  public readonly failureResultBuilder: AgentRunFailureResultBuilder;
  readonly intelligenceFabricCanary: AgentRunIntelligenceFabricCanary;
  private readonly architecturalGuardian: Pick<ArchitecturalGuardianService, 'inspectRun'> | null;
  private readonly decisionCausality: Pick<DecisionCausalityService, 'recordDecision'> | null;
  public readonly executionEscalationPolicy: ExecutionEscalationPolicy;
  readonly replyPipeline: ReplyPipeline;
  readonly evidencePipeline: AgentRunEvidencePipeline;
  public readonly evidenceStore: AgentRunEvidenceStore;
  public readonly canonicalContextService: AgentRunCanonicalContextService;
  public readonly runFactory: AgentRunFactory;
  readonly riskHooks: AgentRunRiskHooks;
  readonly auditHooks: AgentRunAuditHooks;
  public readonly trustSliderPolicy: TrustSliderPolicyService;
  readonly capabilityLoopGovernance: CapabilityLoopGovernanceService;
  readonly safetyNarrative: SafetyNarrativeService;
  readonly memoryWithReceipts: MemoryWithReceiptsService;
  readonly capabilityNegotiation: CapabilityNegotiationService;
  readonly toolRehearsal: ToolRehearsalService;
  public readonly selfingZavorthControl: AgentSelfConfigService;
  public readonly agentSelfConfig: AgentSelfConfigService;
  public readonly artifactMemory: ArtifactMemoryService;
  public readonly capabilityAutopilot: CapabilityAutopilotService;
  public readonly agentTeamCompiler: AgentTeamCompilerService;
  public readonly crossChannelContinuity: CrossChannelContinuityService;
  public readonly askBeforeAssumptionPolicy: AskBeforeAssumptionPolicyService;
  public readonly providerMeshConsolidation: ProviderMeshConsolidationService;
  readonly universalIntentTrustEnforcement: UniversalIntentTrustEnforcementService;
  public readonly runArtifactReceiptReplay: RunArtifactReceiptReplayService;
  public readonly productizationEvidence: ProductizationEvidenceService;
  public readonly productEntryRuntime: ProductEntryRuntimeService;
  public readonly releaseInstallerRollbackPath: ReleaseInstallerRollbackPathService;
  public readonly publicSiteDocsDemoSync: PublicSiteDocsDemoSyncService;
  public readonly feedbackTelemetryProductLoop: FeedbackTelemetryProductLoopService;
  public readonly publicAdoptionPilotLoop: PublicAdoptionPilotLoopService;
  public readonly integrationShowcasePartnerSurface: IntegrationShowcasePartnerSurfaceService;
  public readonly releaseAdoptionReadiness: ReleaseAdoptionReadinessService;
  public readonly releaseCandidatePreCanaryGate: ReleaseCandidatePreCanaryGateService;
  public readonly blueprintCompletionGate: BlueprintCompletionGateService;
  public readonly providerArena: ProviderEvaluationService;
  public readonly providerEvaluation: ProviderEvaluationService;
  readonly skillMcpQuarantine: SkillMcpQuarantineService;
  readonly autoSkillInvocation: Pick<AgentRunAutomaticSkillInvocationService, 'apply'> | null;
  readonly llmBrain: Pick<ZavorthLlmBrainService, 'buildRunSnapshot'>;
  public readonly skillPromotionGate: Pick<
    SkillPromotionGate,
    'materializeCandidate' | 'dryPreviewFromIntent' | 'preview' | 'apply' | 'reject'
  > | null;
  public readonly nativeAutonomySpine: Pick<ZavorthNativeAutonomySpineService, 'buildSnapshot'> | null;
  public readonly modelPickerContractService: AgentRunModelPickerContractService | null;
  public readonly naturalFirstApprovalSafety: NaturalFirstApprovalSafetyService;
  public readonly naturalFirstMemoryContinuity: NaturalFirstMemoryContinuityService;
  public readonly metadataEvidenceHelpers = new AgentRunMetadataEvidenceHelpers();
  readonly appliedEvidenceSnapshotChains = new WeakSet<UniversalAgentRun>();

  constructor(runtime: AgentRunServiceRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.idFactory = runtime.idFactory || defaultIdFactory;
    this.runtimeEventBus = runtime.runtimeEventBus || null;
    this.evidenceWorker = runtime.evidenceWorker || null;
    this.evidenceWorkerMode = runtime.evidenceWorkerMode || (this.evidenceWorker ? 'worker-first-heavy' : 'inline');
    this.asyncEvidenceCollectorIds = runtime.asyncEvidenceCollectorIds || null;
    this.executor = runtime.executor || null;
    this.steeringStream = runtime.steeringStream || new AgentRunSteeringStream();
    this.onRunCreated = runtime.onRunCreated || null;
    this.onRunCompleted = runtime.onRunCompleted || null;
    this.llmRuntimeExecutor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: runtime.llmRuntime,
      toolRuntime: runtime.toolRuntime,
      steeringStream: this.steeringStream,
      publishRuntimeEvent: (run, type, payload) => this.publishRuntimeEvent(run, type, payload),
      runtimeEventStreamingEnabled: true,
      memoryPlaneService: runtime.memoryPlaneService || null,
      causalityService: runtime.causality ?? null,
    });
    this.decisionCausality = runtime.causality ?? null;
    this.swarmHierarchyService = runtime.swarmHierarchyService || null;
    this.swarmScalePlaneService = runtime.swarmScalePlaneService || new SwarmScalePlaneService({
      llmRuntime: this.toSwarmScaleLlmRuntimePort(runtime.llmRuntime),
      toolRuntime: this.toSwarmScaleToolRuntimePort(runtime.toolRuntime),
    });
    this.selfModificationService = runtime.selfModificationService || null;
    this.watchModeService = runtime.watchModeService || null;
    this.toolRuntime = runtime.toolRuntime || null;
    this.toolRuntimeHandsExecutor = new AgentRunToolRuntimeHandsExecutor();
    this.executorBoundary = new AgentRunExecutorBoundary({
      executor: this.executor,
      toolRuntime: this.toolRuntime,
      llmRuntimeExecutor: this.llmRuntimeExecutor,
      echoHandsExecutor: this.toolRuntimeHandsExecutor,
    });
    this.toolPolicy = runtime.toolPolicy || new ToolExposurePolicy();
    this.runBudgetPolicy = runtime.runBudgetPolicy || new RunBudgetPolicy();
    const failureSemanticsRegistry = runtime.failureSemanticsRegistry || new FailureSemanticsRegistry();
    this.executionEscalationPolicy = runtime.executionEscalationPolicy || new ExecutionEscalationPolicy();
    this.replyPipeline = runtime.replyPipeline || new ReplyPipeline();
    this.evidenceStore = new AgentRunEvidenceStore();
    this.canonicalContextService = new AgentRunCanonicalContextService({
      contextAssembler: runtime.contextAssembler,
      runProfileClassifier: runtime.runProfileClassifier,
      learnedKnowledgePlaneService: runtime.learnedKnowledgePlaneService,
      guardian: runtime.guardian ?? null,
      causality: runtime.causality ?? null,
    });
    this.architecturalGuardian = runtime.guardian ?? null;
    this.riskHooks = runtime.riskHooks || new AgentRunRiskHooks();
    this.auditHooks = runtime.auditHooks || new AgentRunAuditHooks();
    this.safetyNarrative = runtime.safetyNarrative || new SafetyNarrativeService({
      now: this.now,
    });
    this.memoryWithReceipts = runtime.memoryWithReceipts || new MemoryWithReceiptsService({
      now: this.now,
    });
    this.capabilityNegotiation = runtime.capabilityNegotiation || new CapabilityNegotiationService({
      now: this.now,
    });
    this.toolRehearsal = runtime.toolRehearsal || new ToolRehearsalService({
      now: this.now,
    });
    this.selfingZavorthControl = runtime.agentSelfConfig || runtime.selfingZavorthControl || new AgentSelfConfigService({
      now: this.now,
    });
    this.agentSelfConfig = this.selfingZavorthControl;
    this.artifactMemory = runtime.artifactMemory || new ArtifactMemoryService({
      now: this.now,
    });
    this.capabilityAutopilot = runtime.capabilityAutopilot || new CapabilityAutopilotService({
      now: this.now,
    });
    this.agentTeamCompiler = runtime.agentTeamCompiler || new AgentTeamCompilerService({
      now: this.now,
    });
    this.crossChannelContinuity = runtime.crossChannelContinuity || new CrossChannelContinuityService({
      now: this.now,
    });
    this.askBeforeAssumptionPolicy = runtime.askBeforeAssumptionPolicy || new AskBeforeAssumptionPolicyService({
      now: this.now,
    });
    this.providerMeshConsolidation = runtime.providerMeshConsolidation || new ProviderMeshConsolidationService({
      now: this.now,
      modelPickerContractService: runtime.modelPickerContractService,
    });
    this.universalIntentTrustEnforcement = runtime.universalIntentTrustEnforcement || new UniversalIntentTrustEnforcementService({
      now: this.now,
    });
    this.runArtifactReceiptReplay = runtime.runArtifactReceiptReplay || new RunArtifactReceiptReplayService({
      now: this.now,
    });
    this.productizationEvidence = runtime.productizationEvidence || new ProductizationEvidenceService({
      now: this.now,
    });
    this.productEntryRuntime = runtime.productEntryRuntime || new ProductEntryRuntimeService({
      now: this.now,
    });
    this.releaseInstallerRollbackPath = runtime.releaseInstallerRollbackPath || new ReleaseInstallerRollbackPathService({
      now: this.now,
    });
    this.publicSiteDocsDemoSync = runtime.publicSiteDocsDemoSync || new PublicSiteDocsDemoSyncService({
      now: this.now,
    });
    this.feedbackTelemetryProductLoop = runtime.feedbackTelemetryProductLoop || new FeedbackTelemetryProductLoopService({
      now: this.now,
    });
    this.publicAdoptionPilotLoop = runtime.publicAdoptionPilotLoop || new PublicAdoptionPilotLoopService({
      now: this.now,
    });
    this.integrationShowcasePartnerSurface = runtime.integrationShowcasePartnerSurface || new IntegrationShowcasePartnerSurfaceService({
      now: this.now,
    });
    this.releaseAdoptionReadiness = runtime.releaseAdoptionReadiness || new ReleaseAdoptionReadinessService({
      now: this.now,
    });
    this.releaseCandidatePreCanaryGate = runtime.releaseCandidatePreCanaryGate || new ReleaseCandidatePreCanaryGateService({
      now: this.now,
    });
    this.blueprintCompletionGate = runtime.blueprintCompletionGate || new BlueprintCompletionGateService({
      now: this.now,
    });
    this.providerArena = runtime.providerEvaluation || runtime.providerArena || new ProviderEvaluationService({
      now: this.now,
    });
    this.providerEvaluation = this.providerArena;
    this.skillMcpQuarantine = runtime.skillMcpQuarantine || new SkillMcpQuarantineService({
      now: this.now,
    });
    this.autoSkillInvocation = runtime.autoSkillInvocation === null
      ? null
      : runtime.autoSkillInvocation || new AgentRunAutomaticSkillInvocationService({
        now: this.now,
        capabilitySearchPort: getSharedComposedCapabilitySearchAdapter().forSource('skills'),
      });
    this.llmBrain = runtime.llmBrain || new ZavorthLlmBrainService({
      now: this.now,
    });
    this.skillPromotionGate = runtime.skillPromotionGate === null
      ? null
      : runtime.skillPromotionGate || new SkillPromotionGate({ now: this.now });
    this.nativeAutonomySpine = runtime.nativeAutonomySpine
      || (() => {
        try {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const { ZavorthNativeAutonomySpineService } = require('../../../platform-ecosystem/application/ZavorthNativeAutonomySpineService.js');
          return new ZavorthNativeAutonomySpineService({ projectRoot: process.cwd() });
        } catch (err) {
          logger.debug(`ZavorthNativeAutonomySpineService initialization skipped: ${asErrorLike(err).message}`);
          return null;
        }
      })();
    this.modelPickerContractService = runtime.modelPickerContractService || null;
    this.naturalFirstApprovalSafety = runtime.naturalFirstApprovalSafety || new NaturalFirstApprovalSafetyService();
    this.naturalFirstMemoryContinuity = runtime.naturalFirstMemoryContinuity || new NaturalFirstMemoryContinuityService();
    this.trustSliderPolicy = runtime.trustSliderPolicy || new TrustSliderPolicyService({
      now: this.now,
      idFactory: this.idFactory,
    });
    this.capabilityLoopGovernance = runtime.capabilityLoopGovernance || new CapabilityLoopGovernanceService();
    this.failureResultBuilder = new AgentRunFailureResultBuilder({
      now: this.now,
      idFactory: this.idFactory,
      failureSemanticsRegistry,
      replyPipeline: this.replyPipeline,
      riskHooks: this.riskHooks,
      auditHooks: this.auditHooks,
    });
    this.intelligenceFabricCanary = new AgentRunIntelligenceFabricCanary({
      now: this.now,
      fabric: runtime.intelligenceFabric || null,
      learning: runtime.intelligenceFabricLearning || null,
      mutationPlane: runtime.mutationPlaneService || null,
      defaultMode: runtime.intelligenceFabricMode || 'default',
    });
    const defaultProviderLabel = normalizeText(runtime.defaultProviderLabel, 'provider not configured');
    const defaultModelLabel = normalizeText(runtime.defaultModelLabel, 'model not configured');
    this.runFactory = new AgentRunFactory({
      now: this.now,
      idFactory: this.idFactory,
      toolPolicy: this.toolPolicy,
      canonicalContextService: this.canonicalContextService,
      modelPickerContractService: runtime.modelPickerContractService,
      naturalCapabilityDiscovery: runtime.naturalCapabilityDiscovery,
      universalPreviewMode: runtime.universalPreviewMode,
      profileManifestService: runtime.profileManifestService,
      defaultProviderLabel,
      defaultModelLabel,
    });
    this.evidencePipeline = this.createEvidencePipeline();
    this.policyKernel = this.createPolicyKernel();
    this.corePipeline = this.createCorePipeline();
    this.lifecycleSupport = new AgentRunLifecycleSupport(this);
    this.governanceSupport = new AgentRunGovernanceSupport(this);
    this.approvalGovernanceSupport = new AgentRunApprovalGovernanceSupport(this);
    this.runtimeEventSupport = new AgentRunRuntimeEventSupport(this);
    this.executionSupport = new AgentRunExecutionSupport(this);
    this.flows = {
      evidence: runtime.flows?.evidence ?? new AgentRunEvidenceFlows(this),
      watchMode: runtime.flows?.watchMode ?? new AgentRunWatchModeFlows(this),
      selfModification: runtime.flows?.selfModification ?? new AgentRunSelfModificationFlows(this),
      swarm: runtime.flows?.swarm ?? new AgentRunSwarmFlows(this),
      planning: runtime.flows?.planning ?? new AgentRunPlanningFlows(this),
    };
  }

  private toSwarmScaleLlmRuntimePort(
    runtime: UniversalAgentLlmRuntime | null | undefined,
  ): SwarmScaleLlmRuntimePort | null {
    if (!runtime) {
      return null;
    }
    return {
      chatDetailed: (messages, tools, options) => runtime.chatDetailed(messages, tools, options),
    };
  }

  private toSwarmScaleToolRuntimePort(
    runtime: UniversalAgentToolRuntime | null | undefined,
  ): SwarmScaleToolRuntimePort | null {
    if (!runtime) {
      return null;
    }
    return {
      getToolDefinitions: () => runtime.getToolDefinitions?.() ?? [],
      executeTool: (toolName, args) => runtime.executeTool(toolName, args),
    };
  }

  public attachSelfModificationService(service: SelfModificationRuntime | null | undefined): void {
    return this.lifecycleSupport.attachSelfModificationService(service);
  }

  public attachWatchModeService(service: WatchModeRuntime | null | undefined): void {
    return this.lifecycleSupport.attachWatchModeService(service);
  }

  public attachRuntimeEventBus(service: AgentRunRuntimeEventBus | null | undefined): void {
    return this.lifecycleSupport.attachRuntimeEventBus(service);
  }

  public addRuntimeEventBus(service: AgentRunRuntimeEventBus | null | undefined): void {
    return this.lifecycleSupport.addRuntimeEventBus(service);
  }

  public removeRuntimeEventBus(service: AgentRunRuntimeEventBus | null | undefined): void {
    return this.lifecycleSupport.removeRuntimeEventBus(service);
  }

  public recordSteering(
    run: UniversalAgentRun,
    input: AgentRunSteeringInput,
  ): UniversalAgentSteeringEntry {
    return this.lifecycleSupport.recordSteering(run, input);
  }

  public cancelSteering(
    run: UniversalAgentRun,
    steeringId: string,
    reason = 'Cancelled by operator.',
    metadata: Record<string, unknown> | null = null,
  ): UniversalAgentSteeringEntry | null {
    return this.lifecycleSupport.cancelSteering(run, steeringId, reason, metadata);
  }

  public replaceSteering(
    run: UniversalAgentRun,
    steeringId: string,
    input: AgentRunSteeringInput,
  ): UniversalAgentSteeringEntry | null {
    return this.lifecycleSupport.replaceSteering(run, steeringId, input);
  }

  public recordLifecycleDefenseReview(
    run: UniversalAgentRun,
    phase: AgentRunRiskReviewStage,
    now: string = this.now().toISOString(),
  ): void {
    return this.lifecycleSupport.recordLifecycleDefenseReview(run, phase, now);
  }

  public readEvidenceSnapshot(
    run: UniversalAgentRun,
    keyOrRefId: string,
  ): Record<string, unknown> | null {
    return this.lifecycleSupport.readEvidenceSnapshot(run, keyOrRefId);
  }

  public snapshotEvidenceRefs(run: UniversalAgentRun) {
    return this.lifecycleSupport.snapshotEvidenceRefs(run);
  }

  public findSteeringEntry(
    run: UniversalAgentRun,
    steeringId: string,
  ): UniversalAgentSteeringEntry | null {
    return this.lifecycleSupport.findSteeringEntry(run, steeringId);
  }

  public syncRunSteeringMetadata(run: UniversalAgentRun): void {
    return this.lifecycleSupport.syncRunSteeringMetadata(run);
  }

  public publishSteeringFrame(
    run: UniversalAgentRun,
    entry: UniversalAgentSteeringEntry,
    action: AgentRunSteeringStreamAction,
  ): void {
    return this.lifecycleSupport.publishSteeringFrame(run, entry, action);
  }

  public createPolicyKernel(): AgentRunPolicyKernel {
    return new AgentRunPolicyKernel({
      now: this.now,
      idFactory: this.idFactory,
      evaluateTrust: (run, request) => this.applyTrustSliderReview(run, request),
      evaluateBudget: (run, request) => this.runBudgetPolicy.evaluate({ request, run }),
      reviewPreExecution: (run) => this.applyDefenseReview(run, 'pre-executor', run.metadata),
    });
  }

  public createCorePipeline(): AgentRunCorePipeline<CoreDietBaselineDraft> {
    return new AgentRunCorePipeline<CoreDietBaselineDraft>({
      createRun: (request, baseline) => this.createRun(request, baseline),
      timeStage: (run, baseline, name, action) => this.metadataEvidenceHelpers.timeCoreDietStage(run, baseline, name, action),
      policyKernel: this.policyKernel,
      evidencePipeline: this.evidencePipeline,
      guardian: this.architecturalGuardian,
      publishRuntimeEvent: (run, type, payload) => this.publishRuntimeEvent(run, type, payload),
      finishBaseline: (run, baseline) => this.finishCoreDietBaseline(run, baseline),
      applyMetadataDiet: (run) => this.applyMetadataDiet(run),
      readTrustMode: (run) => recordOrNull(run.metadata.trustPosture)?.trustMode || null,
      resolveProfile: (run) => normalizeText(run.metadata.profile, this.metadataEvidenceHelpers.resolveCoreDietBaselineProfile(run)),
    });
  }

  public createEvidencePipeline(): AgentRunEvidencePipeline {
    return createDefaultEvidencePipeline(this);
  }

  public async run(
    input: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): Promise<UniversalAgentRunResult> {
    return executeAgentRunTurn(this, input, options);
  }

  public createNaturalFirstMemoryContinuityIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.governanceSupport.createNaturalFirstMemoryContinuityIfNeeded(run, request);
  }

  public applyNaturalFirstApprovalSafety(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): void {
    return this.governanceSupport.applyNaturalFirstApprovalSafety(run, request);
  }

  public createNaturalFirstApprovalFallbackIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.governanceSupport.createNaturalFirstApprovalFallbackIfNeeded(run, request);
  }

  public createAgenticManagedAgentPreviewIfNeeded(
    run: UniversalAgentRun,
  ): UniversalAgentRunResult | null {
    return this.governanceSupport.createAgenticManagedAgentPreviewIfNeeded(run);
  }

  public async resumeApprovedRun(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): Promise<UniversalAgentRunResult> {
    return this.governanceSupport.resumeApprovedRun(run, request, options);
  }

  public applyTrustSliderReview(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.governanceSupport.applyTrustSliderReview(run, input);
  }

  public async executeApprovedAgenticManagedAgentIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): Promise<UniversalAgentRunResult | null> {
    return this.governanceSupport.executeApprovedAgenticManagedAgentIfNeeded(run, request, options);
  }

  public applyUniversalIntentTrustEnforcement(
    run: UniversalAgentRun,
    request?: UniversalAgentRequest | null,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ): UniversalIntentTrustEnforcementSnapshot {
    return this.approvalGovernanceSupport.applyUniversalIntentTrustEnforcement(run, request, generatedAt);
  }

  public applyCapabilityLoopGovernance(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
    trustSlider: TrustSliderPolicyDecision | null = null,
  ): void {
    return this.approvalGovernanceSupport.applyCapabilityLoopGovernance(run, input, trustSlider);
  }

  public applySafetyNarrative(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ) {
    return this.approvalGovernanceSupport.applySafetyNarrative(run, generatedAt);
  }

  public applyEvidenceSnapshotChainOnce(
    run: UniversalAgentRun,
    input: UniversalAgentRequest | null,
    generatedAt: string,
  ): void {
    return this.approvalGovernanceSupport.applyEvidenceSnapshotChainOnce(run, input, generatedAt);
  }

  public applyMemoryWithReceipts(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ) {
    return this.approvalGovernanceSupport.applyMemoryWithReceipts(run, generatedAt);
  }

  public async applyAutomaticSkillInvocationIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<void> {
    return this.approvalGovernanceSupport.applyAutomaticSkillInvocationIfNeeded(run, request);
  }

  public applySkillMcpQuarantine(
    run: UniversalAgentRun,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ) {
    return this.approvalGovernanceSupport.applySkillMcpQuarantine(run, generatedAt);
  }

  public applyCapabilityNegotiation(
    run: UniversalAgentRun,
    request?: UniversalAgentRequest,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ): CapabilityNegotiationSnapshot | null {
    return this.approvalGovernanceSupport.applyCapabilityNegotiation(run, request, generatedAt);
  }

  public markCapabilityNegotiationApprovedIfNeeded(
    run: UniversalAgentRun,
    approvedAt: string = run.updatedAt || this.now().toISOString(),
  ): void {
    return this.approvalGovernanceSupport.markCapabilityNegotiationApprovedIfNeeded(run, approvedAt);
  }

  public applyToolRehearsal(
    run: UniversalAgentRun,
    request?: UniversalAgentRequest,
    generatedAt: string = run.updatedAt || this.now().toISOString(),
  ): ToolRehearsalSnapshot | null {
    return this.approvalGovernanceSupport.applyToolRehearsal(run, request, generatedAt);
  }

  public markToolRehearsalApprovedIfNeeded(
    run: UniversalAgentRun,
    approvedAt: string = run.updatedAt || this.now().toISOString(),
  ): void {
    return this.approvalGovernanceSupport.markToolRehearsalApprovedIfNeeded(run, approvedAt);
  }

  public readModelPickerContractForProviderArena() {
    if (!this.modelPickerContractService) {
      return null;
    }
    try {
      return this.modelPickerContractService.buildContract({ includeAdvanced: true });
    } catch (error: unknown) {return null;
    }
  }

  public finishCoreDietBaseline(run: UniversalAgentRun, baseline: CoreDietBaselineDraft): void {
    this.metadataEvidenceHelpers.finishCoreDietBaseline(
      run,
      baseline,
      this.countScheduledEvidenceWorkerJobs(run),
    );
  }

  public countScheduledEvidenceWorkerJobs(run: UniversalAgentRun): number {
    const evidenceWorkers = recordOrNull(run.metadata.evidenceWorkers);
    const receipts = Array.isArray(evidenceWorkers?.receipts) ? evidenceWorkers.receipts : [];
    return receipts.filter((receipt) => recordOrNull(receipt)?.status === 'scheduled').length;
  }

  public applyMetadataDiet(run: UniversalAgentRun): void {
    this.metadataEvidenceHelpers.applyMetadataDiet(run, this.evidenceStore.snapshot(run).refs);
  }

  public async publishRuntimeEvent(
    run: UniversalAgentRun,
    type: AgentRunRuntimeEventType,
    payload: Record<string, unknown> = {},
  ): Promise<void> {
    return this.runtimeEventSupport.publishRuntimeEvent(run, type, payload);
  }

  public async publishAssistantReplyStream(
    run: UniversalAgentRun,
    text: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    return this.runtimeEventSupport.publishAssistantReplyStream(run, text, metadata);
  }

  public async publishAssistantReplyStreamDone(
    run: UniversalAgentRun,
    text: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    return this.runtimeEventSupport.publishAssistantReplyStreamDone(run, text, metadata);
  }

  public chunkAssistantStreamText(text: string): string[] {
    return this.runtimeEventSupport.chunkAssistantStreamText(text);
  }

  public appendRuntimeEventReceipt(run: UniversalAgentRun, receipt: Record<string, unknown>): void {
    return this.runtimeEventSupport.appendRuntimeEventReceipt(run, receipt);
  }

  public getRuntimeEventBuses(): AgentRunRuntimeEventBus[] {
    return this.runtimeEventSupport.getRuntimeEventBuses();
  }

  public readRuntimeEventBusSnapshot(): unknown {
    return this.runtimeEventSupport.readRuntimeEventBusSnapshot();
  }

  public resolveRuntimeEventSurfaceChatId(run: UniversalAgentRun): string | null {
    return this.runtimeEventSupport.resolveRuntimeEventSurfaceChatId(run);
  }

  public resolveRuntimeEventMetadataText(run: UniversalAgentRun, key: string): string | null {
    return this.runtimeEventSupport.resolveRuntimeEventMetadataText(run, key);
  }

  public applyCachedEvidenceSnapshot<TSnapshot extends Record<string, unknown>>(
    run: UniversalAgentRun,
    key: string,
    buildSnapshot: () => TSnapshot,
    attachSnapshot: (snapshot: TSnapshot) => void,
  ): TSnapshot {
    return this.runtimeEventSupport.applyCachedEvidenceSnapshot(run, key, buildSnapshot, attachSnapshot);
  }

  public createRun(input: UniversalAgentRequest, baseline?: CoreDietBaselineDraft): UniversalAgentRun {
    const run = this.runFactory.createRun(input);
    if (baseline) {
      this.metadataEvidenceHelpers.rememberCoreDietBaseline(run, baseline);
    }
    this.evidencePipeline.applyInitial({
      run,
      request: input,
      generatedAt: run.updatedAt,
    });
    return run;
  }

  public applyIntelligenceFabricCanary(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): void {
    return this.executionSupport.applyIntelligenceFabricCanary(run, request, options);
  }

  public applyIntelligenceFabricDraftGuidanceIfRequested(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.executionSupport.applyIntelligenceFabricDraftGuidanceIfRequested(run, request);
  }

  public async execute(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): Promise<UniversalAgentExecutorResult> {
    return this.executionSupport.execute(run, request, options);
  }

  public async applyNativeAutonomySpine(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    replyText: string,
  ): Promise<void> {
    return this.executionSupport.applyNativeAutonomySpine(run, request, replyText);
  }

  public applyExecutorResult(
    run: UniversalAgentRun,
    result: UniversalAgentExecutorResult,
  ): void {
    return this.executionSupport.applyExecutorResult(run, result);
  }

  public markAcceptedSteeringApplied(run: UniversalAgentRun, now: string): void {
    return this.executionSupport.markAcceptedSteeringApplied(run, now);
  }

  public applyLlmBrainMaturity(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    executorResult: UniversalAgentExecutorResult,
  ): ZavorthLlmBrainSnapshot {
    return this.executionSupport.applyLlmBrainMaturity(run, request, executorResult);
  }

  public async publishLlmBrainRuntimeEvents(
    run: UniversalAgentRun,
    snapshot: ZavorthLlmBrainSnapshot,
    request?: UniversalAgentRequest,
  ): Promise<void> {
    return this.executionSupport.publishLlmBrainRuntimeEvents(run, snapshot, request);
  }

  public isComplexSkillPromotionRun(
    run: UniversalAgentRun,
    snapshot: ZavorthLlmBrainSnapshot,
  ): boolean {
    return this.executionSupport.isComplexSkillPromotionRun(run, snapshot);
  }

  public defenseReviewMetadataKey(phase: AgentRunRiskReviewStage): string {
    return this.executionSupport.defenseReviewMetadataKey(phase);
  }

  public applyDefenseReview(
    run: UniversalAgentRun,
    phase: AgentRunRiskReviewStage,
    metadataTarget: Record<string, unknown>,
    now: string = this.now().toISOString(),
  ): void {
    return this.executionSupport.applyDefenseReview(run, phase, metadataTarget, now);
  }

  public buildFailureResult(
    run: UniversalAgentRun,
    error: unknown,
    source: string,
  ): UniversalAgentRunResult {
    return this.executionSupport.buildFailureResult(run, error, source);
  }

  public applyProviderArena(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyProviderArena(run, generatedAt);
  }

  public applyProviderMeshConsolidation(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyProviderMeshConsolidation(run, generatedAt);
  }

  public applyArtifactMemory(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyArtifactMemory(run, generatedAt);
  }

  public applycapabilityAutopilot(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applycapabilityAutopilot(run, generatedAt);
  }

  public applyAgentTeamCompiler(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyAgentTeamCompiler(run, generatedAt);
  }

  public applyAskBeforeAssumptionPolicy(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyAskBeforeAssumptionPolicy(run, generatedAt);
  }

  public applyCrossChannelContinuity(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyCrossChannelContinuity(run, generatedAt);
  }

  public applySelfingZavorthControl(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applySelfingZavorthControl(run, generatedAt);
  }

  public applyRunArtifactReceiptReplay(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyRunArtifactReceiptReplay(run, generatedAt);
  }

  public applyProductizationEvidence(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyProductizationEvidence(run, generatedAt);
  }

  public applyProductEntryRuntime(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyProductEntryRuntime(run, generatedAt);
  }

  public applyReleaseInstallerRollbackPath(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyReleaseInstallerRollbackPath(run, generatedAt);
  }

  public applyPublicSiteDocsDemoSync(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyPublicSiteDocsDemoSync(run, generatedAt);
  }

  public applyFeedbackTelemetryProductLoop(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyFeedbackTelemetryProductLoop(run, generatedAt);
  }

  public applyPublicAdoptionPilotLoop(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyPublicAdoptionPilotLoop(run, generatedAt);
  }

  public applyIntegrationShowcasePartnerSurface(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyIntegrationShowcasePartnerSurface(run, generatedAt);
  }

  public applyReleaseAdoptionReadiness(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyReleaseAdoptionReadiness(run, generatedAt);
  }

  public applyReleaseCandidatePreCanaryGate(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyReleaseCandidatePreCanaryGate(run, generatedAt);
  }

  public applyBlueprintCompletionGate(
    run: UniversalAgentRun,
    generatedAt?: string,
  ): Record<string, unknown> | null {
    return this.flows.evidence.applyBlueprintCompletionGate(run, generatedAt);
  }

  public createWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.watchMode.createWatchModeVisualProposalIfNeeded(run, input);
  }

  public acknowledgeApprovedWatchModeVisualProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    return this.flows.watchMode.acknowledgeApprovedWatchModeVisualProposalIfNeeded(run, request);
  }

  public serializeWatchModeRun(run: WatchModeRunSnapshot): Record<string, unknown> {
    return this.flows.watchMode.serializeWatchModeRun(run);
  }

  public buildWatchModeVisualProposalReply(
    request: WatchModeVisualRequest,
    approvalId: string,
  ): string {
    return this.flows.watchMode.buildWatchModeVisualProposalReply(request, approvalId);
  }

  public resolveWatchModeVisualRequest(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): WatchModeVisualRequest | null {
    return this.flows.watchMode.resolveWatchModeVisualRequest(input, run);
  }

  public resolveWatchModeTargetWindow(
    input: UniversalAgentRequest,
    watchMode: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): string {
    return this.flows.watchMode.resolveWatchModeTargetWindow(input, watchMode, responseDecision);
  }

  public isWatchModePolicyAllowlisted(
    metadata: Record<string, unknown> | undefined,
    watchMode: Record<string, unknown> | null,
    policy: Record<string, unknown> | null,
    responseDecision: Record<string, unknown> | null,
  ): boolean {
    return this.flows.watchMode.isWatchModePolicyAllowlisted(metadata, watchMode, policy, responseDecision);
  }

  public async createSelfModificationPreviewIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    return this.flows.selfModification.createSelfModificationPreviewIfNeeded(run, input);
  }

  public createSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.selfModification.createSelfModificationActionProposalIfNeeded(run, input);
  }

  public serializeSelfModificationPreview(
    preview: SelfModificationPreviewResult,
  ): Record<string, unknown> {
    return this.flows.selfModification.serializeSelfModificationPreview(preview);
  }

  public buildSelfModificationPreviewReply(
    preview: SelfModificationPreviewResult,
    summary: string,
  ): string {
    return this.flows.selfModification.buildSelfModificationPreviewReply(preview, summary);
  }

  public async acknowledgeApprovedSelfModificationActionProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    return this.flows.selfModification.acknowledgeApprovedSelfModificationActionProposalIfNeeded(run, request);
  }

  public buildSelfModificationActionProposalReply(
    action: SelfModificationActionRequest,
    approvalId: string,
  ): string {
    return this.flows.selfModification.buildSelfModificationActionProposalReply(action, approvalId);
  }

  public resolveSelfModificationActionRequest(
    input: UniversalAgentRequest,
  ): SelfModificationActionRequest | null {
    return this.flows.selfModification.resolveSelfModificationActionRequest(input);
  }

  public resolveSelfModificationActionTargetId(
    input: UniversalAgentRequest,
    operation: SelfModificationActionOperation,
  ): string {
    return this.flows.selfModification.resolveSelfModificationActionTargetId(input, operation);
  }

  public extractSelfModificationTargetIdFromText(
    text: string,
    operation: SelfModificationActionOperation,
  ): string {
    return this.flows.selfModification.extractSelfModificationTargetIdFromText(text, operation);
  }

  public createSwarmEscalationProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.swarm.createSwarmEscalationProposalIfNeeded(run, input);
  }

  public resolveSwarmScalePlan(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): SwarmScalePlan {
    return this.flows.swarm.resolveSwarmScalePlan(input, run);
  }

  public shouldUseSwarmScalePlane(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
    assessment?: SwarmWorkloadAssessment,
  ): boolean {
    return this.flows.swarm.shouldUseSwarmScalePlane(input, run, assessment);
  }

  public buildSwarmScaleProposalReply(
    decision: ExecutionEscalationDecision,
    approvalId: string,
    scalePlan: SwarmScalePlan,
  ): string {
    return this.flows.swarm.buildSwarmScaleProposalReply(decision, approvalId, scalePlan);
  }

  public resolveSuggestedSubagents(
    metadata?: Record<string, unknown>,
  ): string[] {
    return this.flows.swarm.resolveSuggestedSubagents(metadata);
  }

  public buildSwarmEscalationReply(
    decision: ExecutionEscalationDecision,
    approvalId: string,
  ): string {
    return this.flows.swarm.buildSwarmEscalationReply(decision, approvalId);
  }

  public async executeApprovedSwarmProposalIfNeeded(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): Promise<UniversalAgentRunResult | null> {
    return this.flows.swarm.executeApprovedSwarmProposalIfNeeded(run, request);
  }

  public async executeApprovedSwarmScaleProposal(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    proposal: Record<string, unknown>,
  ): Promise<UniversalAgentRunResult | null> {
    return this.flows.swarm.executeApprovedSwarmScaleProposal(run, request, proposal);
  }

  public serializeSwarmScaleSnapshot(
    snapshot: SwarmScaleSnapshot,
  ): Record<string, unknown> {
    return this.flows.swarm.serializeSwarmScaleSnapshot(snapshot);
  }

  public buildSwarmScaleExecutionReply(
    snapshot: SwarmScaleSnapshot,
    summary: string,
  ): string {
    return this.flows.swarm.buildSwarmScaleExecutionReply(snapshot, summary);
  }

  public serializeSwarmLaunchResult(
    launchResult: DynamicHierarchyLaunchResult,
  ): Record<string, unknown> {
    return this.flows.swarm.serializeSwarmLaunchResult(launchResult);
  }

  public buildSwarmExecutionReply(
    launchResult: DynamicHierarchyLaunchResult,
    summary: string,
  ): string {
    return this.flows.swarm.buildSwarmExecutionReply(launchResult, summary);
  }

  public resolveTrustSliderDecision(input: UniversalAgentRequest): TrustSliderPolicyDecision {
    return this.flows.planning.resolveTrustSliderDecision(input);
  }

  public serializeTrustSliderDecision(decision: TrustSliderPolicyDecision): Record<string, unknown> {
    return this.flows.planning.serializeTrustSliderDecision(decision);
  }

  public resolveTrustSliderLevel(value: unknown): TrustSliderLevel | null {
    return this.flows.planning.resolveTrustSliderLevel(value);
  }

  public resolveTrustSliderUserRole(
    input: UniversalAgentRequest,
    metadata: Record<string, unknown>,
    trustSlider: Record<string, unknown> | null,
  ): UniversalIntentUserRole {
    return this.flows.planning.resolveTrustSliderUserRole(input, metadata, trustSlider);
  }

  public resolveBooleanFlag(...values: unknown[]): boolean {
    return this.flows.planning.resolveBooleanFlag(...values);
  }

  public createUniversalPreviewResultIfRequested(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.planning.createUniversalPreviewResultIfRequested(run, input);
  }

  public createCapabilityNegotiationProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.planning.createCapabilityNegotiationProposalIfNeeded(run, input);
  }

  public createCapabilityNegotiationBlockedResult(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
    snapshot: CapabilityNegotiationSnapshot,
  ): UniversalAgentRunResult {
    return this.flows.planning.createCapabilityNegotiationBlockedResult(run, input, snapshot);
  }

  public createToolRehearsalProposalIfNeeded(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): UniversalAgentRunResult | null {
    return this.flows.planning.createToolRehearsalProposalIfNeeded(run, input);
  }

  public createToolRehearsalBlockedResult(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
    snapshot: ToolRehearsalSnapshot,
  ): UniversalAgentRunResult {
    return this.flows.planning.createToolRehearsalBlockedResult(run, input, snapshot);
  }

  public canExecute(
    options?: { executor?: UniversalAgentExecutor | null; toolRuntime?: unknown | null },
    request?: UniversalAgentRequest,
  ): boolean {
    return this.flows.planning.canExecute(options, request);
  }

  public shouldBypassCapabilityNegotiationForSpecializedFlow(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): boolean {
    return this.flows.planning.shouldBypassCapabilityNegotiationForSpecializedFlow(run, input);
  }

  public shouldProposeSwarmEscalation(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): boolean {
    return this.flows.planning.shouldProposeSwarmEscalation(input, run);
  }

  public shouldCreateSelfModificationPreview(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): boolean {
    return this.flows.planning.shouldCreateSelfModificationPreview(input, run);
  }

  public shouldUseNaturalCapabilityDiscoveryWithoutNegotiation(
    run: UniversalAgentRun,
    input: UniversalAgentRequest,
  ): boolean {
    return this.flows.planning.shouldUseNaturalCapabilityDiscoveryWithoutNegotiation(run, input);
  }

  public hasResolvedTool(
    input: UniversalAgentRequest,
    toolId: string,
    run?: UniversalAgentRun | null,
  ): boolean {
    return this.flows.planning.hasResolvedTool(input, toolId, run);
  }

  public collectResolvedToolIds(
    input: UniversalAgentRequest,
    run?: UniversalAgentRun | null,
  ): string[] {
    return this.flows.planning.collectResolvedToolIds(input, run);
  }

  public collectNaturalCapabilityToolIds(
    metadata?: Record<string, unknown>,
  ): string[] {
    return this.flows.planning.collectNaturalCapabilityToolIds(metadata);
  }

  public buildUniversalPreviewReply(run: UniversalAgentRun): string {
    return this.flows.planning.buildUniversalPreviewReply(run);
  }

  public buildCapabilityNegotiationReply(
    snapshot: CapabilityNegotiationSnapshot,
    approvalId: string | null,
  ): string {
    return this.flows.planning.buildCapabilityNegotiationReply(snapshot, approvalId);
  }

  public buildToolRehearsalReply(
    snapshot: ToolRehearsalSnapshot,
    approvalId: string | null,
  ): string {
    return this.flows.planning.buildToolRehearsalReply(snapshot, approvalId);
  }

}
