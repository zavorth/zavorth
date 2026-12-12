import * as http from 'http';
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';
import { createDefaultDesignExportRendererRegistry } from '../../../../domain/ecosystem/application/services/design-export/DefaultDesignExportRendererRegistry.js';
import { DesignConnectorsService } from '../../../../domain/ecosystem/application/services/design-export/DesignConnectorsService.js';
import { ZavorthEvalControlPlaneService } from '../../../governance/application/ZavorthEvalControlPlaneService.js';
import { ZavorthEvalHistorySqliteService } from '../../../workspace/application/ZavorthEvalHistorySqliteService.js';
import { ZavorthTelemetryLedgerService } from '../../../observability/application/ZavorthTelemetryLedgerService.js';
import { ZavorthTrustPlaneActionService } from '../../../../domain/governance/infrastructure/control-planes/ZavorthTrustPlaneActionService.js';
import { ZavorthTrustPlaneService } from '../../../security/application/ZavorthTrustPlaneService.js';
import { McpToolPolicy } from '../../../../domain/ecosystem/mcp/McpToolPolicy.js';
import { McpToolPolicyFileService } from '../../../workspace/application/McpToolPolicyFileService.js';
import { NaturalChannelSetupTurnService } from '../../../../domain/channels/application/setup-guidance/NaturalChannelSetupTurnService.js';
import { SkillTrustPolicyService } from '../../../ecosystem/infrastructure/skills/SkillTrustPolicyService.js';
import type { GatewayControlSocketDeps, ZavorthGatewayControlSocketService } from '../../../gateway/application/ZavorthGatewayControlSocketService.js';
import { getRuntimeEngineApiState } from '../../../gateway/application/RuntimeEngineApiStateService.js';
import { createStudioCanvasDocumentService } from '../../../sessions/application/StudioCanvasDocumentService.js';
import { createStudioCanvasGenerationService } from '../../../sessions/application/StudioCanvasGenerationService.js';
import { DesignGenerationService } from '../../design/DesignGenerationService.js';
import { createStudioLlmProvider } from '../../design/StudioDesignLlmProvider.js';
import { getRuntimeCompositionRoot } from '../../../execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { GatewayCockpitControlHandler } from '../../../gateway/zavorth-gateway-control-socket/controlSocketCockpitManage.js';
import { GatewayOpsControlHandler } from '../../../gateway/zavorth-gateway-control-socket/controlSocketOpsManage.js';
import { createCanonicalCockpitUpdateRunner } from '../../../gateway/zavorth-gateway-control-socket/cockpit/CockpitUpdateRunner.js';
import { createPluginOsMeetingTransport } from '../../../meeting/PluginOsMeetingTransport.js';
import type { MeetingPluginOsHost } from '../../../meeting/MeetingRuntimeContract.js';
import type { CockpitTranscriptEntryRecord } from '../../../gateway/zavorth-gateway-control-socket/cockpit/CockpitSessionBranchAdapter.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../gateway/application/GatewayConversationService.js';
import { GatewayConversationRealtimeService } from '../../../gateway/application/GatewayConversationRealtimeService.js';
import { GatewayThreadPinFollowService } from '../../../gateway/application/GatewayThreadPinFollowService.js';
import {
  ApprovalPreExecutionError,
  buildApprovalIdempotencyKey,
  GatewayConversationApprovalService,
  type ApprovalActionExecutor,
  type ApprovalExecutionContext,
  type ConversationApprovalRecord,
} from '../../../gateway/application/GatewayConversationApprovalService.js';
import { SqliteGatewayConversationStore } from '../../../gateway/infrastructure/SqliteGatewayConversationStore.js';
import { parseApprovedConversationAction } from '../../../gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { TenantRegistryService } from '../../../../application/services/TenantRegistryService.js';
import { config } from '../../../../shared/config/index.js';
import fs from 'node:fs';
import type { ClientId, OrgId, UserId } from '../../../../../packages/gateway-client-core/src/protocol.js';
import type { ZavorthGatewayRuntimeService } from '../../../gateway/application/ZavorthGatewayRuntimeService.js';
import type { ZavorthAgentGateway } from '../../../../runtime/agent/index.js';
import { BrowserScreenService } from '../../../ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';
import { DesktopScreenService } from '../../../ecosystem/tool-runtime/tools/browser/DesktopScreenService.js';
import type { SharedSurfaceRuntime } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { WebRealtimeService, WebRealtimeEvent, WebChatMessage } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import type { WebAppConversationService } from '../../application/WebAppConversationService.js';
import type { WebAppGatewayControlService } from './WebAppGatewayControlService.js';
import type { WebAppNodeRouteDeps } from '../../application/WebAppNodeRouteService.js';
import type { WebAppRuntimeRouteDeps, WebAppRuntimeRouteService } from './WebAppRuntimeRouteService.js';
import type { WebAppSurfaceRouteDeps } from '../../application/WebAppSurfaceRouteService.js';
import type {
  HubControlPlane,
  HubActions,
  QaControlPlane,
  GovernanceControlPlane,
  ReplayLearningControlPlane,
  EcosystemControlPlane,
  DistributedRuntimeControlPlane,
  RuntimeStabilityControlPlane,
  RolloutReadinessControlPlane,
  NaturalSetupControlPlane,
  AutomationControlPlane,
  AutomationActions,
  WatchModeControlPlane,
} from '../../application/services/web-app-surface-route/WebAppSurfaceRouteTypes.js';
import type { WebAppRuntimeContextBridge } from './WebAppRuntimeContextBridge.js';
import type { CanonicalPublicApiService } from '../../../../api/public/CanonicalPublicApiService.js';
import { createInternalSurfaceCommandApi } from '../../../../api/internal/InternalSurfaceApiCompat.js';
import type { SharedSurfaceCommandService } from '../../../workspace/application/SharedSurfaceCommandService.js';

type SharedSurfaceCommandServiceLike = Pick<SharedSurfaceCommandService, 'maybeHandle'>;
import type { WebAppOperationsState, WebAppRuntimeServiceState } from './WebAppServiceState.js';

// Surface deps are narrowed at the destination: the factory passes each
// bag straight through and route services consume their own contracts.
type SurfaceDependency = unknown;
type SurfaceRuntime = unknown;
type SurfaceFactory<T = SurfaceDependency> = () => T;
type RequestBody = Record<string, unknown>;
type RouteRecord = Record<string, unknown>;
type RouteRecordBuilder = (sessionId: string) => Promise<unknown>;

function toRouteRecord(value: unknown): RouteRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as RouteRecord
    : {};
}

function buildRouteRecord(builder: RouteRecordBuilder): (sessionId: string) => Promise<RouteRecord> {
  return async (sessionId: string) => toRouteRecord(await builder(sessionId));
}

// Derive option prop types from the destination contracts so the factory
// compiles without casts: each prop mirrors the route deps it feeds.
type RuntimeRouteDepsLike = Pick<
  WebAppRuntimeRouteDeps,
  | 'auth' | 'accessReadiness' | 'accessManifest' | 'installJourney'
  | 'bootstrapRepair' | 'startupService' | 'officialRemoteAccess' | 'remoteAccess'
  | 'surfaceConsistency' | 'consoleAssets' | 'permissionAuditService'
  | 'capabilityLifecycle' | 'selfModification' | 'mutationPlane' | 'trustDecision'
  | 'desktopResources' | 'companions' | 'taskResourcePlanner' | 'modeEscalation'
  | 'workspaceOptimizer' | 'sessionV2' | 'zavorthEnsemble' | 'swarmScalePlane'
  | 'computerUseAgent' | 'watchMode' | 'engineeringCore' | 'systemOverlordControl'
  | 'sessionTools' | 'runtimeGatewaySessionTools' | 'mutationPlane'
>;

type GatewayConversationGraph = {
  readonly store: SqliteGatewayConversationStore;
  readonly conversationService: GatewayConversationService;
  readonly realtimeService: GatewayConversationRealtimeService;
  readonly threadService: GatewayThreadPinFollowService;
  readonly conversationApprovalService: GatewayConversationApprovalService;
};

function parseConfiguredIdentityList(
  explicit: readonly string[] | undefined,
  ...envValues: Array<string | undefined>
): Set<string> {
  const result = new Set<string>();
  for (const entry of explicit ?? []) {
    const trimmed = String(entry || '').trim();
    if (trimmed) result.add(trimmed);
  }
  for (const raw of envValues) {
    for (const part of String(raw || '').split(/[,;\n]/)) {
      const trimmed = part.trim();
      if (trimmed) result.add(trimmed);
    }
  }
  return result;
}

