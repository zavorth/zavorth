import * as http from 'http';
import * as path from 'node:path';
import { handleDesktopCanonicalApiRoutes } from './routes/DesktopCanonicalApiRoutes.js';
import { handleRuntimeRoutes } from './routes/WebAppRouteRuntime.js';
import type { PermissionRequest } from '../../../../contracts/core/PermissionRequest.js';
import type { SharedSurfaceRuntime } from '../../../../domain/execution/orchestrator/SurfaceRuntime.js';
import { ZavorthControlAuthService } from '../../../security/application/ZavorthControlAuthService.js';
import { RuntimeAccessManifestService } from '../../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js';
import { RuntimeAccessReadinessService } from '../../../channels/infrastructure/runtime-access/RuntimeAccessReadinessService.js';
import { RuntimeInstallJourneyService } from '../../../channels/infrastructure/runtime-access/RuntimeInstallJourneyService.js';
import type { RuntimeBootstrapRepairService } from '../../../infrastructure/application/RuntimeBootstrapRepairService.js';
import type { RuntimeStartupService } from '../../../infrastructure/application/RuntimeStartupService.js';
import type { RuntimeOfficialRemoteAccessService } from '../../../channels/infrastructure/runtime-access/RuntimeOfficialRemoteAccessService.js';
import type { RuntimeRemoteAccessService } from '../../../channels/infrastructure/runtime-access/RuntimeRemoteAccessService.js';
import { SharedSurfaceConsistencyService } from '../../../workspace/application/SharedSurfaceConsistencyService.js';
import { WebConsoleAssetService } from '../web-console/WebConsoleAssetService.js';
import { WebRealtimeService } from '../../../../../src/domain/surface/infrastructure/session/WebRealtimeService.js';
import type { SessionV2Service } from '../../../sessions/application/SessionV2Service.js';
import type { ZavorthEnsembleService } from '../../../../domain/execution/agents/ZavorthEnsembleService.js';
import type { SwarmScalePlaneRuntimeService } from '../../../execution/application/SwarmScalePlaneRuntimeService.js';
import type { EngineeringCoreService } from '../../../../application/services/EngineeringCoreService.js';
import type { SystemOverlordControlService } from '../../../execution/application/SystemSupervisorControlService.js';
import type { ComputerUseWatchModeService } from '../../../../application/services/ComputerUseWatchModeService.js';
import type { GatewaySessionReadModelService } from '../../infrastructure/session/GatewaySessionReadModelService.js';
import { GatewaySessionToolsService } from '../../infrastructure/session/GatewaySessionToolsService.js';
import { ZavorthSessionToolsService } from '../../infrastructure/session/ZavorthSessionToolsService.js';
import type { ZavorthAgentGateway } from '../../../../runtime/agent/index.js';
import type { ZavorthGatewayService } from '../../../gateway/application/ZavorthGatewayService.js';
import type { ZavorthGatewayRuntimeService } from '../../../gateway/application/ZavorthGatewayRuntimeService.js';
import type { PermissionService } from '../../../../../src/domain/security/application/services/PermissionService.js';
import type { CanonicalPublicApiService } from '../../../../api/public/CanonicalPublicApiService.js';
import type { CapabilityLifecycleService } from '../../../ecosystem/application/CapabilityLifecycleService.js';
import type { SelfModificationCommandService } from '../../../../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { ZavorthMutationPlaneService } from '../../../../../src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import type { TrustDecisionService } from '../../../../domain/security/application/services/TrustDecisionService.js';
import type { DesktopResourcePlaneService } from '../../../platform-ecosystem/application/DesktopResourcePlaneService.js';
import type { CompanionControlService } from '../../../channels/application/CompanionControlService.js';
import type { TaskResourceImpact } from '../../../../contracts/core/TaskResourcePlannerContract.js';
import type { TaskResourcePlannerService } from '../../../execution/application/services/TaskResourcePlannerService.js';
import type { CompanionWorkspaceOptimizerService } from '../../../channels/application/CompanionWorkspaceOptimizerService.js';
import type {
  ModeEscalationSnapshot,
} from '../../../../contracts/core/ModeEscalationContract.js';
import type { ModeEscalationService } from '../../../../application/services/ModeEscalationService.js';
import type {
  GatewayCanonicalSessionBundle,
  GatewayCanonicalSessionContext,
  GatewayCanonicalStatePayload,
} from '../../../../contracts/channel/GatewayContract.js';
import type { HybridMemoryService } from '../../../memory/application/HybridMemoryService.js';
import { WebAppRuntimeCanonicalStateService } from './WebAppRuntimeCanonicalStateService.js';
import { WebAppGatewayControlService } from './WebAppGatewayControlService.js';
import { WebAppHostRouteService } from './WebAppHostRouteService.js';
import {
  WebAppRuntimeInteractionRouteService,
  type WebAppRuntimeInteractionRouteHelpers,
} from './WebAppRuntimeInteractionRouteService.js';
import { WebAppRuntimeOperationsRouteService } from './WebAppRuntimeOperationsRouteService.js';
import { WebAppRuntimeSessionCommandService } from '../../../sessions/application/WebAppRuntimeSessionCommandService.js';
import { WebAppSupervisionRouteService } from './WebAppSupervisionRouteService.js';

