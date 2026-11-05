import { ZavorthHookPlaneService } from '../../../application/services/ZavorthHookPlaneService.js';
import { DomainRegistry, type DomainRegistrySnapshot, type DomainRegistrySummarySnapshot } from '../../../bootstrap/DomainRegistry.js';
import { ArtifactsFacade } from '../../execution/ArtifactsFacade.js';
import { ChannelsFacade } from '../../channels/ChannelsFacade.js';
import { ExecutionFacade } from '../../execution/ExecutionFacade.js';
import { GatewayFacade } from '../../channels/GatewayFacade.js';
import { MemoryFacade } from '../../memory/MemoryFacade.js';
import { NodesFacade } from '../../nodes/NodesFacade.js';
import { OpsFacade } from '../../execution/infrastructure/ops/OpsFacade.js';
import type {
  OperationsHealthPort,
  OperationsHealthSnapshotPort,
} from '../../execution/infrastructure/ops/OpsDomainTypes.js';
import { PlatformFacade } from '../../ecosystem/PlatformFacade.js';
import { ProvidersFacade } from '../../providers/ProvidersFacade.js';
import { SecurityFacade } from '../../security/SecurityFacade.js';
import { SessionsFacade } from '../../execution/SessionsFacade.js';
import { TransportsFacade } from '../../channels/TransportsFacade.js';
import { ArtifactPipelineService } from '../../workspace/application/ArtifactPipelineService.js';
import { PlatformCapabilityService } from '../../ecosystem/application/PlatformCapabilityService.js';
import { ZavorthCapabilityCatalogService } from '../../ecosystem/application/ZavorthCapabilityCatalogService.js';
import { ZavorthChannelMeshService } from '../../channels/application/services/ZavorthChannelMeshService.js';
import {
  GatewayChannelRegistryService,
  type GatewayChannelRegistryEntry,
} from '../../channels/infrastructure/gateway/GatewayChannelRegistryService.js';

import { ZavorthMemoryPlaneService } from '../../memory/application/ZavorthMemoryPlaneService.js';
import { ZavorthNodeMeshService } from '../../../application/services/ZavorthNodeMeshService.js';
import { ZavorthPluginRegistryService } from '../../ecosystem/application/ZavorthPluginRegistryService.js';
import { ZavorthPlatformRegistryService } from '../../platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import { ZavorthRemoteTransportService } from '../../../application/services/ZavorthRemoteTransportService.js';
import { ZavorthSecurityMeshService } from '../../security/application/ZavorthSecurityMeshService.js';
import { ZavorthRuntimeModesService } from '../../infrastructure/application/ZavorthRuntimeModesService.js';
import { ZavorthSessionPlaneService } from '../../sessions/application/ZavorthSessionPlaneService.js';
import { ZavorthSessionToolsService } from '../../surface/infrastructure/session/ZavorthSessionToolsService.js';
import { ZavorthTeamCatalogService } from '../../ecosystem/application/ZavorthTeamCatalogService.js';
import { ZavorthToolSurfaceService } from '../../surface/application/ZavorthToolSurfaceService.js';
import { ProviderControlPlaneService } from '../../providers/application/services/ProviderControlPlaneService.js';
import {
  OperationsHealthService,
  type OperationsHealthSnapshot,
} from '../../observability/application/OperationsHealthService.js';
import { ZavorthProactivePermissionService } from '../../execution/application/ZavorthProactivePermissionService.js';
import { GoalLoopStatusProjectionService, type GoalLoopStatusProjection } from '../../execution/application/GoalLoopStatusProjectionService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