type WebAppRouteDepsFactoryOptions = {
  auth: Pick<WebAppRuntimeRouteDeps, "auth">["auth"];
  operations: WebAppOperationsState & Record<string, unknown>;
  runtimeServices: WebAppRuntimeServiceState & Record<string, unknown>;
  getRuntime: () => SharedSurfaceRuntime | null;
  getSharedSurfaceCommandService: () => SharedSurfaceCommandServiceLike | null;
  getRealtime: () => WebRealtimeService | null;
  getConversationService: () => WebAppConversationService;
  runtimeRoutes: WebAppRuntimeRouteService;
  gatewayControl: Pick<
    WebAppGatewayControlService,
    | 'previewGatewayMemoryRecall'
    | 'listGatewayMemorySources'
    | 'listGatewayApprovals'
    | 'resolveGatewayApproval'
    | 'listGatewayArtifacts'
    | 'readGatewayArtifactDiff'
    | 'listGatewayCapabilities'
    | 'enableGatewayCapability'
    | 'disableGatewayCapability'
    | 'previewGatewaySelfmod'
    | 'applyGatewaySelfmod'
    | 'rollbackGatewaySelfmod'
    | 'abortCanonicalChat'
  >;
  gatewayRuntime: ZavorthGatewayRuntimeService;
  agentGateway?: ZavorthAgentGateway | null;
  pluginOs?: MeetingPluginOsHost | null;
  webSecurity: {
    isAuthorizedUpgrade: (request: http.IncomingMessage, requestUrl: URL) => boolean;
    resolveAllowedCorsOrigin?: (origin: string) => string | null;
  } | null;
  accessReadiness: NonNullable<RuntimeRouteDepsLike["accessReadiness"]>;
  accessManifest: NonNullable<RuntimeRouteDepsLike["accessManifest"]>;
  installJourney: NonNullable<RuntimeRouteDepsLike["installJourney"]>;
  bootstrapRepair: NonNullable<RuntimeRouteDepsLike["bootstrapRepair"]>;
  startupService: NonNullable<RuntimeRouteDepsLike["startupService"]>;
  officialRemoteAccess: NonNullable<RuntimeRouteDepsLike["officialRemoteAccess"]>;
  remoteAccess: NonNullable<RuntimeRouteDepsLike["remoteAccess"]>;
  surfaceConsistency: NonNullable<RuntimeRouteDepsLike["surfaceConsistency"]>;
  consoleAssets: NonNullable<RuntimeRouteDepsLike["consoleAssets"]>;
  channelInstall: Pick<WebAppSurfaceRouteDeps, "channelInstall">["channelInstall"];
  channelProviderDoctor: Pick<WebAppSurfaceRouteDeps, "channelProviderDoctor">["channelProviderDoctor"];
  channelSetupAssistant: import("../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js").ChannelSetupAssistantService | null;
  skillCatalogApi: Pick<WebAppSurfaceRouteDeps, "skillCatalogApi">["skillCatalogApi"];
  skillMcpSidecar: Pick<WebAppSurfaceRouteDeps, "skillMcpSidecar">["skillMcpSidecar"];
  skillLibraryPresentation: Pick<WebAppSurfaceRouteDeps, "skillLibraryPresentation">["skillLibraryPresentation"];
  skillInstallPlanPresentation: Pick<WebAppSurfaceRouteDeps, "skillInstallPlanPresentation">["skillInstallPlanPresentation"];
  skillBridgeActivation: Pick<WebAppSurfaceRouteDeps, "skillBridgeActivation">["skillBridgeActivation"];
  permissionAuditService: RuntimeRouteDepsLike["permissionAuditService"];
  capabilityLifecycle: RuntimeRouteDepsLike["capabilityLifecycle"];
  selfModification: RuntimeRouteDepsLike["selfModification"];
  mutationPlane: RuntimeRouteDepsLike["mutationPlane"];
  trustDecision: RuntimeRouteDepsLike["trustDecision"];
  desktopResources: SurfaceRuntime;
  companions: RuntimeRouteDepsLike["companions"];
  taskResourcePlanner: RuntimeRouteDepsLike["taskResourcePlanner"];
  modeEscalation: RuntimeRouteDepsLike["modeEscalation"];
  workspaceOptimizer: RuntimeRouteDepsLike["workspaceOptimizer"];
  sessionV2: RuntimeRouteDepsLike["sessionV2"];
  zavorthEnsemble: RuntimeRouteDepsLike["zavorthEnsemble"];
  swarmScalePlane: RuntimeRouteDepsLike["swarmScalePlane"];
  computerUseAgent: RuntimeRouteDepsLike["computerUseAgent"];
  watchMode: RuntimeRouteDepsLike["watchMode"];
  engineeringCore: RuntimeRouteDepsLike["engineeringCore"];
  systemOverlordControl: RuntimeRouteDepsLike["systemOverlordControl"];
  screenService: BrowserScreenService;
  desktopScreenService?: DesktopScreenService;
  gatewayControlSockets?: Pick<
    ZavorthGatewayControlSocketService,
    | 'broadcastGatewayEvent'
    | 'hasConnectedClientsForDevice'
    | 'invalidateClientsForDevice'
    | 'disconnectClientsForDevice'
  > | null;
  workspaceRoot: string;
  runtimeContext: WebAppRuntimeContextBridge;
  publicApi: CanonicalPublicApiService;
  localOwnerMode?: boolean;
  ownerUserIds?: readonly string[];
  adminUserIds?: readonly string[];
  gatewayOrgId?: string | null;
  conversationDbPath?: string | null;
  tenantRegistry?: Pick<TenantRegistryService, 'getTenant'> | null;
  approvalActionExecutor?: ApprovalActionExecutor | null;
  buildHubControlPlane: SurfaceFactory<HubControlPlane | null>;
  buildHubActionService: SurfaceFactory<HubActions | null>;
  buildQaControlPlane: SurfaceFactory<QaControlPlane | null>;
  buildGovernanceControlPlane: SurfaceFactory<GovernanceControlPlane | null>;
  buildReplayLearningControlPlane: SurfaceFactory<ReplayLearningControlPlane | null>;
  buildEcosystemControlPlane: SurfaceFactory<EcosystemControlPlane | null>;
  buildDistributedRuntimeControlPlane: SurfaceFactory<DistributedRuntimeControlPlane | null>;
  buildRuntimeStabilityControlPlane: SurfaceFactory<RuntimeStabilityControlPlane | null>;
  buildRolloutReadinessControlPlane: SurfaceFactory<RolloutReadinessControlPlane | null>;
  buildNaturalSetupControlPlane: SurfaceFactory<NaturalSetupControlPlane | null>;
  buildAutomationControlPlane: SurfaceFactory<AutomationControlPlane | null>;
  buildAutomationActionService: SurfaceFactory<AutomationActions | null>;
  buildWatchModeControlPlane: SurfaceFactory<WatchModeControlPlane | null>;
};

export class WebAppRouteDepsFactoryService {
  private conversationGraph: GatewayConversationGraph | null = null;
  private cockpitControlHandler: GatewayCockpitControlHandler | null = null;
  private cockpitMeetingTransport: ReturnType<typeof createPluginOsMeetingTransport> | null = null;
  private cockpitTranscriptUnsubscribe: (() => void) | null = null;

  constructor(private readonly options: WebAppRouteDepsFactoryOptions) {}

  /**
   * Closes the factory-owned conversation SQLite store during host shutdown so
   * file locks and WAL handles are released deterministically.
   */
  public closeConversationStore(): void {
    if (!this.conversationGraph) {
      return;
    }
    const graph = this.conversationGraph;
    this.conversationGraph = null;
    // The approval service owns the decisions.sqlite handle it created from
    // dbPath; release it before the conversation store so no SQLite file in
    // the graph directory stays locked on Windows.
    graph.conversationApprovalService.shutdown();
    graph.store.close();
  }

  /**
   * Closes the Cockpit SQLite handler, canonical meeting transport, and
   * transcript change subscription cleanly during shutdown.
   */
  public closeCockpitControl(): void {
    if (this.cockpitTranscriptUnsubscribe) {
      this.cockpitTranscriptUnsubscribe();
      this.cockpitTranscriptUnsubscribe = null;
    }
    if (this.cockpitControlHandler) {
      this.cockpitControlHandler.close();
      this.cockpitControlHandler = null;
    }
    if (this.cockpitMeetingTransport) {
      const transport = this.cockpitMeetingTransport;
      this.cockpitMeetingTransport = null;
      void transport.close().catch(() => undefined);
    }
  }

