import { config } from './ZavorthControlServiceDependencies.js';
import { resolveCanonicalActorUserId } from '../../../../actors/CanonicalActorResolver.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../bootstrap/ServiceTokens.js';
import { ExecutionApprovalTokens } from '../../../../../bootstrap/executionApprovalTokens.js';
import { PendingExecutionStoreService } from '../../../../execution/infrastructure/PendingExecutionStoreService.js';
import { resolveEchoRuntimeFile } from '../../../../execution/application/ZavorthToolRuntimeServiceSupport.js';
import {
  RuntimeAccessManifestService,
  SessionContinuityService,
  SessionHandoffService,
  SessionReplayService,
  WorkflowRunService,
  ZavorthControlObservabilityService,
  OperationsHealthService,
  OperatorBriefService,
  OperationsReportService,
  ProductObservabilityService,
  LogRepository,
  OperationsActionService,
  ZavorthSecurityMeshService,
  ZavorthCapabilityCatalogService,
  ZavorthRuntimeModesService,
  ZavorthAgentOperatingSystemService,
  ZavorthAgentOperatingSystemActionService,
  ZavorthTeamCatalogService,
  ZavorthTenantGovernanceService,
  ZavorthTenantGovernanceActionService,
  CodexRemoteControlPlaneService,
  CodexRemoteActionService,
  IntegrationHubService,
  NodeCapabilityService,
  SkillCatalogApiService,
  SkillMcpSidecarService,
  SkillLibraryPresentationService,
  UniversalSkillBridgeRegistryService,
  SkillInstallPlanPresentationService,
  McpCapabilityControlPlaneService,
  NodeInvocationStoreService,
  NodeDeviceProfileService,
  NodeRegistryService,
  OperationsCockpitService,
  ProviderControlPlaneService,
  ZavorthBridgeMobileAccessService,
  AIGatewayProxyService,
  ZavorthGatewayLauncherService,
  GatewayCompatibilityDoctorService,
  GatewayUpstreamSyncService,
  SidecarStatusService,
  WebAppService,
  WorkspaceExtensionRegistryService,
  AutomaticBrowserDoctorService,
  ZavorthA2UIService,
  ZavorthProactivePermissionService,
  ZavorthEchoService,
  WebAppOperationsDepsBridgeService,
  ZavorthPackagePublisher,
  NodeInvokeService,
  NodeHeartbeatService,
  NodePairingService,
  RemoteTransportDoctorService,
  ZavorthHookPipelineService,
} from './ZavorthControlServiceDependencies.js';
import type {
  ZavorthChannelMeshService,
  ZavorthChannelActionService,
  ZavorthMemoryPlaneService,
  ZavorthLearningPlaneService,
  ZavorthLayeredMemoryService,
  ZavorthNodeMeshService,
  ZavorthPluginRegistryService,
  ZavorthPluginActionService,
  ZavorthPlatformRegistryService,
  ZavorthPlatformCatalogSyncService,
  ZavorthPlatformActionService,
  ZavorthRemoteTransportService,
  ZavorthRemoteTransportActionService,
  ZavorthSessionPlaneService,
  ZavorthSessionToolsService,
  ZavorthToolSurfaceService,
  ZavorthGatewayService,
  ZavorthHookPlaneService,
} from './ZavorthControlServiceDependencies.js';
import { ZavorthControlAuthService } from '../../../../security/application/ZavorthControlAuthService.js';
import { ZavorthControlClassicAccessService } from '../ZavorthControlClassicAccessService.js';
import { ZavorthControlClassicAssetService } from '../ZavorthControlClassicAssetService.js';
import { ZavorthControlCoreRouteService } from '../../../../gateway/application/ZavorthControlCoreRouteService.js';
import { ZavorthControlSchedulerRoutes } from '../../../../gateway/application/ZavorthControlSchedulerRoutes.js';
import { TrustedDeviceAccessService } from '../../../../security/application/TrustedDeviceAccessService.js';
import { ZavorthControlHttpSupportService } from '../ZavorthControlHttpSupportService.js';
import { ZavorthControlLegacyRouteService } from '../../../../gateway/application/ZavorthControlLegacyRouteService.js';
import { ZavorthControlOperationsRouteService } from '../../../../gateway/application/ZavorthControlOperationsRouteService.js';
import { ZavorthControlEchoRouteService } from '../../../../execution/application/ZavorthControlToolRuntimeRouteService.js';
import { ZavorthControlOperationalSnapshotService } from '../ZavorthControlOperationalSnapshotService.js';
import { ZavorthControlOperationsOverviewReaderBridgeService } from '../ZavorthControlOperationsOverviewReaderBridgeService.js';
import { ZavorthControlOperationsOverviewSnapshotService } from '../ZavorthControlOperationsOverviewSnapshotService.js';
import { ZavorthControlOperationsDepsBridgeService } from '../ZavorthControlOperationsDepsBridgeService.js';
import { ZavorthControlPresentationDepsBridgeService } from '../ZavorthControlPresentationDepsBridgeService.js';
import { ZavorthControlResponseWriterService } from '../ZavorthControlResponseWriterService.js';
import { ZavorthControlRuntimeStateService } from '../ZavorthControlRuntimeStateService.js';
import type { ZavorthControlOperationsDepsBridgeSource } from '../ZavorthControlOperationsDepsBridgeService.js';
import type { ZavorthControlFacadeCompat } from './ZavorthControlServiceHelpers.js';
import type { TaskManager } from '../../../../../domain/execution/orchestrator/TaskManager.js';
import type { PermissionService } from '../../../../../../src/domain/security/application/services/PermissionService.js';
import type { TaskManagerLike } from '../../../../../domain/observability/product-observability/types.js';
import type { PermissionServiceLike } from '../../../../../domain/observability/product-observability/types.js';
import type { ZavorthAgentGateway, UniversalAgentToolRuntime } from '../../../../../runtime/agent/index.js';
import {
  buildChannelActionService,
  buildChannelMeshService,
  buildGatewayService,
  buildHookPlaneService,
  buildLayeredMemoryService,
  buildLearningPlaneService,
  buildMemoryPlaneService,
  buildNodeHeartbeatService,
  buildNodeInvokeService,
  buildNodeMeshService,
  buildNodePairingService,
  buildPlatformActionService,
  buildPlatformCatalogSyncService,
  buildPlatformRegistryService,
  buildPluginActionService,
  buildPluginRegistryService,
  buildRemoteTransportActionService,
  buildRemoteTransportDoctorService,
  buildRemoteTransportService,
  buildSessionPlaneService,
  buildSessionToolsService,
  buildToolSurfaceService,
  syncWebAppOperationsServices,
} from './ZavorthControlServiceHelpers.js';

