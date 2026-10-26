import type { SharedSurfaceRuntime, SurfaceControllerContext, PermissionControllerLike } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { SharedSurfaceCommandServiceDeps } from '../shared-surface/factory/SharedSurfaceCommandServiceDeps.js';
import type { RuntimeDiagnosticsService } from '../../../../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import type { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import type { TaskManager } from '../../../../domain/execution/orchestrator/TaskManager.js';
import { SharedSurfaceCommandService } from '../../../workspace/application/SharedSurfaceCommandService.js';
import { NaturalChannelSetupTurnService } from '../../../../domain/channels/application/setup-guidance/NaturalChannelSetupTurnService.js';
import { ZavorthTrustPlaneService } from '../../../security/application/ZavorthTrustPlaneService.js';
import { McpToolPolicy } from '../../../../domain/ecosystem/mcp/McpToolPolicy.js';
import { SkillTrustPolicyService } from '../../../ecosystem/infrastructure/skills/SkillTrustPolicyService.js';
import { ZavorthHubControlPlaneService } from '../../../../application/services/ZavorthHubControlPlaneService.js';
import { ZavorthHubActionService } from '../../../../application/services/ZavorthHubActionService.js';
import { ZavorthQaControlPlaneService } from '../../../../application/services/ZavorthQaControlPlaneService.js';
import { ZavorthGovernanceControlPlaneService } from '../../../governance/application/ZavorthGovernanceControlPlaneService.js';
import { ZavorthReplayLearningControlPlaneService } from '../../../workspace/application/ZavorthReplayLearningControlPlaneService.js';
import { ZavorthEcosystemControlPlaneService } from '../../../ecosystem/application/ZavorthEcosystemControlPlaneService.js';
import { ZavorthDistributedRuntimeControlPlaneService } from '../../../infrastructure/application/ZavorthDistributedRuntimeControlPlaneService.js';
import { ZavorthRuntimeStabilityControlPlaneService } from '../../../infrastructure/application/ZavorthRuntimeStabilityControlPlaneService.js';
import { ZavorthRolloutReadinessControlPlaneService } from '../../../../domain/governance/infrastructure/health/ZavorthRolloutReadinessControlPlaneService.js';
import { ZavorthNaturalSetupControlPlaneService } from '../../../infrastructure/application/ZavorthNaturalSetupControlPlaneService.js';
import { ZavorthAutomationControlPlaneService } from '../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationControlPlaneService.js';
import { ZavorthAutomationActionService } from '../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationActionService.js';
import { ZavorthWatchModeControlPlaneService } from '../../../../application/services/ZavorthWatchModeControlPlaneService.js';
import type { ZavorthChannelActionService } from '../../../../domain/channels/application/services/ZavorthChannelActionService.js';
import type { ZavorthChannelMeshService } from '../../../../domain/channels/application/services/ZavorthChannelMeshService.js';
import type { ZavorthSecurityMeshService } from '../../../security/application/ZavorthSecurityMeshService.js';
import type { IntegrationHubService } from '../../../ecosystem/application/IntegrationHubService.js';
import type { McpCapabilityControlPlaneService } from '../../../ecosystem/application/McpCapabilityControlPlaneService.js';
import type { ZavorthPluginRegistryService } from '../../../ecosystem/application/ZavorthPluginRegistryService.js';
import type { WorkspaceExtensionRegistryService } from '../../../workspace/application/WorkspaceExtensionRegistryService.js';
import type { ZavorthNodeMeshService } from '../../../../application/services/ZavorthNodeMeshService.js';
import type { ZavorthPluginActionService } from '../../../ecosystem/application/ZavorthPluginActionService.js';
import type { ZavorthPlatformActionService } from '../../../platform-ecosystem/application/ZavorthPlatformActionService.js';
import type { ZavorthPlatformRegistryService } from '../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import type { ZavorthPlatformCatalogSyncService } from '../../../ecosystem/application/ZavorthPlatformCatalogSyncService.js';
import type { ZavorthPackagePublisher } from '../../../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js';
import type { ZavorthRemoteTransportActionService } from '../../../../application/services/ZavorthRemoteTransportActionService.js';
import type { ZavorthRemoteTransportService } from '../../../../application/services/ZavorthRemoteTransportService.js';
import type { ZavorthMemoryPlaneService } from '../../../memory/application/ZavorthMemoryPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../../memory/application/ZavorthLayeredMemoryService.js';
import type { ZavorthLearningPlaneService } from '../../../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthSessionPlaneService } from '../../../sessions/application/ZavorthSessionPlaneService.js';
import type { ZavorthHookPlaneService } from '../../../../application/services/ZavorthHookPlaneService.js';
import type { ZavorthToolSurfaceService } from '../../application/ZavorthToolSurfaceService.js';
import type { NodePairingService } from '../../../../application/services/NodePairingService.js';
import type { NodeInvokeService } from '../../../../application/services/NodeInvokeService.js';
import type { ProviderControlPlaneService } from '../../../providers/application/services/ProviderControlPlaneService.js';
import type { ZavorthBridgeMobileAccessService } from '../../../platform-ecosystem/application/ZavorthBridgeMobileAccessService.js';
import type { RuntimeAccessManifestService } from '../../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js';
import type { RuntimeInstallJourneyService } from '../../../channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import type { RuntimeOfficialRemoteAccessService } from '../../../channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js';
import type { DesktopResourcePlaneService } from '../../../platform-ecosystem/application/DesktopResourcePlaneService.js';
import type { CompanionControlService } from '../../../channels/application/CompanionControlService.js';
import type { TaskResourcePlannerService } from '../../../execution/application/services/TaskResourcePlannerService.js';
import type { ModeEscalationService } from '../../../../application/services/ModeEscalationService.js';
import type { CompanionWorkspaceOptimizerService } from '../../../channels/application/CompanionWorkspaceOptimizerService.js';
import type { AIGatewayProxyService } from '../../../gateway/application/AIGatewayProxyService.js';
import type { ZavorthGatewayLauncherService } from '../../../gateway/application/ZavorthGatewayLauncherService.js';
import type { GatewayCompatibilityDoctorService } from '../../../gateway/application/GatewayCompatibilityDoctorService.js';
import type { GatewayUpstreamSyncService } from '../../../gateway/application/GatewayUpstreamSyncService.js';
import type { SkillCatalogApiService } from '../../../ecosystem/application/SkillCatalogApiService.js';
import type { SkillMcpSidecarService } from '../../../providers/application/SkillMcpSidecarService.js';
import type { SkillLibraryPresentationService } from '../../application/SkillLibraryPresentationService.js';
import type { SkillInstallPlanPresentationService } from '../../application/SkillInstallPlanPresentationService.js';
import type { UniversalSkillBridgeActivationService } from '../../../ecosystem/application/UniversalSkillBridgeActivationService.js';
import type { AutomaticBrowserDoctorService } from '../../../../domain/ecosystem/mcp/AutomaticBrowserDoctorService.js';
import type { McpRuntimeService } from '../../../../domain/ecosystem/mcp/McpRuntimeService.js';
import type { ZavorthTeamCatalogService } from '../../../ecosystem/application/ZavorthTeamCatalogService.js';
import type { ZavorthTenantGovernanceService } from '../../../governance/application/ZavorthTenantGovernanceService.js';
import type { ZavorthTenantGovernanceActionService } from '../../../governance/application/ZavorthTenantGovernanceActionService.js';
import type { CodexRemoteControlPlaneService } from '../../../execution/application/CodexRemoteControlPlaneService.js';
import type { CodexRemoteActionService } from '../../../execution/application/CodexRemoteActionService.js';
import type { ComputerUseWatchModePolicyFileService } from '../../../workspace/application/ComputerUseWatchModePolicyFileService.js';
import type { ComputerUseWatchModeStateFileService } from '../../../workspace/application/ComputerUseWatchModeStateFileService.js';
import type { ComputerUseWatchModeService } from '../../../../application/services/ComputerUseWatchModeService.js';
import type { ChannelSetupAssistantService } from '../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js';
import type { SelfModificationCommandService } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { SystemOverlordControlService } from '../../../execution/application/SystemSupervisorControlService.js';
import type { EngineeringCoreService } from '../../../../application/services/EngineeringCoreService.js';
import type { SharedSurfaceConsistencyService } from '../../../workspace/application/SharedSurfaceConsistencyService.js';

