import type { ChannelAdapterContract } from '../../../../contracts/channel/ChannelMeshContract.js';
import type { AutomaticBrowserDoctorService } from '../../../../domain/ecosystem/mcp/AutomaticBrowserDoctorService.js';
import type { McpRuntimeService } from '../../../../domain/ecosystem/mcp/McpRuntimeService.js';
import type { OperatorBriefService } from '../../../../application/services/OperatorBriefService.js';
import type { OperationsHealthService } from '../../../observability/application/OperationsHealthService.js';
import type { ProductObservabilityService } from '../../../observability/application/ProductObservabilityService.js';
import type { ZavorthPackagePublisher } from '../../../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js';
import type { ZavorthSessionToolsService } from '../../infrastructure/session/ZavorthSessionToolsService.js';
import type { GatewaySessionReadModelService } from '../../infrastructure/session/GatewaySessionReadModelService.js';
import type { GatewaySessionService } from '../../infrastructure/session/GatewaySessionService.js';
import type { GatewaySessionStoreService } from '../../infrastructure/session/GatewaySessionStoreService.js';
import type { GatewaySessionToolsService } from '../../infrastructure/session/GatewaySessionToolsService.js';
import type { AIGatewayProxyService } from '../../../gateway/application/AIGatewayProxyService.js';
import type { ZavorthBridgeMobileAccessService } from '../../../platform-ecosystem/application/ZavorthBridgeMobileAccessService.js';
import type { ZavorthAgentOperatingSystemActionService } from '../../../execution/application/ZavorthAgentOperatingSystemActionService.js';
import type { ZavorthAgentOperatingSystemService } from '../../../execution/application/ZavorthAgentOperatingSystemService.js';
import type { ZavorthCapabilityCatalogService } from '../../../ecosystem/application/ZavorthCapabilityCatalogService.js';
import type { ZavorthChannelActionService } from '../../../../domain/channels/application/services/ZavorthChannelActionService.js';
import type { ZavorthChannelMeshService } from '../../../../domain/channels/application/services/ZavorthChannelMeshService.js';
import type { ZavorthGatewayLauncherService } from '../../../gateway/application/ZavorthGatewayLauncherService.js';
import type { ZavorthGatewayService } from '../../../gateway/application/ZavorthGatewayService.js';
import type { ZavorthHookPipelineService } from '../../../workspace/application/ZavorthHookPipelineService.js';
import type { ZavorthHookPlaneService } from '../../../../application/services/ZavorthHookPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../../memory/application/ZavorthLayeredMemoryService.js';
import type { ZavorthLearningPlaneService } from '../../../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthMemoryPlaneService } from '../../../memory/application/ZavorthMemoryPlaneService.js';
import type { ZavorthNodeMeshService } from '../../../../application/services/ZavorthNodeMeshService.js';
import type { ZavorthPlatformActionService } from '../../../platform-ecosystem/application/ZavorthPlatformActionService.js';
import type { ZavorthPlatformCatalogSyncService } from '../../../ecosystem/application/ZavorthPlatformCatalogSyncService.js';
import type { ZavorthPlatformRegistryService } from '../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import type { ZavorthPluginActionService } from '../../../ecosystem/application/ZavorthPluginActionService.js';
import type { ZavorthPluginRegistryService } from '../../../ecosystem/application/ZavorthPluginRegistryService.js';
import type { ZavorthRemoteTransportActionService } from '../../../../application/services/ZavorthRemoteTransportActionService.js';
import type { ZavorthRemoteTransportService } from '../../../../application/services/ZavorthRemoteTransportService.js';
import type { ZavorthRuntimeModesService } from '../../../infrastructure/application/ZavorthRuntimeModesService.js';
import type { ZavorthSecurityMeshService } from '../../../security/application/ZavorthSecurityMeshService.js';
import type { ZavorthSessionPlaneService } from '../../../sessions/application/ZavorthSessionPlaneService.js';
import type { ZavorthTeamCatalogService } from '../../../ecosystem/application/ZavorthTeamCatalogService.js';
import type { ZavorthTenantGovernanceActionService } from '../../../governance/application/ZavorthTenantGovernanceActionService.js';
import type { ZavorthTenantGovernanceService } from '../../../governance/application/ZavorthTenantGovernanceService.js';
import type { ZavorthToolSurfaceService } from '../../application/ZavorthToolSurfaceService.js';
import type { CodexRemoteActionService } from '../../../execution/application/CodexRemoteActionService.js';
import type { CodexRemoteControlPlaneService } from '../../../execution/application/CodexRemoteControlPlaneService.js';
import type { GatewayChannelRegistryService } from '../../../../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import type { GatewayChannelRouterService } from '../../../../domain/channels/infrastructure/gateway/GatewayChannelRouterService.js';
import type { GatewayCompatibilityDoctorService } from '../../../gateway/application/GatewayCompatibilityDoctorService.js';
import type { GatewayUpstreamSyncService } from '../../../gateway/application/GatewayUpstreamSyncService.js';
import type { IntegrationHubService } from '../../../ecosystem/application/IntegrationHubService.js';
import type { McpCapabilityControlPlaneService } from '../../../ecosystem/application/McpCapabilityControlPlaneService.js';
import type { NodeHeartbeatService } from '../../../../application/services/NodeHeartbeatService.js';
import type { NodeInvokeService } from '../../../../application/services/NodeInvokeService.js';
import type { NodePairingService } from '../../../../application/services/NodePairingService.js';
import type { OperationsActionService } from '../../../../../src/domain/execution/infrastructure/action/OperationsActionService.js';
import type { ProviderControlPlaneService } from '../../../providers/application/services/ProviderControlPlaneService.js';
import type { RemoteTransportDoctorService } from '../../../../application/services/RemoteTransportDoctorService.js';
import type { WorkspaceExtensionRegistryService } from '../../../workspace/application/WorkspaceExtensionRegistryService.js';