interface ZavorthControlServiceDeps {
  trustedDeviceAccess?: TrustedDeviceAccessService;
  pluginOs?: import('../../../../meeting/MeetingRuntimeContract.js').MeetingPluginOsHost | null;
  agentGateway?: ZavorthAgentGateway | null;
  toolRuntime?: UniversalAgentToolRuntime | null;
  webUserId?: string;
  workflowRunService?: WorkflowRunService;
  executionGateway?: { listActions: (...args: unknown[]) => unknown };
  operationsActionService?: OperationsActionService;
  operationsHealthService?: OperationsHealthService;
  operationsCockpitService?: OperationsCockpitService;
  operatorBriefService?: OperatorBriefService;
  providerControlPlaneService?: ProviderControlPlaneService;
  zavorthBridgeMobileAccessService?: ZavorthBridgeMobileAccessService;
  AIGatewayGatewayService?: AIGatewayProxyService;
  AIGatewayGatewayLauncherService?: ZavorthGatewayLauncherService;
  GatewayCompatibilityDoctorService?: GatewayCompatibilityDoctorService;
  GatewayUpstreamSyncService?: GatewayUpstreamSyncService;
  integrationHubService?: IntegrationHubService;
  workspaceExtensionRegistryService?: WorkspaceExtensionRegistryService;
  mcpCapabilityControlPlaneService?: McpCapabilityControlPlaneService;
  mcpRuntimeService?: unknown;
  mcpBrowserDoctorService?: AutomaticBrowserDoctorService;
  hookPipelineService?: ZavorthHookPipelineService;
  capabilityCatalogService?: ZavorthCapabilityCatalogService;
  runtimeModesService?: ZavorthRuntimeModesService;
  securityMeshService?: ZavorthSecurityMeshService;
  teamCatalogService?: ZavorthTeamCatalogService;
  tenantGovernanceService?: ZavorthTenantGovernanceService;
  tenantGovernanceActionService?: ZavorthTenantGovernanceActionService;
  codexRemoteControlPlaneService?: CodexRemoteControlPlaneService;
  codexRemoteActionService?: CodexRemoteActionService;
  gatewayService?: ZavorthGatewayService;
  channelActionService?: ZavorthChannelActionService;
  channelMeshService?: ZavorthChannelMeshService;
  hookPlaneService?: ZavorthHookPlaneService;
  memoryPlaneService?: ZavorthMemoryPlaneService;
  layeredMemoryService?: ZavorthLayeredMemoryService;
  learningPlaneService?: ZavorthLearningPlaneService;
  nodeMeshService?: ZavorthNodeMeshService;
  nodeInvokeService?: NodeInvokeService;
  nodeHeartbeatService?: NodeHeartbeatService;
  nodePairingService?: NodePairingService;
  pluginActionService?: ZavorthPluginActionService;
  platformActionService?: ZavorthPlatformActionService;
  pluginRegistryService?: ZavorthPluginRegistryService;
  platformRegistryService?: ZavorthPlatformRegistryService;
  platformCatalogSyncService?: ZavorthPlatformCatalogSyncService;
  remoteTransportDoctorService?: RemoteTransportDoctorService;
  remoteTransportActionService?: ZavorthRemoteTransportActionService;
  remoteTransportService?: ZavorthRemoteTransportService;
  sessionPlaneService?: ZavorthSessionPlaneService;
  sessionToolsService?: ZavorthSessionToolsService;
  toolSurfaceService?: ZavorthToolSurfaceService;
  platformPublisherService?: ZavorthPackagePublisher;
  operationsReportService?: OperationsReportService;
  productObservabilityService?: ProductObservabilityService;
  taskManager?: TaskManager | null;
  permissionService?: PermissionService | null;
  parser?: unknown;
  taskOrchestrationController?: unknown;
  surfaceTaskDispatcher?: unknown;
  unifiedGateway?: unknown;
  outputStage?: unknown;
  permissionController?: unknown;
  hostIdentityService?: unknown;
}

