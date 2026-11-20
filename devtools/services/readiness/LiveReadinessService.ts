import type { CapabilitySourceMapping } from '../../contracts/capability/CapabilityNormalizationContract.js';
import type { ChannelMeshConsistencyEntry } from '../../contracts/channel/ChannelMeshConsistencyContract.js';
import type {
  LiveReadinessEntry,
  LiveReadinessGate,
  LiveReadinessGateStatus,
  LiveReadinessGapGroup,
  LiveReadinessProfile,
  LiveReadinessSnapshot,
  LiveReadinessStatus,
} from '../../contracts/core/LiveReadinessContract.js';
import { ZAVORTH_LIVE_READINESS_CONTRACT_VERSION } from '../../contracts/core/LiveReadinessContract.js';
import { ChannelMeshConsistencyService } from '../../domain/channels/application/mesh/ChannelMeshConsistencyService.js';
import type { ChannelPluginReadinessLevel } from '../../domain/channels/application/plugins/ChannelPluginManifest.js';

import type { ProviderMeshReadinessProviderEntry } from '../../contracts/provider/ProviderMeshReadinessContract.js';
import type { RuntimeFamilyClosureEntry } from '../../contracts/runtime/RuntimeFamilyClosureContract.js';
import {
  CapabilityNormalizationService,
  DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES,
} from '../ecosystem/application/CapabilityNormalizationService.js';

import { ProviderMeshReadinessService } from '../providers/application/services/ProviderMeshReadinessService.js';
import { RuntimeFamilyClosureService } from '../infrastructure/application/RuntimeFamilyClosureService.js';
import { PROVIDER_IDS } from '../providers/catalog/ProviderIdentifiers.js';

type LiveReadinessRuntime = {
  now?: () => Date;
  sourceModules?: string[];
  normalizationService?: CapabilityNormalizationService;
  providerMeshReadinessService?: ProviderMeshReadinessService;
  channelMeshConsistencyService?: ChannelMeshConsistencyService;
  runtimeFamilyClosureService?: RuntimeFamilyClosureService;
  /**
   * Injected readiness lookup backed by the channel plugin registry. Each
   * plugin declares its own readinessLevel in its manifest; this port reads
   * that declaration so no channel name is ever hardcoded. Returns null
   * when the channel has no registered plugin (treated as unknown).
   */
  channelReadinessLookup?: (channelId: string) => ChannelPluginReadinessLevel | null;
};

type LiveClassification = {
  status: LiveReadinessStatus;
  profileFloor: LiveReadinessProfile;
  recommendedPhase: string;
  reason: string;
  liveAdapterTarget: string | null;
  requiredConfig: string[];
  gaps: string[];
  certificateId: string;
};

export class LiveReadinessService {
  private readonly now: () => Date;
  private readonly sourceModules: string[];
  private readonly normalizationService: CapabilityNormalizationService;
  private readonly providerMeshReadiness: ProviderMeshReadinessService;
  private readonly runtimeFamilyClosure: RuntimeFamilyClosureService;
  private readonly channelMeshConsistency: ChannelMeshConsistencyService;
  private readonly channelReadinessLookup?: (channelId: string) => ChannelPluginReadinessLevel | null;

  constructor(runtime: LiveReadinessRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.sourceModules = runtime.sourceModules || DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES;
    this.normalizationService = runtime.normalizationService || new CapabilityNormalizationService();
    this.providerMeshReadiness = runtime.providerMeshReadiness || new ProviderMeshReadinessService();
    this.runtimeFamilyClosure = runtime.runtimeFamilyClosure || new RuntimeFamilyClosureService();
    this.channelMeshConsistency = runtime.channelMeshConsistency || new ChannelMeshConsistencyService();
    this.channelReadinessLookup = runtime.channelReadinessLookup;
  }

  public buildSnapshot(): LiveReadinessSnapshot {
    const generatedAt = this.now().toISOString();

    // Capability readiness
    const normalizationSnapshot = this.normalizationService.buildSnapshot(this.sourceModules);
    const capabilityReadiness = this.classifyCapabilityReadiness(normalizationSnapshot);

    // Channel mesh readiness
    const channelMeshSnapshot = this.channelMeshConsistency.buildSnapshot();
    const channelReadiness = this.classifyChannelReadiness(channelMeshSnapshot);

    // Provider mesh readiness
    const providerMeshSnapshot = this.providerMeshReadiness.buildSnapshot();
    const providerReadiness = this.classifyProviderReadiness(providerMeshSnapshot);

    // Runtime family closure
    const runtimeFamilySnapshot = this.runtimeFamilyClosure.buildSnapshot();
    const runtimeReadiness = this.classifyRuntimeReadiness(runtimeFamilySnapshot);

    // Aggregate
    const entries: LiveReadinessEntry[] = [
      ...capabilityReadiness,
      ...channelReadiness,
      ...providerReadiness,
      ...runtimeReadiness,
    ];

    // Gates
    const gates = this.buildGates(entries);

    // Overall status
    const status = this.computeOverallStatus(gates);
    const profileFloor = this.computeProfileFloor(gates);

    // Receipt
    const receipt: LiveReadinessReceipt = {
      version: ZAVORTH_LIVE_READINESS_CONTRACT_VERSION,
      generatedAt,
      status,
      profileFloor,
      gates,
      entries,
      certificateId: `cert-${Date.now().toString(36)}`,
    };

    return {
      generatedAt,
      status,
      profileFloor,
      gates,
      entries,
      receipt,
    };
  }

