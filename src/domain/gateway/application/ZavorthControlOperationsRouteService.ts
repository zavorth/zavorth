import * as http from 'http';
import {
  ZavorthControlOperationsNodeRouteService,
  type ZavorthControlOperationsNodeRouteDeps,
} from './ZavorthControlOperationsNodeRouteService.js';
import {
  ZavorthControlOperationsIntegrationRouteService,
  type ZavorthControlOperationsIntegrationRouteDeps,
} from '../../ecosystem/application/ZavorthControlOperationsIntegrationRouteService.js';
import {
  ZavorthControlOperationsPlaneRouteService,
  type ZavorthControlOperationsPlaneRouteDeps,
} from './ZavorthControlOperationsPlaneRouteService.js';
import {
  ZavorthControlOperationsRuntimeRouteService,
  type ZavorthControlOperationsRuntimeRouteDeps,
} from './ZavorthControlOperationsRuntimeRouteService.js';
import {
  ZavorthControlOperationsSnapshotRouteService,
  type ZavorthControlOperationsSnapshotRouteDeps,
} from '../../workspace/application/ZavorthControlOperationsSnapshotRouteService.js';
import {
  ZavorthControlOperationsActionRouteService,
  type ZavorthControlOperationsActionRouteDeps,
} from './ZavorthControlOperationsActionRouteService.js';
import { PluginOsHttpApiService } from '../../ecosystem/application/PluginOsHttpApiService.js';
import { SkillRegistryOpsHttpApiService } from '../../ecosystem/application/SkillRegistryOpsHttpApiService.js';





type WriteJson = (res: http.ServerResponse, body: unknown, statusCode?: number) => void;
type ReadJsonBody = (req: http.IncomingMessage) => Promise<Record<string, unknown>>;
// Dynamic service bag: route handlers access operations services by key.
type RouteCompatPayload = {
  [key: string]: unknown;
  status?: unknown;
  summary?: Record<string, unknown>;
  narrative?: Record<string, unknown>;
  cards?: Array<Record<string, unknown>>;
  actions?: Array<Record<string, unknown>>;
  entries?: Array<Record<string, unknown>>;
  generatedAt?: unknown;
  workspaceRoot?: unknown;
};

type SnapshotReader = {
  readSnapshot: () => Promise<RouteCompatPayload>;
};

type SnapshotBuilder = {
  buildSnapshot(input?: RouteCompatPayload): RouteCompatPayload;
};

type AsyncPipelineBuilder = {
  buildSnapshot(workspaceHint?: string | null): Promise<RouteCompatPayload>;
  buildExecutionPlan(input: { workspace: string; event: string }): Promise<RouteCompatPayload[]>;
  runEvent(input: { workspace: string; event: string; dryRun?: boolean }): Promise<RouteCompatPayload>;
};

type AsyncSnapshotBuilder = {
  buildSnapshot: (input?: RouteCompatPayload) => Promise<RouteCompatPayload>;
};

type OperationsReportBuilder = {
  buildSnapshot: (
    referenceDate?: Date,
    overviewReaders?: {
      readOperationalOverviewSnapshot?: () => Promise<RouteCompatPayload>;
      readTrustOverviewSnapshot?: () => Promise<RouteCompatPayload>;
      readProductOverviewSnapshot?: () => Promise<RouteCompatPayload>;
    },
  ) => Promise<RouteCompatPayload>;
};

type HydratedGatewayBuilder = {
  buildHydratedSnapshot(input: RouteCompatPayload): Promise<{ controlPlane?: unknown; domains?: unknown }>;
};

type ManifestBuilder = {
  buildManifest(): Promise<RouteCompatPayload>;
};

type TransportActionExecutor = {
  execute: (input: RouteCompatPayload) => Promise<RouteCompatPayload>;
};

type PlatformCatalogSyncExecutor = {
  sync: () => Promise<RouteCompatPayload>;
};

type PlatformPublisherExecutor = {
  publishDetailed: (input: {
    packagePath: string;
    authToken: string;
    signLocal: boolean;
  }) => Promise<RouteCompatPayload>;
};

