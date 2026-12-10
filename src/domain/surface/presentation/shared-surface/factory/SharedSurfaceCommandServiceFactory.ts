import { resolveCanonicalActorUserId } from "../../../../actors/CanonicalActorResolver.js";
import { SupervisedRuntimeService } from "../../../../execution/application/SupervisedRuntimeService.js";
import { AutoRepairService } from "../../../../governance/application/AutoRepairService.js";
import { ZavorthBridgePreferenceStore } from "../../../../../domain/execution/agents/ZavorthBridgePreferenceStore.js";
import { ZavorthChannelActionService } from "../../../../../domain/channels/application/services/ZavorthChannelActionService.js";
import { ZavorthChannelMeshService } from "../../../../../domain/channels/application/services/ZavorthChannelMeshService.js";
import { ZavorthGatewayService } from "../../../../gateway/application/ZavorthGatewayService.js";
import { AIGatewayProxyService } from "../../../../gateway/application/AIGatewayProxyService.js";
import { ZavorthLayeredMemoryService } from "../../../../memory/application/ZavorthLayeredMemoryService.js";
import { ZavorthLearningPlaneService } from "../../../../../application/services/ZavorthLearningPlaneService.js";
import { ZavorthSessionToolsService } from "../../../infrastructure/session/ZavorthSessionToolsService.js";
import { ZavorthHookPlaneService } from "../../../../../application/services/ZavorthHookPlaneService.js";
import { ZavorthPluginActionService } from "../../../../ecosystem/application/ZavorthPluginActionService.js";
import { ZavorthPluginRegistryService } from "../../../../ecosystem/application/ZavorthPluginRegistryService.js";
import { ZavorthPlatformRegistryService } from "../../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js";
import { ZavorthPlatformCatalogSyncService } from "../../../../ecosystem/application/ZavorthPlatformCatalogSyncService.js";
import { ZavorthPlatformActionService } from "../../../../platform-ecosystem/application/ZavorthPlatformActionService.js";
import { ZavorthPackagePublisher } from "../../../../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js";
import { ZavorthRemoteTransportActionService } from "../../../../../application/services/ZavorthRemoteTransportActionService.js";
import { ZavorthRemoteTransportService } from "../../../../../application/services/ZavorthRemoteTransportService.js";
import { ZavorthSecurityMeshService } from "../../../../security/application/ZavorthSecurityMeshService.js";
import { ZavorthToolSurfaceService } from "../../../application/ZavorthToolSurfaceService.js";
import { ZavorthTeamCatalogService } from "../../../../ecosystem/application/ZavorthTeamCatalogService.js";
import { ZavorthTenantGovernanceActionService } from "../../../../governance/application/ZavorthTenantGovernanceActionService.js";
import { ZavorthTenantGovernanceService } from "../../../../governance/application/ZavorthTenantGovernanceService.js";
import { IntegrationHubService } from "../../../../ecosystem/application/IntegrationHubService.js";
import { ChannelCommandParser } from "../../../../channels/application/commands/ChannelCommandParser.js";
import { DiscordSurfacePolicyService } from "../../../../channels/application/DiscordSurfacePolicyService.js";
import { ZavorthNodeMeshService } from "../../../../../application/services/ZavorthNodeMeshService.js";
import { NodeCapabilityService } from "../../../../ecosystem/application/NodeCapabilityService.js";
import { NodeDeviceProfileService } from "../../../../workspace/application/NodeDeviceProfileService.js";
import { NodeInvokeService } from "../../../../../application/services/NodeInvokeService.js";
import { NodePairingService } from "../../../../../application/services/NodePairingService.js";
import { NodeRegistryService } from "../../../../../application/services/NodeRegistryService.js";
import { ProviderControlPlaneService } from "../../../../providers/application/services/ProviderControlPlaneService.js";
import { ProviderDoctorService } from "../../../../providers/application/services/ProviderDoctorService.js";
import { CodexRemoteControlPlaneService } from "../../../../execution/application/CodexRemoteControlPlaneService.js";
import { CodexRemoteActionService } from "../../../../execution/application/CodexRemoteActionService.js";
import { CodexRemoteReadModelService } from "../../../../execution/application/CodexRemoteReadModelService.js";
import { ZavorthBridgeMobileAccessService } from "../../../../platform-ecosystem/application/ZavorthBridgeMobileAccessService.js";
import { RuntimeAccessManifestService } from "../../../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js";
import { RuntimeBootstrapService } from "../../../../infrastructure/application/RuntimeBootstrapService.js";
import { RuntimeInstallJourneyService } from "../../../../channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js";
import { RuntimeOfficialRemoteAccessService } from "../../../../channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js";
import { GatewayCompatibilityDoctorService } from "../../../../gateway/application/GatewayCompatibilityDoctorService.js";
import { GatewayUpstreamSyncService } from "../../../../gateway/application/GatewayUpstreamSyncService.js";
import { ZavorthGatewayLauncherService } from "../../../../gateway/application/ZavorthGatewayLauncherService.js";
import { SharedSurfaceConsistencyService } from "../../../../workspace/application/SharedSurfaceConsistencyService.js";
import { SkillCatalogApiService } from "../../../../ecosystem/application/SkillCatalogApiService.js";
import { SkillMcpSidecarService } from "../../../../providers/application/SkillMcpSidecarService.js";
import { SkillLibraryPresentationService } from "../../../application/SkillLibraryPresentationService.js";
import { SkillInstallPlanPresentationService } from "../../../application/SkillInstallPlanPresentationService.js";
import { UniversalSkillBridgeActivationService } from "../../../../ecosystem/application/UniversalSkillBridgeActivationService.js";
import { ZavorthNaturalInvocationRouter } from "../../../../gateway/application/ZavorthNaturalInvocationRouter.js";
import { ZavorthSubagentInvocationGatewayService } from "../../../../execution/application/ZavorthSubagentInvocationGatewayService.js";
import { EngineeringCoreService } from "../../../../../application/services/EngineeringCoreService.js";
import { SupervisedExecutionGatewayService } from "../../../../execution/application/SupervisedExecutionGatewayService.js";
import { ChannelInstallScaffoldService } from "../../../../../domain/channels/infrastructure/channel-core/ChannelInstallScaffoldService.js";
import { ChannelSetupAssistantService } from "../../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js";
import { NaturalChannelSetupTurnService } from "../../../../../domain/channels/application/setup-guidance/NaturalChannelSetupTurnService.js";
import { ZavorthGovernanceControlPlaneService } from "../../../../governance/application/ZavorthGovernanceControlPlaneService.js";
import { ZavorthHubActionService } from "../../../../../application/services/ZavorthHubActionService.js";
import { ZavorthHubControlPlaneService } from "../../../../../application/services/ZavorthHubControlPlaneService.js";
import { ZavorthQaControlPlaneService } from "../../../../../application/services/ZavorthQaControlPlaneService.js";
import { ZavorthReplayLearningControlPlaneService } from "../../../../workspace/application/ZavorthReplayLearningControlPlaneService.js";
import { ZavorthEcosystemControlPlaneService } from "../../../../ecosystem/application/ZavorthEcosystemControlPlaneService.js";
import { ZavorthDistributedRuntimeControlPlaneService } from "../../../../infrastructure/application/ZavorthDistributedRuntimeControlPlaneService.js";
import { ZavorthRuntimeStabilityControlPlaneService } from "../../../../infrastructure/application/ZavorthRuntimeStabilityControlPlaneService.js";
import { ZavorthRolloutReadinessControlPlaneService } from "../../../../../domain/governance/infrastructure/health/ZavorthRolloutReadinessControlPlaneService.js";
import { ZavorthNaturalSetupControlPlaneService } from "../../../../infrastructure/application/ZavorthNaturalSetupControlPlaneService.js";
import { ZavorthAutomationControlPlaneService } from "../../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationControlPlaneService.js";
import { ZavorthAutomationActionService } from "../../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationActionService.js";
import { ZavorthEvalControlPlaneService } from "../../../../governance/application/ZavorthEvalControlPlaneService.js";
import { ZavorthEvalHistorySqliteService } from "../../../../workspace/application/ZavorthEvalHistorySqliteService.js";
import { ZavorthTelemetryLedgerService } from "../../../../observability/application/ZavorthTelemetryLedgerService.js";
import { ServiceRegistry } from "../../../../../bootstrap/ServiceRegistry.js";
import { ServiceTokens } from "../../../../../bootstrap/ServiceTokens.js";
import { ZavorthWatchModeControlPlaneService } from "../../../../../application/services/ZavorthWatchModeControlPlaneService.js";
import { ZavorthTrustPlaneService } from "../../../../security/application/ZavorthTrustPlaneService.js";
import { ZavorthTrustPlaneActionService } from "../../../../../domain/governance/infrastructure/control-planes/ZavorthTrustPlaneActionService.js";
import { McpToolPolicy } from "../../../../../domain/ecosystem/mcp/McpToolPolicy.js";
import { SkillTrustPolicyService } from "../../../../ecosystem/infrastructure/skills/SkillTrustPolicyService.js";
import { McpToolPolicyFileService } from "../../../../workspace/application/McpToolPolicyFileService.js";
import { ComputerUseWatchModePolicyFileService } from "../../../../workspace/application/ComputerUseWatchModePolicyFileService.js";
import { ProductObservabilityService } from "../../../../observability/application/ProductObservabilityService.js";
import type { TaskManagerLike as ProductObservabilityTaskManagerLike } from "../../../../../domain/observability/product-observability/types.js";
import { CapabilityLifecycleService } from "../../../../ecosystem/application/CapabilityLifecycleService.js";
import type { DesktopResourcePlaneService } from "../../../../platform-ecosystem/application/DesktopResourcePlaneService.js";
import { TaskResourcePlannerService } from "../../../../execution/application/services/TaskResourcePlannerService.js";
import { buildSharedSurfaceCommandServiceAssembly } from "./SharedSurfaceCommandServiceAssembly.js";
import type { SharedSurfaceCommandServiceDeps } from "./SharedSurfaceCommandServiceDeps.js";

