import { CanonicalPublicApiService } from '../../../../api/public/CanonicalPublicApiService.js';
import { configureCanonicalPublicApi } from '../../../../api/public/endpoints.js';
import {
  getNativeHttpSecurityAuthority,
  isLoopbackBindHost,
  registerNativeHttpSessionRoutes,
  resolveLocalPrincipalId,
} from '../../../../api/public/NativeHttpSecurityAuthority.js';
import { getUnifiedApprovalHarness } from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { PublicApiRouter } from '../../../../api/public/PublicApiRouter.js';
import {
  CONTROL_SESSION_COOKIE_NAME,
  CONTROL_SESSION_COOKIE_ATTRIBUTES,
  readPresentedControlSessionSecret,
} from '../../../../api/public/controlSessionCredential.js';
import { getDefaultCapabilityRegistry } from '../../../../capabilities/CapabilityRegistry.js';
import { config } from '../../../../shared/config/index.js';
import { ComputerUseAgent } from '../../../../domain/execution/agents/ComputerUseAgent.js';
import { PtyWebSocketServer } from '../../../execution/infrastructure/sessions/v2/PtyWebSocketServer.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
  type AgentRunRuntimeEventBus,
  type UniversalAgentToolRuntime,
} from '../../../../runtime/agent/index.js';
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';
import { RuntimeAccessManifestService } from '../../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js';
import { SessionV2Service } from '../../../sessions/application/SessionV2Service.js';