type ZavorthGatewayRuntime = {
  now?: () => Date;
  capabilityCatalogService?: Pick<ZavorthCapabilityCatalogService, 'buildSnapshot'>;
  channelMeshService?: Pick<ZavorthChannelMeshService, 'buildSnapshot'>;
  memoryPlaneService?: Pick<ZavorthMemoryPlaneService, 'buildSnapshotFast'> & Partial<Pick<ZavorthMemoryPlaneService, 'buildSnapshot'>>;
  runtimeModesService?: Pick<ZavorthRuntimeModesService, 'buildSnapshot'>;
  securityMeshService?: Pick<ZavorthSecurityMeshService, 'buildSnapshot'>;
  teamCatalogService?: Pick<ZavorthTeamCatalogService, 'buildSnapshot'>;
  sessionPlaneService?: Pick<ZavorthSessionPlaneService, 'buildStatusSummaryFast'>;
  sessionToolsService?: ZavorthSessionToolsService;
  toolSurfaceService?: Pick<ZavorthToolSurfaceService, 'buildSnapshot'>;
  hookPlaneService?: Pick<ZavorthHookPlaneService, 'buildSnapshot'>;
  nodeMeshService?: Pick<ZavorthNodeMeshService, 'buildSnapshot'>;
  pluginRegistryService?: Pick<ZavorthPluginRegistryService, 'buildSnapshot'>;
  platformRegistryService?: Pick<ZavorthPlatformRegistryService, 'buildStatusSummarySnapshot'>;
  remoteTransportService?: Pick<ZavorthRemoteTransportService, 'buildSnapshot'>;
  operationsHealthService?: Pick<OperationsHealthService, 'readSnapshotFast'>;
  providerControlPlaneService?: Pick<
    ProviderControlPlaneService,
    'listProviders' | 'listProfiles' | 'getCurrentConversationalProvider' | 'getCurrentConversationalModel'
  >;
  artifactPipelineService?: Pick<ArtifactPipelineService, 'normalizeArtifacts' | 'buildManifest'>;
  platformCapabilityService?: Pick<PlatformCapabilityService, 'getCapabilities' | 'getSummary'>;
  channelRegistryService?: Pick<GatewayChannelRegistryService, 'listChannels'>;
  proactivePermissions?: ZavorthProactivePermissionService;
  goalLoopStatusService?: Pick<GoalLoopStatusProjectionService, 'buildSnapshot'>;
};

export type ZavorthGatewayControlPlaneSnapshot = {
  generatedAt: string;
  summary: {
    hooksRegistered: number;
    hooksCovered: number;
    runtimeModesReady: number;
    runtimeModesPartial: number;
    securityLevel: string;
    remoteTransportsReady: number;
    remoteAttention: number;
    remotePendingWork: number;
    toolFamilies: number;
  };
  hookPlane: ReturnType<ZavorthHookPlaneService['buildSnapshot']>;
  runtimeModes: Awaited<ReturnType<ZavorthRuntimeModesService['buildSnapshot']>>;
  securityMesh: Awaited<ReturnType<ZavorthSecurityMeshService['buildSnapshot']>>;
  remoteTransports: ReturnType<ZavorthRemoteTransportService['buildSnapshot']>;
  toolSurface: ReturnType<ZavorthToolSurfaceService['buildSnapshot']>;
  suggestedActions: Array<{
    id: string;
    label: string;
    command: string;
    severity: 'info' | 'warn';
    reason: string;
  }>;
  narrative: {
    headline: string;
    operatorSummary: string;
  };
};

export type ZavorthGatewaySnapshot = {
  generatedAt: string;
  summary: {
  channelsReady: number;
    channelsTotal: number;
    runtimeModesReady: number;
    securityPosture: string;
    memoryArtifacts: number;
    teams: number;
    integrationsReady: number;
    nodesPaired: number;
    remoteTransportsReady: number;
    sessionTargets: number;
    toolFamilies: number;
    plugins: number;
  };
  channels: GatewayChannelRegistryEntry[];
  channelMesh: ReturnType<ZavorthChannelMeshService['buildSnapshot']>;
  capabilities: ReturnType<ZavorthCapabilityCatalogService['buildSnapshot']>;
  memoryPlane: ReturnType<ZavorthMemoryPlaneService['buildSnapshotFast']>;
  runtimeModes: Awaited<ReturnType<ZavorthRuntimeModesService['buildSnapshot']>>;
  securityMesh: Awaited<ReturnType<ZavorthSecurityMeshService['buildSnapshot']>>;
  controlPlane: ZavorthGatewayControlPlaneSnapshot;
  domains: DomainRegistrySummarySnapshot;
  teams: ReturnType<ZavorthTeamCatalogService['buildSnapshot']>;
  sessionTools: ReturnType<ZavorthSessionToolsService['buildSnapshot']> | null;
  toolSurface: ReturnType<ZavorthToolSurfaceService['buildSnapshot']>;
  hookPlane: ReturnType<ZavorthHookPlaneService['buildSnapshot']>;
  nodeMesh: ReturnType<ZavorthNodeMeshService['buildSnapshot']>;
  pluginRegistry: ReturnType<ZavorthPluginRegistryService['buildSnapshot']>;
  remoteTransports: ReturnType<ZavorthRemoteTransportService['buildSnapshot']>;
  goalLoop: GoalLoopStatusProjection | null;
  narrative: {
    headline: string;
    operatorSummary: string;
  };
};

