import type { Interface as ReadlineInterface } from 'readline/promises';
/**
 * Structural stand-in for the legacy gateway event sink.
 *
 * The legacy adapter was purged; this subtree only ever needed the shape of
 * its handleEvent, so the shape is declared here instead of resurrecting the
 * deleted module. Inputs and outputs stay unknown so it keeps accepting
 * whatever the caller passes without importing the purged event contracts.
 */
export interface LegacyGatewayEventSink {
  handleEvent(event: unknown): Promise<{
    responseText?: string;
    surface?: string;
    intentCategory?: string;
  }>;
}

import type { SurfaceCommandBoundary } from '../../api/internal/InternalSurfaceApiCompat.js';
import type { ZavorthGatewayService } from '../../domain/gateway/application/ZavorthGatewayService.js';
import type { SurfaceTaskDispatcherLike } from '../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { SurfaceOperationalIntentService } from '../../domain/surface/application/SurfaceOperationalIntentService.js';
import type { SupervisedRuntimeService } from '../../domain/execution/application/SupervisedRuntimeService.js';
import type {
  RuntimeAccessReadinessService,
} from '../../domain/channels/infrastructure/runtime-access/RuntimeAccessReadinessService.js';
import type {
  RuntimeBootstrapService,
} from '../../domain/infrastructure/application/RuntimeBootstrapService.js';
import type {
  RuntimeBootstrapRepairService,
} from '../../domain/infrastructure/application/RuntimeBootstrapRepairService.js';
import type { AutoRepairService } from '../../domain/governance/application/AutoRepairService.js';
import type { ZavorthMemoryPlaneService } from '../../domain/memory/application/ZavorthMemoryPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../domain/memory/application/ZavorthLayeredMemoryService.js';
import type { ZavorthLearningPlaneService } from '../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthPlatformRegistryService } from '../../domain/platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import type { ZavorthPlatformCatalogSyncService } from '../../domain/ecosystem/application/ZavorthPlatformCatalogSyncService.js';
import type { ZavorthPlatformActionService } from '../../domain/platform-ecosystem/application/ZavorthPlatformActionService.js';
import type { ZavorthPackagePublisher } from '../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js';
import type { ZavorthNodeMeshService } from '../../application/services/ZavorthNodeMeshService.js';
import type { NodePairingService } from '../../application/services/NodePairingService.js';
import type { NodeInvokeService } from '../../application/services/NodeInvokeService.js';
import type { ZavorthSessionPlaneService } from '../../domain/sessions/application/ZavorthSessionPlaneService.js';
import type { NodeDeviceProfileService } from '../../domain/workspace/application/NodeDeviceProfileService.js';
import type { NodeCapabilityService } from '../../domain/ecosystem/application/NodeCapabilityService.js';
import type { ZavorthToolSurfaceService } from '../../domain/surface/application/ZavorthToolSurfaceService.js';
import type { ZavorthHookPlaneService } from '../../application/services/ZavorthHookPlaneService.js';
import type { AIGatewayProxyService } from '../../domain/gateway/application/AIGatewayProxyService.js';
import type { ZavorthGatewayRuntimeService } from '../../domain/gateway/application/ZavorthGatewayRuntimeService.js';
import type { ZavorthGatewayLauncherService } from '../../domain/gateway/application/ZavorthGatewayLauncherService.js';
import type { GatewayCompatibilityDoctorService } from '../../domain/gateway/application/GatewayCompatibilityDoctorService.js';
import type { GatewayUpstreamSyncService } from '../../domain/gateway/application/GatewayUpstreamSyncService.js';
import type { OperationsHealthService } from '../../domain/observability/application/OperationsHealthService.js';
import type { OperationsActionService } from '../../../src/domain/execution/infrastructure/action/OperationsActionService.js';
import type { OperationsCockpitService } from '../../domain/surface/application/OperationsDashboardService.js';
import type { OperatorBriefService } from '../../application/services/OperatorBriefService.js';
import type { ZavorthCapabilityOsService } from '../../domain/ecosystem/application/ZavorthCapabilityOsService.js';
import type { ZavorthTaskOperatingSystemService } from '../../domain/execution/application/ZavorthTaskOperatingSystemService.js';
import type { ZavorthSupervisorGraphService } from '../../domain/memory/application/ZavorthSupervisorGraphService.js';
import type { ZavorthWorkspaceMemoryOsService } from '../../domain/memory/application/ZavorthWorkspaceMemoryOsService.js';
import type { ZavorthSelfHealControlPlaneService } from '../../domain/governance/infrastructure/control-planes/ZavorthSelfHealControlPlaneService.js';
import type { ZavorthReleasePresenceControlPlaneService } from '../../domain/governance/infrastructure/release/ZavorthReleasePresenceControlPlaneService.js';
import type { ZavorthAgentGateway } from '../../domain/execution/infrastructure/agent/index.js';
import type { ExperienceCoreService } from '../../domain/surface/experience/ExperienceCoreService.js';
import type { ZavorthHeadlessApprovalMode } from './headless/ZavorthHeadlessCommand.js';
import type { ProviderOperation } from '../../domain/providers/application/services/ProviderOperationSelection.js';