  private readonly handleSocketShutdown = (): void => {
    this.shutdown();
  };

  public shutdown(): void {
    this.closeCockpitControl();
    this.closeConversationStore();
  }

  public buildSurfaceRouteDeps(): WebAppSurfaceRouteDeps {
    const runtime = this.options.getRuntime();
    const realtime = this.options.getRealtime();
    const options = this.options;
    let cachedTrustPlaneService: ZavorthTrustPlaneService | null = null;
    let cachedMcpToolPolicyFileService: McpToolPolicyFileService | null = null;
    let cachedSkillTrustPolicyService: SkillTrustPolicyService | null = null;
    const ensureTrustPlaneDeps = () => {
      if (!cachedMcpToolPolicyFileService) {
        cachedMcpToolPolicyFileService = new McpToolPolicyFileService();
      }
      if (!cachedSkillTrustPolicyService) {
        cachedSkillTrustPolicyService = new SkillTrustPolicyService();
      }
      if (!cachedTrustPlaneService) {
        cachedTrustPlaneService = new ZavorthTrustPlaneService({
          securityMeshService: options.operations.securityMesh || undefined,
          systemOverlordControlService: options.systemOverlordControl,
          mcpToolPolicy: McpToolPolicy.fromEnv(),
          mcpCapabilityControlPlaneService: options.operations.mcpCapabilityControlPlane || undefined,
          skillTrustPolicyService: cachedSkillTrustPolicyService,
          pluginRegistryService: options.operations.pluginRegistry || undefined,
          workspaceExtensionsService: options.operations.workspaceExtensions || undefined,
          nodeMeshService: options.operations.nodeMesh || undefined,
        });
      }
      return {
        trustPlaneService: cachedTrustPlaneService,
        mcpToolPolicyFileService: cachedMcpToolPolicyFileService,
        skillTrustPolicyService: cachedSkillTrustPolicyService,
      };
    };

    return {
      operatorBrief: options.operations.operatorBrief || undefined,
      productObservability: options.operations.productObservability || undefined,
      get evalControlPlane() {
        return options.operations.productObservability
          ? new ZavorthEvalControlPlaneService({
              productObservabilityService: options.operations.productObservability,
              operatorBriefService: options.operations.operatorBrief || undefined,
              operationsHealthService: options.operations.operationsHealth || undefined,
              telemetryLedgerService: ServiceRegistry.has(ServiceTokens.ZavorthTelemetryLedgerService)
                ? ServiceRegistry.get(ServiceTokens.ZavorthTelemetryLedgerService)
                : new ZavorthTelemetryLedgerService(),
              evalHistoryService: new ZavorthEvalHistorySqliteService(),
            })
          : undefined;
      },
      get qaControlPlane() {
        return options.buildQaControlPlane() || undefined;
      },
      get governanceControlPlane() {
        return options.buildGovernanceControlPlane() || undefined;
      },
      get replayLearningControlPlane() {
        return options.buildReplayLearningControlPlane() || undefined;
      },
      get ecosystemControlPlane() {
        return options.buildEcosystemControlPlane() || undefined;
      },
      get distributedRuntimeControlPlane() {
        return options.buildDistributedRuntimeControlPlane() || undefined;
      },
      get runtimeStabilityControlPlane() {
        return options.buildRuntimeStabilityControlPlane() || undefined;
      },
      get rolloutReadinessControlPlane() {
        return options.buildRolloutReadinessControlPlane() || undefined;
      },
      get naturalSetupControlPlane() {
        return options.buildNaturalSetupControlPlane() || undefined;
      },
      get automationControlPlane() {
        return options.buildAutomationControlPlane() || undefined;
      },
      get automationActions() {
        return options.buildAutomationActionService() || undefined;
      },
      get watchModeControlPlane() {
        return options.buildWatchModeControlPlane() || undefined;
      },
      get hubControlPlane() {
        return options.buildHubControlPlane() || undefined;
      },
      get hubActions() {
        return options.buildHubActionService() || undefined;
      },
      capabilityCatalog: options.operations.capabilityCatalog || undefined,
      gatewayRuntime: options.gatewayRuntime,
      runtimeGateway: options.runtimeServices.gateway,
      gateway: options.operations.gateway,
      gatewayChannelRouter: options.runtimeServices.gatewayChannelRouter as WebAppSurfaceRouteDeps["gatewayChannelRouter"],
      runtime,
      realtime,
      buildMemoryPlaneSnapshot: buildRouteRecord(
        options.runtimeContext.buildMemoryPlaneSnapshot.bind(options.runtimeContext),
      ),
      resolveSessionId: options.runtimeContext.resolveSessionId.bind(options.runtimeContext),
      channelMesh: options.operations.channelMesh || undefined,
      channelActions: options.operations.channelActions || undefined,
      channelInstall: options.channelInstall,
      channelProviderDoctor: options.channelProviderDoctor,
      channelSetupAssistant: (options.channelSetupAssistant || undefined) as WebAppSurfaceRouteDeps["channelSetupAssistant"],
      get naturalChannelSetupTurn() {
        return new NaturalChannelSetupTurnService({
          assistant: options.channelSetupAssistant as import("../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js").ChannelSetupAssistantService,
          channelActions: options.operations.channelActions || undefined,
        });
      },
      remoteTransports: options.operations.remoteTransports || undefined,
      remoteTransportActions: options.operations.remoteTransportActions || undefined,
      remoteTransportDoctor: options.operations.remoteTransportDoctor || undefined,
      runtimeToolSurface: options.runtimeServices.toolSurface || undefined,
      toolSurface: options.operations.toolSurface || undefined,
      pluginRegistry: options.operations.pluginRegistry || undefined,
      platformRegistry: options.operations.platformRegistry || undefined,
      pluginActions: options.operations.pluginActions || undefined,
      platformActions: options.operations.platformActions || undefined,
      platformCatalogSync: options.operations.platformCatalogSync || undefined,
      platformPublisher: options.operations.platformPublisher || undefined,
      hookPipeline: options.operations.hookPipeline || undefined,
      hookPlane: options.operations.hookPlane || undefined,
      workspaceExtensions: options.operations.workspaceExtensions || undefined,
      runtimeModes: options.operations.runtimeModes || undefined,
      securityMesh: options.operations.securityMesh || undefined,
      get trustPlane() {
        return ensureTrustPlaneDeps().trustPlaneService;
      },
      get trustPlaneActions() {
        const deps = ensureTrustPlaneDeps();
        return new ZavorthTrustPlaneActionService({
          trustPlaneService: deps.trustPlaneService,
          mcpToolPolicyFileService: deps.mcpToolPolicyFileService,
          skillTrustPolicyService: deps.skillTrustPolicyService,
        });
      },
      teamCatalog: options.operations.teamCatalog || undefined,
      tenantGovernance: options.operations.tenantGovernance || undefined,
      tenantGovernanceActions: options.operations.tenantGovernanceActions || undefined,
      codexRemote: options.operations.codexRemote || undefined,
      codexRemoteActions: (options.operations.codexRemoteActions || undefined) as WebAppSurfaceRouteDeps["codexRemoteActions"],
      agentOperatingSystem: options.operations.agentOperatingSystem || undefined,
      agentOperatingSystemActions: options.operations.agentOperatingSystemActions || undefined,
      operationsActions: options.operations.operationsActions || undefined,
      integrationHub: options.operations.integrationHub || undefined,
      skillCatalogApi: options.skillCatalogApi,
      skillMcpSidecar: options.skillMcpSidecar,
      skillLibraryPresentation: options.skillLibraryPresentation,
      skillInstallPlanPresentation: options.skillInstallPlanPresentation,
      skillBridgeActivation: options.skillBridgeActivation,
      mcpCapabilityControlPlane: options.operations.mcpCapabilityControlPlane || undefined,
      mcpRuntime: options.operations.mcpRuntime || undefined,
      mcpBrowserDoctor: options.operations.mcpBrowserDoctor || undefined,
      providerControlPlane: options.operations.providerControlPlane || undefined,
      zavorthBridgeMobileAccess: options.operations.zavorthBridgeMobileAccess || undefined,
      AIGatewayGateway: options.operations.AIGatewayGateway || undefined,
      AIGatewayGatewayLauncher: options.operations.AIGatewayGatewayLauncher || undefined,
      AIGatewayCompatibilityDoctor: options.operations.AIGatewayCompatibilityDoctor || undefined,
      AIGatewayUpstreamSync: options.operations.AIGatewayUpstreamSync || undefined,
      writeJson: options.runtimeContext.writeJson.bind(options.runtimeContext),
      readJsonBody: options.runtimeContext.readJsonBody.bind(options.runtimeContext),
      workspaceRoot: options.workspaceRoot,
    };
  }