export type ZavorthGatewayShellSnapshot = {
  generatedAt: string;
  summary: ZavorthGatewaySnapshot['summary'];
  narrative: ZavorthGatewaySnapshot['narrative'];
  memoryPlane: Pick<ZavorthGatewaySnapshot['memoryPlane'], 'generatedAt' | 'summary' | 'narrative'>;
  controlPlane: Pick<ZavorthGatewayControlPlaneSnapshot, 'generatedAt' | 'summary' | 'narrative'>;
};

export class ZavorthGatewayService {
  private readonly now: () => Date;
  private readonly capabilityCatalog: Pick<ZavorthCapabilityCatalogService, 'buildSnapshot'>;
  private readonly channelMesh: Pick<ZavorthChannelMeshService, 'buildSnapshot'>;
  private readonly memoryPlane: Pick<ZavorthMemoryPlaneService, 'buildSnapshotFast'> & Partial<Pick<ZavorthMemoryPlaneService, 'buildSnapshot'>>;
  private readonly runtimeModes: Pick<ZavorthRuntimeModesService, 'buildSnapshot'>;
  private readonly securityMesh: Pick<ZavorthSecurityMeshService, 'buildSnapshot'>;
  private readonly teamCatalog: Pick<ZavorthTeamCatalogService, 'buildSnapshot'>;
  private readonly sessionPlane: Pick<ZavorthSessionPlaneService, 'buildStatusSummaryFast'> | null;
  private readonly sessionTools: ZavorthSessionToolsService;
  private readonly toolSurface: Pick<ZavorthToolSurfaceService, 'buildSnapshot'>;
  private readonly hookPlane: Pick<ZavorthHookPlaneService, 'buildSnapshot'>;
  private readonly nodeMesh: Pick<ZavorthNodeMeshService, 'buildSnapshot'>;
  private readonly pluginRegistry: Pick<ZavorthPluginRegistryService, 'buildSnapshot'>;
  private readonly platformRegistry: Pick<ZavorthPlatformRegistryService, 'buildStatusSummarySnapshot'> | null;
  private readonly remoteTransports: Pick<ZavorthRemoteTransportService, 'buildSnapshot'>;
  private readonly operationsHealth: Pick<OperationsHealthService, 'readSnapshotFast'> | null;
  private readonly providerControlPlane: Pick<
    ProviderControlPlaneService,
    'listProviders' | 'listProfiles' | 'getCurrentConversationalProvider' | 'getCurrentConversationalModel'
  > | null;
  private readonly artifactPipeline: Pick<ArtifactPipelineService, 'normalizeArtifacts' | 'buildManifest'>;
  private readonly platforms: Pick<PlatformCapabilityService, 'getCapabilities' | 'getSummary'>;
  private readonly channelRegistry: Pick<GatewayChannelRegistryService, 'listChannels'>;
  private readonly domains: DomainRegistry;
  public readonly proactivePermissions: ZavorthProactivePermissionService;
  private readonly goalLoopStatus: Pick<GoalLoopStatusProjectionService, 'buildSnapshot'> | null;