export interface ExecutionApprovalPair {
  readonly permissionLedger: ZavorthProactivePermissionService;
  readonly pendingExecutions: PendingExecutionStoreService;
}

/**
 * Single boot-owned execution-approval pair. The permission ledger and the
 * pending-execution store are created exactly once per process, published
 * through the canonical registry, and consumed by the echo tool runtime,
 * the gateway and the companion vigilance plane - no bounded context may
 * construct a private copy over the same runtime files.
 */
export function publishExecutionApprovalPair(): ExecutionApprovalPair {
  const hasLedger = ServiceRegistry.has(ExecutionApprovalTokens.ProactivePermissionLedger);
  const hasStore = ServiceRegistry.has(ExecutionApprovalTokens.PendingExecutionStore);
  if (hasLedger !== hasStore) {
    throw new Error('Inconsistent execution-approval registry: exactly one canonical approval token is registered.');
  }
  // initializeZavorthControlService runs once per control surface in one
  // boot (operator web + bot gateway); every later surface reuses the pair
  // the first composition published, keeping the identity stable.
  if (hasLedger && hasStore) {
    return {
      permissionLedger: ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger),
      pendingExecutions: ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore),
    };
  }

  const permissionLedger = new ZavorthProactivePermissionService({
    filePath: resolveEchoRuntimeFile('echo-permissions.json'),
  });
  const pendingExecutions = new PendingExecutionStoreService({
    filePath: resolveEchoRuntimeFile('echo-pending-executions.json'),
  });
  ServiceRegistry.registerOnce(ExecutionApprovalTokens.ProactivePermissionLedger, permissionLedger);
  ServiceRegistry.registerOnce(ExecutionApprovalTokens.PendingExecutionStore, pendingExecutions);
  return { permissionLedger, pendingExecutions };
}