  private classifyCapabilityReadiness(
    snapshot: ReturnType<CapabilityNormalizationService['buildSnapshot']>,
  ): LiveReadinessEntry[] {
    const entries: LiveReadinessEntry[] = [];
    const families = [
      { family: 'model-inference' as const, normalized: snapshot.modelInferenceNormalized, required: true },
      { family: 'embeddings' as const, normalized: snapshot.embeddingsNormalized, required: true },
      { family: 'tool-calling' as const, normalized: snapshot.toolCallingNormalized, required: true },
      { family: 'structured-output' as const, normalized: snapshot.structuredOutputNormalized, required: true },
      { family: 'realtime' as const, normalized: snapshot.realtimeNormalized, required: false },
    ];

    for (const f of families) {
      if (!f.required && f.normalized === 0) {
        entries.push({
          family: f.family,
          status: 'configured-only',
          profileFloor: 'baseline',
          reason: 'Capability family not configured',
          gaps: [],
        });
        continue;
      }
      const status = f.normalized >= 0.8 ? 'live-ready' : f.normalized >= 0.5 ? 'partial-live' : 'configured-only';
      const gaps: string[] = [];
      if (f.normalized < 0.8) gaps.push(`Normalization score ${(f.normalized * 100).toFixed(0)}% below 80% threshold`);
      if (f.normalized < 0.5) gaps.push(`Normalization score ${(f.normalized * 100).toFixed(0)}% below 50% threshold`);
      entries.push({
        family: f.family,
        status,
        profileFloor: f.normalized >= 0.8 ? 'live' : f.normalized >= 0.5 ? 'extended' : 'baseline',
        reason: `Capability normalization ${(f.normalized * 100).toFixed(0)}%`,
        gaps,
      });
    }
    return entries;
  }

  private classifyChannelReadiness(
    snapshot: ReturnType<ChannelMeshConsistencyService['buildSnapshot']>,
  ): LiveReadinessEntry[] {
    const entries: LiveReadinessEntry[] = [];
    const configured = snapshot.plugins.filter((p) => p.status !== 'unconfigured').length;
    const total = snapshot.plugins.length;
    const liveReady = snapshot.plugins.filter((p) => p.status === 'live-ready').length;
    const partial = snapshot.plugins.filter((p) => p.status === 'partial-live').length;

    if (total === 0) {
      entries.push({
        family: 'channel-mesh',
        status: 'configured-only',
        profileFloor: 'baseline',
        reason: 'No channels configured',
        gaps: ['No channel plugins registered'],
      });
      return entries;
    }

    const status = liveReady === total ? 'live-ready' : liveReady + partial === total ? 'partial-live' : 'configured-only';
    const gaps: string[] = [];
    if (liveReady < total) gaps.push(`${total - liveReady} channels not live-ready`);
    if (configured < total) gaps.push(`${total - configured} channels unconfigured`);

    entries.push({
      family: 'channel-mesh',
      status,
      profileFloor: liveReady === total ? 'live' : liveReady + partial === total ? 'extended' : 'baseline',
      reason: `${liveReady}/${total} channels live-ready, ${partial} partial`,
      gaps,
    });
    return entries;
  }

  private classifyProviderReadiness(
    snapshot: ReturnType<ReturnType<typeof ProviderMeshReadinessService.prototype.buildSnapshot>>,
  ): LiveReadinessEntry[] {
    const entries: LiveReadinessEntry[] = [];
    const families = [
      { family: 'model-inference', providers: snapshot.modelInference },
      { family: 'embeddings', providers: snapshot.embeddings },
      { family: 'tool-calling', providers: snapshot.toolCalling },
      { family: 'structured-output', providers: snapshot.structuredOutput },
      { family: 'realtime', providers: snapshot.realtime },
    ];

    for (const f of families) {
      const total = f.providers.length;
      if (total === 0) continue;
      const ready = f.providers.filter((p) => p.status === 'live').length;
      const status = ready === total ? 'live-ready' : ready > 0 ? 'partial-live' : 'configured-only';
      const gaps: string[] = [];
      if (ready < total) gaps.push(`${total - ready} providers not live`);
      entries.push({
        family: f.family as LiveReadinessEntry['family'],
        status,
        profileFloor: ready === total ? 'live' : ready > 0 ? 'extended' : 'baseline',
        reason: `${ready}/${total} providers live`,
        gaps,
      });
    }
    return entries;
  }

