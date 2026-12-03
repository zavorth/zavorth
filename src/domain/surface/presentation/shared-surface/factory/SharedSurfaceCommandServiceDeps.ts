import type { PermissionRequest } from "../../../../../contracts/core/PermissionRequest.js";
import type { Task } from "../../../../../contracts/core/TaskContract.js";
import type { SurfaceControllerContext, SurfaceTaskDispatcherLike } from "../../../../../domain/execution/orchestrator/SurfaceRuntime.js";
import type { DesktopResourcePlaneService } from "../../../../platform-ecosystem/application/DesktopResourcePlaneService.js";
import type { CompanionControlService } from "../../../../channels/application/CompanionControlService.js";
import type { CompanionWorkspaceOptimizerService } from "../../../../channels/application/CompanionWorkspaceOptimizerService.js";
import type { ModeEscalationService } from "../../../../../application/services/ModeEscalationService.js";
import type { RuntimeDiagnosticsService } from "../../../../../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js";
import type { SupervisedRuntimeService } from "../../../../execution/application/SupervisedRuntimeService.js";
import type { AutoRepairService } from "../../../../governance/application/AutoRepairService.js";
import type { ZavorthBridgePreferenceStore } from "../../../../../domain/execution/agents/ZavorthBridgePreferenceStore.js";
import type { ZavorthChannelActionService } from "../../../../../domain/channels/application/services/ZavorthChannelActionService.js";
import type { ZavorthChannelMeshService } from "../../../../../domain/channels/application/services/ZavorthChannelMeshService.js";
import type { ZavorthGatewayService } from "../../../../gateway/application/ZavorthGatewayService.js";
import type { AIGatewayProxyService } from "../../../../gateway/application/AIGatewayProxyService.js";
import type { ZavorthMemoryPlaneService } from "../../../../memory/application/ZavorthMemoryPlaneService.js";
import type { ZavorthLayeredMemoryService } from "../../../../memory/application/ZavorthLayeredMemoryService.js";
import type { ZavorthLearningPlaneService } from "../../../../../application/services/ZavorthLearningPlaneService.js";
import type { ZavorthSessionPlaneService } from "../../../../sessions/application/ZavorthSessionPlaneService.js";
import type { ZavorthHookPlaneService } from "../../../../../application/services/ZavorthHookPlaneService.js";
import type { ZavorthPluginActionService } from "../../../../ecosystem/application/ZavorthPluginActionService.js";
import type { ZavorthPluginRegistryService } from "../../../../ecosystem/application/ZavorthPluginRegistryService.js";
import type { ZavorthPlatformRegistryService } from "../../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js";
import type { ZavorthPlatformCatalogSyncService } from "../../../../ecosystem/application/ZavorthPlatformCatalogSyncService.js";
import type { ZavorthPlatformActionService } from "../../../../platform-ecosystem/application/ZavorthPlatformActionService.js";
import type { ZavorthPackagePublisher } from "../../../../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js";
import type { ZavorthRemoteTransportActionService } from "../../../../../application/services/ZavorthRemoteTransportActionService.js";
import type { ZavorthRemoteTransportService } from "../../../../../application/services/ZavorthRemoteTransportService.js";
import type { ZavorthSecurityMeshService } from "../../../../security/application/ZavorthSecurityMeshService.js";
import type { ZavorthToolSurfaceService } from "../../../application/ZavorthToolSurfaceService.js";
import type { ZavorthTeamCatalogService } from "../../../../ecosystem/application/ZavorthTeamCatalogService.js";
import type { ZavorthTenantGovernanceActionService } from "../../../../governance/application/ZavorthTenantGovernanceActionService.js";
import type { ZavorthTenantGovernanceService } from "../../../../governance/application/ZavorthTenantGovernanceService.js";
import type { IntegrationHubService } from "../../../../ecosystem/application/IntegrationHubService.js";
import type { ChannelCommandParser } from "../../../../channels/application/commands/ChannelCommandParser.js";
import type { DiscordSurfacePolicyService } from "../../../../channels/application/DiscordSurfacePolicyService.js";
import type { ZavorthNodeMeshService } from "../../../../../application/services/ZavorthNodeMeshService.js";
import type { NodeCapabilityService } from "../../../../ecosystem/application/NodeCapabilityService.js";
import type { NodeDeviceProfileService } from "../../../../workspace/application/NodeDeviceProfileService.js";
import type { NodeInvokeService } from "../../../../../application/services/NodeInvokeService.js";
import type { NodePairingService } from "../../../../../application/services/NodePairingService.js";
import type { ProviderControlPlaneService } from "../../../../providers/application/services/ProviderControlPlaneService.js";
import type { ProviderDoctorService } from "../../../../providers/application/services/ProviderDoctorService.js";
import type { CodexRemoteControlPlaneService } from "../../../../execution/application/CodexRemoteControlPlaneService.js";
import type { CodexRemoteActionService } from "../../../../execution/application/CodexRemoteActionService.js";
import type { CodexRemoteReadModelService } from "../../../../execution/application/CodexRemoteReadModelService.js";
import type { ZavorthBridgeMobileAccessService } from "../../../../platform-ecosystem/application/ZavorthBridgeMobileAccessService.js";
import type { RuntimeAccessManifestService } from "../../../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js";
import type { RuntimeBootstrapService } from "../../../../infrastructure/application/RuntimeBootstrapService.js";
import type { RuntimeInstallJourneyService } from "../../../../channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js";
import type { RuntimeOfficialRemoteAccessService } from "../../../../channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js";
import type { GatewayCompatibilityDoctorService } from "../../../../gateway/application/GatewayCompatibilityDoctorService.js";
import type { GatewayUpstreamSyncService } from "../../../../gateway/application/GatewayUpstreamSyncService.js";
import type { ZavorthGatewayLauncherService } from "../../../../gateway/application/ZavorthGatewayLauncherService.js";
import type { SharedSurfaceConsistencyService } from "../../../../workspace/application/SharedSurfaceConsistencyService.js";
import type { SkillCatalogApiService } from "../../../../ecosystem/application/SkillCatalogApiService.js";
import type { SkillMcpSidecarService } from "../../../../providers/application/SkillMcpSidecarService.js";
import type { SkillLibraryPresentationService } from "../../../application/SkillLibraryPresentationService.js";
import type { SkillInstallPlanPresentationService } from "../../../application/SkillInstallPlanPresentationService.js";
import type { UniversalSkillBridgeActivationService } from "../../../../ecosystem/application/UniversalSkillBridgeActivationService.js";
import type { ZavorthNaturalInvocationRouter } from "../../../../gateway/application/ZavorthNaturalInvocationRouter.js";
import type { ZavorthSubagentInvocationGatewayService } from "../../../../execution/application/ZavorthSubagentInvocationGatewayService.js";
import type { PermissionService } from "../../../../../../src/domain/security/application/services/PermissionService.js";
import type { SelfModificationCommandService } from "../../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js";
import type { EngineeringCoreService } from "../../../../../application/services/EngineeringCoreService.js";
import type { ChannelInstallScaffoldService } from "../../../../../domain/channels/infrastructure/channel-core/ChannelInstallScaffoldService.js";
import type { ChannelSetupAssistantService } from "../../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js";
import type { NaturalChannelSetupTurnService } from "../../../../../domain/channels/application/setup-guidance/NaturalChannelSetupTurnService.js";
import type { ZavorthGovernanceControlPlaneService } from "../../../../governance/application/ZavorthGovernanceControlPlaneService.js";
import type { ZavorthHubActionService } from "../../../../../application/services/ZavorthHubActionService.js";
import type { ZavorthHubControlPlaneService } from "../../../../../application/services/ZavorthHubControlPlaneService.js";
import type { ZavorthQaControlPlaneService } from "../../../../../application/services/ZavorthQaControlPlaneService.js";
import type { ZavorthReplayLearningControlPlaneService } from "../../../../workspace/application/ZavorthReplayLearningControlPlaneService.js";
import type { ZavorthEcosystemControlPlaneService } from "../../../../ecosystem/application/ZavorthEcosystemControlPlaneService.js";
import type { ZavorthDistributedRuntimeControlPlaneService } from "../../../../infrastructure/application/ZavorthDistributedRuntimeControlPlaneService.js";
import type { ZavorthRuntimeStabilityControlPlaneService } from "../../../../infrastructure/application/ZavorthRuntimeStabilityControlPlaneService.js";
import type { ZavorthRolloutReadinessControlPlaneService } from "../../../../../domain/governance/infrastructure/health/ZavorthRolloutReadinessControlPlaneService.js";
import type { ZavorthNaturalSetupControlPlaneService } from "../../../../infrastructure/application/ZavorthNaturalSetupControlPlaneService.js";
import type { ZavorthAutomationControlPlaneService } from "../../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationControlPlaneService.js";
import type { ZavorthAutomationActionService } from "../../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationActionService.js";
import type { ZavorthEvalControlPlaneService } from "../../../../governance/application/ZavorthEvalControlPlaneService.js";
import type { ZavorthWatchModeControlPlaneService } from "../../../../../application/services/ZavorthWatchModeControlPlaneService.js";
import type { ZavorthTrustPlaneService } from "../../../../security/application/ZavorthTrustPlaneService.js";
import type { ZavorthTrustPlaneActionService } from "../../../../../domain/governance/infrastructure/control-planes/ZavorthTrustPlaneActionService.js";
import type { AutomaticBrowserDoctorService } from "../../../../../domain/ecosystem/mcp/AutomaticBrowserDoctorService.js";
import type { ComputerUseWatchModePolicyFileService } from "../../../../workspace/application/ComputerUseWatchModePolicyFileService.js";
import type { CapabilityLifecycleService } from "../../../../ecosystem/application/CapabilityLifecycleService.js";
import type { TaskResourcePlannerService } from "../../../../execution/application/services/TaskResourcePlannerService.js";
import type { SharedSurfaceOpsPort } from "../SharedSurfaceOpsCommandPack.js";
import type { SurfaceDecisionSpine } from "../../../../../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js";