export type WebAppOperationsDeps = {
  capabilityCatalogService?: ZavorthCapabilityCatalogService | null;
  channelActionService?: ZavorthChannelActionService | null;
  channelMeshService?: ZavorthChannelMeshService | null;
  gatewayService?: ZavorthGatewayService | null;
  hookPipelineService?: ZavorthHookPipelineService | null;
  hookPlaneService?: ZavorthHookPlaneService | null;
  memoryPlaneService?: ZavorthMemoryPlaneService | null;
  layeredMemoryService?: ZavorthLayeredMemoryService | null;
  learningPlaneService?: ZavorthLearningPlaneService | null;
  nodeMeshService?: ZavorthNodeMeshService | null;
  nodeHeartbeatService?: NodeHeartbeatService | null;
  nodeInvokeService?: NodeInvokeService | null;
  nodePairingService?: NodePairingService | null;
  pluginActionService?: ZavorthPluginActionService | null;
  platformActionService?: ZavorthPlatformActionService | null;
  pluginRegistryService?: ZavorthPluginRegistryService | null;
  platformRegistryService?: ZavorthPlatformRegistryService | null;
  platformCatalogSyncService?: ZavorthPlatformCatalogSyncService | null;
  platformPublisherService?: ZavorthPackagePublisher | null;
  remoteTransportDoctorService?: RemoteTransportDoctorService | null;
  remoteTransportActionService?: ZavorthRemoteTransportActionService | null;
  remoteTransportService?: ZavorthRemoteTransportService | null;
  securityMeshService?: ZavorthSecurityMeshService | null;
  runtimeModesService?: ZavorthRuntimeModesService | null;
  sessionPlaneService?: ZavorthSessionPlaneService | null;
  sessionToolsService?: ZavorthSessionToolsService | null;
  agentOperatingSystemService?: ZavorthAgentOperatingSystemService | null;
  agentOperatingSystemActionService?: ZavorthAgentOperatingSystemActionService | null;
  teamCatalogService?: ZavorthTeamCatalogService | null;
  tenantGovernanceService?: ZavorthTenantGovernanceService | null;
  tenantGovernanceActionService?: ZavorthTenantGovernanceActionService | null;
  codexRemoteControlPlaneService?: CodexRemoteControlPlaneService | null;
  codexRemoteActionService?: CodexRemoteActionService | null;
  toolSurfaceService?: ZavorthToolSurfaceService | null;
  integrationHubService?: IntegrationHubService | null;
  operatorBriefService?: OperatorBriefService | null;
  operationsHealthService?: OperationsHealthService | null;
  operationsActionService?: OperationsActionService | null;
  productObservabilityService?: ProductObservabilityService | null;
  providerControlPlaneService?: ProviderControlPlaneService | null;
  workspaceExtensionRegistryService?: WorkspaceExtensionRegistryService | null;
  zavorthBridgeMobileAccessService?: ZavorthBridgeMobileAccessService | null;
  mcpCapabilityControlPlaneService?: McpCapabilityControlPlaneService | null;
  mcpRuntimeService?: Pick<McpRuntimeService, 'readSnapshot' | 'reloadServer' | 'stopServer'> | null;
  mcpBrowserDoctorService?: AutomaticBrowserDoctorService | null;
  AIGatewayGatewayService?: AIGatewayProxyService | null;
  AIGatewayGatewayLauncherService?: ZavorthGatewayLauncherService | null;
  GatewayCompatibilityDoctorService?: GatewayCompatibilityDoctorService | null;
  GatewayUpstreamSyncService?: GatewayUpstreamSyncService | null;
  runtimeChannelAdapters?: ChannelAdapterContract[] | null;
};

