import { config } from '../../../shared/config/index.js';
import { RuntimeAccessManifestService } from '../../channels/infrastructure/runtime-access/RuntimeAccessManifestService.js';
import { ZavorthChannelMeshService } from '../../channels/application/services/ZavorthChannelMeshService.js';
import { ZavorthNodeMeshService } from '../../../application/services/ZavorthNodeMeshService.js';
import { ZavorthRemoteTransportService } from '../../../application/services/ZavorthRemoteTransportService.js';
import { ZavorthDistributedRuntimeSnapshotBuilder } from '../../../infrastructure/distributed-runtime/ZavorthDistributedRuntimeSnapshotBuilder.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
ZavorthDistributedRuntimeSnapshot,
  DistributedRuntimeDeps,
  RuntimeAccessManifestLike,
} from '../../../infrastructure/distributed-runtime/ZavorthDistributedRuntimeTypes.js';

export type {
  AsyncSnapshotLike,
  ZavorthDistributedRuntimeActionSeverity,
  ZavorthDistributedRuntimeCapabilityCoverage,
  ZavorthDistributedRuntimeCard,
  ZavorthDistributedRuntimeFocus,
  ZavorthDistributedRuntimePosture,
  ZavorthDistributedRuntimeSnapshot,
  ZavorthDistributedRuntimeSurfaceEntry,
  DistributedRuntimeDeps,
  RuntimeAccessManifestLike,
} from '../../../infrastructure/distributed-runtime/ZavorthDistributedRuntimeTypes.js';

export class ZavorthDistributedRuntimeControlPlaneService {
  private readonly now: () => Date;
  private readonly workspaceRoot: string;
  private readonly channels: Pick<ZavorthChannelMeshService, 'buildSnapshot'>;
  private readonly nodes: Pick<ZavorthNodeMeshService, 'buildSnapshot'>;
  private readonly transports: Pick<ZavorthRemoteTransportService, 'buildSnapshot'>;
  private readonly accessManifest: RuntimeAccessManifestLike;
  private readonly snapshotBuilder: ZavorthDistributedRuntimeSnapshotBuilder;

  constructor(runtime: DistributedRuntimeDeps = {}) {
    this.now = runtime.now || (() => new Date());
    this.workspaceRoot = this.text(runtime.workspaceRoot, config.projectRoot || process.cwd());
    this.channels = runtime.channelMeshService || new ZavorthChannelMeshService();
    this.nodes = runtime.nodeMeshService || new ZavorthNodeMeshService();
    this.transports =
      runtime.remoteTransportService
      || new ZavorthRemoteTransportService({
        nodeMeshService: this.nodes,
      });
    this.accessManifest =
      runtime.runtimeAccessManifestService
      || new RuntimeAccessManifestService();
    this.snapshotBuilder = new ZavorthDistributedRuntimeSnapshotBuilder({
      now: this.now,
      workspaceRoot: this.workspaceRoot,
    });
  }

  public async buildSnapshot(input: {
    selectedId?: string | null;
    query?: string | null;
  } = {}): Promise<ZavorthDistributedRuntimeSnapshot> {
    const selectedId = this.nullableText(input.selectedId);
    const query = this.nullableText(input.query);
    const focusId = selectedId || query;
    const [channels, nodes, transports, manifest] = await Promise.all([
      this.safeAsync(() => this.channels.buildSnapshot({
        selectedId: focusId,
      }), {
        generatedAt: this.now().toISOString(),
        entries: [],
        summary: { total: 0, ready: 0, partial: 0, planned: 0, disabled: 0, configured: 0, sessionSendReady: 0, attachments: 0, groupPolicy: 0, liveReady: 0, catalogReadyButNotLive: 0, defaultRouteAllowed: 0 },
        selected: null,
        featuredIds: [],
        liveCompletion: {
          channelSelectionRequiresLiveProof: true,
          catalogSupportIsNotLiveProof: true,
          sensitiveActionsRequireLiveProof: true,
          liveBridgeRequiresExplicitOperatorAction: true,
          rawSecretsSerialized: false,
          publicApiChannelActionEndpoint: '/api/v1/channels/:id/action',
          defaultRoutingPolicy: 'ready-and-live-proof',
          counts: { catalogReady: 0, liveReady: 0, catalogReadyButNotLive: 0, defaultRouteAllowed: 0 },
        },
        narrative: { headline: '', operatorSummary: '' },
      }),
      this.safeAsync(() => this.nodes.buildSnapshot({
        selectedNodeId: focusId,
      }), {
        generatedAt: this.now().toISOString(),
        entries: [],
        capabilityCatalog: [],
        summary: { total: 0, paired: 0, pending: 0, online: 0, offline: 0, invokable: 0, capabilities: 0, queued: 0, completedRecently: 0 },
        selected: null,
        deviceProfiles: [],
        recommendedProfiles: [],
        suggestedActions: [],
        selectedActivity: null,
        narrative: { headline: '', operatorSummary: '' },
      }),
      this.safeAsync(() => this.transports.buildSnapshot({
        selectedId: focusId,
      }), {
        generatedAt: this.now().toISOString(),
        entries: [],
        summary: { total: 0, ready: 0, partial: 0, planned: 0, disabled: 0, live: 0, reachable: 0, attentionRequired: 0, pendingWork: 0 },
        selected: null,
        suggestedActions: [],
        narrative: { headline: '', operatorSummary: '' },
      }),
      this.safeAsync(() => this.accessManifest.buildManifest(), this.snapshotBuilder.buildFallbackManifest()),
    ]);

    return this.snapshotBuilder.composeSnapshot({
      selectedId,
      query,
      channels,
      nodes,
      transports,
      manifest,
    });
  }

  public async renderReport(input: {
    selectedId?: string | null;
    query?: string | null;
  } = {}): Promise<string> {
    const snapshot = await this.buildSnapshot(input);
    return this.snapshotBuilder.renderReport(snapshot);
  }

  private text(value: unknown, fallback: string): string {
    const normalized = String(value || '').trim();
    return normalized || fallback;
  }

  private nullableText(value: unknown): string | null {
    const normalized = String(value || '').trim();
    return normalized || null;
  }

  private async safeAsync<T>(
    factory: () => Promise<T> | T, fallback: T): Promise<T> {
    try {
      return await factory();
    } catch (error: unknown) {logger.warn('[Zavorth Distributed Runtime Control Plane] string operation failed', error); return fallback; }
  }
}