type TaskAdvanceOptions = {
  actor?: string | null;
  reason?: string;
};

type PermissionKeyboardMarkup = {
  inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
};

import { UniversalGatewayClient } from '../UniversalGatewayClient.js';

export type SharedSurfaceCommandServiceDeps = {
  runtimeDiagnostics: RuntimeDiagnosticsService;
  /**
   * Starts the 60s OAuth connection-token refresh loop. Long-running hosts
   * (the gateway bootstrap) opt in explicitly; one-shot CLI builds and tests
   * must not leave a timer running after their work is done.
   */
  startProactiveTokenRefresh?: boolean;
  /** Pre-configured gateway client (for testing or custom transports) */
  gatewayClient?: UniversalGatewayClient;
  supervisedRuntimeService?: SupervisedRuntimeService;
  autoRepairService?: AutoRepairService;
  zavorthBridgePreferenceStore?: ZavorthBridgePreferenceStore;
  integrationHubService?: IntegrationHubService;
  gatewayService?: ZavorthGatewayService;
  channelActionService?: ZavorthChannelActionService;
  channelMeshService?: ZavorthChannelMeshService;
  securityMeshService?: ZavorthSecurityMeshService;
  pluginActionService?: ZavorthPluginActionService;
  pluginRegistryService?: ZavorthPluginRegistryService;
  platformActionService?: ZavorthPlatformActionService;
  platformRegistryService?: ZavorthPlatformRegistryService;
  platformCatalogSyncService?: ZavorthPlatformCatalogSyncService;
  platformPublisherService?: ZavorthPackagePublisher;
  remoteTransportActionService?: ZavorthRemoteTransportActionService;
  remoteTransportService?: ZavorthRemoteTransportService;
  memoryPlaneService?: ZavorthMemoryPlaneService;
  layeredMemoryService?: ZavorthLayeredMemoryService;
  learningPlaneService?: ZavorthLearningPlaneService;
  sessionPlaneService?: ZavorthSessionPlaneService;
  hookPlaneService?: ZavorthHookPlaneService;
  toolSurfaceService?: ZavorthToolSurfaceService;
  nodeMeshService?: ZavorthNodeMeshService;
  nodePairingService?: NodePairingService;
  nodeInvokeService?: NodeInvokeService;
  nodeCapabilityService?: NodeCapabilityService;
  nodeDeviceProfileService?: NodeDeviceProfileService;
  parser?: ChannelCommandParser;
  discordSurfacePolicyService?: DiscordSurfacePolicyService;
  providerControlPlaneService?: ProviderControlPlaneService;
  providerDoctorService?: ProviderDoctorService;
  zavorthBridgeMobileAccessService?: ZavorthBridgeMobileAccessService;
  runtimeAccessManifestService?: RuntimeAccessManifestService;
  runtimeBootstrapService?: RuntimeBootstrapService;
  runtimeInstallJourneyService?: RuntimeInstallJourneyService;
  runtimeOfficialRemoteAccessService?: RuntimeOfficialRemoteAccessService;
  capabilityLifecycleService?: Pick<
    CapabilityLifecycleService,
    | "buildSnapshot"
    | "buildProductModeSnapshot"
    | "getManifest"
    | "buildApprovalRequest"
    | "registerCapabilityDemand"
    | "enableCapability"
    | "disableCapability"
    | "markCapabilityState"
    | "registerCapabilityUsage"
    | "setProductMode"
  > | null;
  desktopResourcePlaneService?: Pick<
    DesktopResourcePlaneService,
    "inspectLive" | "readLatest" | "renderReport"
  > | null;
  companionControlService?: Pick<
    CompanionControlService,
    | "buildSnapshot"
    | "inspectCompanion"
    | "executeAction"
    | "renderSnapshot"
    | "renderCompanion"
    | "renderActionResult"
  > | null;
  workspaceOptimizerService?: Pick<
    CompanionWorkspaceOptimizerService,
    | "buildLoadProfile"
    | "previewOptimization"
    | "applyOptimization"
    | "renderLoadProfile"
    | "renderPreview"
    | "renderApplyResult"
  > | null;
  taskResourcePlannerService?: Pick<
    TaskResourcePlannerService,
    "planCapabilityEnable" | "renderImpactSummary" | "toMutationResourceImpact"
  > | null;
  modeEscalationService?: Pick<
    ModeEscalationService,
    "buildSnapshot" | "resolveRequest"
  > | null;
  sharedSurfaceConsistencyService?: SharedSurfaceConsistencyService;
  AIGatewayGatewayService?: AIGatewayProxyService;
  AIGatewayGatewayLauncherService?: ZavorthGatewayLauncherService;
  GatewayCompatibilityDoctorService?: GatewayCompatibilityDoctorService;
  GatewayUpstreamSyncService?: GatewayUpstreamSyncService;
  skillCatalogApiService?: SkillCatalogApiService;
  skillMcpSidecarService?: SkillMcpSidecarService;
  skillLibraryPresentationService?: SkillLibraryPresentationService;
  skillInstallPlanPresentationService?: SkillInstallPlanPresentationService;
  skillBridgeActivationService?: UniversalSkillBridgeActivationService;
  naturalInvocationRouterService?: Pick<ZavorthNaturalInvocationRouter, 'plan' | 'renderPlan'> | null;
  subagentInvocationGatewayService?: Pick<ZavorthSubagentInvocationGatewayService, 'invoke' | 'executeCommand' | 'renderReport'> | null;
  teamCatalogService?: ZavorthTeamCatalogService;
  tenantGovernanceService?: ZavorthTenantGovernanceService;
  tenantGovernanceActionService?: ZavorthTenantGovernanceActionService;
  codexRemoteControlPlaneService?: CodexRemoteControlPlaneService;
  codexRemoteActionService?: CodexRemoteActionService;
  codexRemoteReadModelService?: CodexRemoteReadModelService;
  permissionService?: PermissionService | null;
  selfModificationCommandService?: SelfModificationCommandService | null;
  taskApprovalController?: {
    handleApproval: (ctx: SurfaceControllerContext, args: string) => Promise<void>;
    handleRejection: (ctx: SurfaceControllerContext, taskId: string) => Promise<void>;
  } | null;
  taskExecutionController?: {
    handleUndo: (ctx: SurfaceControllerContext, taskId: string) => Promise<void>;
    resumeTaskExecution: (ctx: SurfaceControllerContext, task: Task) => Promise<void>;
  } | null;
  surfaceTaskDispatcher?: SurfaceTaskDispatcherLike | null;
  taskManager?: {
    getRecentTasks?: (limit?: number, userId?: string) => Task[];
    getTask?: (taskId: string) => Task | undefined;
    advanceState?: (
      task: Task,
      nextStatus: Task["status"],
      options?: TaskAdvanceOptions,
    ) => void;
  } | null;
  formatPermissionCreatedMessage?:
    | ((permission: PermissionRequest) => string)
    | null;
  buildPermissionKeyboard?: ((permission: PermissionRequest) => PermissionKeyboardMarkup) | null;
  workflowController?: {
    handleWorkflow: (ctx: unknown, args: string) => Promise<void>;
  } | null;
  engineeringCoreService?: EngineeringCoreService | null;
  channelInstallService?: Pick<
    ChannelInstallScaffoldService,
    "buildPlanForChannel" | "applyScaffold"
  > | null;
  channelSetupAssistantService?: Pick<
    ChannelSetupAssistantService,
    "buildSession" | "apply"
  > | null;
  naturalChannelSetupTurnService?: Pick<
    NaturalChannelSetupTurnService,
    "buildTurn"
  > | null;
  hubControlPlaneService?: Pick<
    ZavorthHubControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  hubActionService?: Pick<ZavorthHubActionService, "execute"> | null;
  evalControlPlaneService?: Pick<
    ZavorthEvalControlPlaneService,
    "buildSnapshot"
  > | null;
  qaControlPlaneService?: Pick<
    ZavorthQaControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  governanceControlPlaneService?: Pick<
    ZavorthGovernanceControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  replayLearningControlPlaneService?: Pick<
    ZavorthReplayLearningControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  ecosystemControlPlaneService?: Pick<
    ZavorthEcosystemControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  distributedRuntimeControlPlaneService?: Pick<
    ZavorthDistributedRuntimeControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  runtimeStabilityControlPlaneService?: Pick<
    ZavorthRuntimeStabilityControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  rolloutReadinessControlPlaneService?: Pick<
    ZavorthRolloutReadinessControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  naturalSetupControlPlaneService?: Pick<
    ZavorthNaturalSetupControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  automationControlPlaneService?: Pick<
    ZavorthAutomationControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  automationActionService?: Pick<
    ZavorthAutomationActionService,
    "execute" | "apply"
  > | null;
  watchModeControlPlaneService?: Pick<
    ZavorthWatchModeControlPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  watchModePolicyFileService?: Pick<
    ComputerUseWatchModePolicyFileService,
    "setStrictApprovalDefault" | "allowApp" | "allowSite"
  > | null;
  trustPlaneService?: Pick<
    ZavorthTrustPlaneService,
    "buildSnapshot" | "renderReport"
  > | null;
  trustPlaneActionService?: Pick<
    ZavorthTrustPlaneActionService,
    "execute" | "apply" | "rollback"
  > | null;
  mcpBrowserDoctorService?: Pick<AutomaticBrowserDoctorService, "run"> | null;
  opsController?: SharedSurfaceOpsPort | null;
  surfaceDecisionSpine?: SurfaceDecisionSpine | null;
  personaRegistryService?: import('../../../../execution/infrastructure/agent/roster/PersonaRegistryService.js').PersonaRegistryService | null;
  dynamicPersonaCompilerService?: import('../../../../execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js').DynamicPersonaCompilerService | null;
};