type MaybeAsyncActionExecutor = {
  execute: (input: RouteCompatPayload) => RouteCompatPayload | Promise<RouteCompatPayload>;
};

type RemoteTransportDoctorLike = {
  run(input?: { selectedId?: string | null }): Promise<RouteCompatPayload>;
  readLastReport?(input?: { selectedId?: string | null }): RouteCompatPayload;
};

type RemoteTransportActionPlaneLike = {
  execute: (input: RouteCompatPayload) => Promise<RouteCompatPayload>;
  readHistory?: (input?: { transportId?: string | null; limit?: number | null }) => RouteCompatPayload;
};

type OperationsActionExecutor = {
  execute: (actionId: string) => RouteCompatPayload;
};

type NodeMeshLike = {
  buildSnapshot(input?: { selectedNodeId?: string | null }): RouteCompatPayload;
};

type NodeInvokeLike = {
  invoke(input: RouteCompatPayload): RouteCompatPayload;
};

type NodePairingLike = {
  createPairingDraft(input?: RouteCompatPayload): RouteCompatPayload;
  approvePairing(nodeId: string, input?: RouteCompatPayload): RouteCompatPayload;
  revokePairing(nodeId: string, reason: string | null): RouteCompatPayload;
};

type NodeHeartbeatLike = Pick<import('../../../application/services/NodeHeartbeatService.js').NodeHeartbeatService, 'claimPairing' | 'receiveHeartbeat'>;

type IntegrationHubLike = Pick<import('../../ecosystem/application/IntegrationHubService.js').IntegrationHubService, 'buildCatalogSnapshot' | 'executeGuidedAction'>;

type ZavorthControlAuthLike = {
  validate: (token: string | null) => boolean;
};

type ZavorthControlAuthorizationDeps = {
  authService: ZavorthControlAuthLike;
  isLoopbackAddress: (remoteAddress: string | undefined) => boolean;
  resolveZavorthControlToken: (req: http.IncomingMessage) => string | null;
};

export type ZavorthControlOperationsRouteDeps = {
  pluginOsApi?: PluginOsHttpApiService;
  skillRegistryApi?: SkillRegistryOpsHttpApiService;
  auth: ZavorthControlAuthorizationDeps;
  continuityUserId: string | null;
  operationsHealth: SnapshotReader;
  operationsCockpit: SnapshotReader;
  operatorBrief: SnapshotReader;
  productObservability: AsyncSnapshotBuilder;
  accessManifest: ManifestBuilder;
  capabilityCatalog: SnapshotBuilder;
  gateway: HydratedGatewayBuilder;
  sessionTools: SnapshotBuilder;
  sessionPlane: AsyncSnapshotBuilder;
  toolSurface: SnapshotBuilder;
  remoteTransports: SnapshotBuilder;
  remoteTransportActions: RemoteTransportActionPlaneLike;
  remoteTransportDoctor: RemoteTransportDoctorLike;
  pluginRegistry: SnapshotBuilder;
  pluginActions: TransportActionExecutor;
  platformRegistry: SnapshotBuilder;
  platformActions: TransportActionExecutor;
  platformCatalogSync: PlatformCatalogSyncExecutor;
  platformPublisher: PlatformPublisherExecutor;
  hookPlane: SnapshotBuilder;
  hookPipeline: AsyncPipelineBuilder;
  workspaceExtensions: SnapshotBuilder;
  runtimeModes: SnapshotBuilder;
  securityMesh: SnapshotBuilder;
  channelMesh: SnapshotBuilder;
  channelActions: MaybeAsyncActionExecutor;
  nodeMesh: NodeMeshLike;
  nodeInvoke: NodeInvokeLike;
  nodePairing: NodePairingLike;
  nodeHeartbeat: NodeHeartbeatLike;
  teamCatalog: SnapshotBuilder;
  integrationHub: IntegrationHubLike;
  operationsReport: OperationsReportBuilder;
  operationsActions: OperationsActionExecutor;
  readOperationsOverviewSnapshot: () => Promise<RouteCompatPayload>;
  readOperationsTrustOverviewSnapshot: () => Promise<RouteCompatPayload>;
  readOperationsProductOverviewSnapshot: () => Promise<RouteCompatPayload>;
  readOperationsControlPlaneCatalogSnapshot: () => Promise<RouteCompatPayload>;
  readOperationsContinuitySnapshot: () => RouteCompatPayload;
  readOperationsMemoryPlaneSnapshot: () => Promise<RouteCompatPayload>;
  readOperationsReplaySnapshot: () => RouteCompatPayload;
  readOperationsLifecycleSnapshot: () => RouteCompatPayload;
  readOperationsHandoffSnapshot: () => RouteCompatPayload;
  writeJson: WriteJson;
  readJsonBody: ReadJsonBody;
};