  public buildNodeRouteDeps(): WebAppNodeRouteDeps {
    return {
      nodeMesh: this.options.operations.nodeMesh,
      nodeInvoke: this.options.operations.nodeInvoke,
      nodePairing: this.options.operations.nodePairing,
      nodeHeartbeat: this.options.operations.nodeHeartbeat,
      runtime: this.options.getRuntime(),
      writeJson: this.options.runtimeContext.writeJson.bind(this.options.runtimeContext),
      readJsonBody: this.options.runtimeContext.readJsonBody.bind(this.options.runtimeContext),
    };
  }

  public buildRuntimeRouteDeps(): WebAppRuntimeRouteDeps {
    const conversation = this.options.getConversationService();
    return {
      auth: this.options.auth,
      accessReadiness: this.options.accessReadiness,
      accessManifest: this.options.accessManifest,
      installJourney: this.options.installJourney,
      bootstrapRepair: this.options.bootstrapRepair,
      startupService: this.options.startupService,
      officialRemoteAccess: this.options.officialRemoteAccess,
      remoteAccess: this.options.remoteAccess,
      surfaceConsistency: this.options.surfaceConsistency,
      consoleAssets: this.options.consoleAssets,
      runtime: this.options.getRuntime()!,
      realtime: this.options.getRealtime()!,
      gatewayRuntime: this.options.gatewayRuntime,
      agentGateway: this.options.agentGateway || null,
      runtimeGateway: this.options.runtimeServices?.gateway,
      runtimeSessionTools: this.options.runtimeServices?.sessionTools,
      sessionTools: this.options.operations?.sessionTools,
      runtimeGatewaySessionTools: this.options.runtimeServices?.gatewaySessionTools,
      buildMemoryPlaneSnapshot: buildRouteRecord(
        this.options.runtimeContext.buildMemoryPlaneSnapshot.bind(this.options.runtimeContext),
      ),
      buildLayeredMemoryStatus: buildRouteRecord(
        this.options.runtimeContext.buildLayeredMemoryStatus.bind(this.options.runtimeContext),
      ),
      buildLearningPlaneStatus: buildRouteRecord(
        this.options.runtimeContext.buildLearningPlaneStatus.bind(this.options.runtimeContext),
      ),
      buildLearningPlaneSnapshot: buildRouteRecord(
        this.options.runtimeContext.buildLearningPlaneSnapshot.bind(this.options.runtimeContext),
      ),
      buildLearningPlaneMetrics: buildRouteRecord(
        this.options.runtimeContext.buildLearningPlaneMetrics.bind(this.options.runtimeContext),
      ),
      executeLearningAction: this.options.runtimeContext.executeLearningPlaneAction.bind(this.options.runtimeContext),
      searchLayeredMemory: this.options.runtimeContext.searchLayeredMemory.bind(this.options.runtimeContext),
      readLayeredMemoryProcedures: this.options.runtimeContext.readLayeredMemoryProcedures.bind(this.options.runtimeContext),
      readLayeredMemoryMetrics: buildRouteRecord(
        this.options.runtimeContext.readLayeredMemoryMetrics.bind(this.options.runtimeContext),
      ),
      hybridMemory: {
        previewRecall: this.options.runtimeContext.previewHybridMemoryRecall.bind(this.options.runtimeContext),
        listSources: this.options.runtimeContext.listHybridMemorySources.bind(this.options.runtimeContext),
      },
      buildOpsQuality: buildRouteRecord(
        this.options.runtimeContext.buildOpsQuality.bind(this.options.runtimeContext),
      ),
      buildSessionPlaneSnapshot: buildRouteRecord(
        this.options.runtimeContext.buildSessionPlaneSnapshot.bind(this.options.runtimeContext),
      ),
      buildSessionPlaneStatusSummary: buildRouteRecord(
        this.options.runtimeContext.buildSessionPlaneStatusSummary.bind(this.options.runtimeContext),
      ),
      processChatSend: conversation.processChatSend.bind(conversation),
      resolveSessionId: this.options.runtimeContext.resolveSessionId.bind(this.options.runtimeContext),
      resolveSessionIdFromPermission: this.options.runtimeContext.resolveSessionIdFromPermission.bind(this.options.runtimeContext),
      resolveSessionIdFromTask: this.options.runtimeContext.resolveSessionIdFromTask.bind(this.options.runtimeContext),
      createWebContext: conversation.createWebContext.bind(conversation),
      openEventStream: this.options.runtimeContext.openEventStream.bind(this.options.runtimeContext),
      writeJson: this.options.runtimeContext.writeJson.bind(this.options.runtimeContext),
      readJsonBody: this.options.runtimeContext.readJsonBody.bind(this.options.runtimeContext),
      getComposerCatalog: conversation.getComposerCatalog.bind(conversation) as unknown as WebAppRuntimeRouteDeps["getComposerCatalog"],
      publicApi: this.options.publicApi,
      getGatewaySessionTools: this.options.runtimeContext.getGatewaySessionTools.bind(this.options.runtimeContext),
      gatewaySessionReadModel: this.options.runtimeServices?.gatewaySessionReadModel,
      permissionAuditService: this.options.permissionAuditService,
      capabilityLifecycle: this.options.capabilityLifecycle,
      selfModification: this.options.selfModification,
      mutationPlane: this.options.mutationPlane,
      trustDecision: this.options.trustDecision,
      desktopResources: this.options.desktopResources as WebAppRuntimeRouteDeps["desktopResources"],
      companions: this.options.companions,
      taskResourcePlanner: this.options.taskResourcePlanner,
      modeEscalation: this.options.modeEscalation,
      workspaceOptimizer: this.options.workspaceOptimizer,
      sessionV2: this.options.sessionV2,
      zavorthEnsemble: this.options.zavorthEnsemble,
      swarmScalePlane: this.options.swarmScalePlane,
      computerUseAgent: this.options.computerUseAgent,
      watchMode: this.options.watchMode,
      engineeringCore: this.options.engineeringCore,
      systemOverlordControl: this.options.systemOverlordControl,
    };
  }

