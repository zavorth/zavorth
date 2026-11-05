import { ZavorthOperationalOverviewService } from '../../../../application/services/ZavorthOperationalOverviewService.js';
import { ZavorthTrustOverviewService } from '../../../../domain/governance/infrastructure/attestation/ZavorthTrustOverviewService.js';
import { ZavorthProductOverviewService } from '../../../../application/services/ZavorthProductOverviewService.js';
import { InternalControlPlaneCatalogApiService } from '../../../../api/internal/InternalControlPlaneCatalogApiService.js';
import { ZavorthDistributedRuntimeControlPlaneService } from '../../../infrastructure/application/ZavorthDistributedRuntimeControlPlaneService.js';
import { ZavorthRuntimeStabilityControlPlaneService } from '../../../infrastructure/application/ZavorthRuntimeStabilityControlPlaneService.js';
import { ZavorthReplayLearningControlPlaneService } from '../../../workspace/application/ZavorthReplayLearningControlPlaneService.js';
import { ZavorthGovernanceControlPlaneService } from '../../../governance/application/ZavorthGovernanceControlPlaneService.js';
import { ZavorthTrustPlaneService } from '../../../security/application/ZavorthTrustPlaneService.js';
import type { ZavorthTenantGovernanceService } from '../../../governance/application/ZavorthTenantGovernanceService.js';
import { ZavorthHubControlPlaneService } from '../../../../application/services/ZavorthHubControlPlaneService.js';
import { ZavorthEcosystemControlPlaneService } from '../../../ecosystem/application/ZavorthEcosystemControlPlaneService.js';
import { ZavorthEvalControlPlaneService } from '../../../governance/application/ZavorthEvalControlPlaneService.js';
import { ZavorthRolloutReadinessControlPlaneService } from '../../../../domain/governance/infrastructure/health/ZavorthRolloutReadinessControlPlaneService.js';
import { logger } from '../../../../logger';
import type { ZavorthControlOperationsDepsBridgeSource } from './ZavorthControlOperationsDepsBridgeService.js';

type SnapshotRecord = Record<string, unknown>;
type OverviewSource = ZavorthControlOperationsDepsBridgeSource;
type ProductRuntime = NonNullable<ConstructorParameters<typeof ZavorthProductOverviewService>[0]>;
type RolloutRuntime = NonNullable<ConstructorParameters<typeof ZavorthRolloutReadinessControlPlaneService>[0]>;

// Route dependencies are intentionally compatibility-shaped at the HTTP boundary. Keep the
// conversion to each domain contract here so that compatibility payloads never leak inward.
function asDomain<T>(value: unknown): T {
  return value as T;
}

export type ZavorthControlOperationsOverviewSnapshotDeps = {
  workspaceRoot: string;
  continuityUserId: string;
  channelMesh: OverviewSource['channelMesh'];
  nodeMesh: OverviewSource['nodeMesh'];
  remoteTransports: OverviewSource['remoteTransports'];
  accessManifest: OverviewSource['accessManifest'];
  remoteTransportDoctor: OverviewSource['remoteTransportDoctor'];
  memoryPlane: OverviewSource['memoryPlane'];
  layeredMemory: OverviewSource['layeredMemory'];
  learningPlane: OverviewSource['learningPlane'];
  workflowRuns: OverviewSource['workflowRuns'];
  executionGateway: OverviewSource['executionGateway'];
  tenantGovernance: OverviewSource['tenantGovernance'];
  securityMesh: OverviewSource['securityMesh'];
  pluginRegistry: OverviewSource['pluginRegistry'];
  platformRegistry: OverviewSource['platformRegistry'];
  teamCatalog: OverviewSource['teamCatalog'];
  workspaceExtensions: OverviewSource['workspaceExtensions'];
  mcpCapabilityControlPlane: OverviewSource['mcpCapabilityControlPlane'];
  integrationHub: OverviewSource['integrationHub'];
  skillLibraryPresentation: OverviewSource['skillLibraryPresentation'];
  skillInstallPlanPresentation: OverviewSource['skillInstallPlanPresentation'];
  mcpRuntime: OverviewSource['mcpRuntime'];
  productObservability: OverviewSource['productObservability'];
  operatorBrief: OverviewSource['operatorBrief'];
  operationsHealth: OverviewSource['operationsHealth'];
};