import { RuntimeAccessReadinessService } from '../../../channels/infrastructure/runtime-access/RuntimeAccessReadinessService.js';
import { RuntimeInstallJourneyService } from '../../../channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import { RuntimeOfficialRemoteAccessService } from '../../../channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js';
import { RuntimeRemoteAccessService } from '../../../channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';
import type { NodeInvocationCompletion, NodeMeshHostHints } from '../../../../contracts/core/NodeMeshContract.js';
import type { ZavorthControlAuthService } from '../../../security/application/ZavorthControlAuthService.js';
import { ZavorthGatewayControlSocketService } from '../../../gateway/application/ZavorthGatewayControlSocketService.js';
import { BrowserScreenService } from '../../../ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';
import { BrowserScreenWebSocketService } from '../../../ecosystem/tool-runtime/tools/browser/BrowserScreenWebSocketService.js';
import { DesktopScreenService } from '../../../ecosystem/tool-runtime/tools/browser/DesktopScreenService.js';
import { resolveContainerRuntimeManager } from '../../../../bootstrap/sparkComposition.js';
import { ToolRegistry } from '../../../ecosystem/tools/ToolRegistry.js';
import { ToolExecutor } from '../../../execution/infrastructure/executors/ToolExecutor.js';
import { LogRepository } from '../../../../shared/infrastructure/storage/LogRepository.js';
import { SemanticClassifierModel } from '../../../governance/policy/SemanticClassifierModel.js';
import { createLlmSemanticJudgeDelegate } from '../../../governance/policy/LlmSemanticJudgeDelegate.js';
import { ProviderFactory } from '../../../providers/infrastructure/adapters/ProviderFactory.js';
import { resolveSchedulerEngineOnce } from '../../../../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import { ZavorthGatewayRuntimeService } from '../../../gateway/application/ZavorthGatewayRuntimeService.js';
import { ZavorthMutationPlaneService } from '../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import { ZavorthPublicTunnelService } from '../../../../application/services/ZavorthPublicTunnelService.js';
import { CapabilityLifecycleService } from '../../../ecosystem/application/CapabilityLifecycleService.js';
import { ChannelInstallScaffoldService } from '../../../../domain/channels/infrastructure/channel-core/ChannelInstallScaffoldService.js';
import { ChannelProviderDoctorService } from '../../../../domain/channels/infrastructure/gateway/ChannelProviderDoctorService.js';
import { ChannelSetupAssistantService } from '../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js';
import { ComputerUseWatchModePolicyFileService } from '../../../workspace/application/ComputerUseWatchModePolicyFileService.js';
import { ComputerUseWatchModeService } from '../../../../application/services/ComputerUseWatchModeService.js';
import { CompanionControlService } from '../../../channels/application/CompanionControlService.js';
import { CompanionWorkspaceOptimizerService } from '../../../channels/application/CompanionWorkspaceOptimizerService.js';
import { ComputerUseWatchModeStateFileService } from '../../../workspace/application/ComputerUseWatchModeStateFileService.js';
import { DesktopResourcePlaneService } from '../../../platform-ecosystem/application/DesktopResourcePlaneService.js';
import { EngineeringCoreService } from '../../../../application/services/EngineeringCoreService.js';
import { EngineeringSessionService } from '../../../sessions/application/EngineeringSessionService.js';
import { ModeEscalationService } from '../../../../application/services/ModeEscalationService.js';
import { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { RuntimeBootstrapRepairService } from '../../../infrastructure/application/RuntimeBootstrapRepairService.js';
import { RuntimeStartupService } from '../../../infrastructure/application/RuntimeStartupService.js';
import { WebRemotePwaRouteService as SatellitePwaRouteService } from '../../../gateway/application/WebRemotePwaRouteService.js';
import { WebRemoteTransportService as SatelliteTransportService } from '../../../../application/services/WebRemoteTransportService.js';
import type {
  SatelliteCapabilityInvokePayload,
  SatelliteChatSendPayload,
  SatelliteHeartbeatPingPayload,
} from '../../application/contracts/WebRemoteContract.js';

import { SelfModificationCommandService } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { SharedSurfaceConsistencyService } from '../../../workspace/application/SharedSurfaceConsistencyService.js';
import { SkillCatalogApiService } from '../../../ecosystem/application/SkillCatalogApiService.js';
import { SkillInstallPlanPresentationService } from '../../application/SkillInstallPlanPresentationService.js';
import { SkillLibraryPresentationService } from '../../application/SkillLibraryPresentationService.js';
import { SkillMcpSidecarService } from '../../../providers/application/SkillMcpSidecarService.js';
import { UniversalSkillBridgeActivationService } from '../../../ecosystem/application/UniversalSkillBridgeActivationService.js';
import { SupervisedExecutionGatewayService } from '../../../execution/application/SupervisedExecutionGatewayService.js';
import { SupervisedRuntimeAdapterRegistryService } from '../../../execution/application/SupervisedRuntimeAdapterRegistryService.js';
import { ZavorthEnsembleService } from '../../../../domain/execution/agents/ZavorthEnsembleService.js';
import { SwarmScalePlaneRuntimeService } from '../../../execution/application/SwarmScalePlaneRuntimeService.js';
import type { SharedSurfaceRuntime } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import { SystemOverlordControlService } from '../../../execution/application/SystemSupervisorControlService.js';
import { TaskResourcePlannerService } from '../../../execution/application/services/TaskResourcePlannerService.js';
import { TrustDecisionService } from '../../../../domain/security/application/services/TrustDecisionService.js';
import { WebAppConversationService } from '../../application/WebAppConversationService.js';
import { WebAppNodeRouteService } from '../../application/WebAppNodeRouteService.js';
import { WebAppRuntimeRouteService } from './WebAppRuntimeRouteService.js';
import { WebAppSecurityService } from '../../../security/application/WebAppSecurityService.js';
import { WebAppSurfaceRouteService } from '../../application/WebAppSurfaceRouteService.js';
import { WebConsoleAssetService } from '../web-console/WebConsoleAssetService.js';
import type { WebRealtimeService } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { getRuntimeCompositionRoot } from '../../../execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { WebAppOperationsAttachmentService } from './WebAppOperationsAttachmentService.js';
import { WebAppRealtimeTransportService } from './WebAppRealtimeTransportService.js';
import { WebAppRouteDepsFactoryService } from './WebAppRouteDepsFactoryService.js';
import { WebAppRuntimeContextBridge } from './WebAppRuntimeContextBridge.js';
import { WebAppRuntimeInfrastructureService } from './WebAppRuntimeInfrastructureService.js';
import {
  WebAppSharedSurfaceFactoryService,
  type WebAppSharedSurfaceFactorySource,
} from './WebAppSharedSurfaceFactoryService.js';
import type { WebAppOperationsState, WebAppRuntimeServiceState } from './WebAppServiceState.js';
import { logger } from '../../../../logger.js';
interface ConversationSnapshotMessage {
  role?: string | null;
  kind?: string | null;
  type?: string | null;
  text?: string | null;
  content?: string | null;
  message?: string | null;
  body?: string | null;
}

interface ConversationSnapshot {
  messages?: ConversationSnapshotMessage[];
  history?: ConversationSnapshotMessage[];
  session?: { messages?: ConversationSnapshotMessage[] } | null;
  conversation?: { messages?: ConversationSnapshotMessage[] } | null;
  timeline?: ConversationSnapshotMessage[];
}

type SwarmScalePlaneRuntimeDeps = {
  llmRuntime: {
    chatDetailed(
      messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string; toolCallId?: string | null }>,
      tools: Array<{ name: string; description?: string; parameters?: unknown }>,
      options: Record<string, unknown>,
    ): Promise<{
      response: {
        content?: string | null;
        toolCalls?: Array<{ id: string; name: string; arguments: unknown }> | null;
      };
      providerName?: string | null;
      modelName?: string | null;
      route?: { fallbackUsed?: boolean; attempts?: unknown[] } | null;
    }>;
  } | null;
  toolRuntime: {
    executeTool: (toolName: string, args: unknown) => Promise<string>;
    getToolDefinitions: () => Array<{ name: string; description?: string; parameters?: unknown }>;
  } | null;
};

