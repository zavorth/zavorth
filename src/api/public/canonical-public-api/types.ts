import type { SharedSurfaceRuntime } from '../../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { ZavorthGatewayService } from '../../../services/ZavorthGatewayService.js';
import type { ZavorthNodeMeshService } from '../../../services/ZavorthNodeMeshService.js';
import type { ZavorthPlatformRegistryService } from '../../../services/ZavorthPlatformRegistryService.js';
import type { ZavorthRemoteTransportService } from '../../../services/ZavorthRemoteTransportService.js';
import type { ZavorthSessionPlaneService } from '../../../services/ZavorthSessionPlaneService.js';
import type { OperationsHealthService } from '../../../domain/observability/application/OperationsHealthService.js';
import type { ZavorthLearningPlaneService } from '../../../services/ZavorthLearningPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../../services/ZavorthLayeredMemoryService.js';
import type { ProviderControlPlaneService } from '../../../domain/providers/application/services/ProviderControlPlaneService.js';
import type { ZavorthChannelMeshService } from '../../../domain/channels/application/services/ZavorthChannelMeshService.js';
import type { PermissionService } from '../../../../src/domain/security/application/services/PermissionService.js';
import type { SupervisedExecutionGatewayService } from '../../../services/SupervisedExecutionGatewayService.js';
import type { WebAppConversationService } from '../../../services/WebAppConversationService.js';
import type { WebRealtimeService } from '../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import type { ZavorthChannelActionService } from '../../../domain/channels/application/services/ZavorthChannelActionService.js';
import type { ZavorthProviderReadinessMatrixService } from '../../../domain/providers/application/services/ZavorthProviderReadinessMatrixService.js';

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
};

export type ArtifactQuery = {
  userId?: string | null;
  sessionId?: string | null;
  chatId?: string | null;
};