import {
  WebAppRuntimeSessionMutationService,
  type WebAppRuntimeSessionMutationHelpers,
} from '../../../sessions/application/WebAppRuntimeSessionMutationService.js';

import {
  WebAppRuntimeStateRouteService,
  type WebAppRuntimeStateRouteHelpers,
} from './WebAppRuntimeStateRouteService.js';

import {
  buildWebAppRuntimeLightweightStateResponse,
  buildWebAppRuntimeProductMode,
  buildWebAppRuntimeRecallQueryFromSnapshot,
  buildWebAppRuntimeUiSurfaceHints,
  isWebAppRuntimeCanonicalSessionPlaneRoute,
  isWebAppRuntimeFullDetailRequested,
  type WebAppRuntimeLightweightState,
} from './web-app-runtime-route/WebAppRuntimeRouteHelpers.js';

type WriteJson = (res: http.ServerResponse, body: unknown, statusCode?: number) => void;
type ReadJsonBody = (req: http.IncomingMessage) => Promise<Record<string, unknown>>;
type BuildSnapshot = (sessionId: string) => Promise<Record<string, unknown>>;
type BuildStatusSnapshot = (sessionId: string) => Promise<Record<string, unknown>>;
type BuildMetricsSnapshot = (sessionId: string) => Promise<Record<string, unknown>>;
type ExecuteLearningAction = (input: {
  candidateId: string;
  actionId: 'approve' | 'reject' | 'promote' | 'forget' | 'promoteProcedure' | 'promoteSkill';
  approvalId?: string | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
}) => Promise<Record<string, unknown> | null> | Record<string, unknown> | null;
type SearchLayeredMemory = (input: {
  sessionId: string;
  query: string;
  limit?: number;
}) => Promise<Record<string, unknown> | null>;
type ReadLayeredMemoryProcedures = (sessionId: string) => Promise<Record<string, unknown> | null>;
type ProcessChatSend = (body: Record<string, unknown>) => Promise<{
  sessionId: string;
  taskId: string | null;
  snapshot: Record<string, unknown>;
  resourceImpact?: TaskResourceImpact | null;
  modeEscalation?: ModeEscalationSnapshot | null;
}>;
type ResolveSessionId = (url: URL) => string;
type ResolveSessionIdFromPermission = (permission: PermissionRequest, requestedSessionId: string) => Promise<string>;
type ResolveSessionIdFromTask = (task: Record<string, unknown>, requestedSessionId: string) => string;
type CreateWebContext = (sessionId: string) => unknown;
type OpenEventStream = (req: http.IncomingMessage, res: http.ServerResponse, sessionId: string) => void;
type GetComposerCatalog = () => {
  getCatalog: (chatId: string | null) => Promise<Record<string, unknown>>;
};