type WebAppSharedSurfaceOperations = {
  channelActions: ZavorthChannelActionService | null;
  channelMesh: ZavorthChannelMeshService | null;
  securityMesh: ZavorthSecurityMeshService | null;
  integrationHub: IntegrationHubService | null;
  mcpCapabilityControlPlane: McpCapabilityControlPlaneService | null;
  mcpRuntime: Pick<McpRuntimeService, 'readSnapshot' | 'reloadServer' | 'stopServer'> | null;
  pluginRegistry: ZavorthPluginRegistryService | null;
  workspaceExtensions: WorkspaceExtensionRegistryService | null;
  nodeMesh: ZavorthNodeMeshService | null;
  pluginActions: ZavorthPluginActionService | null;
  platformActions: ZavorthPlatformActionService | null;
  platformRegistry: ZavorthPlatformRegistryService | null;
  platformCatalogSync: ZavorthPlatformCatalogSyncService | null;
  platformPublisher: ZavorthPackagePublisher | null;
  remoteTransportActions: ZavorthRemoteTransportActionService | null;
  remoteTransports: ZavorthRemoteTransportService | null;
  memoryPlane: ZavorthMemoryPlaneService | null;
  layeredMemory: ZavorthLayeredMemoryService | null;
  learningPlane: ZavorthLearningPlaneService | null;
  sessionPlane: ZavorthSessionPlaneService | null;
  hookPlane: ZavorthHookPlaneService | null;
  toolSurface: ZavorthToolSurfaceService | null;
  nodePairing: NodePairingService | null;
  nodeInvoke: NodeInvokeService | null;
  providerControlPlane: ProviderControlPlaneService | null;
  zavorthBridgeMobileAccess: ZavorthBridgeMobileAccessService | null;
  AIGatewayGateway: AIGatewayProxyService | null;
  AIGatewayGatewayLauncher: ZavorthGatewayLauncherService | null;
  AIGatewayCompatibilityDoctor: GatewayCompatibilityDoctorService | null;
  AIGatewayUpstreamSync: GatewayUpstreamSyncService | null;
  mcpBrowserDoctor: AutomaticBrowserDoctorService | null;
  teamCatalog: ZavorthTeamCatalogService | null;
  tenantGovernance: ZavorthTenantGovernanceService | null;
  tenantGovernanceActions: ZavorthTenantGovernanceActionService | null;
  codexRemote: CodexRemoteControlPlaneService | null;
  codexRemoteActions: CodexRemoteActionService | null;
};

