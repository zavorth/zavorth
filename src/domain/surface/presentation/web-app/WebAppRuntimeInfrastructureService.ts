import { ZavorthCapabilityCatalogService } from '../../../ecosystem/application/ZavorthCapabilityCatalogService.js';
import { ZavorthGatewayService } from '../../../gateway/application/ZavorthGatewayService.js';
import { ZavorthHookPlaneService } from '../../../../application/services/ZavorthHookPlaneService.js';
import { ZavorthMemoryPlaneService } from '../../../memory/application/ZavorthMemoryPlaneService.js';
import { ZavorthNodeMeshService } from '../../../../application/services/ZavorthNodeMeshService.js';
import { ZavorthPluginRegistryService } from '../../../ecosystem/application/ZavorthPluginRegistryService.js';
import type { ZavorthChannelMeshService } from '../../../../domain/channels/application/services/ZavorthChannelMeshService.js';
import type { ZavorthPlatformRegistryService } from '../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import { ZavorthRemoteTransportService } from '../../../../application/services/ZavorthRemoteTransportService.js';
import { ZavorthRuntimeModesService } from '../../../infrastructure/application/ZavorthRuntimeModesService.js';
import { ZavorthSecurityMeshService } from '../../../security/application/ZavorthSecurityMeshService.js';
import { ZavorthSessionPlaneService } from '../../../sessions/application/ZavorthSessionPlaneService.js';
import { ZavorthSessionToolsService } from '../../infrastructure/session/ZavorthSessionToolsService.js';
import { ZavorthTeamCatalogService } from '../../../ecosystem/application/ZavorthTeamCatalogService.js';
import { ZavorthToolSurfaceService } from '../../application/ZavorthToolSurfaceService.js';
import { GatewayChannelRegistryService } from '../../../../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import { GatewayChannelRouterService } from '../../../../domain/channels/infrastructure/gateway/GatewayChannelRouterService.js';
import { GatewaySessionReadModelService } from '../../infrastructure/session/GatewaySessionReadModelService.js';
import { GatewaySessionService } from '../../infrastructure/session/GatewaySessionService.js';
import { GatewaySessionStoreService } from '../../infrastructure/session/GatewaySessionStoreService.js';
import { GatewaySessionToolsService } from '../../infrastructure/session/GatewaySessionToolsService.js';
import { GatewaySessionLedgerService } from '../../../../../src/domain/surface/infrastructure/session/GatewaySessionLedgerService.js';
import { IntegrationHubService } from '../../../ecosystem/application/IntegrationHubService.js';
import { MemoryService } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import type { OperationsHealthService } from '../../../observability/application/OperationsHealthService.js';
import type { ProviderControlPlaneService } from '../../../providers/application/services/ProviderControlPlaneService.js';
import type { SharedSurfaceRuntime } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import { SurfaceTaskDispatchService } from '../../../../domain/execution/orchestrator/SurfaceTaskDispatchService.js';
import { WebRealtimeService } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import { WorkspaceOperationalMemoryService } from '../../../memory/application/services/WorkspaceOperationalMemoryService.js';
import { TaskManager } from '../../../../domain/execution/orchestrator/TaskManager.js';
import { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { WorkflowRunService } from '../../../execution/application/WorkflowRunService.js';
import { TaskManagerLike as SessionTaskManagerLike, PermissionServiceLike as SessionPermissionServiceLike } from '../../infrastructure/session/GatewaySessionService.js';

export type WebAppRealtimeInfrastructure = {
  runtime: SharedSurfaceRuntime;
  realtime: WebRealtimeService;
  gatewaySessionStore: GatewaySessionStoreService;
  gatewaySessionService: GatewaySessionService;
  gatewaySessionReadModel: GatewaySessionReadModelService;
  gatewayChannelRegistry: GatewayChannelRegistryService;
  gatewayChannelRouter: GatewayChannelRouterService;
};

export type WebAppRuntimeGatewayInfrastructureInput = {
  runtime: SharedSurfaceRuntime;
  gatewaySessionStore: GatewaySessionStoreService;
  gatewaySessionService: GatewaySessionService;
  gatewaySessionReadModel: GatewaySessionReadModelService;
  gatewayChannelRegistry: GatewayChannelRegistryService;
  gatewayChannelRouter: GatewayChannelRouterService;
  capabilityCatalog: ZavorthCapabilityCatalogService | null;
  channelMesh: ZavorthChannelMeshService | null;
  memoryPlane: ZavorthMemoryPlaneService | null;
  securityMesh: ZavorthSecurityMeshService | null;
  runtimeModes: ZavorthRuntimeModesService | null;
  teamCatalog: ZavorthTeamCatalogService | null;
  hookPlane: ZavorthHookPlaneService | null;
  nodeMesh: ZavorthNodeMeshService | null;
  pluginRegistry: ZavorthPluginRegistryService | null;
  platformRegistry: ZavorthPlatformRegistryService | null;
  remoteTransports: ZavorthRemoteTransportService | null;
  operationsHealth: OperationsHealthService | null;
  providerControlPlane: ProviderControlPlaneService | null;
  integrationHub: IntegrationHubService | null;
};

export type WebAppRuntimeGatewayInfrastructure = {
  gateway: ZavorthGatewayService;
  memoryPlane: ZavorthMemoryPlaneService;
  sessionPlane: ZavorthSessionPlaneService;
  sessionTools: ZavorthSessionToolsService;
  gatewaySessionTools: GatewaySessionToolsService | null;
  toolSurface: ZavorthToolSurfaceService;
};

export class WebAppRuntimeInfrastructureService {
  public ensureSurfaceDispatcher(runtime: SharedSurfaceRuntime): SharedSurfaceRuntime {
    return runtime.surfaceTaskDispatcher
      ? runtime
      : {
          ...runtime,
          surfaceTaskDispatcher: new SurfaceTaskDispatchService({
            parser: runtime.parser,
            taskOrchestrationController: runtime.taskOrchestrationController,
          }),
        };
  }

  public buildRealtimeInfrastructure(runtime: SharedSurfaceRuntime): WebAppRealtimeInfrastructure {
    // reassigned after the session ledger wiring below; prefer-const has a known
    // false positive for closure-captured deferred assignments.
    // eslint-disable-next-line prefer-const
    let realtime: WebRealtimeService;
    const sessionLedger = new GatewaySessionLedgerService();
    const gatewaySessionStore = new GatewaySessionStoreService({
      createWebSession: () => realtime.createSession(),
    });
    const gatewaySessionService = new GatewaySessionService({
      taskManager: runtime.taskManager as unknown as SessionTaskManagerLike,
      permissionService: runtime.permissionService as unknown as SessionPermissionServiceLike,
      workflowRunService: runtime.workflowRunService as unknown as Pick<WorkflowRunService, 'getRun' | 'listRuns'>,
      sessionLedgerService: sessionLedger,
    });
    const gatewaySessionReadModel = new GatewaySessionReadModelService(
      gatewaySessionService,
      {
        sessionStoreService: gatewaySessionStore,
      },
    );
    realtime = new WebRealtimeService(
      runtime.taskManager as unknown as TaskManager,
      runtime.permissionService as unknown as PermissionService,
      runtime.permissionController.formatPermissionCreatedMessage.bind(runtime.permissionController),
      runtime.webUserId,
      {
        sessionReadModelService: gatewaySessionReadModel,
        workflowRunService: runtime.workflowRunService as unknown as WorkflowRunService,
        sessionLedgerService: sessionLedger,
      },
    );
    const gatewayChannelRegistry = new GatewayChannelRegistryService({
      hasDispatcher: Boolean(runtime.surfaceTaskDispatcher),
      canSpawnWeb: true,
    });
    const gatewayChannelRouter = new GatewayChannelRouterService({
      sessionStoreService: gatewaySessionStore,
      sessionReadModelService: gatewaySessionReadModel,
      channelRegistryService: gatewayChannelRegistry,
      surfaceTaskDispatcher: runtime.surfaceTaskDispatcher || null,
    });

    return {
      runtime,
      realtime,
      gatewaySessionStore,
      gatewaySessionService,
      gatewaySessionReadModel,
      gatewayChannelRegistry,
      gatewayChannelRouter,
    };
  }

  public buildRuntimeGatewayInfrastructure(
    input: WebAppRuntimeGatewayInfrastructureInput,
  ): WebAppRuntimeGatewayInfrastructure {
    const sessionTools = new ZavorthSessionToolsService({
      taskManager: input.runtime.taskManager as unknown as Exclude<ConstructorParameters<typeof ZavorthSessionToolsService>[0], undefined>['taskManager'],
      gatewaySessionReadModelService: input.gatewaySessionReadModel,
    });
    const gatewaySessionTools = new GatewaySessionToolsService(input.gatewaySessionService, {
      sessionStoreService: input.gatewaySessionStore,
      sessionReadModelService: input.gatewaySessionReadModel,
      channelRouterService: input.gatewayChannelRouter,
    });
    const toolSurface = new ZavorthToolSurfaceService({
      sessionToolsService: sessionTools,
      integrationHubService: input.integrationHub || undefined,
      teamCatalogService: input.teamCatalog || undefined,
      hookPlaneService: input.hookPlane || undefined,
      pluginRegistryService: input.pluginRegistry || undefined,
    });
    const memoryPlane = input.memoryPlane || new ZavorthMemoryPlaneService({
      gatewaySessionReadModelService: input.gatewaySessionReadModel,
      memoryService: new MemoryService(),
      workspaceOperationalMemoryService:
        input.runtime.taskManager && input.runtime.permissionService
          ? new WorkspaceOperationalMemoryService(
              input.runtime.taskManager as unknown as Exclude<ConstructorParameters<typeof WorkspaceOperationalMemoryService>[0], undefined>,
              input.runtime.permissionService as unknown as Exclude<ConstructorParameters<typeof WorkspaceOperationalMemoryService>[1], undefined>,
            )
          : undefined,
    });
    const sessionPlane = new ZavorthSessionPlaneService({
      sessionToolsService: sessionTools,
      gatewaySessionToolsService: gatewaySessionTools,
      sessionStoreService: input.gatewaySessionStore,
      channelRegistryService: input.gatewayChannelRegistry,
    });
    const gateway = new ZavorthGatewayService({
      capabilityCatalogService: input.capabilityCatalog || undefined,
      channelMeshService: input.channelMesh || undefined,
      memoryPlaneService: input.memoryPlane || memoryPlane,
      securityMeshService: input.securityMesh || undefined,
      runtimeModesService: input.runtimeModes || undefined,
      teamCatalogService: input.teamCatalog || undefined,
      sessionPlaneService: sessionPlane,
      sessionToolsService: sessionTools,
      toolSurfaceService: toolSurface,
      hookPlaneService: input.hookPlane || undefined,
      nodeMeshService: input.nodeMesh || undefined,
      pluginRegistryService: input.pluginRegistry || undefined,
      platformRegistryService: input.platformRegistry || undefined,
      remoteTransportService: input.remoteTransports || undefined,
      operationsHealthService: input.operationsHealth || undefined,
      providerControlPlaneService: input.providerControlPlane || undefined,
      channelRegistryService: input.gatewayChannelRegistry,
    });

    return {
      gateway,
      memoryPlane,
      sessionPlane,
      sessionTools,
      gatewaySessionTools,
      toolSurface,
    };
  }
}