export type WebAppRuntimeRouteDeps = {
  auth: ZavorthControlAuthService;
  accessReadiness: RuntimeAccessReadinessService;
  accessManifest: RuntimeAccessManifestService;
  installJourney: RuntimeInstallJourneyService;
  bootstrapRepair?: Pick<RuntimeBootstrapRepairService, 'repairLive'> | null;
  startupService?: Pick<RuntimeStartupService, 'startAndWait'> | null;
  officialRemoteAccess: Pick<RuntimeOfficialRemoteAccessService, 'inspect' | 'runAction'>;
  remoteAccess: Pick<RuntimeRemoteAccessService, 'inspect'>;
  surfaceConsistency: SharedSurfaceConsistencyService;
  consoleAssets: WebConsoleAssetService;
  runtime: SharedSurfaceRuntime;
  realtime: WebRealtimeService;
  gatewayRuntime?: ZavorthGatewayRuntimeService | null;
  agentGateway?: Pick<ZavorthAgentGateway, 'buildSnapshot' | 'approve' | 'reject' | 'handle'> & Partial<Pick<ZavorthAgentGateway, 'resolveApprovalIntent' | 'steer' | 'queryRuns' | 'cancelRun'>> | null;
  runtimeGateway: ZavorthGatewayService | null;
  runtimeSessionTools: ZavorthSessionToolsService | null;
  sessionTools: ZavorthSessionToolsService | null;
  runtimeGatewaySessionTools: Pick<
    GatewaySessionToolsService,
    'buildDescriptors' | 'listSessions' | 'listSessionsSummary' | 'readHistory' | 'readHistoryFast' | 'spawnSession'
  > | null;
  buildMemoryPlaneSnapshot: BuildSnapshot;
  buildLayeredMemoryStatus: BuildStatusSnapshot;
  buildLearningPlaneStatus: BuildStatusSnapshot;
  buildLearningPlaneSnapshot: BuildSnapshot;
  buildLearningPlaneMetrics: BuildMetricsSnapshot;
  executeLearningAction: ExecuteLearningAction;
  searchLayeredMemory: SearchLayeredMemory;
  readLayeredMemoryProcedures: ReadLayeredMemoryProcedures;
  readLayeredMemoryMetrics: BuildMetricsSnapshot;
  hybridMemory?: Pick<HybridMemoryService, 'previewRecall' | 'listSources'> | null;
  buildOpsQuality: BuildMetricsSnapshot;
  buildSessionPlaneSnapshot: BuildSnapshot;
  buildSessionPlaneStatusSummary: BuildSnapshot;
  processChatSend: ProcessChatSend;
  resolveSessionId: ResolveSessionId;
  resolveSessionIdFromPermission: ResolveSessionIdFromPermission;
  resolveSessionIdFromTask: ResolveSessionIdFromTask;
  createWebContext: CreateWebContext;
  openEventStream: OpenEventStream;
  writeJson: WriteJson;
  readJsonBody: ReadJsonBody;
  getComposerCatalog: GetComposerCatalog;
  publicApi?: CanonicalPublicApiService | null;
  getGatewaySessionTools: () => GatewaySessionToolsService;
  gatewaySessionReadModel?: Pick<
    GatewaySessionReadModelService,
    'buildSnapshot' | 'listSessions' | 'listSessionsSummary' | 'patchSessionMetadata' | 'readSessionMetadata'
  > | null;
  permissionAuditService?: Pick<
    PermissionService,
    'listRequests' | 'getRequest' | 'approveRequest' | 'rejectRequest' | 'runPostApprovalEffects'
  > | null;
  capabilityLifecycle?: Pick<
    CapabilityLifecycleService,
    'buildSnapshot'
    | 'buildProductModeSnapshot'
    | 'getManifest'
    | 'buildApprovalRequest'
    | 'registerCapabilityDemand'
    | 'enableCapability'
    | 'disableCapability'
    | 'markCapabilityState'
    | 'registerCapabilityUsage'
    | 'setProductMode'
  > | null;
  selfModification?: Pick<
    SelfModificationCommandService,
    'createPreview' | 'createGoalPreview' | 'applyPreview' | 'rollbackChangeSet'
  > | null;
  mutationPlane?: Pick<
    ZavorthMutationPlaneService,
    'createPlan' | 'listPlans' | 'readPlan' | 'approvePlan' | 'attachApproval' | 'markApplied' | 'markBlocked'
  > | null;
  trustDecision?: Pick<TrustDecisionService, 'evaluate'> | null;
  desktopResources?: Pick<DesktopResourcePlaneService, 'inspectLive' | 'readLatest' | 'renderReport'> | null;
  companions?: Pick<
    CompanionControlService,
    'buildSnapshot' | 'inspectCompanion' | 'executeAction' | 'renderSnapshot' | 'renderCompanion' | 'renderActionResult'
  > | null;
  workspaceOptimizer?: Pick<
    CompanionWorkspaceOptimizerService,
    'buildLoadProfile' | 'previewOptimization' | 'applyOptimization' | 'renderLoadProfile' | 'renderPreview' | 'renderApplyResult'
  > | null;
  taskResourcePlanner?: Pick<
    TaskResourcePlannerService,
    'planCapabilityEnable' | 'renderImpactSummary' | 'toMutationResourceImpact'
  > | null;
  modeEscalation?: Pick<
    ModeEscalationService,
    'buildSnapshot' | 'resolveRequest'
  > | null;
  sessionV2?: Pick<
    SessionV2Service,
    'createSession' | 'listSessions' | 'getSession' | 'writeSession' | 'killSession' | 'listRecordings' | 'getRecording' | 'queryMemory'
  > | null;
  experimentalSessionV2?: Pick<
    SessionV2Service,
    'createSession' | 'listSessions' | 'getSession' | 'writeSession' | 'killSession' | 'listRecordings' | 'getRecording' | 'queryMemory'
  > | null;
  zavorthEnsemble?: Pick<
    ZavorthEnsembleService,
    'launchSwarm' | 'launchOfficialSwarm' | 'launchOfficialSwarmAsync' | 'listSwarms' | 'getSwarm' | 'cancelSwarm' | 'listRoleLibrary' | 'upsertRoleLibraryEntry' | 'getSwarmReplay'
  > | null;
  swarmScalePlane?: Pick<
    SwarmScalePlaneRuntimeService,
    'launch' | 'resume' | 'configureRun' | 'listRuns' | 'getRun'
  > | null;
  experimentalZavorthEnsemble?: Pick<
    ZavorthEnsembleService,
    'launchSwarm' | 'launchOfficialSwarm' | 'launchOfficialSwarmAsync' | 'listSwarms' | 'getSwarm' | 'cancelSwarm' | 'listRoleLibrary' | 'upsertRoleLibraryEntry' | 'getSwarmReplay'
  > | null;
  watchMode?: Pick<
    ComputerUseWatchModeService,
    'buildSnapshot'
    | 'listRuns'
    | 'getRun'
    | 'getActiveRun'
    | 'startRun'
    | 'setStrictApprovalDefault'
    | 'allowApp'
    | 'allowSite'
    | 'previewMutation'
    | 'applyMutationPlan'
    | 'pauseRun'
    | 'resumeRun'
    | 'stopRun'
    | 'decideApproval'
    | 'resolveScreenshotPath'
  > | null;
  computerUseAgent?: {
    run(config: Record<string, unknown>): Promise<Record<string, unknown>>;
    stop(): void;
    getSnapshot(): Record<string, unknown>;
  } | null;
  engineeringCore?: Pick<
    EngineeringCoreService,
    'startRun' | 'listRuns' | 'getRun' | 'continueRun' | 'approveRun' | 'proposePatch' | 'applyPatch' | 'rollbackRun' | 'runCommand' | 'executeRun' | 'getReplay'
  > | null;
  systemOverlordControl?: Pick<
    SystemOverlordControlService,
    'buildSnapshot' | 'executeAction' | 'listApprovals' | 'decideApproval' | 'setKillSwitch' | 'cancelAction' | 'rollbackAction'
  > | null;
};