export type WebAppOperationsState = {
  capabilityCatalog: ZavorthCapabilityCatalogService | null;
  channelActions: ZavorthChannelActionService | null;
  channelMesh: ZavorthChannelMeshService | null;
  gateway: ZavorthGatewayService | null;
  hookPipeline: ZavorthHookPipelineService | null;
  hookPlane: ZavorthHookPlaneService | null;
  memoryPlane: ZavorthMemoryPlaneService | null;
  layeredMemory: ZavorthLayeredMemoryService | null;
  learningPlane: ZavorthLearningPlaneService | null;
  nodeMesh: ZavorthNodeMeshService | null;
  nodeHeartbeat: NodeHeartbeatService | null;
  nodeInvoke: NodeInvokeService | null;
  nodePairing: NodePairingService | null;
  pluginActions: ZavorthPluginActionService | null;
  platformActions: ZavorthPlatformActionService | null;
  pluginRegistry: ZavorthPluginRegistryService | null;
  platformRegistry: ZavorthPlatformRegistryService | null;
  platformCatalogSync: ZavorthPlatformCatalogSyncService | null;
  platformPublisher: ZavorthPackagePublisher | null;
  remoteTransportDoctor: RemoteTransportDoctorService | null;
  remoteTransportActions: ZavorthRemoteTransportActionService | null;
  remoteTransports: ZavorthRemoteTransportService | null;
  securityMesh: ZavorthSecurityMeshService | null;
  runtimeModes: ZavorthRuntimeModesService | null;
  sessionPlane: ZavorthSessionPlaneService | null;
  sessionTools: ZavorthSessionToolsService | null;
  agentOperatingSystem: ZavorthAgentOperatingSystemService | null;
  agentOperatingSystemActions: ZavorthAgentOperatingSystemActionService | null;
  teamCatalog: ZavorthTeamCatalogService | null;
  tenantGovernance: ZavorthTenantGovernanceService | null;
  tenantGovernanceActions: ZavorthTenantGovernanceActionService | null;
  codexRemote: CodexRemoteControlPlaneService | null;
  codexRemoteActions: CodexRemoteActionService | null;
  toolSurface: ZavorthToolSurfaceService | null;
  integrationHub: IntegrationHubService | null;
  operatorBrief: OperatorBriefService | null;
  operationsHealth: OperationsHealthService | null;
  operationsActions: OperationsActionService | null;
  productObservability: ProductObservabilityService | null;
  providerControlPlane: ProviderControlPlaneService | null;
  workspaceExtensions: WorkspaceExtensionRegistryService | null;
  zavorthBridgeMobileAccess: ZavorthBridgeMobileAccessService | null;
  mcpCapabilityControlPlane: McpCapabilityControlPlaneService | null;
  mcpRuntime: Pick<McpRuntimeService, 'readSnapshot' | 'reloadServer' | 'stopServer'> | null;
  mcpBrowserDoctor: AutomaticBrowserDoctorService | null;
  AIGatewayGateway: AIGatewayProxyService | null;
  AIGatewayGatewayLauncher: ZavorthGatewayLauncherService | null;
  AIGatewayCompatibilityDoctor: GatewayCompatibilityDoctorService | null;
  AIGatewayUpstreamSync: GatewayUpstreamSyncService | null;
  runtimeChannelAdapters: ChannelAdapterContract[];
};