export type ZavorthCliFlags = {
  command: string | null;
  repl: boolean;
  json: boolean;
  live: boolean;
  userId: string;
  // Kept rigid on purpose: flows into PlatformKey-typed sinks (ExperienceCore
  // buildHome etc.) where `| string` would collapse the union and break them.
  platform: 'web' | typeof CHANNEL_IDS.telegram | typeof CHANNEL_IDS.discord;
  chatId: string;
  sessionId: string;
  workspaceHint: string | null;
  commandText: string | null;
  headless: boolean;
  approvalMode: ZavorthHeadlessApprovalMode | null;
  resumeSessionId?: string | 'latest' | null;
  forkFromSessionId?: string | null;
  compactOnStart?: boolean;
  /**
   * Session-scoped provider overrides parsed from `--provider-<operation>`.
   * They are never persisted: the next process starts from zavorth.yml again.
   */
  providerByOperation?: Partial<Record<ProviderOperation, string>>;
  /** Session-scoped model overrides parsed from `--model-<operation>`. */
  modelByOperation?: Partial<Record<ProviderOperation, string>>;
  terminalStream?: CliTerminalStreamSink | null;
  terminalAbortSignal?: AbortSignal | null;
};

export type CliWriter = {
  line: (text: string) => void;
  error: (text: string) => void;
};

export type ZavorthCliIo = {
  write?: (value: string) => void;
  error?: (value: string) => void;
};

export type CliReadlineFactory = () => ReadlineInterface;

