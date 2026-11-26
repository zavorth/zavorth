import * as http from 'http';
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
import type { GatewayControlSocketDeps } from '../../../gateway/application/ZavorthGatewayControlSocketService.js';
import type { ZavorthGatewayRuntimeService } from '../../../gateway/application/ZavorthGatewayRuntimeService.js';
import type { ZavorthAgentGateway } from '../../../../runtime/agent/index.js';
import { BrowserScreenService } from '../../../ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';
import { DesktopScreenService } from '../../../ecosystem/tool-runtime/tools/browser/DesktopScreenService.js';
import type { SharedSurfaceRuntime } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import type { WebRealtimeService, WebRealtimeEvent } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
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
  webSecurity: { isAuthorizedUpgrade: (request: http.IncomingMessage, requestUrl: URL) => boolean } | null;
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
  workspaceRoot: string;
  runtimeContext: WebAppRuntimeContextBridge;
  publicApi: CanonicalPublicApiService;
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
  constructor(private readonly options: WebAppRouteDepsFactoryOptions) {}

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
              telemetryLedgerService: new ZavorthTelemetryLedgerService(),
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
      runtimeGateway: this.options.runtimeServices.gateway,
      runtimeSessionTools: this.options.runtimeServices.sessionTools,
      sessionTools: this.options.operations.sessionTools,
      runtimeGatewaySessionTools: this.options.runtimeServices.gatewaySessionTools,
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
      gatewaySessionReadModel: this.options.runtimeServices.gatewaySessionReadModel,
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

  public buildGatewayControlSocketDeps(): GatewayControlSocketDeps {
    const runtimeReady = Boolean(this.options.getRuntime() && this.options.getRealtime());
    return {
      path: '/api/domain/surface/web/gateway/ws',
      authorize: (request: http.IncomingMessage, requestUrl: URL) =>
        (this.options.webSecurity as { isAuthorizedUpgrade: (request: http.IncomingMessage, requestUrl: URL) => boolean }).isAuthorizedUpgrade(request, requestUrl),
      unavailableReason: runtimeReady
        ? null
        : 'Zavorth Gateway runtime unavailable for WebSocket upgrade on this host.',
      resolveSessionId: this.options.runtimeContext.resolveSessionId.bind(this.options.runtimeContext),
      createSession: () => this.options.getRealtime()?.createSession() || `web-${Date.now()}`,
      getChatId: (sessionId: string) => this.options.getRealtime()?.getChatId(sessionId) || `web:${sessionId}`,
      getUserId: () => this.options.getRuntime()?.webUserId || null,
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
      }),
      processChatSend: async (body: RequestBody) =>
        this.options.runtimeRoutes.executeCanonicalChatSend(body, this.buildRuntimeRouteDeps()),
      spawnSession: async (body: RequestBody) =>
        this.options.runtimeRoutes.executeCanonicalSpawn(body, this.buildRuntimeRouteDeps()),
      getScreenService: () => this.options.screenService,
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
}