type WebAppSharedSurfaceRuntimeServices = {
  sessionPlane: ZavorthSessionPlaneService | null;
  toolSurface: ZavorthToolSurfaceService | null;
};

export type WebAppSharedSurfaceFactorySource = {
  runtime: SharedSurfaceRuntime | null;
  operations: WebAppSharedSurfaceOperations;
  runtimeServices: WebAppSharedSurfaceRuntimeServices;
  channelSetupAssistant: ChannelSetupAssistantService;
  computerUseWatchModePolicy: ComputerUseWatchModePolicyFileService;
  computerUseWatchModeState: ComputerUseWatchModeStateFileService;
  computerUseWatchMode: ComputerUseWatchModeService;
  accessManifest: RuntimeAccessManifestService;
  installJourney: RuntimeInstallJourneyService;
  officialRemoteAccess: RuntimeOfficialRemoteAccessService;
  desktopResources: DesktopResourcePlaneService;
  companions: CompanionControlService;
  taskResourcePlanner: TaskResourcePlannerService;
  modeEscalation: ModeEscalationService;
  workspaceOptimizer: CompanionWorkspaceOptimizerService;
  surfaceConsistency: SharedSurfaceConsistencyService;
  skillCatalogApi: SkillCatalogApiService;
  skillMcpSidecar: SkillMcpSidecarService;
  skillLibraryPresentation: SkillLibraryPresentationService;
  skillInstallPlanPresentation: SkillInstallPlanPresentationService;
  skillBridgeActivation: UniversalSkillBridgeActivationService;
  selfModificationCommandService: SelfModificationCommandService;
  systemOverlordControl: SystemOverlordControlService;
  engineeringCore: EngineeringCoreService;
};