export class ZavorthControlOperationsOverviewSnapshotService {
  public readOperationalOverviewSnapshot(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ReturnType<ZavorthOperationalOverviewService['buildSnapshot']> {
    const overview = new ZavorthOperationalOverviewService(asDomain<ConstructorParameters<typeof ZavorthOperationalOverviewService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      distributedRuntimeControlPlaneService: {
        buildSnapshot: (input: unknown) => this.buildDistributedRuntimeService(deps).buildSnapshot(input as { selectedId?: string | null; query?: string | null }),
      },
      runtimeStabilityControlPlaneService: {
        buildSnapshot: (input: unknown) => this.buildRuntimeStabilityService(deps).buildSnapshot(input as { deepDoctor?: boolean }),
      },
      replayLearningControlPlaneService: {
        buildSnapshot: (input: unknown) => this.buildReplayLearningService(deps).buildSnapshot(input as { sessionId?: string | null; userId?: string | null; platform?: string | null; chatId?: string | null; workspace?: string | null; limit?: number | null }),
      },
    }));
    return overview.buildSnapshot({
      sessionId: 'classic-zavorthControl',
      chatId: 'zavorthControl:classic',
      userId: deps.continuityUserId,
      platform: 'web',
      workspace: deps.workspaceRoot,
      limit: 8,
    });
  }

  public async readTrustOverviewSnapshot(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): Promise<Awaited<ReturnType<ZavorthTrustOverviewService['buildSnapshot']>>> {
    const trustPlane = this.buildTrustPlaneService(deps);
    const overview = new ZavorthTrustOverviewService(asDomain<ConstructorParameters<typeof ZavorthTrustOverviewService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      governanceControlPlaneService: {
        buildSnapshot: (input?: { limit?: number | null }) => new ZavorthGovernanceControlPlaneService({
          workspaceRoot: deps.workspaceRoot,
          tenantGovernanceService: asDomain<ZavorthTenantGovernanceService>(deps.tenantGovernance),
          trustPlaneService: trustPlane,
          channelMeshService: deps.channelMesh,
          nodeMeshService: deps.nodeMesh,
          remoteTransportService: deps.remoteTransports,
          pluginRegistryService: deps.pluginRegistry,
          platformRegistryService: deps.platformRegistry,
          teamCatalogService: deps.teamCatalog,
        }).buildSnapshot(input),
      },
      trustPlaneService: trustPlane,
      tenantGovernanceService: asDomain<ZavorthTenantGovernanceService>(deps.tenantGovernance),
    }));
    return Promise.resolve()
      .then(() => overview.buildSnapshot({ limit: 8 }))
      .catch(() => this.buildTrustOverviewFallback(deps) as unknown as Awaited<ReturnType<ZavorthTrustOverviewService['buildSnapshot']>>);
  }

  public readProductOverviewSnapshot(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ReturnType<ZavorthProductOverviewService['buildSnapshot']> {
    const distributedRuntime = this.buildDistributedRuntimeService(deps);
    const evalControlPlane = new ZavorthEvalControlPlaneService(asDomain<ConstructorParameters<typeof ZavorthEvalControlPlaneService>[0]>({
      productObservabilityService: deps.productObservability,
      operatorBriefService: deps.operatorBrief,
      operationsHealthService: deps.operationsHealth,
    }));
    const overview = new ZavorthProductOverviewService(asDomain<ConstructorParameters<typeof ZavorthProductOverviewService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      hubControlPlaneService: {
        buildSnapshot: (input?: { selectedId?: string | null; query?: string | null; recommendFor?: string | null }) => new ZavorthHubControlPlaneService({
          integrationHubService: deps.integrationHub,
          pluginRegistryService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { pluginRegistryService?: infer V } ? V : never : never>(deps.pluginRegistry),
          platformRegistryService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { platformRegistryService?: infer V } ? V : never : never>(deps.platformRegistry),
          skillLibraryPresentationService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { skillLibraryPresentationService?: infer V } ? V : never : never>(deps.skillLibraryPresentation),
          skillInstallPlanPresentationService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { skillInstallPlanPresentationService?: infer V } ? V : never : never>(deps.skillInstallPlanPresentation),
          mcpCapabilityControlPlaneService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { mcpCapabilityControlPlaneService?: infer V } ? V : never : never>(deps.mcpCapabilityControlPlane),
          mcpRuntimeService: asDomain<ConstructorParameters<typeof ZavorthHubControlPlaneService>[0] extends infer T ? T extends { mcpRuntimeService?: infer V } ? V : never : never>(deps.mcpRuntime),
        }).buildSnapshot(input),
      },
      ecosystemControlPlaneService: {
        buildSnapshot: (_input?: { workspace?: string | null; profile?: string | null; rolloutScope?: string | null }) => new ZavorthEcosystemControlPlaneService({
          workspaceRoot: deps.workspaceRoot,
          platformRegistryService: asDomain<Pick<import('../../../platform-ecosystem/application/ZavorthPlatformRegistryService.js').ZavorthPlatformRegistryService, 'buildSnapshot'>>(deps.platformRegistry),
        }).buildSnapshot({ selectedId: null, query: null }),
      },
      evalControlPlaneService: asDomain<ProductRuntime['evalControlPlaneService']>(evalControlPlane),
      rolloutReadinessControlPlaneService: {
        buildSnapshot: (input?: { workspace?: string | null; profile?: string | null; scope?: string | null; refresh?: boolean }) => new ZavorthRolloutReadinessControlPlaneService({
          workspaceRoot: deps.workspaceRoot,
          distributedRuntimeControlPlaneService: distributedRuntime ,
          evalControlPlaneService: asDomain<RolloutRuntime['evalControlPlaneService']>(evalControlPlane),
        }).buildSnapshot(input),
      },
    }));
    return Promise.resolve()
      .then(() => overview.buildSnapshot({
        workspace: deps.workspaceRoot,
        profile: 'prod',
        rolloutScope: 'production',
      }))
      .catch(() => this.buildProductOverviewFallback(deps) as unknown as ReturnType<ZavorthProductOverviewService['buildSnapshot']> extends Promise<infer T> ? T : never);
  }

  public readControlPlaneCatalogSnapshot(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): Promise<Record<string, unknown>> {
    const catalog = new InternalControlPlaneCatalogApiService({
      workspaceRoot: deps.workspaceRoot,
      operationalOverviewService: {
        buildSnapshot: () => this.readOperationalOverviewSnapshot(deps),
      },
      trustOverviewService: {
        buildSnapshot: () => this.readTrustOverviewSnapshot(deps),
      },
      productOverviewService: {
        buildSnapshot: () => this.readProductOverviewSnapshot(deps),
      },
    });
    return catalog.readSnapshot({
      planeId: 'operations-control-plane-catalog',
      surface: 'web',
      requestedBy: deps.continuityUserId,
      profile: 'prod',
      query: {
        sessionId: 'classic-zavorthControl',
        chatId: 'zavorthControl:classic',
        userId: deps.continuityUserId,
        platform: 'web',
        workspace: deps.workspaceRoot,
        profile: 'prod',
        rolloutScope: 'production',
        limit: 8,
      },
    });
  }

  private buildDistributedRuntimeService(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ZavorthDistributedRuntimeControlPlaneService {
    return new ZavorthDistributedRuntimeControlPlaneService(asDomain<ConstructorParameters<typeof ZavorthDistributedRuntimeControlPlaneService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      channelMeshService: deps.channelMesh,
      nodeMeshService: deps.nodeMesh,
      remoteTransportService: deps.remoteTransports,
      runtimeAccessManifestService: deps.accessManifest,
    }));
  }

  private buildRuntimeStabilityService(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ZavorthRuntimeStabilityControlPlaneService {
    return new ZavorthRuntimeStabilityControlPlaneService(asDomain<ConstructorParameters<typeof ZavorthRuntimeStabilityControlPlaneService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      nodeMeshService: deps.nodeMesh,
      remoteTransportService: deps.remoteTransports,
      remoteTransportDoctorService: deps.remoteTransportDoctor,
    }));
  }

  private buildReplayLearningService(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ZavorthReplayLearningControlPlaneService {
    return new ZavorthReplayLearningControlPlaneService(asDomain<ConstructorParameters<typeof ZavorthReplayLearningControlPlaneService>[0]>({
      workspaceRoot: deps.workspaceRoot,
      memoryPlaneService: deps.memoryPlane,
      layeredMemoryService: deps.layeredMemory,
      learningPlaneService: deps.learningPlane,
      workflowRunService: deps.workflowRuns,
      hostActionService: deps.executionGateway,
    }));
  }

  private buildTrustPlaneService(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): ZavorthTrustPlaneService {
    return new ZavorthTrustPlaneService(asDomain<ConstructorParameters<typeof ZavorthTrustPlaneService>[0]>({
      securityMeshService: deps.securityMesh,
      mcpCapabilityControlPlaneService: deps.mcpCapabilityControlPlane,
      pluginRegistryService: deps.pluginRegistry,
      workspaceExtensionsService: deps.workspaceExtensions,
      nodeMeshService: deps.nodeMesh,
    }));
  }

  private buildTrustOverviewFallback(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): SnapshotRecord {
    const tenants = this.safeSync(
      () => deps.tenantGovernance?.buildSnapshot?.({ limit: 8 }),
      { summary: {}, narrative: {}, pendingOnboarding: [] },
    );
    const securityMesh = this.safeSync(
      () => deps.securityMesh?.buildSnapshot?.(),
      { posture: { level: 'baseline' }, narrative: {} },
    );
    const plugins = this.safeSync(
      () => deps.pluginRegistry?.buildSnapshot?.(),
      { summary: {} },
    );
    return {
      generatedAt: new Date().toISOString(),
      workspaceRoot: deps.workspaceRoot,
      summary: {
        posture: 'attention',
        healthyPlanes: 0,
        attentionPlanes: 3,
        criticalPlanes: 0,
        tenants: Number(tenants?.summary?.total || 0) || 0,
        pendingOnboarding: Number(tenants?.summary?.pendingOnboarding || 0) || 0,
        restrictedShared: Number(tenants?.summary?.restrictedShared || 0) || 0,
        pendingApprovals: 0,
        highRiskCapabilities: 0,
        trustedPlugins: Number(plugins?.summary?.trusted || 0) || 0,
        restrictedNodes: 0,
        recommendedActions: 0,
      },
      cards: [
        {
          id: 'governance',
          label: 'Governance Plane',
          posture: 'attention',
          summary: 'Governance overview in degraded mode.',
          nextAction: 'review tenants and trust decisions.',
          command: '/trust',
          source: 'governance',
        },
        {
          id: 'trust-plane',
          label: 'Trust Plane',
          posture: 'attention',
          summary: String(securityMesh?.narrative?.operatorSummary || 'Trust plane partial in zavorthControl.'),
          nextAction: 'Revalidate trust boundary and security mesh.',
          command: '/trust',
          source: 'trust',
        },
        {
          id: 'tenant-governance',
          label: 'Tenant Governance',
          posture: 'attention',
          summary: `${Number(tenants?.summary?.pendingOnboarding || 0) || 0} onboarding pending(s).`,
          nextAction: String(tenants?.narrative?.nextAction || 'Complete onboarding of main tenants.'),
          command: '/tenants',
          source: 'tenants',
        },
      ],
      actions: [],
      sourceSnapshots: {
        governance: null,
        trust: securityMesh,
        tenants,
      },
      narrative: {
        headline: 'Trust Overview',
        operatorSummary: 'Trust overview in fail-soft mode, preserving essential tenancy and boundary signals.',
        nextAction: String(tenants?.narrative?.nextAction || 'review trust, governance and tenants.'),
      },
    };
  }

  private async buildProductOverviewFallback(
    deps: ZavorthControlOperationsOverviewSnapshotDeps,
  ): Promise<Awaited<ReturnType<ZavorthProductOverviewService['buildSnapshot']>>> {
    const platform = this.safeSync<SnapshotRecord>(
      () => deps.platformRegistry?.buildSnapshot?.(),
      { summary: {} },
    );
    const observability = await this.safeAsync<SnapshotRecord>(
      () => deps.productObservability?.buildSnapshot?.({ sourceSurface: 'product-overview-fallback' }),
      { summary: {}, scope: null, insights: [] },
    );
    const integrations = this.safeSync<SnapshotRecord>(
      () => deps.integrationHub?.buildCatalogSnapshot?.(null),
      { entries: [] },
    );
    const integrationCount = Array.isArray(integrations?.entries) ? integrations.entries.length : 0;
    return {
      generatedAt: new Date().toISOString(),
      workspaceRoot: deps.workspaceRoot,
      scope: {
        workspace: deps.workspaceRoot,
        selectedId: null,
        query: null,
        profile: 'prod',
        rolloutScope: 'production',
      },
      summary: {
        posture: 'attention',
        attentionPlanes: 4,
        criticalPlanes: 0,
        integrations: integrationCount,
         platformEntries: Number((platform?.summary as SnapshotRecord | undefined)?.total || 0) || 0,
        sdkFilesReady: 0,
        sdkFilesExpected: 0,
         scorecards: Number((observability?.totals as SnapshotRecord | undefined)?.totalTasks || 0) > 0 ? 1 : 0,
        regressions: 0,
        releaseReady: false,
        rolloutGateStatus: 'unknown',
        recommendedActions: 0,
      },
      cards: [
        {
          id: 'hub',
          label: 'Hub Plane',
          posture: 'attention',
          summary: `${integrationCount} visible integration(s) in fallback.`,
          nextAction: 'Revalidate hub and catalogs.',
          command: 'npm run ops:hub',
          source: 'hub',
        },
        {
          id: 'ecosystem',
          label: 'Ecosystem Plane',
          posture: 'attention',
           summary: `${Number((platform?.summary as SnapshotRecord | undefined)?.total || 0) || 0} platform entry(s) in fallback.`,
          nextAction: 'Revalidate ecosystem and SDKs.',
          command: 'npm run ops:ecosystem',
          source: 'ecosystem',
        },
        {
          id: 'evals',
          label: 'Eval Plane',
          posture: 'attention',
          summary: 'Product observability was partially preserved in fallback.',
          nextAction: 'review scorecards and product regressions.',
          command: null,
          source: 'evals',
        },
        {
          id: 'rollout',
          label: 'Rollout Readiness',
          posture: 'attention',
          summary: 'Rollout gate degraded for partial read.',
          nextAction: 'Revalidate rollout readiness before promoting.',
          command: 'npm run qa:phases:7-10',
          source: 'rollout',
        },
      ],
      actions: [],
      sourceSnapshots: {
        hub: integrations,
        ecosystem: platform,
        evals: observability,
        rollout: null,
      },
      narrative: {
        headline: 'Product Overview',
        operatorSummary: 'Product overview in fail-soft mode, preserving hub, platform and observability signals.',
        nextAction: 'review hub, ecosystem, evals and rollout readiness.',
      },
    } as unknown as Awaited<ReturnType<ZavorthProductOverviewService['buildSnapshot']>>;
  }

  private safeSync<T>(reader: () => T, fallback: T): T {
    try {
      const value = reader();
      return value === undefined || value === null ? fallback : value;
    } catch (error: unknown) {logger.warn('[Zavorth Control Operations Overview Snapshot] operation failed', error); return fallback; }
  }

  private async safeAsync<T>(reader: () => Promise<T> | T, fallback: T): Promise<T> {
    try {
      const value = await reader();
      return value === undefined || value === null ? fallback : value;
    } catch (error: unknown) {logger.warn('[Zavorth Control Operations Overview Snapshot] operation failed', error); return fallback; }
  }
}
