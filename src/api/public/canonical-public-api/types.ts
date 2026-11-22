import type { SharedSurfaceRuntime } from '../../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { ZavorthGatewayService } from '../../../domain/gateway/application/ZavorthGatewayService.js';
import type { ZavorthNodeMeshService } from '../../../application/services/ZavorthNodeMeshService.js';
import type { ZavorthPlatformRegistryService } from '../../../domain/platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import type { ZavorthRemoteTransportService } from '../../../application/services/ZavorthRemoteTransportService.js';
import type { ZavorthSessionPlaneService } from '../../../domain/sessions/application/ZavorthSessionPlaneService.js';
import type { OperationsHealthService } from '../../../domain/observability/application/OperationsHealthService.js';
import type { ZavorthLearningPlaneService } from '../../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../../domain/memory/application/ZavorthLayeredMemoryService.js';
import type { ProviderControlPlaneService } from '../../../domain/providers/application/services/ProviderControlPlaneService.js';
import type { ZavorthChannelMeshService } from '../../../domain/channels/application/services/ZavorthChannelMeshService.js';
import type { PermissionService } from '../../../../src/domain/security/application/services/PermissionService.js';
import type { SupervisedExecutionGatewayService } from '../../../domain/execution/application/SupervisedExecutionGatewayService.js';
import type { WebAppConversationService } from '../../../domain/surface/application/WebAppConversationService.js';
import type { WebRealtimeService } from '../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import type { ZavorthChannelActionService } from '../../../domain/channels/application/services/ZavorthChannelActionService.js';
import type { ZavorthProviderReadinessMatrixService } from '../../../domain/providers/application/services/ZavorthProviderReadinessMatrixService.js';
import type { ZavorthAgentGateway } from '../../../domain/execution/infrastructure/agent/ZavorthAgentGateway.js';

export type CanonicalPublicApiRuntime = {
  getRuntime: () => SharedSurfaceRuntime | null;
  getGateway: () => (Pick<ZavorthGatewayService, 'buildHydratedSnapshot'> & Partial<Pick<
    ZavorthGatewayService,
    'buildDomainSummarySnapshot' | 'buildDomainSnapshot'
  >>) | null;
  getSessionPlane: () => Pick<ZavorthSessionPlaneService, 'buildSnapshot'> | null;
  getNodeMesh: () => Pick<ZavorthNodeMeshService, 'buildSnapshot'> | null;
  getPlatformRegistry: () => Pick<ZavorthPlatformRegistryService, 'buildSnapshot'> | null;
  getRemoteTransports: () => Pick<ZavorthRemoteTransportService, 'buildSnapshot'> | null;
  getOperationsHealth: () => Pick<OperationsHealthService, 'readSnapshotFast' | 'readSnapshotLive'> | null;
  getLearningPlane: () => Partial<Pick<ZavorthLearningPlaneService, 'buildSnapshot' | 'executeAction' | 'readMetrics'>> | null;
  getLayeredMemory: () => Partial<Pick<ZavorthLayeredMemoryService, 'buildStatus' | 'search' | 'readProcedures' | 'readMetrics'>> | null;
  getProviderControlPlane?: () => Pick<
    ProviderControlPlaneService,
    | 'listProviders'
    | 'listProfiles'
    | 'buildModelPickerContract'
    | 'resolveSelectedModelProfile'
  > | null;
  getChannelMesh?: () => Pick<ZavorthChannelMeshService, 'buildSnapshot'> | null;
  getPermissionService?: () => Pick<
    PermissionService,
    'listRequests' | 'getRequest' | 'approveRequest' | 'rejectRequest' | 'runPostApprovalEffects'
  > | null;
  getConversationService?: () => Pick<WebAppConversationService, 'processChatSend'> | null;
  getRealtime?: () => Pick<WebRealtimeService, 'ensureSession' | 'captureBaseline' | 'subscribe' | 'getResolvedSnapshot' | 'replaySince' | 'getSnapshot'> | null;
  getChannelActions?: () => Pick<ZavorthChannelActionService, 'execute'> | null;
  getProviderReadiness?: () => Pick<ZavorthProviderReadinessMatrixService, 'buildLiveSnapshot'> | null;
  getSupervisedExecutionGateway?: () => Pick<SupervisedExecutionGatewayService, 'cancelAction'> | null;
  getAgentGateway?: () => Pick<ZavorthAgentGateway, 'cancelRun'> | null;
};

export type ArtifactQuery = {
  userId?: string | null;
  sessionId?: string | null;
  chatId?: string | null;
};