export class WebAppRuntimeRouteService {
  private readonly gatewayControl = new WebAppGatewayControlService();
  private readonly canonicalState = new WebAppRuntimeCanonicalStateService(this.gatewayControl);
  private readonly hostRoutes = new WebAppHostRouteService();
  private readonly interactionRoutes = new WebAppRuntimeInteractionRouteService();
  private readonly runtimeOperationsRoutes = new WebAppRuntimeOperationsRouteService();
  private readonly sessionCommands = new WebAppRuntimeSessionCommandService();
  private readonly sessionMutations = new WebAppRuntimeSessionMutationService();
  private readonly stateRoutes = new WebAppRuntimeStateRouteService();
  private readonly supervisionRoutes = new WebAppSupervisionRouteService();

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (await this.supervisionRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.stateRoutes.handleRequest(req, res, url, pathname, deps, this.buildStateRouteHelpers(deps))) {
      return true;
    }

    if (await this.runtimeOperationsRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.hostRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.interactionRoutes.handleRequest(req, res, url, pathname, deps, this.buildInteractionRouteHelpers(deps))) {
      return true;
    }

    if (
      await handleDesktopCanonicalApiRoutes(req, res, url, {
        dataDir: path.resolve(process.cwd(), 'data'),
        workspaceRoot: process.cwd(),
        readJsonBody: deps.readJsonBody,
        writeJson: deps.writeJson,
      })
    ) {
      return true;
    }