  constructor(runtime: ZavorthGatewayRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.capabilityCatalog = runtime.capabilityCatalogService || new ZavorthCapabilityCatalogService();
    this.channelMesh = runtime.channelMeshService || new ZavorthChannelMeshService();
    this.memoryPlane = runtime.memoryPlaneService || new ZavorthMemoryPlaneService();
    this.runtimeModes = runtime.runtimeModesService || new ZavorthRuntimeModesService();
    this.securityMesh = runtime.securityMeshService || new ZavorthSecurityMeshService({
      runtimeModesService: this.runtimeModes,
    });
    this.teamCatalog = runtime.teamCatalogService || new ZavorthTeamCatalogService();
    this.sessionPlane = runtime.sessionPlaneService || null;
    this.sessionTools = runtime.sessionToolsService || new ZavorthSessionToolsService();
    this.toolSurface =
      runtime.toolSurfaceService ||
      new ZavorthToolSurfaceService({
        sessionToolsService: this.sessionTools,
      });
    this.hookPlane = runtime.hookPlaneService || new ZavorthHookPlaneService();
    this.nodeMesh = runtime.nodeMeshService || new ZavorthNodeMeshService();
    this.pluginRegistry = runtime.pluginRegistryService || new ZavorthPluginRegistryService();
    this.platformRegistry = runtime.platformRegistryService || null;
    this.remoteTransports = runtime.remoteTransportService || new ZavorthRemoteTransportService();
    this.operationsHealth = runtime.operationsHealthService || null;
    this.providerControlPlane = runtime.providerControlPlaneService || null;
    this.artifactPipeline = runtime.artifactPipelineService || new ArtifactPipelineService();
    this.platforms = runtime.platformCapabilityService || new PlatformCapabilityService();
      this.channelRegistry =
        runtime.channelRegistryService ||
        new GatewayChannelRegistryService({
          platformCapabilityService: this.platforms,
        });
      this.proactivePermissions = runtime.proactivePermissions || new ZavorthProactivePermissionService();
      this.goalLoopStatus = runtime.goalLoopStatusService || null;

      this.domains = new DomainRegistry({
      now: this.now,
      gatewayFacade: new GatewayFacade({
        now: this.now,
        channelRegistryService: this.channelRegistry,
        sessionPlaneService: this.sessionPlane || undefined,
        memoryPlaneService: this.memoryPlane,
        remoteTransportService: this.remoteTransports,
      }),
      executionFacade: new ExecutionFacade({
        now: this.now,
        continuityLinked: true,
        approvalLinked: true,
      }),
      sessionsFacade: new SessionsFacade({
        now: this.now,
        sessionPlaneService: this.sessionPlane || undefined,
      }),
      memoryFacade: new MemoryFacade({
        now: this.now,
        memoryPlaneService: this.memoryPlane,
      }),
      artifactsFacade: new ArtifactsFacade({
        now: this.now,
        memoryPlaneService: this.memoryPlane,
        artifactPipelineService: this.artifactPipeline,
      }),
      platformFacade: new PlatformFacade({
        now: this.now,
        platformRegistryService: this.platformRegistry || undefined,
      }),
      channelsFacade: new ChannelsFacade({
        now: this.now,
        channelMeshService: this.channelMesh,
        channelRegistryService: this.channelRegistry,
      }),
      nodesFacade: new NodesFacade({
        now: this.now,
        nodeMeshService: this.nodeMesh,
      }),
      transportsFacade: new TransportsFacade({
        now: this.now,
        remoteTransportService: this.remoteTransports,
      }),
      securityFacade: new SecurityFacade({
        now: this.now,
        securityMeshService: this.securityMesh,
      }),
      opsFacade: new OpsFacade({
        now: this.now,
        operationsHealthService: this.operationsHealth
          ? this.mapOperationsHealthToOpsPort(this.operationsHealth)
          : undefined,
      }),
      providersFacade: new ProvidersFacade({
        now: this.now,
        providerControlPlaneService: this.providerControlPlane || undefined,
      }),
    });
    this.domains.primeAll();
  }