export class ZavorthControlOperationsRouteService {
  private readonly actionRoutes = new ZavorthControlOperationsActionRouteService();
  private readonly integrationRoutes = new ZavorthControlOperationsIntegrationRouteService();
  private readonly nodeRoutes = new ZavorthControlOperationsNodeRouteService();
  private readonly planeRoutes = new ZavorthControlOperationsPlaneRouteService();
  private readonly runtimeRoutes = new ZavorthControlOperationsRuntimeRouteService();
  private readonly snapshotRoutes = new ZavorthControlOperationsSnapshotRouteService();
  private readonly fallbackPluginOsApi = new PluginOsHttpApiService();
  private readonly fallbackSkillRegistryApi = new SkillRegistryOpsHttpApiService();

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: ZavorthControlOperationsRouteDeps,
  ): Promise<boolean> {
    // Live Plugin OS plane (sibling to /api/operations/plugins skill plane).
    if (pathname.startsWith('/api/plugin-os')) {
      return (deps.pluginOsApi || this.fallbackPluginOsApi).handleRequest(req, res, url, pathname, {
        writeJson: deps.writeJson,
        readJsonBody: deps.readJsonBody,
        workspaceRoot: process.cwd(),
      });
    }

    // Skill registry ops (sign / verify / export / publish-plan) for Control + Desktop UI.
    if (pathname.startsWith('/api/skill-registry')) {
      return (deps.skillRegistryApi || this.fallbackSkillRegistryApi).handleRequest(req, res, url, pathname, {
        writeJson: deps.writeJson,
        readJsonBody: deps.readJsonBody,
        workspaceRoot: process.cwd(),
      });
    }

    if (!pathname.startsWith('/api/operations')) {
      return false;
    }

    if (
      await this.snapshotRoutes.handleRequest(
        req,
        res,
        url,
        pathname,
        this.buildSnapshotRouteDeps(deps),
      )
    ) {
      return true;
    }

    if (await this.runtimeRoutes.handleRequest(req, res, url, pathname, this.buildRuntimeRouteDeps(deps))) {
      return true;
    }

    if (
      await this.planeRoutes.handleRequest(
        req,
        res,
        url,
        pathname,
        this.buildPlaneRoutingDeps(deps),
      )
    ) {
      return true;
    }

    if (await this.nodeRoutes.handleRequest(req, res, url, pathname, this.buildNodeRouteDeps(deps))) {
      return true;
    }

    if (
      await this.integrationRoutes.handleRequest(
        req,
        res,
        url,
        pathname,
        this.buildIntegrationRouteDeps(deps),
      )
    ) {
      return true;
    }

    if (await this.actionRoutes.handleRequest(req, res, pathname, this.buildActionRouteDeps(deps))) {
      return true;
    }

    return false;
  }

  public async handleOperationsActionRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: ZavorthControlOperationsRouteDeps,
  ): Promise<void> {
    await this.actionRoutes.handleRequest(req, res, '/api/operations/actions', this.buildActionRouteDeps(deps));
  }

  private buildNodeRouteDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsNodeRouteDeps {
    return {
      continuityUserId: deps.continuityUserId,
      nodeMesh: deps.nodeMesh,
      nodeInvoke: deps.nodeInvoke,
      nodePairing: deps.nodePairing,
      nodeHeartbeat: deps.nodeHeartbeat,
      readJsonBody: deps.readJsonBody,
      writeJson: deps.writeJson,
      ensureAuthorized: (req, res, errorMessage, statusCode) =>
        this.ensureAuthorized(req, res, deps, errorMessage, statusCode),
    };
  }

  private buildIntegrationRouteDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsIntegrationRouteDeps {
    return {
      integrationHub: deps.integrationHub,
      readJsonBody: deps.readJsonBody,
      writeJson: deps.writeJson,
      ensureAuthorized: (req, res, errorMessage, statusCode) =>
        this.ensureAuthorized(req, res, deps, errorMessage, statusCode),
    };
  }

  private buildPlaneRoutingDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsPlaneRouteDeps {
    return {
      remoteTransports: deps.remoteTransports,
      remoteTransportActions: deps.remoteTransportActions,
      remoteTransportDoctor: deps.remoteTransportDoctor,
      pluginRegistry: deps.pluginRegistry,
      pluginActions: deps.pluginActions,
      platformRegistry: deps.platformRegistry,
      platformActions: deps.platformActions,
      platformCatalogSync: deps.platformCatalogSync,
      platformPublisher: deps.platformPublisher,
      hookPlane: deps.hookPlane,
      hookPipeline: deps.hookPipeline,
      workspaceExtensions: deps.workspaceExtensions,
      channelMesh: deps.channelMesh,
      channelActions: deps.channelActions,
      workspaceRoot: process.cwd(),
      readJsonBody: deps.readJsonBody,
      writeJson: deps.writeJson,
    };
  }

  private buildRuntimeRouteDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsRuntimeRouteDeps {
    return {
      continuityUserId: deps.continuityUserId,
      gateway: deps.gateway,
      sessionTools: deps.sessionTools,
      sessionPlane: deps.sessionPlane,
      toolSurface: deps.toolSurface,
      writeJson: deps.writeJson,
    };
  }

  private buildSnapshotRouteDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsSnapshotRouteDeps {
    return {
      operationsHealth: deps.operationsHealth,
      operationsCockpit: deps.operationsCockpit,
      operatorBrief: deps.operatorBrief,
      productObservability: deps.productObservability,
      accessManifest: deps.accessManifest,
      capabilityCatalog: deps.capabilityCatalog,
      hookPlane: deps.hookPlane,
      runtimeModes: deps.runtimeModes,
      securityMesh: deps.securityMesh,
      teamCatalog: deps.teamCatalog,
      operationsReport: deps.operationsReport,
      readOperationsOverviewSnapshot: deps.readOperationsOverviewSnapshot,
      readOperationsTrustOverviewSnapshot: deps.readOperationsTrustOverviewSnapshot,
      readOperationsProductOverviewSnapshot: deps.readOperationsProductOverviewSnapshot,
      readOperationsControlPlaneCatalogSnapshot: deps.readOperationsControlPlaneCatalogSnapshot,
      readOperationsContinuitySnapshot: deps.readOperationsContinuitySnapshot,
      readOperationsMemoryPlaneSnapshot: deps.readOperationsMemoryPlaneSnapshot,
      readOperationsReplaySnapshot: deps.readOperationsReplaySnapshot,
      readOperationsLifecycleSnapshot: deps.readOperationsLifecycleSnapshot,
      readOperationsHandoffSnapshot: deps.readOperationsHandoffSnapshot,
      writeJson: deps.writeJson,
    };
  }

  private buildActionRouteDeps(
    deps: ZavorthControlOperationsRouteDeps,
  ): ZavorthControlOperationsActionRouteDeps {
    return {
      operationsActions: deps.operationsActions,
      readJsonBody: deps.readJsonBody,
      writeJson: deps.writeJson,
      ensureAuthorized: (req, res, errorMessage, statusCode) =>
        this.ensureAuthorized(req, res, deps, errorMessage, statusCode),
    };
  }

  private ensureAuthorized(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: ZavorthControlOperationsRouteDeps,
    errorMessage: string,
    statusCode: number,
  ): boolean {
    const authorized =
      deps.auth.isLoopbackAddress(req.socket.remoteAddress) ||
      deps.auth.authService.validate(deps.auth.resolveZavorthControlToken(req));
    if (authorized) {
      return true;
    }

    deps.writeJson(res, { ok: false, error: errorMessage }, statusCode);
    return false;
  }
}