export type WebAppRuntimeServiceState = {
  gateway: ZavorthGatewayService | null;
  memoryPlane: ZavorthMemoryPlaneService | null;
  layeredMemory: ZavorthLayeredMemoryService | null;
  learningPlane: ZavorthLearningPlaneService | null;
  sessionPlane: ZavorthSessionPlaneService | null;
  sessionTools: ZavorthSessionToolsService | null;
  gatewaySessionTools: GatewaySessionToolsService | null;
  toolSurface: ZavorthToolSurfaceService | null;
  gatewaySessionStore: GatewaySessionStoreService | null;
  gatewaySessionService: GatewaySessionService | null;
  gatewaySessionReadModel: GatewaySessionReadModelService | null;
  gatewayChannelRegistry: GatewayChannelRegistryService | null;
  gatewayChannelRouter: GatewayChannelRouterService | null;
};

export function createWebAppOperationsState(): WebAppOperationsState {
  return {
    capabilityCatalog: null,
    channelActions: null,
    channelMesh: null,
    gateway: null,
    hookPipeline: null,
    hookPlane: null,
    memoryPlane: null,
    layeredMemory: null,
    learningPlane: null,
    nodeMesh: null,
    nodeHeartbeat: null,
    nodeInvoke: null,
    nodePairing: null,
    pluginActions: null,
    platformActions: null,
    pluginRegistry: null,
    platformRegistry: null,
    platformCatalogSync: null,
    platformPublisher: null,
    remoteTransportDoctor: null,
    remoteTransportActions: null,
    remoteTransports: null,
    securityMesh: null,
    runtimeModes: null,
    sessionPlane: null,
    sessionTools: null,
    agentOperatingSystem: null,
    agentOperatingSystemActions: null,
    teamCatalog: null,
    tenantGovernance: null,
    tenantGovernanceActions: null,
    codexRemote: null,
    codexRemoteActions: null,
    toolSurface: null,
    integrationHub: null,
    operatorBrief: null,
    operationsHealth: null,
    operationsActions: null,
    productObservability: null,
    providerControlPlane: null,
    workspaceExtensions: null,
    zavorthBridgeMobileAccess: null,
    mcpCapabilityControlPlane: null,
    mcpRuntime: null,
    mcpBrowserDoctor: null,
    AIGatewayGateway: null,
    AIGatewayGatewayLauncher: null,
    AIGatewayCompatibilityDoctor: null,
    AIGatewayUpstreamSync: null,
    runtimeChannelAdapters: [],
  };
}

export function createWebAppRuntimeServiceState(): WebAppRuntimeServiceState {
  return {
    gateway: null,
    memoryPlane: null,
    layeredMemory: null,
    learningPlane: null,
    sessionPlane: null,
    sessionTools: null,
    gatewaySessionTools: null,
    toolSurface: null,
    gatewaySessionStore: null,
    gatewaySessionService: null,
    gatewaySessionReadModel: null,
    gatewayChannelRegistry: null,
    gatewayChannelRouter: null,
  };
}