export function initializeZavorthControlService(service: ZavorthControlFacadeCompat, logRepo: LogRepository, deps: ZavorthControlServiceDeps = {}): void {
  initializeSurfaceFields(service, logRepo, deps);
  initializeRuntimeComposition(service, deps);
}

function initializeSurfaceFields(service: ZavorthControlFacadeCompat, logRepo: LogRepository, deps: ZavorthControlServiceDeps = {}): void {
  service.trustedDeviceAccess = deps.trustedDeviceAccess || new TrustedDeviceAccessService();
  service.authService = new ZavorthControlAuthService({
    trustedDevices: service.trustedDeviceAccess,
  });
  service.agentGateway = deps.agentGateway || null;
  service.skillBridgeRegistry = new UniversalSkillBridgeRegistryService();
  service.skillCatalogApi = new SkillCatalogApiService({
    skillBridgeRegistryService: service.skillBridgeRegistry,
  });
  service.skillMcpSidecar = new SkillMcpSidecarService({
    skillCatalogApiService: service.skillCatalogApi,
  });
  service.skillLibraryPresentation = new SkillLibraryPresentationService({
    skillCatalogApiService: service.skillCatalogApi,
    skillMcpSidecarService: service.skillMcpSidecar,
  });
  service.skillInstallPlanPresentation = new SkillInstallPlanPresentationService({
    skillLibraryPresentationService: service.skillLibraryPresentation,
  });
  service.webApp = new WebAppService(service.authService, {
    agentGateway: service.agentGateway || null,
    toolRuntime: deps.toolRuntime || null,
    pluginOs: deps.pluginOs || null,
    skillCatalogApi: service.skillCatalogApi,
    skillMcpSidecar: service.skillMcpSidecar,
    skillLibraryPresentation: service.skillLibraryPresentation,
    skillInstallPlanPresentation: service.skillInstallPlanPresentation,
    centralChannelRuntime: ServiceRegistry.has(ServiceTokens.CentralChannelRuntime)
      ? ServiceRegistry.get(ServiceTokens.CentralChannelRuntime)
      : null,
  });
  service.classicAccess = new ZavorthControlClassicAccessService();
  service.classicAssets = new ZavorthControlClassicAssetService();
  service.a2ui = new ZavorthA2UIService();
  const executionApproval = publishExecutionApprovalPair();
  service.proactivePermissions = executionApproval.permissionLedger;
  service.coreRoutes = new ZavorthControlCoreRouteService({
    localAccess: service.trustedDeviceAccess,
    schedulerRoutes: new ZavorthControlSchedulerRoutes(),
  });
  service.httpSupport = new ZavorthControlHttpSupportService();
  service.legacyRoutes = new ZavorthControlLegacyRouteService();
  service.operationsRoutes = new ZavorthControlOperationsRouteService();
  service.echoService = new ZavorthEchoService({
    permissionService: executionApproval.permissionLedger,
    pendingExecutionStore: executionApproval.pendingExecutions,
  });
  service.echoRoutes = new ZavorthControlEchoRouteService();
  service.presentationDepsBridge = new ZavorthControlPresentationDepsBridgeService();
  service.operationalSnapshots = new ZavorthControlOperationalSnapshotService();
  service.operationsDepsBridge = new ZavorthControlOperationsDepsBridgeService();
  service.webAppOperationsDepsBridge = new WebAppOperationsDepsBridgeService();
  service.overviewSnapshots = new ZavorthControlOperationsOverviewSnapshotService();
  service.responseWriter = new ZavorthControlResponseWriterService();
  service.sidecarStatus = new SidecarStatusService();
  service.observability = new ZavorthControlObservabilityService(
    logRepo,
    () => service.sidecarStatus.readSummary(),
  );
  service.runtimeState = new ZavorthControlRuntimeStateService((message) => {
    logRepo.log('warn', 'ZavorthControlService', message);
  });
  service.operationsOverviewBridge = new ZavorthControlOperationsOverviewReaderBridgeService(
    () => service.operationsDepsBridge.buildOverviewSnapshotDeps(
      service as unknown as ZavorthControlOperationsDepsBridgeSource,
      {
        workspaceRoot: config.projectRoot || process.cwd(),
        continuityUserId: resolveCanonicalActorUserId(service.continuityUserId),
      },
    ),
    service.overviewSnapshots,
  );
  service.channelBroadcastGateways = {};
  service.slackIngressGateway = null;
  service.teamsIngressGateway = null;
  service.whatsappIngressGateway = null;
  service.instagramIngressGateway = null;
  service.reportTaskManager = null;
  service.reportPermissionService = null;
  service.sessionContinuity = null;
  service.continuityUserId = null;
  service.sessionHandoff = new SessionHandoffService();
  service.sessionReplay = new SessionReplayService();
  service.accessManifest = new RuntimeAccessManifestService();
}