  private classifyRuntimeReadiness(
    snapshot: ReturnType<RuntimeFamilyClosureService['buildSnapshot']>,
  ): LiveReadinessEntry[] {
    const entries: LiveReadinessEntry[] = [];
    const total = snapshot.families.length;
    if (total === 0) return entries;
    const closed = snapshot.families.filter((f) => f.closed).length;
    const status = closed === total ? 'live-ready' : closed > 0 ? 'partial-live' : 'configured-only';
    const gaps: string[] = [];
    if (closed < total) gaps.push(`${total - closed} runtime families not closed`);
    entries.push({
      family: 'runtime-family-closure',
      status,
      profileFloor: closed === total ? 'live' : closed > 0 ? 'extended' : 'baseline',
      reason: `${closed}/${total} runtime families closed`,
      gaps,
    });
    return entries;
  }

  private buildGates(entries: LiveReadinessEntry[]): LiveReadinessGate[] {
    const gates: LiveReadinessGate[] = [];
    const requiredFamilies = ['model-inference', 'embeddings', 'tool-calling', 'structured-output'];
    for (const family of requiredFamilies) {
      const entry = entries.find((e) => e.family === family);
      if (!entry) {
        gates.push({ kind: family as LiveReadinessGateKind, status: 'fail', reason: 'Family missing' });
      } else if (entry.status === 'live-ready') {
        gates.push({ kind: family as LiveReadinessGateKind, status: 'pass', reason: 'Live-ready' });
      } else {
        gates.push({ kind: family as LiveReadinessGateKind, status: 'fail', reason: entry.reason });
      }
    }
    // Channel mesh gate
    const channelEntry = entries.find((e) => e.family === 'channel-mesh');
    if (channelEntry) {
      gates.push({
        kind: 'channel-mesh',
        status: channelEntry.status === 'live-ready' ? 'pass' : 'fail',
        reason: channelEntry.reason,
      });
    }
    // Provider mesh gate
    const providerFamilies = ['model-inference', 'embeddings', 'tool-calling', 'structured-output'];
    const providerReady = providerFamilies.every((f) => {
      const e = entries.find((e) => e.family === f);
      return e && e.status === 'live-ready';
    });
    gates.push({
      kind: 'provider-mesh',
      status: providerReady ? 'pass' : 'fail',
      reason: providerReady ? 'All provider families live-ready' : 'Some provider families not live-ready',
    });
    // Runtime closure gate
    const runtimeEntry = entries.find((e) => e.family === 'runtime-family-closure');
    if (runtimeEntry) {
      gates.push({
        kind: 'runtime-family-closure',
        status: runtimeEntry.status === 'live-ready' ? 'pass' : 'fail',
        reason: runtimeEntry.reason,
      });
    }
    return gates;
  }

  private computeOverallStatus(gates: LiveReadinessGate[]): LiveReadinessSnapshotStatus {
    const failed = gates.some((g) => g.status === 'fail');
    return failed ? 'blocked' : 'live-ready';
  }

  private computeProfileFloor(gates: LiveReadinessGate[]): LiveReadinessProfile {
    const allPass = gates.every((g) => g.status === 'pass');
    return allPass ? 'live' : 'extended';
  }
}

type LiveReadinessGateKind =
  | 'model-inference'
  | 'embeddings'
  | 'tool-calling'
  | 'structured-output'
  | 'channel-mesh'
  | 'provider-mesh'
  | 'runtime-family-closure';

type LiveReadinessGate = {
  kind: LiveReadinessGateKind;
  status: 'pass' | 'fail';
  reason: string;
};

type LiveReadinessReceipt = {
  version: string;
  generatedAt: string;
  status: LiveReadinessSnapshotStatus;
  profileFloor: LiveReadinessProfile;
  gates: LiveReadinessGate[];
  entries: LiveReadinessEntry[];
  certificateId: string;
};

type LiveReadinessSnapshotStatus = 'live-ready' | 'extended' | 'partial-live' | 'configured-only' | 'blocked';
type LiveReadinessProfile = 'live' | 'extended' | 'baseline';