export class WebAppSharedSurfaceFactoryService {
  public build(source: WebAppSharedSurfaceFactorySource): SharedSurfaceCommandService {
    const runtime = source.runtime;
    if (!runtime) {
      throw new Error('Web runtime not yet connected to the main gateway.');
    }
    const hubControlPlane = this.buildHubControlPlane(source);
    const qaControlPlane = this.buildQaControlPlane();
    const governanceControlPlane = this.buildGovernanceControlPlane(source);
    const replayLearningControlPlane = this.buildReplayLearningControlPlane(source);
    const ecosystemControlPlane = this.buildEcosystemControlPlane(source);
    const distributedRuntimeControlPlane = this.buildDistributedRuntimeControlPlane(source);
    const runtimeStabilityControlPlane = this.buildRuntimeStabilityControlPlane(source);
    const rolloutReadinessControlPlane = this.buildRolloutReadinessControlPlane(source);
    const naturalSetupControlPlane = this.buildNaturalSetupControlPlane(source);
    const automationControlPlane = this.buildAutomationControlPlane();
    const watchModeControlPlane = this.buildWatchModeControlPlane(source);

    return new SharedSurfaceCommandService({
      runtimeDiagnostics: { writeSnapshot: () => ({}) } as unknown as RuntimeDiagnosticsService,
      channelActionService: source.operations.channelActions || undefined,
      channelMeshService: source.operations.channelMesh || undefined,
      channelSetupAssistantService: source.channelSetupAssistant,
      naturalChannelSetupTurnService: this.buildNaturalChannelSetupTurn(source),
      trustPlaneService: this.buildTrustPlane(source),
      integrationHubService: source.operations.integrationHub || undefined,
      hubControlPlaneService: hubControlPlane,
      qaControlPlaneService: qaControlPlane,
      governanceControlPlaneService: governanceControlPlane,
      replayLearningControlPlaneService: replayLearningControlPlane,
      ecosystemControlPlaneService: ecosystemControlPlane,
      distributedRuntimeControlPlaneService: distributedRuntimeControlPlane,
      runtimeStabilityControlPlaneService: runtimeStabilityControlPlane,
      rolloutReadinessControlPlaneService: rolloutReadinessControlPlane,
      naturalSetupControlPlaneService: naturalSetupControlPlane,
      automationControlPlaneService: automationControlPlane,
      automationActionService: this.buildAutomationActionService(),
      watchModeControlPlaneService: watchModeControlPlane,
      watchModePolicyFileService: source.computerUseWatchModePolicy,
      hubActionService: this.buildHubActionService(source),
      pluginActionService: source.operations.pluginActions || undefined,
      pluginRegistryService: source.operations.pluginRegistry || undefined,
      platformActionService: source.operations.platformActions || undefined,
      platformRegistryService: source.operations.platformRegistry || undefined,
      platformCatalogSyncService: source.operations.platformCatalogSync || undefined,
      platformPublisherService: source.operations.platformPublisher || undefined,
      remoteTransportActionService: source.operations.remoteTransportActions || undefined,
      remoteTransportService: source.operations.remoteTransports || undefined,
      memoryPlaneService: source.operations.memoryPlane || undefined,
      layeredMemoryService: source.operations.layeredMemory || undefined,
      learningPlaneService: source.operations.learningPlane || undefined,
      sessionPlaneService: source.runtimeServices.sessionPlane || source.operations.sessionPlane || undefined,
      hookPlaneService: source.operations.hookPlane || undefined,
      toolSurfaceService: source.runtimeServices.toolSurface || source.operations.toolSurface || undefined,
      nodeMeshService: source.operations.nodeMesh || undefined,
      nodePairingService: source.operations.nodePairing || undefined,
      nodeInvokeService: source.operations.nodeInvoke || undefined,
      providerControlPlaneService: source.operations.providerControlPlane || undefined,
      zavorthBridgeMobileAccessService: source.operations.zavorthBridgeMobileAccess || undefined,
      runtimeAccessManifestService: source.accessManifest,
      runtimeInstallJourneyService: source.installJourney,
      runtimeOfficialRemoteAccessService: source.officialRemoteAccess,
      desktopResourcePlaneService: source.desktopResources,
      companionControlService: source.companions,
      taskResourcePlannerService: source.taskResourcePlanner,
      modeEscalationService: source.modeEscalation,
      workspaceOptimizerService: source.workspaceOptimizer,
      sharedSurfaceConsistencyService: source.surfaceConsistency,
      AIGatewayGatewayService: source.operations.AIGatewayGateway || undefined,
      AIGatewayGatewayLauncherService: source.operations.AIGatewayGatewayLauncher || undefined,
      GatewayCompatibilityDoctorService: source.operations.AIGatewayCompatibilityDoctor || undefined,
      GatewayUpstreamSyncService: source.operations.AIGatewayUpstreamSync || undefined,
      skillCatalogApiService: source.skillCatalogApi,
      skillMcpSidecarService: source.skillMcpSidecar,
      skillLibraryPresentationService: source.skillLibraryPresentation,
      skillInstallPlanPresentationService: source.skillInstallPlanPresentation,
      skillBridgeActivationService: source.skillBridgeActivation,
      mcpBrowserDoctorService: source.operations.mcpBrowserDoctor || undefined,
      teamCatalogService: source.operations.teamCatalog || undefined,
      tenantGovernanceService: source.operations.tenantGovernance || undefined,
      tenantGovernanceActionService: source.operations.tenantGovernanceActions || undefined,
      codexRemoteControlPlaneService: source.operations.codexRemote || undefined,
      codexRemoteActionService: source.operations.codexRemoteActions || undefined,
      permissionService: runtime.permissionService as unknown as PermissionService,
      selfModificationCommandService: source.selfModificationCommandService,
      surfaceTaskDispatcher: runtime.surfaceTaskDispatcher || null,
      taskManager: this.buildTaskManagerAdapter(runtime.taskManager as unknown as TaskManager),
      taskApprovalController: this.buildTaskApprovalController(source),
      workflowController: runtime.workflowController || null,
      engineeringCoreService: source.engineeringCore,
    });
  }