function initializeRuntimeComposition(service: ZavorthControlFacadeCompat, deps: ZavorthControlServiceDeps): void {
  const continuityUserId = resolveCanonicalActorUserId(deps.webUserId);

  service.workflowRuns = deps.workflowRunService || new WorkflowRunService();
  service.executionGateway =
    deps.executionGateway && typeof deps.executionGateway.listActions === 'function'
      ? deps.executionGateway
      : null;
  service.operationsActions = deps.operationsActionService || new OperationsActionService(service.logRepo);
  service.operationsHealth = deps.operationsHealthService || new OperationsHealthService(service.logRepo);
  service.operationsCockpit =
    deps.operationsCockpitService ||
    new OperationsCockpitService(service.logRepo, {
      operationsHealthService: service.operationsHealth,
    });
  service.operatorBrief =
    deps.operatorBriefService ||
    new OperatorBriefService(service.operationsCockpit);
  service.providerControlPlane =
    deps.providerControlPlaneService ||
    new ProviderControlPlaneService();
  service.zavorthBridgeMobileAccess =
    deps.zavorthBridgeMobileAccessService ||
    new ZavorthBridgeMobileAccessService();
  service.AIGatewayGateway =
    deps.AIGatewayGatewayService ||
    new AIGatewayProxyService();
  service.AIGatewayGatewayLauncher =
    deps.AIGatewayGatewayLauncherService ||
    new ZavorthGatewayLauncherService({
      gatewayService: service.AIGatewayGateway,
    });
  service.AIGatewayCompatibilityDoctor =
    deps.GatewayCompatibilityDoctorService ||
    new GatewayCompatibilityDoctorService({
      gatewayService: service.AIGatewayGateway,
    });
  service.AIGatewayUpstreamSync =
    deps.GatewayUpstreamSyncService ||
    new GatewayUpstreamSyncService({
      compatibilityDoctorService: service.AIGatewayCompatibilityDoctor,
    });
  service.integrationHub =
    deps.integrationHubService ||
    new IntegrationHubService({
      providerControlPlaneService: service.providerControlPlane,
    });
  service.workspaceExtensions =
    deps.workspaceExtensionRegistryService ||
    new WorkspaceExtensionRegistryService();
  service.mcpCapabilityControlPlane =
    deps.mcpCapabilityControlPlaneService ||
    new McpCapabilityControlPlaneService();
  service.mcpRuntime = deps.mcpRuntimeService || null;
  service.mcpBrowserDoctor =
    deps.mcpBrowserDoctorService ||
    new AutomaticBrowserDoctorService();
  service.hookPipeline =
    deps.hookPipelineService ||
    new ZavorthHookPipelineService();
  service.capabilityCatalog =
    deps.capabilityCatalogService ||
    new ZavorthCapabilityCatalogService({
      integrationHubService: service.integrationHub,
    });
  service.runtimeModes =
    deps.runtimeModesService ||
    new ZavorthRuntimeModesService({
      operationsHealthService: service.operationsHealth,
      integrationHubService: service.integrationHub,
    });
  service.securityMesh =
    deps.securityMeshService ||
    new ZavorthSecurityMeshService({
      operationsHealthService: service.operationsHealth,
      runtimeModesService: service.runtimeModes,
    });
  service.teamCatalog = deps.teamCatalogService || new ZavorthTeamCatalogService();
  service.tenantGovernance =
    deps.tenantGovernanceService ||
    new ZavorthTenantGovernanceService();
  service.codexRemote =
    deps.codexRemoteControlPlaneService ||
    new CodexRemoteControlPlaneService();
  service.agentOperatingSystem = new ZavorthAgentOperatingSystemService({
    teamCatalogService: service.teamCatalog,
  });
  service.agentOperatingSystemActions = new ZavorthAgentOperatingSystemActionService({
    workflowController: null,
    teamCatalogService: service.teamCatalog,
    agentOperatingSystemService: service.agentOperatingSystem,
    capabilityCatalogService: service.capabilityCatalog,
  });

  service.gatewayInjected = Boolean(deps.gatewayService);
  service.channelActionsInjected = Boolean(deps.channelActionService);
  service.channelMeshInjected = Boolean(deps.channelMeshService);
  service.hookPlaneInjected = Boolean(deps.hookPlaneService);
  service.memoryPlaneInjected = Boolean(deps.memoryPlaneService);
  service.layeredMemoryInjected = Boolean(deps.layeredMemoryService);
  service.learningPlaneInjected = Boolean(deps.learningPlaneService);
  service.nodeMeshInjected = Boolean(deps.nodeMeshService);
  service.nodeInvokeInjected = Boolean(deps.nodeInvokeService);
  service.nodeHeartbeatInjected = Boolean(deps.nodeHeartbeatService);
  service.nodePairingInjected = Boolean(deps.nodePairingService);
  service.pluginActionsInjected = Boolean(deps.pluginActionService);
  service.platformActionsInjected = Boolean(deps.platformActionService);
  service.pluginRegistryInjected = Boolean(deps.pluginRegistryService);
  service.platformRegistryInjected = Boolean(deps.platformRegistryService);
  service.platformCatalogSyncInjected = Boolean(deps.platformCatalogSyncService);
  service.remoteTransportDoctorInjected = Boolean(deps.remoteTransportDoctorService);
  service.remoteTransportActionsInjected = Boolean(deps.remoteTransportActionService);
  service.remoteTransportsInjected = Boolean(deps.remoteTransportService);
  service.operationsHealthInjected = Boolean(deps.operationsHealthService);
  service.sessionPlaneInjected = Boolean(deps.sessionPlaneService);
  service.sessionToolsInjected = Boolean(deps.sessionToolsService);
  service.toolSurfaceInjected = Boolean(deps.toolSurfaceService);
  service.reportServiceInjected = Boolean(deps.operationsReportService);
  service.productObservabilityInjected = Boolean(deps.productObservabilityService);

  service.nodeRegistry = new NodeRegistryService();
  service.nodeCapabilities = new NodeCapabilityService();
  service.nodeDeviceProfiles = new NodeDeviceProfileService();
  service.nodeInvocationStore = new NodeInvocationStoreService();
  service.reportTaskManager = deps.taskManager || null;
  service.reportPermissionService = deps.permissionService || null;
  service.sessionContinuity = deps.taskManager
    ? new SessionContinuityService(deps.taskManager as TaskManagerLike)
    : null;
  service.continuityUserId = continuityUserId;
  service.productObservability =
    deps.productObservabilityService ||
    new ProductObservabilityService(
      (service.reportTaskManager as TaskManagerLike) || null,
      (service.reportPermissionService as PermissionServiceLike) || null,
      { workflowRunService: service.workflowRuns },
    );
  service.operationsReport =
    deps.operationsReportService ||
    new OperationsReportService(
      service.operationsCockpit,
      null,
      service.reportTaskManager || null,
      service.reportPermissionService || null,
      service.operatorBrief,
      service.sessionContinuity,
      service.continuityUserId,
      {},
      service.productObservability,
    );

  service.channelMesh = deps.channelMeshService || buildChannelMeshService(service);
  service.channelActions = deps.channelActionService || buildChannelActionService(service);
  service.hookPlane = deps.hookPlaneService || buildHookPlaneService(service);
  service.memoryPlane = deps.memoryPlaneService || buildMemoryPlaneService(service);
  service.learningPlane = deps.learningPlaneService || buildLearningPlaneService(service);
  service.layeredMemory = deps.layeredMemoryService || buildLayeredMemoryService(service);
  service.nodeInvoke = deps.nodeInvokeService || buildNodeInvokeService(service);
  service.nodePairing = deps.nodePairingService || buildNodePairingService(service);
  service.nodeHeartbeat = deps.nodeHeartbeatService || buildNodeHeartbeatService(service);
  service.nodeMesh = deps.nodeMeshService || buildNodeMeshService(service);
  service.pluginRegistry = deps.pluginRegistryService || buildPluginRegistryService(service);
  service.pluginActions = deps.pluginActionService || buildPluginActionService(service);
  service.platformCatalogSync = deps.platformCatalogSyncService || buildPlatformCatalogSyncService();
  service.platformRegistry = deps.platformRegistryService || buildPlatformRegistryService(service);
  service.platformActions = deps.platformActionService || buildPlatformActionService(service);
  service.platformPublisher = deps.platformPublisherService || new ZavorthPackagePublisher();
  service.remoteTransports = deps.remoteTransportService || buildRemoteTransportService(service);
  service.remoteTransportDoctor =
    deps.remoteTransportDoctorService || buildRemoteTransportDoctorService(service);
  service.remoteTransportActions =
    deps.remoteTransportActionService || buildRemoteTransportActionService(service);
  service.sessionPlane = deps.sessionPlaneService || buildSessionPlaneService(service);
  service.sessionTools = deps.sessionToolsService || buildSessionToolsService(service);
  service.toolSurface = deps.toolSurfaceService || buildToolSurfaceService(service);
  service.gateway = deps.gatewayService || buildGatewayService(service);
  service.tenantGovernanceActions =
    deps.tenantGovernanceActionService ||
    new ZavorthTenantGovernanceActionService({
      tenantGovernanceService: service.tenantGovernance,
      teamCatalogService: service.teamCatalog,
      channelMeshService: service.channelMesh,
      memoryPlaneService: service.memoryPlane,
      runtimeModesService: service.runtimeModes,
      securityMeshService: service.securityMesh,
      sessionPlaneService: service.sessionPlane,
      workflowController: null,
      runtimeUserId: continuityUserId,
    });
  service.codexRemoteActions =
    deps.codexRemoteActionService ||
    new CodexRemoteActionService({
      controlPlaneService: service.codexRemote,
      permissionService: deps.permissionService as Pick<PermissionService, 'createRequest' | 'getRequest' | 'approveRequest' | 'rejectRequest'>,
      runtimeUserId: continuityUserId,
    });

  syncWebAppOperationsServices(service);

  if (
    deps.permissionService &&
    deps.taskManager &&
    deps.parser &&
    deps.taskOrchestrationController &&
    deps.permissionController
  ) {
    service.webApp.attachRuntime({
      permissionService: deps.permissionService,
      taskManager: deps.taskManager,
      parser: deps.parser,
      taskOrchestrationController: deps.taskOrchestrationController,
      surfaceTaskDispatcher: deps.surfaceTaskDispatcher,
      unifiedGateway: deps.unifiedGateway || null,
      outputStage: deps.outputStage || null,
      permissionController: deps.permissionController,
      hostIdentityService: deps.hostIdentityService,
      webUserId: continuityUserId,
      workflowRunService: service.workflowRuns,
    } as unknown as Parameters<typeof service.webApp.attachRuntime>[0]);
  }
}