export type ZavorthCliRuntime = {
  commandService: SurfaceCommandBoundary;
  gatewayService: Pick<ZavorthGatewayService, 'buildHydratedSnapshot'> & Partial<Pick<
    ZavorthGatewayService,
    'buildSnapshot' | 'buildDomainSummarySnapshot' | 'buildDomainSnapshot'
  >>;
  legacyUnifiedGateway?: Pick<LegacyGatewayEventSink, 'handleEvent'> | null;
  surfaceTaskDispatcher?: SurfaceTaskDispatcherLike | null;
  surfaceOperationalIntentService?: Pick<SurfaceOperationalIntentService, 'decideResponse'> | null;
  supervisedRuntimeService?: Pick<SupervisedRuntimeService, 'inspect' | 'summarizeRecentChanges' | 'requestReload'>;
  runtimeAccessReadinessService?: Pick<RuntimeAccessReadinessService, 'inspect'> &
    Partial<Pick<RuntimeAccessReadinessService, 'inspectLive'>>;
  runtimeBootstrapService?: Pick<RuntimeBootstrapService, 'inspect'>;
  runtimeBootstrapRepairService?: Pick<RuntimeBootstrapRepairService, 'repair'>;
  autoRepairService?: Pick<AutoRepairService, 'run' | 'readLastReport' | 'summarizeLastRun'>;
  memoryPlaneService?: Pick<ZavorthMemoryPlaneService, 'buildSnapshot'>;
  layeredMemoryService?: Pick<ZavorthLayeredMemoryService, 'buildStatus' | 'search' | 'readProcedures' | 'readMetrics'>;
  learningPlaneService?: Pick<
    ZavorthLearningPlaneService,
    'buildSnapshot' | 'executeAction' | 'readMetrics' | 'resetState' | 'exportState'
  >;
  experienceCoreService?: Pick<ExperienceCoreService, 'buildHome' | 'executeCommand' | 'buildTimelineForRun'>;
  platformRegistryService?: Pick<
    ZavorthPlatformRegistryService,
    'buildSnapshot' | 'buildSummarySnapshot' | 'buildStatusSummarySnapshot'
  >;
  platformCatalogSyncService?: Pick<ZavorthPlatformCatalogSyncService, 'sync'>;
  platformActionService?: Pick<ZavorthPlatformActionService, 'execute'>;
  platformPublisherService?: Pick<ZavorthPackagePublisher, 'publishDetailed'>;
  nodeMeshService?: Pick<ZavorthNodeMeshService, 'buildSnapshot'>;
  nodePairingService?: Pick<NodePairingService, 'createPairingDraft'>;
  nodeInvokeService?: Pick<NodeInvokeService, 'invoke'>;
  sessionPlaneService?: Pick<
    ZavorthSessionPlaneService,
    'buildSnapshot' | 'buildStatusSummary' | 'renderOverviewReport' | 'renderHistoryReport' | 'sendToSession' | 'spawnSession'
  >;
  nodeDeviceProfileService?: Pick<NodeDeviceProfileService, 'listProfiles' | 'resolveProfile' | 'describeProfile'>;
  nodeCapabilityService?: Pick<NodeCapabilityService, 'listCatalog'>;
  toolSurfaceService?: Pick<ZavorthToolSurfaceService, 'buildSnapshot'>;
  hookPlaneService?: Pick<ZavorthHookPlaneService, 'buildSnapshot'>;
  gatewayControlService?: Pick<ZavorthGatewayRuntimeService, 'buildGatewayControlApiSnapshot'>;
  AIGatewayGatewayService?: Pick<AIGatewayProxyService, 'readStatus'>;
  AIGatewayGatewayLauncherService?: Pick<ZavorthGatewayLauncherService, 'ensureStarted'>;
  GatewayCompatibilityDoctorService?: Pick<GatewayCompatibilityDoctorService, 'run' | 'readLastReport'>;
  GatewayUpstreamSyncService?: Pick<GatewayUpstreamSyncService, 'sync' | 'promote' | 'rollback' | 'readLastReport'>;
  operationsHealthService?: Pick<OperationsHealthService, 'readSnapshotFast' | 'readSnapshotLive'>;
  operationsActionService?: Pick<OperationsActionService, 'listDefinitions' | 'execute'>;
  operationsCockpitService?: Pick<OperationsCockpitService, 'readSnapshot'> &
    Partial<Pick<OperationsCockpitService, 'readSnapshotFast' | 'readSnapshotLive'>>;
  operatorBriefService?: Pick<OperatorBriefService, 'readSnapshot'> &
    Partial<Pick<OperatorBriefService, 'readSnapshotFast' | 'readSnapshotLive' | 'readSnapshotFromCockpit'>>;
  capabilityOsService?: Pick<ZavorthCapabilityOsService, 'buildSnapshot' | 'explainRoute'>;
  taskOperatingSystemService?: Pick<
    ZavorthTaskOperatingSystemService,
    'buildSnapshot' | 'listArtifactsForTask' | 'buildContinuationPlan'
  >;
  supervisorGraphService?: Pick<ZavorthSupervisorGraphService, 'buildSnapshot'>;
  workspaceMemoryOsService?: Pick<ZavorthWorkspaceMemoryOsService, 'buildReview' | 'resolveFollowUp' | 'executeAction'>;
  selfHealControlPlaneService?: Pick<ZavorthSelfHealControlPlaneService, 'buildPreview' | 'buildDailyReport'>;
  releasePresenceControlPlaneService?: Pick<
    ZavorthReleasePresenceControlPlaneService,
    'buildStatus' | 'buildDiff' | 'buildRollbackPreview' | 'buildRemotePresence'
  >;
  agentGateway?: Pick<
    ZavorthAgentGateway,
    | 'handle'
    | 'addRuntimeEventBus'
    | 'removeRuntimeEventBus'
    | 'buildSnapshot'
    | 'listWorkflowJobs'
    | 'processQueuedWorkflows'
    | 'findPendingApproval'
    | 'approve'
    | 'reject'
    | 'steer'
  > & Partial<Pick<ZavorthAgentGateway, 'cancelRun' | 'queryRuns'>> | null;
  executePrompt?: (prompt: string, options?: { sessionId?: string }) => Promise<string>;
};