  public buildHubControlPlane(source: WebAppSharedSurfaceFactorySource): ZavorthHubControlPlaneService {
    return new ZavorthHubControlPlaneService({
      integrationHubService: source.operations.integrationHub || undefined,
      pluginRegistryService: source.operations.pluginRegistry || undefined,
      platformRegistryService: source.operations.platformRegistry || undefined,
      skillLibraryPresentationService: source.skillLibraryPresentation,
      skillInstallPlanPresentationService: source.skillInstallPlanPresentation,
      mcpCapabilityControlPlaneService: source.operations.mcpCapabilityControlPlane || undefined,
      mcpRuntimeService: source.operations.mcpRuntime || undefined,
    });
  }

  private buildTaskManagerAdapter(taskManager: TaskManager): NonNullable<SharedSurfaceCommandServiceDeps['taskManager']> {
    return {
      getRecentTasks: typeof taskManager.getRecentTasks === 'function' ? taskManager.getRecentTasks.bind(taskManager) : () => [],
      getTask: typeof taskManager.getTask === 'function' ? taskManager.getTask.bind(taskManager) : () => undefined,
      advanceState: (task, nextStatus, options) => {
        taskManager.advanceState(
          task as Parameters<TaskManager['advanceState']>[0],
          nextStatus as Parameters<TaskManager['advanceState']>[1],
          {
            ...options,
            actor: options?.actor ?? undefined,
          },
        );
      },
    };
  }