  private mapOperationsHealthToOpsPort(
    service: Pick<OperationsHealthService, 'readSnapshotFast'>
  ): OperationsHealthPort {
    return {
      readSnapshotFast: async (): Promise<OperationsHealthSnapshotPort> => {
        const snapshot: OperationsHealthSnapshot = await service.readSnapshotFast();
        return {
          sidecars: {
            AIGateway: snapshot.sidecars.AIGateway,
            ZavorthTerminal: snapshot.sidecars.ZavorthTerminal,
          },
          errors: { recent: snapshot.errors.recent },
          channels: snapshot.channels
            ? (Object.fromEntries(
                Object.entries(snapshot.channels).map(([key, value]) => [key, value ?? undefined])
              ) as OperationsHealthSnapshotPort['channels'])
            : undefined,
          security: { needsAttention: snapshot.security.needsAttention },
          storage: { freePercent: snapshot.storage.freePercent },
          publish: {
            available: snapshot.publish.available,
            publishedAt: snapshot.publish.publishedAt,
          },
          remoteTransportDoctor: snapshot.remoteTransportDoctor
            ? { summary: snapshot.remoteTransportDoctor.summary }
            : null,
          nodeMeshSmoke: snapshot.nodeMeshSmoke
            ? { status: snapshot.nodeMeshSmoke.status }
            : null,
        };
      },
    };
  }

  public buildDomainSummarySnapshot(): DomainRegistrySummarySnapshot {
    return this.domains.buildSummarySnapshot();
  }

  public async buildDomainSnapshot(): Promise<DomainRegistrySnapshot> {
    return this.domains.buildSnapshot();
  }

  public buildSnapshot(input?: {
    sessionId?: string | null;
    chatId?: string | null;
    userId?: string | null;
    workspaceHint?: string | null;
  }): Promise<ZavorthGatewaySnapshot> {
    return this.composeSnapshot(
      input,
      this.memoryPlane.buildSnapshotFast({
        userId: input?.userId || null,
        chatId: input?.chatId || null,
        sessionId: input?.sessionId || null,
      }),
    );
  }

  public async buildShellSnapshot(input?: {
    sessionId?: string | null;
    chatId?: string | null;
    userId?: string | null;
    workspaceHint?: string | null;
  }): Promise<ZavorthGatewayShellSnapshot> {
    const channels = this.channelRegistry.listChannels();
    const platformSummary = this.platforms.getSummary();
    const memoryPlane = this.memoryPlane.buildSnapshotFast({
      userId: input?.userId || null,
      chatId: input?.chatId || null,
      sessionId: input?.sessionId || null,
    });
    const runtimeModes = await this.runtimeModes.buildSnapshot();
    const nodeMesh = this.nodeMesh.buildSnapshot();
    const remoteTransports = this.remoteTransports.buildSnapshot();
    const hasSessionContext = Boolean(
      String(input?.sessionId || '').trim()
      && String(input?.chatId || '').trim()
      && String(input?.userId || '').trim(),
    );

    const summary: ZavorthGatewaySnapshot['summary'] = {
      channelsReady: channels.filter((entry) => entry.readiness === 'ready').length,
      channelsTotal: channels.length,
      runtimeModesReady: Number(runtimeModes.summary.ready || 0),
      securityPosture: 'summary',
      memoryArtifacts: Number(memoryPlane.summary.artifacts || 0),
      teams: 0,
      integrationsReady: platformSummary.ready.length,
      nodesPaired: Number(nodeMesh.summary.paired || 0),
      remoteTransportsReady: Number(remoteTransports.summary.ready || 0),
      sessionTargets: hasSessionContext ? 1 : 0,
      toolFamilies: hasSessionContext ? 1 : 0,
      plugins: 0,
    };

    const controlPlane: ZavorthGatewayShellSnapshot['controlPlane'] = {
      generatedAt: this.now().toISOString(),
      summary: {
        hooksRegistered: 0,
        hooksCovered: 0,
        runtimeModesReady: Number(runtimeModes.summary.ready || 0),
        runtimeModesPartial: Number(runtimeModes.summary.partial || 0),
        securityLevel: 'summary',
        remoteTransportsReady: Number(remoteTransports.summary.ready || 0),
        remoteAttention: Number(remoteTransports.summary.attentionRequired || 0),
        remotePendingWork: Number(remoteTransports.summary.pendingWork || 0),
        toolFamilies: hasSessionContext ? 1 : 0,
      },
      narrative: {
        headline: 'Control plane enxuto para o shell web do runtime.',
        operatorSummary: `${Number(runtimeModes.summary.ready || 0)} runtime(s) ready e ${Number(remoteTransports.summary.ready || 0)} transport(s) remote(s) ready no summary rapido.`,
      },
    };

    return {
      generatedAt: this.now().toISOString(),
      summary,
      narrative: {
        headline: 'Resumo rapido do Zavorth Gateway para o shell web.',
        operatorSummary: `${summary.channelsReady} channel(s) ready, ${summary.runtimeModesReady} runtime mode(s) ready and ${summary.memoryArtifacts} artifact(s) recent in the memory plane.`,
      },
      memoryPlane: {
        generatedAt: memoryPlane.generatedAt,
        summary: memoryPlane.summary,
        narrative: memoryPlane.narrative,
      },
      controlPlane,
    };
  }