export type ZavorthCliServiceOverrides = {
  gateway?: Pick<ZavorthGatewayService, 'buildHydratedSnapshot'> & Partial<Pick<
    ZavorthGatewayService,
    'buildSnapshot' | 'buildDomainSummarySnapshot' | 'buildDomainSnapshot'
  >>;
  legacyUnifiedGateway?: Pick<LegacyGatewayEventSink, 'handleEvent'> | null;
  surfaceTaskDispatcher?: SurfaceTaskDispatcherLike | null;
  supervisedRuntime?: Pick<SupervisedRuntimeService, 'inspect' | 'summarizeRecentChanges' | 'requestReload'>;
  runtimeAccessReadiness?: Pick<RuntimeAccessReadinessService, 'inspect'> &
    Partial<Pick<RuntimeAccessReadinessService, 'inspectLive'>>;
  runtimeBootstrap?: Pick<RuntimeBootstrapService, 'inspect'>;
  runtimeBootstrapRepair?: Pick<RuntimeBootstrapRepairService, 'repair'>;
  autoRepair?: Pick<AutoRepairService, 'run' | 'readLastReport' | 'summarizeLastRun'>;
  memoryPlane?: Pick<ZavorthMemoryPlaneService, 'buildSnapshot'>;
  layeredMemory?: Pick<ZavorthLayeredMemoryService, 'buildStatus' | 'search' | 'readProcedures' | 'readMetrics'>;
  learningPlane?: Pick<
    ZavorthLearningPlaneService,
    'buildSnapshot' | 'executeAction' | 'readMetrics' | 'resetState' | 'exportState'
  >;
  experienceCore?: Pick<ExperienceCoreService, 'buildHome' | 'executeCommand' | 'buildTimelineForRun'>;
  platformRegistry?: Pick<
    ZavorthPlatformRegistryService,
    'buildSnapshot' | 'buildSummarySnapshot' | 'buildStatusSummarySnapshot'
  >;
  platformCatalogSync?: Pick<ZavorthPlatformCatalogSyncService, 'sync'>;
  platformAction?: Pick<ZavorthPlatformActionService, 'execute'>;
  platformPublisher?: Pick<ZavorthPackagePublisher, 'publishDetailed'>;
  nodeMesh?: Pick<ZavorthNodeMeshService, 'buildSnapshot'>;
  nodePairing?: Pick<NodePairingService, 'createPairingDraft'>;
  nodeInvoke?: Pick<NodeInvokeService, 'invoke'>;
  sessionPlane?: Pick<
    ZavorthSessionPlaneService,
    'buildSnapshot' | 'buildStatusSummary' | 'renderOverviewReport' | 'renderHistoryReport' | 'sendToSession' | 'spawnSession'
  >;
  nodeDeviceProfiles?: Pick<NodeDeviceProfileService, 'listProfiles' | 'resolveProfile' | 'describeProfile'>;
  nodeCapabilities?: Pick<NodeCapabilityService, 'listCatalog'>;
  toolSurface?: Pick<ZavorthToolSurfaceService, 'buildSnapshot'>;
  hookPlane?: Pick<ZavorthHookPlaneService, 'buildSnapshot'>;
  gatewayControl?: Pick<ZavorthGatewayRuntimeService, 'buildGatewayControlApiSnapshot'>;
  AIGatewayGateway?: Pick<AIGatewayProxyService, 'readStatus'>;
  AIGatewayGatewayLauncher?: Pick<ZavorthGatewayLauncherService, 'ensureStarted'>;
  AIGatewayCompatibilityDoctor?: Pick<GatewayCompatibilityDoctorService, 'run' | 'readLastReport'>;
  AIGatewayUpstreamSync?: Pick<GatewayUpstreamSyncService, 'sync' | 'promote' | 'rollback' | 'readLastReport'>;
  operationsHealth?: Pick<OperationsHealthService, 'readSnapshotFast' | 'readSnapshotLive'>;
  operationsAction?: Pick<OperationsActionService, 'listDefinitions' | 'execute'>;
  operationsCockpit?: Pick<OperationsCockpitService, 'readSnapshot'> &
    Partial<Pick<OperationsCockpitService, 'readSnapshotFast' | 'readSnapshotLive'>>;
  operatorBrief?: Pick<OperatorBriefService, 'readSnapshot'> &
    Partial<Pick<OperatorBriefService, 'readSnapshotFast' | 'readSnapshotLive' | 'readSnapshotFromCockpit'>>;
  capabilityOs?: Pick<ZavorthCapabilityOsService, 'buildSnapshot' | 'explainRoute'>;
  taskOperatingSystem?: Pick<
    ZavorthTaskOperatingSystemService,
    'buildSnapshot' | 'listArtifactsForTask' | 'buildContinuationPlan'
  >;
  supervisorGraph?: Pick<ZavorthSupervisorGraphService, 'buildSnapshot'>;
  workspaceMemoryOs?: Pick<ZavorthWorkspaceMemoryOsService, 'buildReview' | 'resolveFollowUp' | 'executeAction'>;
  selfHealControlPlane?: Pick<ZavorthSelfHealControlPlaneService, 'buildPreview' | 'buildDailyReport'>;
  releasePresenceControlPlane?: Pick<
    ZavorthReleasePresenceControlPlaneService,
    'buildStatus' | 'buildDiff' | 'buildRollbackPreview' | 'buildRemotePresence'
  >;
  agentGateway?: Pick<
    ZavorthAgentGateway,
    | 'handle'
    | 'addRuntimeEventBus'
    | 'removeRuntimeEventBus'
    | 'buildSnapshot'
    | 'listWorkflowJobs'
    | 'processQueuedWorkflows'
    | 'findPendingApproval'
    | 'approve'
    | 'reject'
    | 'steer'
  > & Partial<Pick<ZavorthAgentGateway, 'cancelRun' | 'queryRuns'>> | null;
  commandService?: SurfaceCommandBoundary;
};