    // Legacy runtime routes (marketplace toolsets/locks, external agents,
    // whatsapp pairing, studio media, trajectory) live in WebAppRouteRuntime.
    // Delegating last keeps every consolidated handler above authoritative;
    // only routes they do not claim fall through to the runtime table.
    if (
      await handleRuntimeRoutes(
        this.stateRoutes,
        req,
        res,
        url,
        pathname,
        deps,
        this.buildStateRouteHelpers(deps),
      )
    ) {
      return true;
    }

    return false;
  }

  public buildSessionContext(
    sessionId: string,
    deps: WebAppRuntimeRouteDeps,
  ): GatewayCanonicalSessionContext {
    return this.canonicalState.buildSessionContext(sessionId, deps);
  }

  public async buildCanonicalSessionBundle(
    sessionId: string,
    deps: WebAppRuntimeRouteDeps,
    options: {
      includeSessionsList?: boolean;
      historyMode?: 'none' | 'fast' | 'full';
      includeGateway?: boolean;
    } = {},
  ): Promise<GatewayCanonicalSessionBundle> {
    return this.canonicalState.buildCanonicalSessionBundle(sessionId, deps, options);
  }

  public async buildCanonicalStatePayload(
    sessionId: string,
    deps: WebAppRuntimeRouteDeps,
    options: {
      includeSessionsList?: boolean;
      historyMode?: 'none' | 'fast' | 'full';
      sessionPlaneMode?: 'none' | 'summary' | 'full';
      snapshotMode?: 'cached' | 'resolved';
      includeMemoryRecall?: boolean;
      includeGateway?: boolean;
      includeApprovalPlane?: boolean;
      includeCapabilityPlane?: boolean;
      includeArtifactPlane?: boolean;
      includeSelfmodPlane?: boolean;
      includeResourcePlane?: boolean;
      includeCompanionPlane?: boolean;
      includeModeEscalation?: boolean;
    } = {},
  ): Promise<GatewayCanonicalStatePayload> {
    return this.canonicalState.buildCanonicalStatePayload(sessionId, deps, options);
  }

  public getGatewayControl(): WebAppGatewayControlService {
    return this.gatewayControl;
  }

  public async readDesktopResources(
    deps: WebAppRuntimeRouteDeps,
    options: {
      preferCachedWithinMs?: number;
    } = {},
  ): Promise<Record<string, unknown> | null> {
    return this.runtimeOperationsRoutes.readDesktopResources(deps, options);
  }

  private buildStateRouteHelpers(
    deps: WebAppRuntimeRouteDeps,
  ): WebAppRuntimeStateRouteHelpers {
    return {
      buildSessionContext: (sessionId) => this.buildSessionContext(sessionId, deps),
      isFullDetailRequested: (url) => isWebAppRuntimeFullDetailRequested(url),
      previewGatewayMemoryRecall: (input) => this.gatewayControl.previewGatewayMemoryRecall(input, deps),
      listGatewayMemorySources: (input) => this.gatewayControl.listGatewayMemorySources(input, deps),
      buildRecallQueryFromSnapshot: (snapshot) => buildWebAppRuntimeRecallQueryFromSnapshot(snapshot),
      buildLightweightStateResponse: (state) => buildWebAppRuntimeLightweightStateResponse(state as unknown as WebAppRuntimeLightweightState),
      buildProductMode: () => buildWebAppRuntimeProductMode(deps),
      buildUiSurfaceHints: (productMode, input) => buildWebAppRuntimeUiSurfaceHints(productMode as unknown as GatewayCanonicalStatePayload['productMode'], input),
      buildCanonicalStatePayload: (sessionId, options) => this.buildCanonicalStatePayload(sessionId, deps, options as unknown as Parameters<typeof this.buildCanonicalStatePayload>[2]),
      isCanonicalSessionPlaneRoute: (pathname) => isWebAppRuntimeCanonicalSessionPlaneRoute(pathname),
    };
  }

  private buildSessionMutationHelpers(
    deps: WebAppRuntimeRouteDeps,
  ): WebAppRuntimeSessionMutationHelpers {
    return {
      buildCanonicalStatePayload: (sessionId, options) => this.buildCanonicalStatePayload(sessionId, deps, options),
    };
  }

  private buildInteractionRouteHelpers(
    deps: WebAppRuntimeRouteDeps,
  ): WebAppRuntimeInteractionRouteHelpers {
    return {
      buildCanonicalSessionBundle: (sessionId, options) => this.buildCanonicalSessionBundle(sessionId, deps, options),
      handleChatSend: (req, res) => this.sessionMutations.handleChatSend(
        req,
        res,
        deps,
        this.buildSessionMutationHelpers(deps),
      ),
      handleSpawn: (req, res) => this.sessionMutations.handleSpawn(
        req,
        res,
        deps,
        this.buildSessionMutationHelpers(deps),
      ),
      handleCompact: (req, res) => this.sessionMutations.handleCompact(
        req,
        res,
        deps,
        this.buildSessionMutationHelpers(deps),
      ),
      handleSessionCommand: (req, res, command) => this.sessionCommands.handleCommand(
        req,
        res,
        command,
        deps,
        this.buildSessionMutationHelpers(deps),
      ),
    };
  }

  public async patchCanonicalSession(
    input: {
      sessionId: string;
      label?: string | null;
      workspaceHint?: string | null;
      pinned?: boolean;
      modelProfile?: string | null;
    },
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    const sessionId = String(input.sessionId || '').trim();
    if (!sessionId) {
      throw new Error('sessionId required para session.patch.');
    }
    if (!deps.gatewaySessionReadModel) {
      throw new Error('Gateway session read model unavailable.');
    }

    const metadata = deps.gatewaySessionReadModel.patchSessionMetadata({
      userId: deps.runtime.webUserId,
      platform: 'web',
      sessionId,
      chatId: deps.realtime.getChatId(sessionId),
      sourceUserId: sessionId,
      label: input.label,
      workspaceHint: input.workspaceHint,
      pinned: input.pinned,
      modelProfile: input.modelProfile,
    });
    await deps.realtime.captureBaseline(sessionId);
    const payload = await this.buildCanonicalStatePayload(sessionId, deps, {
      includeSessionsList: true,
      historyMode: 'full',
      sessionPlaneMode: 'full',
      snapshotMode: 'resolved',
      includeGateway: false,
    });
    return {
      ok: true,
      sessionId,
      metadata,
      ...payload,
    };
  }

  public async getProductMode(
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.runtimeOperationsRoutes.getProductMode(deps);
  }

  public async setProductMode(
    input: {
      mode: string;
      requestedBy?: string | null;
    },
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.runtimeOperationsRoutes.setProductMode(input, deps);
  }

  public async getModeEscalation(
    sessionId: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.runtimeOperationsRoutes.getModeEscalation(sessionId, deps);
  }

  public async resolveModeEscalation(
    input: {
      requestId: string;
      decision: 'approve' | 'reject';
      scope?: string | null;
      requestedBy?: string | null;
    },
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.runtimeOperationsRoutes.resolveModeEscalation(input, deps);
  }

  public async executeCanonicalChatSend(
    body: Record<string, unknown>,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.sessionMutations.executeCanonicalChatSend(body, deps, this.buildSessionMutationHelpers(deps));
  }

  public async executeCanonicalSpawn(
    body: Record<string, unknown>,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<Record<string, unknown>> {
    return this.sessionMutations.executeCanonicalSpawn(body, deps, this.buildSessionMutationHelpers(deps));
  }

}