  public async buildHydratedSnapshot(input?: {
    sessionId?: string | null;
    chatId?: string | null;
    userId?: string | null;
    workspaceHint?: string | null;
  }): Promise<ZavorthGatewaySnapshot> {
    const memoryPlane = this.memoryPlane.buildSnapshot
      ? await this.memoryPlane.buildSnapshot({
          userId: input?.userId || null,
          chatId: input?.chatId || null,
          sessionId: input?.sessionId || null,
        })
      : this.memoryPlane.buildSnapshotFast({
          userId: input?.userId || null,
          chatId: input?.chatId || null,
          sessionId: input?.sessionId || null,
        });

    return this.composeSnapshot(input, memoryPlane);
  }

  private async composeSnapshot(
    input: {
      sessionId?: string | null;
      chatId?: string | null;
      userId?: string | null;
      workspaceHint?: string | null;
    } | undefined,
    memoryPlane: ReturnType<ZavorthMemoryPlaneService['buildSnapshotFast']>,
  ): Promise<ZavorthGatewaySnapshot> {
    const channels = this.channelRegistry.listChannels();
    const channelMesh = this.channelMesh.buildSnapshot();
    const capabilities = this.capabilityCatalog.buildSnapshot();
    const runtimeModes = await this.runtimeModes.buildSnapshot();
    const securityMesh = await this.securityMesh.buildSnapshot();
    const hasSessionContext = Boolean(
      String(input?.sessionId || '').trim()
      && String(input?.chatId || '').trim()
      && String(input?.userId || '').trim(),
    );
    const sessionTools = hasSessionContext
      ? this.sessionTools.buildSnapshot({
          sessionId: String(input?.sessionId || '').trim(),
          chatId: String(input?.chatId || '').trim(),
          userId: String(input?.userId || '').trim(),
        })
      : null;
    const toolSurface = hasSessionContext
      ? this.toolSurface.buildSnapshot({
          sessionId: String(input?.sessionId || '').trim(),
          chatId: String(input?.chatId || '').trim(),
          userId: String(input?.userId || '').trim(),
        })
      : this.toolSurface.buildSnapshot();
    const effectiveWorkspace = String(
      input?.workspaceHint
      || sessionTools?.continuity?.focusTask?.workspace
      || sessionTools?.continuity?.currentSurfaceTask?.workspace
      || sessionTools?.continuity?.latestTelegramTask?.workspace
      || sessionTools?.continuity?.latestWebTask?.workspace
      || '',
    ).trim() || null;
    const teams = this.teamCatalog.buildSnapshot({ workspace: effectiveWorkspace });
    const hookPlane = this.hookPlane.buildSnapshot();
    const nodeMesh = this.nodeMesh.buildSnapshot();
    const pluginRegistry = this.pluginRegistry.buildSnapshot();
    const remoteTransports = this.remoteTransports.buildSnapshot();
    const goalLoop = this.goalLoopStatus ? this.safeBuildGoalLoopStatus() : null;
    const controlPlane = this.buildControlPlane({
      hookPlane,
      nodeMesh,
      runtimeModes,
      securityMesh,
      remoteTransports,
      toolSurface,
    });
    const domains = this.buildDomainSummarySnapshot();

    return {
      generatedAt: this.now().toISOString(),
      summary: {
        channelsReady: channels.filter((entry) => entry.readiness === 'ready').length,
        channelsTotal: channelMesh.summary.total,
        runtimeModesReady: runtimeModes.summary.ready,
        securityPosture: securityMesh.posture.level,
        memoryArtifacts: memoryPlane.summary.artifacts,
        teams: teams.summary.total,
        integrationsReady: capabilities.integrations.ready,
        nodesPaired: nodeMesh.summary.paired,
        remoteTransportsReady: remoteTransports.summary.ready,
        sessionTargets: sessionTools?.sessions.length || 0,
        toolFamilies: toolSurface.summary.families,
        plugins: pluginRegistry.summary.total,
      },
      channels,
      channelMesh,
      capabilities,
      memoryPlane,
      runtimeModes,
      securityMesh,
      controlPlane,
      domains,
      teams,
      sessionTools,
      toolSurface,
      hookPlane,
      nodeMesh,
      pluginRegistry,
      remoteTransports,
      goalLoop,
      narrative: {
        headline: 'Zavorth Gateway consolidates channels, sessions, tools, plugins, runtime, and remote transports into a single snapshot.',
        operatorSummary: hasSessionContext ? `${channels.filter((entry) => entry.readiness === 'ready').length} channel(s) ready, `
            + `${runtimeModes.summary.ready} runtime mode(s) ready and `
            + `posture ${securityMesh.posture.label.toLowerCase()}. `
            + `${memoryPlane.summary.artifacts} recent artifact(s) in the memory plane. `
            + `${sessionTools?.sessions.length || 0} visible session target(s) now. `
            + `${nodeMesh.summary.paired} node(s) paired and `
            + `${remoteTransports.summary.ready} remote transport(s) ready.`
            + this.buildNodeHostMaintenanceNarrative(nodeMesh)
            + (effectiveWorkspace ? ` Focused workspace: ${effectiveWorkspace}.` : '')
          : `${channelMesh.summary.ready} channel(s) ready, `
            + `${runtimeModes.summary.ready} runtime mode(s) ready, `
            + `${securityMesh.posture.label.toLowerCase()} in the security mesh, `
            + `${memoryPlane.summary.artifacts} recent artifact(s) in the memory plane, `
            + `${toolSurface.summary.families} tool family(ies) and `
            + `${pluginRegistry.summary.total} item(s) in the registry. `
            + `${nodeMesh.summary.total} visible node(s) in the mesh and `
            + `${remoteTransports.summary.total} remote transport(s) cataloged.`
            + this.buildNodeHostMaintenanceNarrative(nodeMesh),
      },
    };
  }