  public buildHubActionService(source: WebAppSharedSurfaceFactorySource): ZavorthHubActionService {
    return new ZavorthHubActionService({
      workspaceRoot: process.cwd(),
      hubControlPlaneService: this.buildHubControlPlane(source),
      integrationHubService: source.operations.integrationHub || undefined,
      pluginActionService: source.operations.pluginActions || undefined,
      platformActionService: source.operations.platformActions || undefined,
      platformCatalogSyncService: source.operations.platformCatalogSync || undefined,
      mcpBrowserDoctorService: source.operations.mcpBrowserDoctor || undefined,
    });
  }

  public buildQaControlPlane(): ZavorthQaControlPlaneService {
    return new ZavorthQaControlPlaneService();
  }

  public buildGovernanceControlPlane(source: WebAppSharedSurfaceFactorySource): ZavorthGovernanceControlPlaneService {
    return new ZavorthGovernanceControlPlaneService({
      workspaceRoot: process.cwd(),
      tenantGovernanceService: source.operations.tenantGovernance || undefined,
      trustPlaneService: this.buildTrustPlane(source),
      channelMeshService: source.operations.channelMesh || undefined,
      nodeMeshService: source.operations.nodeMesh || undefined,
      remoteTransportService: source.operations.remoteTransports || undefined,
      pluginRegistryService: source.operations.pluginRegistry || undefined,
      platformRegistryService: source.operations.platformRegistry || undefined,
      teamCatalogService: source.operations.teamCatalog || undefined,
    });
  }

  public buildReplayLearningControlPlane(source: WebAppSharedSurfaceFactorySource): ZavorthReplayLearningControlPlaneService {
    return new ZavorthReplayLearningControlPlaneService({
      workspaceRoot: process.cwd(),
      memoryPlaneService: source.operations.memoryPlane || undefined,
      layeredMemoryService: source.operations.layeredMemory || undefined,
      learningPlaneService: source.operations.learningPlane || undefined,
    });
  }

  public buildEcosystemControlPlane(source: WebAppSharedSurfaceFactorySource): ZavorthEcosystemControlPlaneService {
    return new ZavorthEcosystemControlPlaneService({
      workspaceRoot: process.cwd(),
      platformRegistryService: source.operations.platformRegistry || undefined,
    });
  }

  public buildDistributedRuntimeControlPlane(
    source: WebAppSharedSurfaceFactorySource,
  ): ZavorthDistributedRuntimeControlPlaneService {
    return new ZavorthDistributedRuntimeControlPlaneService({
      workspaceRoot: process.cwd(),
      channelMeshService: source.operations.channelMesh || undefined,
      nodeMeshService: source.operations.nodeMesh || undefined,
      remoteTransportService: source.operations.remoteTransports || undefined,
      runtimeAccessManifestService: source.accessManifest,
    });
  }

  public buildRuntimeStabilityControlPlane(
    source: WebAppSharedSurfaceFactorySource,
  ): ZavorthRuntimeStabilityControlPlaneService {
    return new ZavorthRuntimeStabilityControlPlaneService({
      workspaceRoot: process.cwd(),
      nodeMeshService: source.operations.nodeMesh || undefined,
      remoteTransportService: source.operations.remoteTransports || undefined,
    });
  }