type WebAppServiceCompositionOptions = {
  auth: ZavorthControlAuthService;
  operations: WebAppOperationsState;
  runtimeServices: WebAppRuntimeServiceState;
  getRuntime: () => SharedSurfaceRuntime | null;
  getRealtime: () => WebRealtimeService | null;
  getConversationService: () => WebAppConversationService;
  getSharedSurfaceFactorySource: () => WebAppSharedSurfaceFactorySource;
  isComputerUseEnabled: () => boolean;
  agentGateway?: ZavorthAgentGateway | null;
  toolRuntime?: UniversalAgentToolRuntime | null;
  skillCatalogApi?: SkillCatalogApiService | null;
  skillMcpSidecar?: SkillMcpSidecarService | null;
  skillLibraryPresentation?: SkillLibraryPresentationService | null;
  skillInstallPlanPresentation?: SkillInstallPlanPresentationService | null;
};

function createWebAgentRunRuntimeEventBus(
  getRealtime: () => WebRealtimeService | null,
): AgentRunRuntimeEventBus {
  return {
    emit: async (type, payload = {}) => {
      const sessionId = String(payload.sessionId || '').trim();
      if (!sessionId) {
        return;
      }
      getRealtime()?.recordAgentRuntimeEvent(sessionId, type, payload);
    },
    snapshot: () => ({
      source: 'WebAppServiceComposition',
      bridge: 'agent-runtime-events-to-web-realtime-sse',
      realtime: getRealtime()?.buildBusSnapshot() || null,
    }),
  };
}

async function handleSatelliteChatSend(
  payload: SatelliteChatSendPayload,
  sessionId: string,
  options: WebAppServiceCompositionOptions,
) {
  if (!options.getRuntime() || !options.getRealtime()) {
    return {
      text: 'Satellite connected, but the conversation runtime has not been attached yet.',
      streaming: false,
      artifacts: null,
    };
  }

  const result = await options.getConversationService().processChatSend({
    message: payload.text,
    sessionId: `satellite-${sessionId}`,
    attachments: payload.attachments || [],
    source: 'satellite',
  });
  return {
    text: extractLatestAssistantText(result.snapshot)
      || 'Request received by the runtime. Open ZavorthControl to follow execution.',
    streaming: false,
    artifacts: null,
  };
}