  private safeBuildGoalLoopStatus(): GoalLoopStatusProjection | null {
    try {
      return this.goalLoopStatus?.buildSnapshot() || null;
    } catch (error: unknown) {logger.warn('[Zavorth way] creation failed', error); return null; }
  }

  private buildControlPlane(input: {
    hookPlane: ReturnType<ZavorthHookPlaneService['buildSnapshot']>;
    nodeMesh: ReturnType<ZavorthNodeMeshService['buildSnapshot']>;
    runtimeModes: Awaited<ReturnType<ZavorthRuntimeModesService['buildSnapshot']>>;
    securityMesh: Awaited<ReturnType<ZavorthSecurityMeshService['buildSnapshot']>>;
    remoteTransports: ReturnType<ZavorthRemoteTransportService['buildSnapshot']>;
    toolSurface: ReturnType<ZavorthToolSurfaceService['buildSnapshot']>;
  }): ZavorthGatewayControlPlaneSnapshot {
    const suggestedActions = [
      ...this.buildNodeHostControlPlaneActions(input.nodeMesh),
      ...(Array.isArray(input.securityMesh.suggestedActions) ? input.securityMesh.suggestedActions : []),
      ...(Array.isArray(input.remoteTransports.suggestedActions) ? input.remoteTransports.suggestedActions : []),
    ]
      .filter((entry, index, collection) =>
        collection.findIndex((candidate) => candidate.id === entry.id) === index,
      )
      .slice(0, 5);

    return {
      generatedAt: this.now().toISOString(),
      summary: {
        hooksRegistered: Number(input.hookPlane.summary.registeredHooks || 0),
        hooksCovered: Number(input.hookPlane.summary.coveredEvents || 0),
        runtimeModesReady: Number(input.runtimeModes.summary.ready || 0),
        runtimeModesPartial: Number(input.runtimeModes.summary.partial || 0),
        securityLevel: String(input.securityMesh.posture.level || input.securityMesh.posture.label || 'unknown'),
        remoteTransportsReady: Number(input.remoteTransports.summary.ready || 0),
        remoteAttention: Number(input.remoteTransports.summary.attentionRequired || 0),
        remotePendingWork: Number(input.remoteTransports.summary.pendingWork || 0),
        toolFamilies: Number(input.toolSurface.summary.families || 0),
      },
      hookPlane: input.hookPlane,
      runtimeModes: input.runtimeModes,
      securityMesh: input.securityMesh,
      remoteTransports: input.remoteTransports,
      toolSurface: input.toolSurface,
      suggestedActions,
      narrative: {
        headline: 'Gateway / Hooks / Runtime / Transports',
        operatorSummary: `${Number(input.runtimeModes.summary.ready || 0)} runtime(s) ready, `
          + `${Number(input.hookPlane.summary.registeredHooks || 0)} hook(s) registered, `
          + `${Number(input.remoteTransports.summary.attentionRequired || 0)} remote transport(s) needing attention and `
          + `${Number(input.remoteTransports.summary.pendingWork || 0)} pending item(s) in the remote plan.`
          + this.buildNodeHostMaintenanceNarrative(input.nodeMesh),
      },
    };
  }