import type { ZavorthRootConfig } from '../../shared/runtime/core/config/index.js';
import type { LLMAdapter } from '../../domain/providers/infrastructure/adapters/LLMAdapterContract.js';
import type { AgentLLMRuntime } from '../../domain/execution/infrastructure/agent/AgentLLMRuntime.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export type ZavorthCliDeps = {
  writer?: CliWriter;
  runtime?: ZavorthCliRuntime;
  readlineFactory?: CliReadlineFactory;
  config?: ZavorthRootConfig;
  agentGateway?: ZavorthCliRuntime['agentGateway'];
  commandService?: SurfaceCommandBoundary;
  profile?: CliRuntimeProfile;
  llmAdapter?: LLMAdapter;
  llmRuntime?: AgentLLMRuntime;
};

export type CliExecutionResult = {
  ok: boolean;
  handled: boolean;
  output: string[];
  error: string | null;
};

export type CliRuntimeProfile = 'ops' | 'surface' | 'summary' | 'task';

export type CliTerminalStreamEvent = {
  type: 'start' | 'delta' | 'tool' | 'done' | 'status' | 'error';
  text?: string;
  delta?: string;
  accumulated?: string;
  title?: string;
  status?: string;
  runId?: string;
  streamId?: string;
  raw?: Record<string, unknown>;
};

export type CliTerminalStreamSink = {
  onEvent: (event: CliTerminalStreamEvent) => void | Promise<void>;
};