export type { SharedSurfaceCommandServiceDeps };

export async function buildSharedSurfaceCommandServiceComposition(
  deps: SharedSurfaceCommandServiceDeps,
) {
  const parser = deps.parser || new ChannelCommandParser();
  const supervisedRuntimeService =
    deps.supervisedRuntimeService || new SupervisedRuntimeService();
  const autoRepairService = deps.autoRepairService || new AutoRepairService();
  const zavorthBridgePreferenceStore =
    deps.zavorthBridgePreferenceStore || new ZavorthBridgePreferenceStore();
  const integrationHubService =
    deps.integrationHubService || new IntegrationHubService();
  const gatewayService = deps.gatewayService || new ZavorthGatewayService();
  const channelMeshService =
    deps.channelMeshService || new ZavorthChannelMeshService();
  const channelActionService =
    deps.channelActionService ||
    new ZavorthChannelActionService({
      channelMeshService,
    });
  const securityMeshService =
    deps.securityMeshService || new ZavorthSecurityMeshService();
  const pluginActionService =
    deps.pluginActionService ||
    new ZavorthPluginActionService({
      integrationHubService,
    });
  const pluginRegistryService =
    deps.pluginRegistryService ||
    new ZavorthPluginRegistryService({
      integrationHubService,
    });
  const learningPlaneService =
    deps.learningPlaneService || new ZavorthLearningPlaneService();
  const platformCatalogSyncService =
    deps.platformCatalogSyncService || new ZavorthPlatformCatalogSyncService();
  const platformRegistryService =
    deps.platformRegistryService ||
    new ZavorthPlatformRegistryService({
      pluginRegistryService,
      learningPlaneService,
    });
  const platformActionService =
    deps.platformActionService ||
    new ZavorthPlatformActionService({
      platformRegistryService,
      pluginActionService,
      learningPlaneService,
    });
  const platformPublisherService =
    deps.platformPublisherService || new ZavorthPackagePublisher();
  const remoteTransportActionService =
    deps.remoteTransportActionService ||
    new ZavorthRemoteTransportActionService({
      remoteTransportService: deps.remoteTransportService,
    });
  const remoteTransportService =
    deps.remoteTransportService || new ZavorthRemoteTransportService();
  const memoryPlaneService = deps.memoryPlaneService || null;
  const layeredMemoryService =
    deps.layeredMemoryService ||
    new ZavorthLayeredMemoryService({
      memoryPlaneService: memoryPlaneService || undefined,
      learningPlaneService,
    });
  const sessionPlaneService = deps.sessionPlaneService || null;
  const hookPlaneService =
    deps.hookPlaneService || new ZavorthHookPlaneService();
  const toolSurfaceService =
    deps.toolSurfaceService ||
    new ZavorthToolSurfaceService({
      integrationHubService,
      sessionToolsService: new ZavorthSessionToolsService(),
      pluginRegistryService,
    });
  const nodeRegistry = new NodeRegistryService();
  const nodeCapabilities =
    deps.nodeCapabilityService || new NodeCapabilityService();
  const nodeDeviceProfiles =
    deps.nodeDeviceProfileService || new NodeDeviceProfileService();
  const nodePairingService =
    deps.nodePairingService ||
    new NodePairingService({
      registryService: nodeRegistry,
      capabilityService: nodeCapabilities,
      deviceProfileService: nodeDeviceProfiles,
    });
  const nodeInvokeService =
    deps.nodeInvokeService ||
    new NodeInvokeService({
      registryService: nodeRegistry,
      capabilityService: nodeCapabilities,
    });
  const nodeMeshService =
    deps.nodeMeshService ||
    new ZavorthNodeMeshService({
      registryService: nodeRegistry,
      capabilityService: nodeCapabilities,
      invokeService: nodeInvokeService,
      deviceProfileService: nodeDeviceProfiles,
    });
  const skillTrustPolicyService = new SkillTrustPolicyService();
  const trustPlaneService =
    deps.trustPlaneService ||
    new ZavorthTrustPlaneService({
      securityMeshService,
      mcpToolPolicy: McpToolPolicy.fromEnv(),
      skillTrustPolicyService,
      pluginRegistryService,
      nodeMeshService,
    });
  const trustPlaneActionService =
    deps.trustPlaneActionService ||
    new ZavorthTrustPlaneActionService({
      trustPlaneService,
      mcpToolPolicyFileService: new McpToolPolicyFileService(),
      skillTrustPolicyService,
    });
  const discordSurfacePolicyService =
    deps.discordSurfacePolicyService || new DiscordSurfacePolicyService();
  const providerControlPlaneService =
    deps.providerControlPlaneService || new ProviderControlPlaneService();
  const providerDoctorService =
    deps.providerDoctorService ||
    new ProviderDoctorService({
      providerControlPlane: providerControlPlaneService,
    });
  const codexRemoteControlPlaneService =
    deps.codexRemoteControlPlaneService || new CodexRemoteControlPlaneService();
  const codexRemoteActionService =
    deps.codexRemoteActionService ||
    new CodexRemoteActionService({
      controlPlaneService: codexRemoteControlPlaneService,
    });
  const codexRemoteReadModelService =
    deps.codexRemoteReadModelService || new CodexRemoteReadModelService();
  const permissionService = deps.permissionService || null;
  const selfModificationCommandService =
    deps.selfModificationCommandService || null;
  const taskApprovalController = deps.taskApprovalController || null;
  const taskExecutionController = deps.taskExecutionController || null;
  const surfaceTaskDispatcher = deps.surfaceTaskDispatcher || null;
  const taskManager = deps.taskManager || null;
  const workflowController = deps.workflowController || null;
  const engineeringCoreService =
    deps.engineeringCoreService ||
    new EngineeringCoreService({
      selfModificationCommandService:
        selfModificationCommandService || undefined,
      executionGatewayService: new SupervisedExecutionGatewayService(),
    });
  const channelInstallService =
    deps.channelInstallService || new ChannelInstallScaffoldService();
  const channelSetupAssistantService =
    deps.channelSetupAssistantService ||
    (channelInstallService != null && "buildReport" in channelInstallService
      ? new ChannelSetupAssistantService({
          installService: channelInstallService as Pick<ChannelInstallScaffoldService, "buildReport" | "buildPlanForChannel" | "applyScaffold">,
          channelMeshService,
        })
      : null);
  const naturalChannelSetupTurnService =
    deps.naturalChannelSetupTurnService ||
    (channelSetupAssistantService
      ? new NaturalChannelSetupTurnService({
          assistant: channelSetupAssistantService as Pick<ChannelSetupAssistantService, "buildSession" | "apply" | "runDoctor">,
          channelActions: channelActionService,
        })
      : null);
  const hubControlPlaneService =
    deps.hubControlPlaneService ||
    new ZavorthHubControlPlaneService({
      integrationHubService,
      pluginRegistryService,
      platformRegistryService,
      skillLibraryPresentationService:
        deps.skillLibraryPresentationService || undefined,
      skillInstallPlanPresentationService:
        deps.skillInstallPlanPresentationService || undefined,
    });
  const hubActionService =
    deps.hubActionService ||
    new ZavorthHubActionService({
      hubControlPlaneService,
      integrationHubService,
      pluginActionService,
      platformActionService,
      platformCatalogSyncService,
      mcpBrowserDoctorService: deps.mcpBrowserDoctorService || undefined,
    });
  const productObservabilityTaskManager: ProductObservabilityTaskManagerLike | undefined =
    taskManager && typeof taskManager.getRecentTasks === "function"
      ? {
          getRecentTasks: (limit, userId) =>
            taskManager.getRecentTasks?.(limit, userId) || [],
        }
      : undefined;
  const evalControlPlaneService =
    deps.evalControlPlaneService ||
    new ZavorthEvalControlPlaneService({
      productObservabilityService: new ProductObservabilityService(
        productObservabilityTaskManager,
        permissionService || undefined,
      ),
      telemetryLedgerService: ServiceRegistry.has(ServiceTokens.ZavorthTelemetryLedgerService)
        ? ServiceRegistry.get(ServiceTokens.ZavorthTelemetryLedgerService)
        : new ZavorthTelemetryLedgerService(),
      evalHistoryService: new ZavorthEvalHistorySqliteService(),
    });
  const qaControlPlaneService =
    deps.qaControlPlaneService || new ZavorthQaControlPlaneService();
  const replayLearningControlPlaneService =
    deps.replayLearningControlPlaneService ||
    new ZavorthReplayLearningControlPlaneService({
      memoryPlaneService: memoryPlaneService || undefined,
      layeredMemoryService,
      learningPlaneService,
    });
  const ecosystemControlPlaneService =
    deps.ecosystemControlPlaneService ||
    new ZavorthEcosystemControlPlaneService({
      platformRegistryService,
    });
  const distributedRuntimeControlPlaneService =
    deps.distributedRuntimeControlPlaneService ||
    new ZavorthDistributedRuntimeControlPlaneService({
      channelMeshService,
      nodeMeshService,
      remoteTransportService,
    });
  const runtimeStabilityControlPlaneService =
    deps.runtimeStabilityControlPlaneService ||
    new ZavorthRuntimeStabilityControlPlaneService({
      nodeMeshService,
      remoteTransportService,
    });
  const rolloutReadinessControlPlaneService =
    deps.rolloutReadinessControlPlaneService ||
    new ZavorthRolloutReadinessControlPlaneService({
      qaControlPlaneService,
      distributedRuntimeControlPlaneService,
    });
  const naturalSetupControlPlaneService =
    deps.naturalSetupControlPlaneService ||
    new ZavorthNaturalSetupControlPlaneService({
      channelSetupAssistantService: channelSetupAssistantService || undefined,
      naturalChannelSetupTurnService:
        naturalChannelSetupTurnService || undefined,
      channelMeshService,
    });
  const automationControlPlaneService =
    deps.automationControlPlaneService ||
    new ZavorthAutomationControlPlaneService();
  const automationActionService =
    deps.automationActionService ||
    new ZavorthAutomationActionService({
      controlPlaneService: automationControlPlaneService,
    });
  const watchModeControlPlaneService =
    deps.watchModeControlPlaneService ||
    new ZavorthWatchModeControlPlaneService();
  const watchModePolicyFileService =
    deps.watchModePolicyFileService ||
    new ComputerUseWatchModePolicyFileService();
  const formatPermissionCreatedMessage =
    deps.formatPermissionCreatedMessage || null;
  const buildPermissionKeyboard = deps.buildPermissionKeyboard || null;
  const zavorthBridgeMobileAccessService =
    deps.zavorthBridgeMobileAccessService || new ZavorthBridgeMobileAccessService();
  const runtimeAccessManifestService =
    deps.runtimeAccessManifestService || new RuntimeAccessManifestService();
  const runtimeBootstrapService =
    deps.runtimeBootstrapService || new RuntimeBootstrapService();
  const runtimeInstallJourneyService =
    deps.runtimeInstallJourneyService || new RuntimeInstallJourneyService();
  const runtimeOfficialRemoteAccessService =
    deps.runtimeOfficialRemoteAccessService ||
    new RuntimeOfficialRemoteAccessService();
  const capabilityLifecycleService =
    deps.capabilityLifecycleService || new CapabilityLifecycleService();
  const desktopResourcePlaneService = deps.desktopResourcePlaneService || null;
  const companionControlService = deps.companionControlService || null;
  const workspaceOptimizerService = deps.workspaceOptimizerService || null;
  const taskResourcePlannerService =
    deps.taskResourcePlannerService ||
    new TaskResourcePlannerService({
      capabilityLifecycle: capabilityLifecycleService as Pick<CapabilityLifecycleService, "getManifest">,
      desktopResources: desktopResourcePlaneService as Pick<DesktopResourcePlaneService, "readLatest" | "inspectLive"> | null,
    });
  const modeEscalationService = deps.modeEscalationService || null;
  const sharedSurfaceConsistencyService =
    deps.sharedSurfaceConsistencyService || new SharedSurfaceConsistencyService();
  const AIGatewayGatewayService =
    deps.AIGatewayGatewayService || new AIGatewayProxyService();
  const AIGatewayGatewayLauncherService =
    deps.AIGatewayGatewayLauncherService ||
    new ZavorthGatewayLauncherService({
      gatewayService: AIGatewayGatewayService,
    });
  const gatewayCompatibilityDoctorService =
    deps.GatewayCompatibilityDoctorService ||
    new GatewayCompatibilityDoctorService({
      gatewayService: AIGatewayGatewayService,
    });
  const gatewayUpstreamSyncService =
    deps.GatewayUpstreamSyncService ||
    new GatewayUpstreamSyncService({
      compatibilityDoctorService: gatewayCompatibilityDoctorService,
    });
  const skillCatalogApiService =
    deps.skillCatalogApiService || new SkillCatalogApiService();
  const skillMcpSidecarService =
    deps.skillMcpSidecarService ||
    new SkillMcpSidecarService({
      skillCatalogApiService,
    });
  const skillLibraryPresentationService =
    deps.skillLibraryPresentationService ||
    new SkillLibraryPresentationService({
      skillCatalogApiService,
      skillMcpSidecarService,
    });
  const skillInstallPlanPresentationService =
    deps.skillInstallPlanPresentationService ||
    new SkillInstallPlanPresentationService({
      skillLibraryPresentationService,
    });
  const skillBridgeActivationService =
    deps.skillBridgeActivationService || new UniversalSkillBridgeActivationService();
  const naturalInvocationRouterService =
    deps.naturalInvocationRouterService || new ZavorthNaturalInvocationRouter();
  const subagentInvocationGatewayService =
    deps.subagentInvocationGatewayService || new ZavorthSubagentInvocationGatewayService();
  const teamCatalogService =
    deps.teamCatalogService ||
    new ZavorthTeamCatalogService({
      discordSurfacePolicyService,
    });
  const tenantGovernanceService =
    deps.tenantGovernanceService || new ZavorthTenantGovernanceService();
  const tenantGovernanceActionService =
    deps.tenantGovernanceActionService ||
    new ZavorthTenantGovernanceActionService({
      tenantGovernanceService,
      teamCatalogService,
      channelMeshService,
      memoryPlaneService: memoryPlaneService || undefined,
      securityMeshService,
      sessionPlaneService: sessionPlaneService || undefined,
      workflowController: deps.workflowController || null,
      runtimeUserId: resolveCanonicalActorUserId({ surface: 'shared-surface' }),
    });
  const governanceControlPlaneService =
    deps.governanceControlPlaneService ||
    new ZavorthGovernanceControlPlaneService({
      tenantGovernanceService,
      trustPlaneService,
      channelMeshService,
      nodeMeshService,
      remoteTransportService,
      pluginRegistryService,
      platformRegistryService,
      teamCatalogService,
    });
  return await buildSharedSurfaceCommandServiceAssembly(
    {
      runtimeDiagnostics: deps.runtimeDiagnostics,
      startProactiveTokenRefresh: deps.startProactiveTokenRefresh,
      parser,
      supervisedRuntimeService,
      autoRepairService,
      zavorthBridgePreferenceStore,
      integrationHubService,
      gatewayService,
      gatewayClient: deps.gatewayClient,
      channelActionService,
      channelMeshService,
      securityMeshService,
      pluginActionService,
      pluginRegistryService,
      platformActionService,
      platformRegistryService,
      platformCatalogSyncService,
      platformPublisherService,
      remoteTransportActionService,
      remoteTransportService,
      memoryPlaneService,
      layeredMemoryService,
      learningPlaneService,
      sessionPlaneService,
      hookPlaneService,
      toolSurfaceService,
      nodeMeshService,
      nodeDeviceProfiles,
      nodeCapabilities,
      nodePairingService,
      nodeInvokeService,
      discordSurfacePolicyService,
      providerControlPlaneService,
      providerDoctorService,
      codexRemoteControlPlaneService,
      codexRemoteActionService,
      codexRemoteReadModelService,
      permissionService,
      selfModificationCommandService,
      taskApprovalController,
      taskExecutionController,
      surfaceTaskDispatcher,
      taskManager,
      workflowController,
      engineeringCoreService,
      channelInstallService,
      channelSetupAssistantService,
      naturalChannelSetupTurnService,
      hubControlPlaneService,
      hubActionService,
      evalControlPlaneService,
      qaControlPlaneService,
      governanceControlPlaneService,
      replayLearningControlPlaneService,
      ecosystemControlPlaneService,
      distributedRuntimeControlPlaneService,
      runtimeStabilityControlPlaneService,
      rolloutReadinessControlPlaneService,
      naturalSetupControlPlaneService,
      automationControlPlaneService,
      automationActionService,
      watchModeControlPlaneService,
      watchModePolicyFileService,
      formatPermissionCreatedMessage,
      buildPermissionKeyboard,
      zavorthBridgeMobileAccessService,
      runtimeAccessManifestService,
      runtimeBootstrapService,
      runtimeInstallJourneyService,
      runtimeOfficialRemoteAccessService,
      capabilityLifecycleService,
      desktopResourcePlaneService,
      companionControlService,
      workspaceOptimizerService,
      taskResourcePlannerService,
      modeEscalationService,
      sharedSurfaceConsistencyService,
      AIGatewayGatewayService,
      AIGatewayGatewayLauncherService,
      GatewayCompatibilityDoctorService: gatewayCompatibilityDoctorService,
      GatewayUpstreamSyncService: gatewayUpstreamSyncService,
      skillCatalogApiService,
      skillMcpSidecarService,
      skillLibraryPresentationService,
      skillInstallPlanPresentationService,
      skillBridgeActivationService,
      naturalInvocationRouterService,
      subagentInvocationGatewayService,
      teamCatalogService,
      tenantGovernanceService,
      tenantGovernanceActionService,
      trustPlaneService,
      trustPlaneActionService,
      opsController: deps.opsController || null,
      surfaceDecisionSpine: deps.surfaceDecisionSpine || null,
    },
  );
}

export type SharedSurfaceCommandServiceComposition = Awaited<
  ReturnType<typeof buildSharedSurfaceCommandServiceComposition>
> & {
  parser?: ChannelCommandParser;
  channelActionService: ZavorthChannelActionService;
  channelMeshService: ZavorthChannelMeshService;
  discordSurfacePolicyService: DiscordSurfacePolicyService;
  engineeringCoreService?: EngineeringCoreService | null;
  surfaceTaskDispatcher: SharedSurfaceCommandServiceDeps['surfaceTaskDispatcher'] | null;
};