  public buildRolloutReadinessControlPlane(
    source: WebAppSharedSurfaceFactorySource,
  ): ZavorthRolloutReadinessControlPlaneService {
    return new ZavorthRolloutReadinessControlPlaneService({
      workspaceRoot: process.cwd(),
      qaControlPlaneService: this.buildQaControlPlane(),
      distributedRuntimeControlPlaneService: this.buildDistributedRuntimeControlPlane(source),
    });
  }

  public buildNaturalSetupControlPlane(
    source: WebAppSharedSurfaceFactorySource,
  ): ZavorthNaturalSetupControlPlaneService {
    return new ZavorthNaturalSetupControlPlaneService({
      workspaceRoot: process.cwd(),
      channelSetupAssistantService: source.channelSetupAssistant,
      naturalChannelSetupTurnService: this.buildNaturalChannelSetupTurn(source),
      channelMeshService: source.operations.channelMesh || undefined,
    });
  }

  public buildAutomationControlPlane(): ZavorthAutomationControlPlaneService {
    return new ZavorthAutomationControlPlaneService({
      workspaceRoot: process.cwd(),
    });
  }

  public buildAutomationActionService(): ZavorthAutomationActionService {
    return new ZavorthAutomationActionService({
      controlPlaneService: this.buildAutomationControlPlane(),
    });
  }

  public buildWatchModeControlPlane(source: WebAppSharedSurfaceFactorySource): ZavorthWatchModeControlPlaneService {
    return new ZavorthWatchModeControlPlaneService({
      workspaceRoot: process.cwd(),
      watchModeService: source.computerUseWatchMode,
      policyFileService: source.computerUseWatchModePolicy,
      stateFileService: source.computerUseWatchModeState,
    });
  }

  private buildNaturalChannelSetupTurn(source: WebAppSharedSurfaceFactorySource): NaturalChannelSetupTurnService {
    return new NaturalChannelSetupTurnService({
      assistant: source.channelSetupAssistant,
      channelActions: source.operations.channelActions || undefined,
    });
  }

  private buildTrustPlane(source: WebAppSharedSurfaceFactorySource): ZavorthTrustPlaneService {
    return new ZavorthTrustPlaneService({
      securityMeshService: source.operations.securityMesh || undefined,
      systemOverlordControlService: source.systemOverlordControl,
      mcpToolPolicy: McpToolPolicy.fromEnv(),
      mcpCapabilityControlPlaneService: source.operations.mcpCapabilityControlPlane || undefined,
      skillTrustPolicyService: new SkillTrustPolicyService(),
      pluginRegistryService: source.operations.pluginRegistry || undefined,
      workspaceExtensionsService: source.operations.workspaceExtensions || undefined,
      nodeMeshService: source.operations.nodeMesh || undefined,
    });
  }

  private buildTaskApprovalController(source: WebAppSharedSurfaceFactorySource): {
    handleApproval: (ctx: SurfaceControllerContext, args: string) => Promise<void>;
    handleRejection: (ctx: SurfaceControllerContext, taskId: string) => Promise<void>;
  } | null {
    const permissionController = source.runtime?.permissionController as unknown as PermissionControllerLike;
    if (
      permissionController
      && typeof permissionController.handleApproval === 'function'
      && typeof permissionController.handleRejection === 'function'
    ) {
      return {
        handleApproval: permissionController.handleApproval.bind(permissionController) as (
          ctx: SurfaceControllerContext,
          args: string,
        ) => Promise<void>,
        handleRejection: permissionController.handleRejection.bind(permissionController) as (
          ctx: SurfaceControllerContext,
          taskId: string,
        ) => Promise<void>,
      };
    }
    return null;
  }
}