async function invokeSatelliteCapability(
  payload: SatelliteCapabilityInvokePayload,
  sessionId: string,
  capability: unknown,
  options: WebAppServiceCompositionOptions,
) {
  const args: Record<string, unknown> = payload.args && typeof payload.args === 'object' && !Array.isArray(payload.args)
    ? payload.args
    : {};
  const nodeId = String(args.nodeId || args.node_id || '').trim();
  if (nodeId && options.operations.nodeInvoke) {
    return {
      ok: true,
      result: options.operations.nodeInvoke.invoke({
        nodeId,
        capabilityId: payload.capabilityId,
        action: String(args.action || 'invoke').trim() || 'invoke',
        payload: asRecord(args.payload) || args,
        requestedBy: options.getRuntime()?.webUserId || `satellite:${sessionId}`,
      }),
      error: null,
    };
  }

  return {
    ok: false,
    result: {
      capabilityId: payload.capabilityId,
      registered: true,
      dispatcher: 'capability-registry',
      capability,
    },
    error: 'Capability registrada, mas without dispatcher direct nesta surface. Envie args.nodeId para rotear via Node Mesh ou use chat.send.',
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asSwarmScaleLlmRuntime(runtime: LlmRuntimeService): SwarmScalePlaneRuntimeDeps['llmRuntime'] {
  return runtime as unknown as SwarmScalePlaneRuntimeDeps['llmRuntime'];
}

function asSwarmScaleToolRuntime(
  runtime: UniversalAgentToolRuntime | null | undefined,
): SwarmScalePlaneRuntimeDeps['toolRuntime'] {
  if (!runtime) {
    return null;
  }
  return {
    executeTool: runtime.executeTool.bind(runtime),
    getToolDefinitions: () => (runtime.getToolDefinitions?.() || []).map((tool) => ({
      name: String(tool.name || '').trim(),
      description: typeof tool.description === 'string' ? tool.description : undefined,
      parameters: tool.parameters,
    })).filter((tool) => tool.name),
  };
}

async function handleSatelliteHeartbeat(
  payload: SatelliteHeartbeatPingPayload,
  options: WebAppServiceCompositionOptions,
) {
  const nodeId = String(payload.nodeId || '').trim();
  const sharedSecret = String(payload.sharedSecret || '').trim();
  if (!nodeId || !sharedSecret || !options.operations.nodeHeartbeat) {
    return null;
  }

  const heartbeat = options.operations.nodeHeartbeat.receiveHeartbeat({
    nodeId,
    sharedSecret,
    capabilityIds: Array.isArray(payload.capabilities) ? payload.capabilities : [],
    results: Array.isArray(payload.completedInvocations)
      ? payload.completedInvocations as NodeInvocationCompletion[]
      : [],
    hostHints: {
      surface: 'satellite-pwa',
    } as Partial<NodeMeshHostHints>,
  });
  const nodeMesh = options.operations.nodeMesh?.buildSnapshot
    ? options.operations.nodeMesh.buildSnapshot({ selectedNodeId: nodeId })
    : null;
  return {
    heartbeat,
    nodeMesh,
  };
}

function extractLatestAssistantText(snapshot: ConversationSnapshot | null | undefined): string | null {
  const candidates = [
    snapshot?.messages,
    snapshot?.history,
    snapshot?.session?.messages,
    snapshot?.conversation?.messages,
    snapshot?.timeline,
  ];
  const messages = candidates.find((candidate) => Array.isArray(candidate));
  if (!messages) {
    return null;
  }

  for (const message of [...messages].reverse()) {
    const role = String(message?.role || message?.kind || message?.type || '').toLowerCase();
    if (!role.includes('assistant') && !role.includes('agent') && !role.includes('reply')) {
      continue;
    }
    const text = String(message?.text || message?.content || message?.message || message?.body || '').trim();
    if (text) {
      return text;
    }
  }
  return null;
}

export type WebAppServiceComposition = {
  accessReadiness: RuntimeAccessReadinessService;
  accessManifest: RuntimeAccessManifestService;
  installJourney: RuntimeInstallJourneyService;
  bootstrapRepair: RuntimeBootstrapRepairService;
  startupService: RuntimeStartupService;
  officialRemoteAccess: RuntimeOfficialRemoteAccessService;
  remoteAccess: RuntimeRemoteAccessService;
  surfaceConsistency: SharedSurfaceConsistencyService;
  webSecurity: WebAppSecurityService;
  consoleAssets: WebConsoleAssetService;
  satellitePwaRoutes: SatellitePwaRouteService;
  satelliteTransport: SatelliteTransportService;
  realtimeTransport: WebAppRealtimeTransportService;
  runtimeRoutes: WebAppRuntimeRouteService;
  agentGateway: ZavorthAgentGateway;
  selfModificationCommandService: SelfModificationCommandService;
  permissionAuditService: PermissionService;
  capabilityLifecycle: CapabilityLifecycleService;
  mutationPlane: ZavorthMutationPlaneService;
  trustDecision: TrustDecisionService;
  desktopResources: DesktopResourcePlaneService;
  taskResourcePlanner: TaskResourcePlannerService;
  modeEscalation: ModeEscalationService;
  companions: CompanionControlService;
  workspaceOptimizer: CompanionWorkspaceOptimizerService;
  sessionV2: SessionV2Service;
  computerUseAgent: ComputerUseAgent;
  computerUseWatchModePolicy: ComputerUseWatchModePolicyFileService;
  computerUseWatchModeState: ComputerUseWatchModeStateFileService;
  computerUseWatchMode: ComputerUseWatchModeService;
  publicTunnelService: ZavorthPublicTunnelService;
  systemOverlordGateway: SupervisedExecutionGatewayService;
  systemOverlordControl: SystemOverlordControlService;
  engineeringCore: EngineeringCoreService;
  zavorthEnsemble: ZavorthEnsembleService;
  swarmScalePlane: SwarmScalePlaneRuntimeService;
  sessionV2Sockets: PtyWebSocketServer;
  gatewayControlSockets: ZavorthGatewayControlSocketService;
  screenService?: BrowserScreenService;
  desktopScreenService?: DesktopScreenService;
  screenWsService?: BrowserScreenWebSocketService;
  surfaceRoutes: WebAppSurfaceRouteService;
  nodeRoutes: WebAppNodeRouteService;
  channelInstall: ChannelInstallScaffoldService;
  channelProviderDoctor: ChannelProviderDoctorService;
  channelSetupAssistant: ChannelSetupAssistantService;
  runtimeInfrastructure: WebAppRuntimeInfrastructureService;
  gatewayRuntime: ZavorthGatewayRuntimeService;
  skillCatalogApi: SkillCatalogApiService;
  skillMcpSidecar: SkillMcpSidecarService;
  skillLibraryPresentation: SkillLibraryPresentationService;
  skillInstallPlanPresentation: SkillInstallPlanPresentationService;
  skillBridgeActivation: UniversalSkillBridgeActivationService;
  publicApiRouter: PublicApiRouter;
  publicApi: CanonicalPublicApiService;
  operationsAttachment: WebAppOperationsAttachmentService;
  sharedSurfaceFactory: WebAppSharedSurfaceFactoryService;
  runtimeContextBridge: WebAppRuntimeContextBridge;
  routeDepsFactory: WebAppRouteDepsFactoryService;
  /** Canonical agent tool runtime, shared with the chat-first meta-tool bridge. */
  toolRuntime: UniversalAgentToolRuntime | null;
};

function createSharedSurfaceBuilders(
  factory: WebAppSharedSurfaceFactoryService,
  getSource: () => WebAppSharedSurfaceFactorySource,
): Pick<
  ConstructorParameters<typeof WebAppRouteDepsFactoryService>[0],
  | 'buildHubControlPlane'
  | 'buildHubActionService'
  | 'buildQaControlPlane'
  | 'buildGovernanceControlPlane'
  | 'buildReplayLearningControlPlane'
  | 'buildEcosystemControlPlane'
  | 'buildDistributedRuntimeControlPlane'
  | 'buildRuntimeStabilityControlPlane'
  | 'buildRolloutReadinessControlPlane'
  | 'buildNaturalSetupControlPlane'
  | 'buildAutomationControlPlane'
  | 'buildAutomationActionService'
  | 'buildWatchModeControlPlane'
> {
  return {
    buildHubControlPlane: () => factory.buildHubControlPlane(getSource()),
    buildHubActionService: () => factory.buildHubActionService(getSource()),
    buildQaControlPlane: () => factory.buildQaControlPlane(),
    buildGovernanceControlPlane: () => factory.buildGovernanceControlPlane(getSource()),
    buildReplayLearningControlPlane: () => factory.buildReplayLearningControlPlane(getSource()),
    buildEcosystemControlPlane: () => factory.buildEcosystemControlPlane(getSource()),
    buildDistributedRuntimeControlPlane: () => factory.buildDistributedRuntimeControlPlane(getSource()),
    buildRuntimeStabilityControlPlane: () => factory.buildRuntimeStabilityControlPlane(getSource()),
    buildRolloutReadinessControlPlane: () => factory.buildRolloutReadinessControlPlane(getSource()),
    buildNaturalSetupControlPlane: () => factory.buildNaturalSetupControlPlane(getSource()),
    buildAutomationControlPlane: () => factory.buildAutomationControlPlane(),
    buildAutomationActionService: () => factory.buildAutomationActionService(),
    buildWatchModeControlPlane: () => factory.buildWatchModeControlPlane(getSource()),
  };
}

export function createWebAppServiceComposition(
  options: WebAppServiceCompositionOptions,
): WebAppServiceComposition {
  const accessReadiness = new RuntimeAccessReadinessService();
  const accessManifest = new RuntimeAccessManifestService();
  const installJourney = new RuntimeInstallJourneyService();
  const bootstrapRepair = new RuntimeBootstrapRepairService();
  const startupService = new RuntimeStartupService();
  const officialRemoteAccess = new RuntimeOfficialRemoteAccessService();
  const remoteAccess = new RuntimeRemoteAccessService({
    officialRemoteAccessService: officialRemoteAccess,
  });
  const surfaceConsistency = new SharedSurfaceConsistencyService();
  const publicApiSecurityAuthority = getNativeHttpSecurityAuthority({
    allowLocalSessionBootstrap: isLoopbackBindHost(),
    localPrincipalIdProvider: () => options.getRuntime()?.webUserId || null,
  });
  const webSecurity = new WebAppSecurityService(
    options.auth,
    {
    /**
     * The browser presents an HttpOnly control-session cookie. The server maps
     * it to a live principal; an expired, revoked, or unknown session throws
     * and is denied, so the renderer never needs a reusable token.
     */
    resolvePresentedPrincipal: (req) => {
      const secret = readPresentedControlSessionSecret(req);
      if (!secret) {
        return null;
      }
      return publicApiSecurityAuthority.controlSessionPort.resumePresentedSession(secret);
    },
  },
    /**
     * Exchanges a validated operator token for a renewable control session, so
     * the renderer that authenticates once keeps no reusable secret afterwards.
     * A runtime that is not bound to loopback offers no exchange at all.
     */
    publicApiSecurityAuthority.allowLocalSessionBootstrap
      ? {
          issueSessionForValidatedToken: (res) => {
            try {
              const issued = publicApiSecurityAuthority.sessionService.openSession({
                tenantId: String(config.zavorthControlTenantId || '').trim() || 'local-operator',
                principalId: resolveLocalPrincipalId(publicApiSecurityAuthority),
                workspaceId: String(config.zavorthControlWorkspaceId || '').trim() || 'local-workspace',
                scope: 'native-http-token-exchange',
                authenticationStrength: 'legacy-scoped-token',
                scopes: ['local-operator-surface'],
              });
              res.setHeader(
                'Set-Cookie',
                `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}; ${CONTROL_SESSION_COOKIE_ATTRIBUTES}`,
              );
              return true;
            } catch (error: unknown) {
              logger.warn('[Web App Composition] control session issuance failed', error);
              return false;
            }
          },
        }
      : undefined,
  );
  const consoleAssets = new WebConsoleAssetService();
  const satellitePwaRoutes = new SatellitePwaRouteService();
  const satelliteCapabilityRegistry = getDefaultCapabilityRegistry();
  const satelliteTransport = new SatelliteTransportService({
    auth: options.auth,
    capabilityRegistry: satelliteCapabilityRegistry,
    statusCapabilities: () => satelliteCapabilityRegistry
      .getAll()
      .filter((capability) => capability.enabled !== false)
      .map((capability) => capability.id),
    handleChatSend: async (payload, session) => handleSatelliteChatSend(payload, session.sessionId, options),
    invokeCapability: async (payload, session, _envelope, capability) =>
      invokeSatelliteCapability(payload, session.sessionId, capability, options),
    handleHeartbeat: async (payload) => handleSatelliteHeartbeat(payload, options),
  });
  const realtimeTransport = new WebAppRealtimeTransportService();
  const runtimeRoutes = new WebAppRuntimeRouteService();
  const permissionAuditService = new PermissionService();
  const selfModificationCommandService = new SelfModificationCommandService({
    permissionService: permissionAuditService,
  });
  const webAppRuntime = getRuntimeCompositionRoot('web-app');
  const gatewayLlmRuntime = webAppRuntime.getLlmRuntimeService();

  // Create governed tool executor for the swarm plane (full governance stack:
  // Policy Broker, approval gates, semantic judge, receipts, approval leases, etc.)
  const toolExecutor = new ToolExecutor(
    options.toolRuntime && 'getRegistry' in options.toolRuntime
      ? ((options.toolRuntime as { getRegistry: () => unknown }).getRegistry() as ToolRegistry)
      : new ToolRegistry(),
    new LogRepository(),
    undefined,
    {
      // Semantic pre-execution judge (ADR u05b §7): LLM-backed judge with
      // sync structured floor. Lazy provider resolution keeps boot fast.
      semanticClassifier: new SemanticClassifierModel({
        llmJudge: createLlmSemanticJudgeDelegate({
          getProvider: () => ProviderFactory.create(),
        }),
      }),
    },
  );

  const swarmScalePlane = new SwarmScalePlaneRuntimeService({
    llmRuntime: asSwarmScaleLlmRuntime(gatewayLlmRuntime),
    toolRuntime: asSwarmScaleToolRuntime(options.toolRuntime),
    toolExecutor,
  });
  const agentGateway = options.agentGateway || new ZavorthAgentGateway({
    defaultProviderLabel: 'Zavorth Gateway',
    defaultModelLabel: 'model current',
    llmRuntime: gatewayLlmRuntime,
    toolRuntime: options.toolRuntime || null,
    runStore: createDefaultAgentRunStore(),
    workflowQueueStore: createDefaultAgentWorkflowQueueStore(),
    selfModificationService: selfModificationCommandService,
    swarmScalePlaneService: swarmScalePlane,
  });
  const webBus = createWebAgentRunRuntimeEventBus(options.getRealtime);
  agentGateway.addRuntimeEventBus(webBus);
  ServiceRegistry.registerOrReplace(ServiceTokens.AgentRunRuntimeEventBus, webBus);
  const capabilityLifecycle = new CapabilityLifecycleService();
  const mutationPlane = new ZavorthMutationPlaneService();
  const trustDecision = new TrustDecisionService({
    capabilityLifecycleService: capabilityLifecycle,
    permissionService: permissionAuditService,
  });
  const desktopResources = new DesktopResourcePlaneService();
  const taskResourcePlanner = new TaskResourcePlannerService({
    capabilityLifecycle,
    desktopResources,
  });
  const modeEscalation = new ModeEscalationService({
    capabilityLifecycle,
  });
  const companions = new CompanionControlService({
    desktopResources,
    impactPlanner: taskResourcePlanner,
  });
  const workspaceOptimizer = new CompanionWorkspaceOptimizerService({
    mutationPlane,
    trustDecision,
  });
  const sessionV2 = new SessionV2Service({
    llmRuntime: webAppRuntime.getLlmRuntimeService(),
  });
  const computerUseAgent = new ComputerUseAgent(webAppRuntime.getLlmRuntimeService());
  const computerUseWatchModePolicy = new ComputerUseWatchModePolicyFileService();
  const computerUseWatchModeState = new ComputerUseWatchModeStateFileService();
  const computerUseWatchMode = new ComputerUseWatchModeService({
    createAgent: () => new ComputerUseAgent(webAppRuntime.getLlmRuntimeService()),
    isExecutionAllowed: options.isComputerUseEnabled,
    policyFileService: computerUseWatchModePolicy,
    stateFileService: computerUseWatchModeState,
  });
  agentGateway.attachWatchModeService(computerUseWatchMode);
  const publicTunnelService = new ZavorthPublicTunnelService();
  const systemOverlordGateway = new SupervisedExecutionGatewayService({
    adapterRegistry: new SupervisedRuntimeAdapterRegistryService({
      computerUseAgent,
      publicTunnelService,
    }),
  });
  const systemOverlordControl = new SystemOverlordControlService({
    executionGatewayService: systemOverlordGateway,
  });
  const engineeringCore = new EngineeringCoreService({
    sessionService: new EngineeringSessionService({
      sessionV2,
    }),
    selfModificationCommandService,
    executionGatewayService: systemOverlordGateway,
  });
  const zavorthEnsemble = new ZavorthEnsembleService();
  const sessionV2Sockets = new PtyWebSocketServer();
  const gatewayControlSockets = new ZavorthGatewayControlSocketService();

  // Bot Screen service — single instance shared across the composition
  const screenService = new BrowserScreenService();
  const screenWsService = new BrowserScreenWebSocketService(screenService);

  // Desktop Screen service for Thea Spark (VNC-based via CRM DesktopEngine)
  // Thea is a Spark with isolationMode='desktop' — desktop session starts when Thea is activated
  const crm = resolveContainerRuntimeManager() ?? undefined;
  const desktopScreenService = new DesktopScreenService({ agentId: 'thea', crm });

  // Wire ticket minting from screen.observe → screenWsService ticket store
  const originalMintTicket = screenService.mintTicket.bind(screenService);
  screenService.mintTicket = (viewerId: string, sessionId?: string) => {
      const ticket = originalMintTicket(viewerId, sessionId ?? 'default_tenant');
      screenWsService.registerTicket(ticket.ticket, ticket.viewerId, ticket.sessionId);
      return ticket;
  };

  // Wire desktop screen ticket minting
  const originalDesktopMintTicket = desktopScreenService.mintTicket.bind(desktopScreenService);
  desktopScreenService.mintTicket = (viewerId: string, sessionId?: string) => {
      const ticket = originalDesktopMintTicket(viewerId, sessionId ?? 'thea');
      // Register with the same WebSocket service (it handles multiple sessionIds)
      screenWsService.registerTicket(ticket.ticket, ticket.viewerId, ticket.sessionId);
      return ticket;
  };

  // Thea Spark activation lifecycle — start/stop desktop session
  // Thea is a Spark with isolationMode='desktop' managed by SparkRegistryService
  // Desktop session is created lazily when a viewer connects; enabling swarm
  // just ensures the desktop engine is available. Disabling stops the session.
  let theaSparkWired = false;
  const wireTheaSparkLifecycle = (sparkRegistry: any) => {
    if (theaSparkWired) return;
    const originalUpdateSpark = sparkRegistry.updateSpark.bind(sparkRegistry);
    sparkRegistry.updateSpark = (id: string, input: any) => {
      const result = originalUpdateSpark(id, input);
      if (id === 'thea' && input.swarmEnabled !== undefined) {
        if (input.swarmEnabled === true) {
          // Ensure desktop engine is available (session starts lazily on viewer connect)
          void desktopScreenService['ensureDesktopEngine']().catch(err =>
            logger.warn('[WebApp] Desktop engine unavailable for Thea', { error: err }));
        } else if (input.swarmEnabled === false) {
          desktopScreenService.stopDesktopSession().catch(err =>
            logger.warn('[WebApp] Failed to stop Thea desktop session', { error: err }));
        }
      }
      return result;
    };
    theaSparkWired = true;
  };

  // Wire the engine's change signal to the gateway broadcast: every task
  // mutation (create, update, pause, resume, remove, trigger) pushes a
  // cron.changed JSON-RPC notification to every connected desktop window.
  resolveSchedulerEngineOnce().registerChangeListener(() => {
    gatewayControlSockets.broadcastGatewayEvent({ type: 'cron.changed' });
  });
  // Wire approval decisions to the same broadcast: every approval decision
  // (approve/reject/expiry, from ANY surface) pushes approval.changed so open
  // desktop windows refetch instantly and stale cards retire everywhere —
  // the resolve-on-one-surface-retires-the-others domino in real time.
  const approvalLifecycleBus = getUnifiedApprovalHarness().getLifecycleBus();
  const relayApprovalChanged = (payload: unknown): void => {
    gatewayControlSockets.broadcastGatewayEvent({
      type: 'approval.changed',
      payload,
    });
  };
  approvalLifecycleBus.subscribe('approval:decided', relayApprovalChanged);
  approvalLifecycleBus.subscribe('approval:expired', relayApprovalChanged);
  const surfaceRoutes = new WebAppSurfaceRouteService();
  const nodeRoutes = new WebAppNodeRouteService();
  const channelInstall = new ChannelInstallScaffoldService();
  const channelProviderDoctor = new ChannelProviderDoctorService();
  const channelSetupAssistant = new ChannelSetupAssistantService({
    installService: channelInstall,
    providerDoctorService: channelProviderDoctor,
  });
  const runtimeInfrastructure = new WebAppRuntimeInfrastructureService();
  const gatewayRuntime = new ZavorthGatewayRuntimeService(options.auth, runtimeInfrastructure);
  const skillCatalogApi = options.skillCatalogApi || new SkillCatalogApiService();
  const skillMcpSidecar = options.skillMcpSidecar || new SkillMcpSidecarService({
    skillCatalogApiService: skillCatalogApi,
  });
  const skillLibraryPresentation = options.skillLibraryPresentation || new SkillLibraryPresentationService({
    skillCatalogApiService: skillCatalogApi,
    skillMcpSidecarService: skillMcpSidecar,
  });
  const skillInstallPlanPresentation = options.skillInstallPlanPresentation || new SkillInstallPlanPresentationService({
    skillLibraryPresentationService: skillLibraryPresentation,
  });
  const skillBridgeActivation = new UniversalSkillBridgeActivationService();
  const publicApiRouter = new PublicApiRouter({
    principalUserIdProvider: () => options.getRuntime()?.webUserId || null,
    authorizationPort: publicApiSecurityAuthority.authorizationPort,
    securityContextProvider: publicApiSecurityAuthority.securityContextProvider,
    controlSessionPort: publicApiSecurityAuthority.controlSessionPort,
  });
  const publicApi = new CanonicalPublicApiService({
    getRuntime: options.getRuntime,
    getGateway: () => options.runtimeServices.gateway || options.operations.gateway,
    getSessionPlane: () => options.runtimeServices.sessionPlane || options.operations.sessionPlane,
    getNodeMesh: () => options.operations.nodeMesh,
    getPlatformRegistry: () => options.operations.platformRegistry,
    getRemoteTransports: () => options.operations.remoteTransports,
    getOperationsHealth: () => options.operations.operationsHealth,
    getLearningPlane: () => options.operations.learningPlane,
    getLayeredMemory: () => options.operations.layeredMemory,
    getProviderControlPlane: () => options.operations.providerControlPlane,
    getChannelMesh: () => options.operations.channelMesh,
    getPermissionService: () => permissionAuditService,
    getConversationService: () => {
      try {
        return options.getConversationService();
      } catch (error: unknown) {logger.warn('[Web App  Composition] operation failed', error); return null; }
    },
    getRealtime: () => options.getRealtime(),
    getChannelActions: () => options.operations.channelActions,
    getSupervisedExecutionGateway: () => systemOverlordGateway,
  });
  configureCanonicalPublicApi(publicApiRouter, publicApi);
  registerNativeHttpSessionRoutes(publicApiRouter, publicApiSecurityAuthority);
  const operationsAttachment = new WebAppOperationsAttachmentService();
  const sharedSurfaceFactory = new WebAppSharedSurfaceFactoryService();
  const runtimeContextBridge = new WebAppRuntimeContextBridge({
    operations: options.operations,
    runtimeServices: options.runtimeServices,
    getRuntime: options.getRuntime,
    getRealtime: options.getRealtime,
    publicApi,
    realtimeTransport,
  });
  const routeDepsFactory = new WebAppRouteDepsFactoryService({
    auth: options.auth,
    operations: options.operations,
    runtimeServices: options.runtimeServices,
    getRuntime: options.getRuntime,
    getSharedSurfaceCommandService: (() => {
      let cached: ReturnType<WebAppSharedSurfaceFactoryService['build']> | null = null;
      return () => {
        if (!options.getRuntime()) {
          return null;
        }
        if (!cached) {
          cached = sharedSurfaceFactory.build(options.getSharedSurfaceFactorySource());
        }
        return cached;
      };
    })(),
    getRealtime: options.getRealtime,
    getConversationService: options.getConversationService,
    runtimeRoutes,
    gatewayControl: runtimeRoutes.getGatewayControl(),
    gatewayRuntime,
    agentGateway,
    webSecurity,
    accessReadiness,
    accessManifest,
    installJourney,
    bootstrapRepair,
    startupService,
    officialRemoteAccess,
    remoteAccess,
    surfaceConsistency,
    consoleAssets,
    channelInstall,
    channelProviderDoctor,
    channelSetupAssistant,
    skillCatalogApi,
    skillMcpSidecar,
    skillLibraryPresentation,
    skillInstallPlanPresentation,
    skillBridgeActivation,
    permissionAuditService,
    capabilityLifecycle,
    selfModification: selfModificationCommandService,
    mutationPlane,
    trustDecision,
    desktopResources,
    taskResourcePlanner,
    modeEscalation,
    workspaceOptimizer,
    sessionV2,
    zavorthEnsemble,
    swarmScalePlane,
    computerUseAgent,
    watchMode: computerUseWatchMode,
    engineeringCore,
    systemOverlordControl,
    screenService,
    desktopScreenService,
    companions,
    workspaceRoot: process.cwd(),
    runtimeContext: runtimeContextBridge,
    publicApi,
    ...createSharedSurfaceBuilders(sharedSurfaceFactory, options.getSharedSurfaceFactorySource),
  });

  return {
    accessReadiness,
    accessManifest,
    installJourney,
    bootstrapRepair,
    startupService,
    officialRemoteAccess,
    remoteAccess,
    surfaceConsistency,
    webSecurity,
    consoleAssets,
    satellitePwaRoutes,
    satelliteTransport,
    realtimeTransport,
    runtimeRoutes,
    agentGateway,
    toolRuntime: options.toolRuntime ?? null,
    selfModificationCommandService,
    permissionAuditService,
    capabilityLifecycle,
    mutationPlane,
    trustDecision,
    desktopResources,
    taskResourcePlanner,
    modeEscalation,
    workspaceOptimizer,
    sessionV2,
    computerUseAgent,
    computerUseWatchModePolicy,
    computerUseWatchModeState,
    computerUseWatchMode,
    publicTunnelService,
    systemOverlordGateway,
    systemOverlordControl,
    engineeringCore,
    zavorthEnsemble,
    swarmScalePlane,
    sessionV2Sockets,
    gatewayControlSockets,
    screenService,
    desktopScreenService,
    screenWsService,
    surfaceRoutes,
    nodeRoutes,
    channelInstall,
    channelProviderDoctor,
    channelSetupAssistant,
    runtimeInfrastructure,
    gatewayRuntime,
    skillCatalogApi,
    skillMcpSidecar,
    skillLibraryPresentation,
    skillInstallPlanPresentation,
    skillBridgeActivation,
    publicApiRouter,
    publicApi,
    operationsAttachment,
    sharedSurfaceFactory,
    runtimeContextBridge,
    routeDepsFactory,
    companions,
  };
}