  private buildNodeHostMaintenanceNarrative(
    nodeMesh: ReturnType<ZavorthNodeMeshService['buildSnapshot']>,
  ): string {
    const target = this.resolveNodeHostMaintenanceTarget(nodeMesh);
    const maintenance = target?.maintenance;
    if (!target || !maintenance?.supported) {
      return '';
    }

    if (maintenance.recoverKind === 'queue-node-host-maintenance') {
      return ` Maintenance of node host ${target.label} requires repair to clear the queue.`;
    }

    if (maintenance.latestStatus === 'failed') {
      return ` Maintenance of node host ${target.label} failed: ${maintenance.latestResultSummary || 'recent repair without summary.'}`;
    }

    if (maintenance.latestStatus === 'pending' || maintenance.latestStatus === 'claimed') {
      return ` Maintenance of node host ${target.label} running.`;
    }

    return '';
  }

  private buildNodeHostControlPlaneActions(
    nodeMesh: ReturnType<ZavorthNodeMeshService['buildSnapshot']>,
  ): ZavorthGatewayControlPlaneSnapshot['suggestedActions'] {
    const target = this.resolveNodeHostMaintenanceTarget(nodeMesh);
    const maintenance = target?.maintenance;
    if (!target || !maintenance?.supported || maintenance.recoverKind !== 'queue-node-host-maintenance') {
      return [];
    }

    return [
      {
        id: 'node-host-repair',
        label: 'Trigger node host repair',
        command: '/transports repair node-host',
        severity: 'warn',
        reason: target.nextAction
          || maintenance.latestResultSummary
          || target.operatorSummary
          || 'Stale queue requires repair on the node host.',
      },
    ];
  }

  private resolveNodeHostMaintenanceTarget(
    nodeMesh: ReturnType<ZavorthNodeMeshService['buildSnapshot']>,
  ): ReturnType<ZavorthNodeMeshService['buildSnapshot']>['selected'] {
    const entries = Array.isArray(nodeMesh.entries) ? nodeMesh.entries : [];
    const selected = nodeMesh.selected;

    const recoverable = entries.find((entry) =>
      entry.maintenance?.supported
      && entry.maintenance.recoverKind === 'queue-node-host-maintenance',
    );
    if (recoverable) {
      return recoverable;
    }

    const activeMaintenance = entries.find((entry) =>
      entry.maintenance?.supported
      && (entry.maintenance.latestStatus === 'failed'
        || entry.maintenance.latestStatus === 'pending'
        || entry.maintenance.latestStatus === 'claimed'
        || entry.maintenance.pending > 0
        || entry.maintenance.claimed > 0),
    );
    if (activeMaintenance) {
      return activeMaintenance;
    }

    if (selected?.maintenance?.supported) {
      return selected;
    }

    return null;
  }
}