  public buildGatewayControlSocketDeps(request?: http.IncomingMessage): GatewayControlSocketDeps & {
    readonly realtimeService: GatewayConversationRealtimeService;
    readonly authenticateConversationRealtime: (
      req: http.IncomingMessage,
      url: URL,
    ) => ConversationAuthContext | null;
  } {
    const runtimeReady = Boolean(this.options.getRuntime() && this.options.getRealtime());
    const graph = this.ensureConversationGraph();
    const cockpitControl = this.ensureCockpitControl();
    const resolveAuthContext = (req?: http.IncomingMessage): ConversationAuthContext =>
      this.resolveConversationAuthContext(req);
    const resolvedRequestIdentity = request
      ? this.resolveSafeRequestIdentity(request)
      : null;

    return {
      path: '/api/domain/surface/web/gateway/ws',
      authorize: (req: http.IncomingMessage, requestUrl: URL) =>
        this.isAuthorizedWebSocketUpgrade(req, requestUrl),
      unavailableReason: runtimeReady
        ? null
        : 'Zavorth Gateway runtime unavailable for WebSocket upgrade on this host.',
      resolveSessionId: this.options.runtimeContext.resolveSessionId.bind(this.options.runtimeContext),
      createSession: () => this.options.getRealtime()?.createSession() || `web-${Date.now()}`,
      getChatId: (sessionId: string) => this.options.getRealtime()?.getChatId(sessionId) || `web:${sessionId}`,
      getUserId: () => resolvedRequestIdentity?.userId || this.getRuntimeWebUserId() || null,
      onShutdown: this.handleSocketShutdown,
      conversationService: graph.conversationService,
      realtimeService: graph.realtimeService,
      threadService: graph.threadService,
      conversationApprovalService: graph.conversationApprovalService,
      opsControl: this.ensureOpsControl(),
      cockpitControl,
      cockpitControlCaller: resolvedRequestIdentity?.userId
        ? {
            deviceId: null,
            userId: resolvedRequestIdentity.userId,
            scopes: ['operator.admin', 'operator.read', 'operator.write', 'operator.approvals', 'operator.pairing'],
            isDeviceTokenAuth: false,
          }
        : undefined,
      syncCockpitTranscript: (sessionId: string) => this.syncCockpitTranscript(sessionId),
      verifyDeviceToken: (params) => cockpitControl.devices.verifyAndResolveDeviceToken(params),
      getAuthContext: () => resolveAuthContext(request),
      localOwnerMode:
        this.isExplicitLocalOwnerMode()
        && !this.getRuntimeWebUserId()
        && this.isDirectLoopbackRequest(request),
      authenticateConversationRealtime: (req: http.IncomingMessage, requestUrl: URL) => {
        if (!this.isAuthorizedWebSocketUpgrade(req, requestUrl)) {
          return null;
        }
        try {
          return resolveAuthContext(req);
        } catch (error: unknown) {
          if (error instanceof GatewayConversationError && error.code === 'forbidden') {
            return null;
          }
          throw error;
        }
      },
      ensureSession: (sessionId: string) => {
        this.options.getRealtime()?.ensureSession(sessionId);
      },
      captureBaseline: async (sessionId: string) => {
        await this.options.getRealtime()?.captureBaseline(sessionId);
      },
      subscribeRealtime: (sessionId: string, listener: (event: WebRealtimeEvent) => void) =>
        this.options.getRealtime()?.subscribe(sessionId, listener) || (() => undefined),
      buildCanonicalState: async (sessionId: string) =>
        this.options.runtimeRoutes.buildCanonicalStatePayload(sessionId, this.buildRuntimeRouteDeps(), {
          includeSessionsList: true,
          historyMode: 'full',
          sessionPlaneMode: 'full',
          snapshotMode: 'cached',
          includeMemoryRecall: false,
          includeGateway: false,
        }),
      buildCanonicalHistory: async (sessionId: string) =>
        this.options.runtimeRoutes.buildCanonicalSessionBundle(sessionId, this.buildRuntimeRouteDeps(), {
          includeSessionsList: true,
          historyMode: 'full',
          includeGateway: false,
        }),
      patchSession: async (input: {
        sessionId: string;
        label?: string | null;
        workspaceHint?: string | null;
        pinned?: boolean;
        modelProfile?: string | null;
      }) => this.options.runtimeRoutes.patchCanonicalSession(input, this.buildRuntimeRouteDeps()),
      listApprovals: async (sessionId: string, limit?: number) =>
        this.options.gatewayControl.listGatewayApprovals(sessionId, this.buildRuntimeRouteDeps(), limit),
      resolveApproval: async (input: {
        approvalId: string;
        decision: 'approve' | 'reject';
        sessionId?: string | null;
        scope?: string | null;
        approvalCode?: string | null;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.resolveGatewayApproval(input, this.buildRuntimeRouteDeps()),
      listArtifacts: async (input: {
        sessionId: string;
        toolRunId?: string | null;
      }) => this.options.gatewayControl.listGatewayArtifacts(input.sessionId, this.buildRuntimeRouteDeps(), input),
      readArtifactDiff: async (input: {
        sessionId: string;
        toolRunId: string;
        path?: string | null;
      }) => this.options.gatewayControl.readGatewayArtifactDiff(input, this.buildRuntimeRouteDeps()),
      previewMemoryRecall: async (input: {
        sessionId: string;
        query?: string | null;
        limit?: number | null;
      }) => this.options.gatewayControl.previewGatewayMemoryRecall(input, this.buildRuntimeRouteDeps()),
      listMemorySources: async (input: { sessionId: string }) =>
        this.options.gatewayControl.listGatewayMemorySources(input, this.buildRuntimeRouteDeps()),
      getProductMode: async () =>
        this.options.runtimeRoutes.getProductMode(this.buildRuntimeRouteDeps()),
      getModeEscalation: async (input: { sessionId: string }) =>
        this.options.runtimeRoutes.getModeEscalation(input.sessionId, this.buildRuntimeRouteDeps()),
      setProductMode: async (input: {
        mode: string;
        requestedBy?: string | null;
      }) => this.options.runtimeRoutes.setProductMode(input, this.buildRuntimeRouteDeps()),
      resolveModeEscalation: async (input: {
        requestId: string;
        decision: 'approve' | 'reject';
        scope?: string | null;
        requestedBy?: string | null;
      }) => this.options.runtimeRoutes.resolveModeEscalation(input, this.buildRuntimeRouteDeps()),
      listCapabilities: async () =>
        this.options.gatewayControl.listGatewayCapabilities(this.buildRuntimeRouteDeps()),
      enableCapability: async (input: {
        capabilityId: string;
        sessionId?: string | null;
        scope?: string | null;
        reason?: string | null;
        requestedBy?: string | null;
        sourceSurface?: string | null;
      }) => this.options.gatewayControl.enableGatewayCapability(input, this.buildRuntimeRouteDeps()),
      disableCapability: async (input: {
        capabilityId: string;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.disableGatewayCapability(input, this.buildRuntimeRouteDeps()),
      previewSelfmod: async (input: {
        mode: 'file' | 'goal';
        filePath?: string | null;
        instruction?: string | null;
        goal?: string | null;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.previewGatewaySelfmod(input, this.buildRuntimeRouteDeps()),
      applySelfmod: async (input: {
        previewId: string;
        sessionId?: string | null;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.applyGatewaySelfmod(input, this.buildRuntimeRouteDeps()),
      rollbackSelfmod: async (input: {
        changeId: string;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.rollbackGatewaySelfmod(input, this.buildRuntimeRouteDeps()),
      executeSurfaceCommand: async (input: {
        text: string;
        sessionId?: string | null;
        requestedBy?: string | null;
      }) => this.executeSharedSurfaceCommand(input),
      readCanvasDocument: async (input: { sessionId: string }) => ({
        document: await createStudioCanvasDocumentService(getRuntimeEngineApiState().canvasSessions)
          .read(input.sessionId),
      }),
      writeCanvasDocument: async (input: { sessionId: string; content: string }) => ({
        document: await createStudioCanvasDocumentService(getRuntimeEngineApiState().canvasSessions)
          .write({ sessionId: input.sessionId, content: input.content }),
      }),
      generateCanvasDocument: async (input: {
        sessionId: string;
        prompt: string;
        model?: string;
        onStreamDelta?: (event: {
          readonly sessionId: string;
          readonly delta: string;
          readonly accumulated: string;
          readonly chunkIndex: number;
          readonly done: boolean;
        }) => void;
      }) => {
        const sessions = getRuntimeEngineApiState().canvasSessions;
        const generation = new DesignGenerationService({
          sessionService: sessions,
          llmProvider: createStudioLlmProvider(
            getRuntimeCompositionRoot('web-app').getLlmRuntimeService(),
          ),
          synthesis: 'forbidden',
          reasoningEffort: 'low',
        });
        return {
          document: await createStudioCanvasGenerationService(sessions, generation)
            .generate(input),
        };
      },
      renderDesignExport: async (input: {
        format: string;
        title: string;
        author?: string | null;
        markdownText?: string | null;
        snapshotDataUrl?: string | null;
      }) => this.renderDesignExport(input),
      listDesignExportFormats: async () => this.listDesignExportFormats(),
      listDesignConnections: async () => ({ connections: this.designConnectors().list() }),
      connectDesignExport: async (input: { service: string; token: string }) => {
        const result = this.designConnectors().connect(input.service, input.token);
        return result.ok ? { ok: true, connected: true } : { ok: false, issues: result.issues };
      },
      disconnectDesignExport: async (input: { service: string }) => {
        const result = this.designConnectors().disconnect(input.service);
        return result.ok ? { ok: true, connected: false } : { ok: false, issues: result.issues };
      },
      abortChat: async (input: {
        sessionId: string;
        requestedBy?: string | null;
      }) => this.options.gatewayControl.abortCanonicalChat(input, this.buildRuntimeRouteDeps()),
      readDesktopResources: async (input: {
        sessionId: string;
        preferCachedWithinMs?: number;
      }) => (this.options.desktopResources as NonNullable<WebAppRuntimeRouteDeps["desktopResources"]>).inspectLive({
        preferCachedWithinMs: Math.max(0, Number(input.preferCachedWithinMs || 15_000) || 15_000),
      }),
      buildRuntime: async (input: {
        sessionId: string | null;
        chatId: string | null;
        userId: string | null;
      }) => this.options.gatewayRuntime.buildCanonicalSnapshot({
        ...input,
        preferredTransport: 'ws',
        hydrated: false,
      }),
      processChatSend: async (body: RequestBody) =>
        this.options.runtimeRoutes.executeCanonicalChatSend(body, this.buildRuntimeRouteDeps()),
      spawnSession: async (body: RequestBody) =>
        this.options.runtimeRoutes.executeCanonicalSpawn(body, this.buildRuntimeRouteDeps()),
      getScreenService: (sessionId?: string) => (
        sessionId === 'thea' && this.options.desktopScreenService
          ? this.options.desktopScreenService
          : this.options.screenService
      ),
      heartbeatIntervalMs: 15_000,
    };
  }

  /**
   * The connectors service is shared per factory so the connect, disconnect
   * and status methods read and write the same file the upload tool reads.
   */
  private designConnectors(): DesignConnectorsService {
    this.designConnectorsInstance ??= new DesignConnectorsService();
    return this.designConnectorsInstance;
  }

  private designConnectorsInstance: DesignConnectorsService | null = null;
  private opsControlInstance: GatewayOpsControlHandler | null = null;

  private ensureOpsControl(): GatewayOpsControlHandler {
    this.opsControlInstance ??= new GatewayOpsControlHandler();
    return this.opsControlInstance;
  }

  /**
   * Bridge for the `design.export` socket method: renders the studio item
   * through the P4 export chain - the same registry the studio panel and
   * the agent tool consume, so every surface exports the identical
   * artifacts. Bytes travel as base64 over the JSON control socket, and a
   * failure is returned as named data, never as a crash.
   */
  private async renderDesignExport(input: {
    format: string;
    title: string;
    author?: string | null;
    markdownText?: string | null;
    snapshotDataUrl?: string | null;
  }): Promise<Record<string, unknown>> {
    const registry = createDefaultDesignExportRendererRegistry();
    const resolution = registry.resolve(input.format);
    if (!resolution.ok) {
      return { ok: false, error: resolution.issues.join(' ') };
    }
    try {
      const artifact = await resolution.renderer.render({
        format: input.format,
        title: input.title,
        author: input.author ?? undefined,
        markdownText: input.markdownText ?? undefined,
        snapshotDataUrl: input.snapshotDataUrl ?? undefined,
      });
      return {
        ok: true,
        format: artifact.format,
        fileName: artifact.fileName,
        mimeType: artifact.mimeType,
        byteLength: artifact.byteLength,
        base64: artifact.bytes.toString('base64'),
        exportedAt: artifact.exportedAt,
      };
    } catch (error: unknown) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Bridge for the `design.formats` socket method: the chain's live format
   * list, the same registry `design.export` renders through - a surface's
   * menu is the registry's truth, so a renderer registered on the server
   * appears in every menu with no client change.
   */
  private async listDesignExportFormats(): Promise<Record<string, unknown>> {
    const registry = createDefaultDesignExportRendererRegistry();
    return {
      formats: registry.list().map((renderer) => ({
        format: renderer.format,
        label: renderer.label,
        description: renderer.description,
      })),
    };
  }

  /**
   * Bridge for the generic `command.exec` socket method: runs the slash text
   * through the shared-surface boundary, exactly like the Telegram gateway and
   * the web console do. Replies are buffered and returned in the payload.
   */
  private async executeSharedSurfaceCommand(input: {
    text: string;
    sessionId?: string | null;
    requestedBy?: string | null;
  }): Promise<Record<string, unknown>> {
    const runtime = this.options.getRuntime();
    const surfaceApi = createInternalSurfaceCommandApi(this.options.getSharedSurfaceCommandService());
    if (!surfaceApi) {
      return { handled: false, ok: false, summary: 'Shared surface command service unavailable.' };
    }

    const sessionId = String(input.sessionId || '').trim() || this.options.runtimeContext.resolveSessionId(new URL('http://localhost/gateway-ws'));
    const chatId = this.options.getRealtime()?.getChatId(sessionId) || `web:${sessionId}`;
    const userId = input.requestedBy || runtime?.webUserId || null;
    const replies: string[] = [];

    const result = await surfaceApi.handleCommand({
      context: {
        platform: 'web',
        userId: userId || 'web-user',
        chatId,
        isGroup: false,
        rawText: input.text,
        channelId: sessionId,
        threadId: sessionId,
        transport: 'slash_command',
        locale: null,
        composerPayload: null,
        reply: async (text: string) => {
          replies.push(String(text || ''));
        },
        editMessage: async (_messageId: string, text: string) => {
          replies.push(String(text || ''));
        },
      },
      request: {
        surface: 'web',
        requestedBy: userId ?? undefined,
        chatId,
        threadId: sessionId,
        correlation: { sessionId },
        metadata: { sessionId, transport: 'slash_command' },
      },
    });

    return {
      handled: result.handled,
      ok: result.ok,
      status: result.status,
      summary: result.summary,
      messages: result.messages?.length ? result.messages : replies,
    };
  }

  private ensureConversationGraph(): GatewayConversationGraph {
    if (this.conversationGraph) {
      return this.conversationGraph;
    }
    const dbPath =
      this.options.conversationDbPath?.trim()
      || process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB?.trim()
      || 'data/runtime/gateway-conversations.sqlite';
    const store = new SqliteGatewayConversationStore(dbPath);
    const conversationService = new GatewayConversationService({ store });
    const realtimeService = new GatewayConversationRealtimeService(conversationService, {
      persistence: store,
    });
    const threadService = new GatewayThreadPinFollowService(conversationService, realtimeService);
    const decisionDbPath = dbPath.replace(/[^/\\]+$/, 'decisions.sqlite');
    const canonicalDecisionService = ServiceRegistry.has(ServiceTokens.DecisionService)
      ? ServiceRegistry.get(ServiceTokens.DecisionService)
      : undefined;
    const conversationApprovalService = new GatewayConversationApprovalService(
      conversationService,
      realtimeService,
      {
        decisionService: canonicalDecisionService,
        dbPath: decisionDbPath,
        actionExecutor: this.options.approvalActionExecutor ?? {
          execute: (record, context) => this.executeApprovedConversationAction(record, context),
        },
      },
    );
    this.conversationGraph = {
      store,
      conversationService,
      realtimeService,
      threadService,
      conversationApprovalService,
    };
    return this.conversationGraph;
  }

  private mapBranchEntriesToWebChatMessages(
    entries: readonly CockpitTranscriptEntryRecord[],
  ): WebChatMessage[] {
    return entries.map((entry) => {
      const content =
        typeof entry.content === 'string'
          ? entry.content
          : entry.content && typeof entry.content === 'object' && 'text' in entry.content && typeof (entry.content as { text?: unknown }).text === 'string'
            ? String((entry.content as { text: string }).text)
            : JSON.stringify(entry.content ?? '');
      const role: WebChatMessage['role'] =
        entry.role === 'user' || entry.role === 'system' ? entry.role : 'assistant';
      return {
        id: entry.id,
        role,
        content,
        createdAt: new Date(entry.createdAt).toISOString(),
        taskId: null,
        kind: null,
      };
    });
  }

  private syncCockpitTranscript(sessionId: string): void {
    const cleanId = sessionId.trim();
    if (!cleanId) {
      return;
    }
    const realtime = this.options.getRealtime();
    if (!realtime || !realtime.hasSession(cleanId)) {
      return;
    }
    const handler = this.ensureCockpitControl();
    handler.sessionBranches.syncExternalMessages(cleanId, realtime.getSessionMessages(cleanId));
  }

  private async executeDeclaredCockpitBoardAction(input: {
    readonly sessionKey: string;
    readonly action: string;
    readonly itemId?: string;
    readonly params: Record<string, unknown>;
  }): Promise<{ readonly ok: boolean; readonly message?: string; readonly data?: unknown }> {
    const cleanAction = input.action.trim();
    const realtime = this.options.getRealtime();

    if (cleanAction === 'session.compact') {
      if (!realtime || !realtime.hasSession(input.sessionKey)) {
        return { ok: false, message: `Canonical session "${input.sessionKey}" does not exist for compaction.` };
      }
      const summary =
        typeof input.params.summary === 'string' && input.params.summary.trim()
          ? input.params.summary.trim()
          : `Board checkpoint compaction (${input.itemId ?? 'board'})`;
      const keepLastMessages =
        typeof input.params.keepLastMessages === 'number' ? input.params.keepLastMessages : 4;
      const compacted = realtime.compactSessionTranscript(input.sessionKey, summary, {
        receiptId: `board-compact-${Date.now()}`,
        keepLastMessages,
      });
      return { ok: true, message: 'Session compacted from workboard.', data: compacted };
    }

    if (cleanAction === 'session.patch') {
      const outcome = await this.options.runtimeRoutes.patchCanonicalSession(
        {
          sessionId: input.sessionKey,
          label: typeof input.params.label === 'string' ? input.params.label : undefined,
          workspaceHint:
            typeof input.params.workspaceHint === 'string' ? input.params.workspaceHint : undefined,
          pinned: typeof input.params.pinned === 'boolean' ? input.params.pinned : undefined,
          modelProfile:
            typeof input.params.modelProfile === 'string' ? input.params.modelProfile : undefined,
        },
        this.buildRuntimeRouteDeps(),
      );
      return { ok: true, message: 'Canonical session patched from workboard.', data: outcome };
    }

    if (cleanAction === 'surface.command') {
      const commandText = typeof input.params.command === 'string' ? input.params.command.trim() : '';
      if (!commandText) {
        return { ok: false, message: 'Board action "surface.command" requires params.command.' };
      }
      const outcome = await this.executeSharedSurfaceCommand({
        text: commandText,
        sessionId: input.sessionKey,
      });
      if (outcome.ok === false || outcome.handled === false) {
        return {
          ok: false,
          message:
            typeof outcome.summary === 'string' && outcome.summary.trim()
              ? outcome.summary.trim()
              : `Surface command "${commandText}" failed.`,
          data: outcome,
        };
      }
      return { ok: true, message: 'Surface command executed from workboard.', data: outcome };
    }

    if (cleanAction === 'task.dispatch') {
      const messageText = typeof input.params.message === 'string' ? input.params.message.trim() : '';
      if (!messageText) {
        return { ok: false, message: 'Board action "task.dispatch" requires params.message.' };
      }
      const outcome = await this.options.runtimeRoutes.executeCanonicalChatSend(
        {
          sessionId: input.sessionKey,
          message: messageText,
        },
        this.buildRuntimeRouteDeps(),
      );
      return { ok: true, message: 'Task dispatched from workboard.', data: outcome };
    }

    return {
      ok: false,
      message: `Undeclared board action "${cleanAction}" is not permitted.`,
    };
  }

  private ensureCockpitControl(): GatewayCockpitControlHandler {
    if (this.cockpitControlHandler) {
      return this.cockpitControlHandler;
    }
    const graph = this.ensureConversationGraph();
    const controlSockets = this.options.gatewayControlSockets;
    const realtime = this.options.getRealtime();
    const updateRunner = createCanonicalCockpitUpdateRunner({
      repoRoot: this.options.workspaceRoot,
    });
    if (!this.cockpitMeetingTransport) {
      this.cockpitMeetingTransport = createPluginOsMeetingTransport({
        pluginOs: this.options.pluginOs,
      });
    }

    const handler = new GatewayCockpitControlHandler({
      conversationStore: graph.store,
      repoRoot: this.options.workspaceRoot,
      sendEvent: controlSockets
        ? (type, payload) => controlSockets.broadcastGatewayEvent({ type, payload })
        : undefined,
      onActiveTranscriptChanged: (sessionKey, activeMessages) => {
        const activeRealtime = this.options.getRealtime();
        if (!activeRealtime) {
          return;
        }
        activeRealtime.applyExternalTranscript(
          sessionKey,
          this.mapBranchEntriesToWebChatMessages(activeMessages),
        );
      },
      hasConnectedClientsForDevice: controlSockets
        ? (deviceId) => controlSockets.hasConnectedClientsForDevice(deviceId)
        : undefined,
      invalidateClientsForDevice: controlSockets
        ? (deviceId, params) => controlSockets.invalidateClientsForDevice(deviceId, params)
        : undefined,
      disconnectClientsForDevice: controlSockets
        ? (deviceId, params) => controlSockets.disconnectClientsForDevice(deviceId, params)
        : undefined,
      resolveSessionExists: (sessionKey) => {
        const cleanKey = sessionKey.trim();
        if (!cleanKey) {
          return false;
        }
        return Boolean(this.options.getRealtime()?.hasSession(cleanKey));
      },
      executeDeclaredBoardAction: (input) => this.executeDeclaredCockpitBoardAction(input),
      canRunUpdate: updateRunner.canRunUpdate,
      checkLatestRelease: updateRunner.checkLatestRelease,
      executeUpdate: updateRunner.executeUpdate,
      meetingTransport: this.cockpitMeetingTransport,
    });

    if (realtime && typeof realtime.subscribeTranscriptChanges === 'function' && !this.cockpitTranscriptUnsubscribe) {
      this.cockpitTranscriptUnsubscribe = realtime.subscribeTranscriptChanges((sessionId) => {
        handler.sessionBranches.syncExternalMessages(
          sessionId,
          realtime.getSessionMessages(sessionId),
        );
      });
    }

    this.cockpitControlHandler = handler;
    return handler;
  }

  private assertCanonicalActionResult(
    action: string,
    outcome: Record<string, unknown> | null | undefined,
  ): void {
    if (!outcome) {
      return;
    }
    if (outcome.ok === false || outcome.status === 'blocked') {
      const detail =
        (typeof outcome.error === 'string' && outcome.error.trim())
        || (typeof outcome.summary === 'string' && outcome.summary.trim())
        || (typeof outcome.message === 'string' && outcome.message.trim())
        || `Approved action "${action}" was rejected by canonical backend owner.`;
      throw new ApprovalPreExecutionError(detail);
    }
  }

  private async executeApprovedConversationAction(
    record: ConversationApprovalRecord,
    context?: ApprovalExecutionContext,
  ): Promise<void> {
    const command = parseApprovedConversationAction(record, context);
    const idempotencyKey = context?.idempotencyKey ?? buildApprovalIdempotencyKey(record);
    const fallbackActor =
      ('requestedBy' in command && command.requestedBy)
      || record.decidedBy
      || record.requestedBy
      || record.requestedTo;
    const authContext: ConversationAuthContext = context?.authContext ?? {
      userId: fallbackActor as UserId,
      orgId: record.orgId,
      orgRole: 'member',
      roles: [],
    };
    const requestedBy = authContext.userId;

    switch (command.kind) {
      case 'surface_command': {
        const outcome = await this.executeSharedSurfaceCommand({
          text: command.text,
          sessionId: command.sessionId,
          requestedBy,
        });
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'selfmod_apply': {
        const outcome = await this.options.gatewayControl.applyGatewaySelfmod(
          {
            previewId: command.previewId,
            sessionId: command.sessionId,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'selfmod_rollback': {
        const outcome = await this.options.gatewayControl.rollbackGatewaySelfmod(
          {
            changeId: command.changeId,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'capability_enable': {
        const outcome = await this.options.gatewayControl.enableGatewayCapability(
          {
            capabilityId: command.capabilityId,
            sessionId: command.sessionId,
            scope: command.scope,
            reason: command.reason,
            requestedBy,
            sourceSurface: 'gateway-approval',
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'capability_disable': {
        const outcome = await this.options.gatewayControl.disableGatewayCapability(
          {
            capabilityId: command.capabilityId,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'runtime_mode_set': {
        const outcome = await this.options.runtimeRoutes.setProductMode(
          {
            mode: command.mode,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'runtime_mode_escalation_resolve': {
        const outcome = await this.options.runtimeRoutes.resolveModeEscalation(
          {
            requestId: command.requestId,
            decision: command.decision,
            scope: command.scope,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'approval_resolve': {
        const outcome = await this.options.gatewayControl.resolveGatewayApproval(
          {
            approvalId: command.approvalId,
            decision: command.decision,
            sessionId: command.sessionId,
            scope: command.scope,
            approvalCode: command.approvalCode,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'session_patch': {
        const outcome = await this.options.runtimeRoutes.patchCanonicalSession(
          {
            sessionId: command.sessionId,
            label: command.label,
            workspaceHint: command.workspaceHint,
            pinned: command.pinned,
            modelProfile: command.modelProfile,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'chat_abort': {
        const outcome = await this.options.gatewayControl.abortCanonicalChat(
          {
            sessionId: command.sessionId,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'cron_manage': {
        const { handleCronManage } = await import('../../../gateway/zavorth-gateway-control-socket/controlSocketCronManage.js');
        const outcome = await handleCronManage(command.params, {
          getUserId: () => requestedBy,
        });
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
      case 'conversation_send': {
        const graph = this.ensureConversationGraph();
        const attachments = Array.isArray(command.payload.attachments) && command.payload.attachments.length > 0
          ? this.ensureOpsControl().resolveChatAttachments(command.payload.attachments)
          : undefined;
        await graph.conversationService.sendMessage(
          authContext,
          {
            conversationId: command.conversationId,
            clientId: idempotencyKey as ClientId,
            body: command.body,
            threadId: command.threadId,
          },
          async () => this.options.runtimeRoutes.executeCanonicalChatSend(
            {
              ...command.payload,
              ...(attachments ? { attachments } : {}),
              sessionId: String(command.conversationId),
              message: command.body,
              platform: command.platform,
              idempotencyKey,
              requestedBy,
            },
            this.buildRuntimeRouteDeps(),
          ),
        );
        return;
      }
      case 'room_send': {
        const { handleRoomSend } = await import('../../../gateway/zavorth-gateway-control-socket/controlSocketRoom.js');
        const { resolveGatewaySessionGroupCatalog } = await import('../../../gateway/application/GatewaySessionGroupCatalogService.js');
        const attachments = Array.isArray(command.payload.attachments) && command.payload.attachments.length > 0
          ? this.ensureOpsControl().resolveChatAttachments(command.payload.attachments)
          : undefined;
        const outcome = await handleRoomSend({
          params: {
            ...command.payload,
            ...(attachments ? { attachments } : {}),
            groupId: command.groupId,
            message: command.message,
            clientId: idempotencyKey,
          },
          catalog: resolveGatewaySessionGroupCatalog(),
          processChatSend: (body) =>
            this.options.runtimeRoutes.executeCanonicalChatSend(body, this.buildRuntimeRouteDeps()),
        });
        this.assertCanonicalActionResult(record.action, outcome as Record<string, unknown>);
        return;
      }
      case 'chat_send': {
        const outcome = await this.options.runtimeRoutes.executeCanonicalChatSend(
          {
            ...command.payload,
            sessionId: command.sessionId,
            message: command.message,
            platform: command.platform,
            clientId: idempotencyKey,
            idempotencyKey,
            requestedBy,
          },
          this.buildRuntimeRouteDeps(),
        );
        this.assertCanonicalActionResult(record.action, outcome);
        return;
      }
    }
  }

  private resolveSafeRequestIdentity(
    request?: http.IncomingMessage,
  ): { userId: string; source: 'jwt' | 'trusted-device' | 'zavorthControl-token'; profileId: string | null } | null {
    if (!request || typeof this.options.auth?.resolveAuthenticatedIdentity !== 'function') {
      return null;
    }
    const resolved = this.options.auth.resolveAuthenticatedIdentity(request);
    if (!resolved) {
      return null;
    }
    if (resolved.source === 'jwt' || resolved.source === 'trusted-device') {
      return {
        userId: resolved.userId.trim(),
        source: resolved.source,
        profileId: resolved.profileId ? resolved.profileId.trim() : null,
      };
    }
    return {
      userId: '',
      source: 'zavorthControl-token',
      profileId: resolved.profileId ? resolved.profileId.trim() : null,
    };
  }

  private resolveConversationAuthContext(request?: http.IncomingMessage): ConversationAuthContext {
    const reqIdentity = this.resolveSafeRequestIdentity(request);
    const isMultiUserIdentity =
      reqIdentity?.source === 'jwt' || reqIdentity?.source === 'trusted-device';
    const userId = isMultiUserIdentity
      ? reqIdentity.userId
      : this.getRuntimeWebUserId();

    const orgId = (
      (isMultiUserIdentity ? reqIdentity.profileId : null)
      || this.options.gatewayOrgId?.trim()
      || process.env.ZAVORTH_GATEWAY_ORG_ID?.trim()
      || 'org-personal'
    ) as OrgId;

    if (!userId) {
      const canUseLocalOwner =
        this.isExplicitLocalOwnerMode()
        && this.isDirectLoopbackRequest(request)
        && this.isLocalControlTokenOrTicket(request, reqIdentity);
      if (canUseLocalOwner) {
        return {
          userId: 'local-owner' as UserId,
          orgId,
          orgRole: 'owner',
          roles: ['local-owner'],
        };
      }
      throw new GatewayConversationError(
        'forbidden',
        'Authenticated host context is required for multi-tenant conversation operations.',
      );
    }

    const configuredOwners = parseConfiguredIdentityList(
      this.options.ownerUserIds,
      process.env.ZAVORTH_GATEWAY_OWNER_USER_IDS,
      process.env.ZAVORTH_GATEWAY_OWNER_USER_ID,
    );
    const configuredAdmins = parseConfiguredIdentityList(
      this.options.adminUserIds,
      process.env.ZAVORTH_GATEWAY_ADMIN_USER_IDS,
      process.env.ZAVORTH_GATEWAY_ADMIN_USER_ID,
    );

    const tenantRecord = this.lookupTenantRecord(orgId);
    if (tenantRecord) {
      const isTenantOwner =
        tenantRecord.ownerUserIds.includes(userId)
        || (tenantRecord.boundary === 'personal'
          && (tenantRecord.runtimeUserId === userId || tenantRecord.sourceUserId === userId));
      const isTenantMember =
        isTenantOwner
        || tenantRecord.runtimeUserId === userId
        || tenantRecord.sourceUserId === userId
        || configuredOwners.has(userId)
        || configuredAdmins.has(userId);
      if (!isTenantMember) {
        throw new GatewayConversationError(
          'forbidden',
          `Authenticated user "${userId}" is not a member of tenant "${orgId}".`,
        );
      }
      const orgRole = isTenantOwner || configuredOwners.has(userId)
        ? 'owner'
        : configuredAdmins.has(userId)
          ? 'admin'
          : 'member';
      return {
        userId: userId as UserId,
        orgId,
        orgRole,
        roles: [],
      };
    }

    const orgRole = configuredOwners.has(userId)
      ? 'owner'
      : configuredAdmins.has(userId)
        ? 'admin'
        : 'member';

    return {
      userId: userId as UserId,
      orgId,
      orgRole,
      roles: [],
    };
  }

  private lookupTenantRecord(orgId: string) {
    if (this.options.tenantRegistry) {
      return this.options.tenantRegistry.getTenant(orgId);
    }
    const stateFile =
      process.env.ZAVORTH_TENANT_REGISTRY_STATE_FILE?.trim()
      || config.tenantRegistryStateFile;
    if (!stateFile || !fs.existsSync(stateFile)) {
      return null;
    }
    return new TenantRegistryService({ filePath: stateFile }).getTenant(orgId);
  }

  private isExplicitLocalOwnerMode(): boolean {
    if (typeof this.options.localOwnerMode === 'boolean') {
      return this.options.localOwnerMode;
    }
    return process.env.ZAVORTH_GATEWAY_LOCAL_OWNER_MODE?.trim().toLowerCase() === 'true';
  }

  private isDirectLoopbackRequest(request?: http.IncomingMessage): boolean {
    if (!request) {
      return false;
    }
    const forwardedHeaders = ['x-forwarded-for', 'forwarded', 'x-real-ip'];
    for (const headerName of forwardedHeaders) {
      const raw = request.headers?.[headerName];
      if (Array.isArray(raw) ? raw.some((v) => String(v || '').trim().length > 0) : Boolean(String(raw || '').trim())) {
        return false;
      }
    }
    const remote = String(request.socket?.remoteAddress || '').trim();
    return remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  }

  private isLocalControlTokenOrTicket(
    request: http.IncomingMessage | undefined,
    identity: { source: 'jwt' | 'trusted-device' | 'zavorthControl-token' } | null,
  ): boolean {
    if (!request) {
      return false;
    }
    if (identity?.source === 'zavorthControl-token') {
      return true;
    }
    const origin = request.headers.host || '127.0.0.1';
    const requestUrl = new URL(request.url || '/', `ws://${origin}`);
    return Boolean(this.options.webSecurity?.isAuthorizedUpgrade(request, requestUrl));
  }

  private getRuntimeWebUserId(): string {
    return String(this.options.getRuntime()?.webUserId || '').trim();
  }

  private isAuthorizedWebSocketUpgrade(request: http.IncomingMessage, requestUrl: URL): boolean {
    const origin = String(request.headers.origin || '').trim();
    if (
      origin
      && typeof this.options.webSecurity?.resolveAllowedCorsOrigin === 'function'
      && !this.options.webSecurity.resolveAllowedCorsOrigin(origin)
    ) {
      return false;
    }
    if (this.options.webSecurity?.isAuthorizedUpgrade(request, requestUrl)) {
      return true;
    }
    return Boolean(this.options.auth?.resolveAuthenticatedIdentity?.(request));
  }
}
