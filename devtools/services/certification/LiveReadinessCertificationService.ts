import type {
  LiveReadinessCertificationEvidenceId,
  LiveReadinessCertificationEvidenceItem,
  LiveReadinessCertificationEvidenceStatus,
  LiveReadinessCertificationExclusionItem,
  LiveReadinessCertificationGapLedgerItem,
  LiveReadinessCertificationPhaseId,
  LiveReadinessCertificationPhaseReport,
  LiveReadinessCertificationProfile,
  LiveReadinessCertificationReceipt,
  LiveReadinessCertificationSnapshot,
} from '../../contracts/core/LiveReadinessCertificationContract.js';
import { ZAVORTH_LIVE_READINESS_CERTIFICATION_CONTRACT_VERSION } from '../../contracts/core/LiveReadinessCertificationContract.js';

import { ChannelLiveActivationService } from '../../domain/channels/infrastructure/runtime-access/ChannelLiveActivationService.js';
import { ChannelLongTailActivationService } from '../../domain/channels/infrastructure/runtime-access/ChannelLongTailActivationService.js';
import { DiagnosticsQaMigrationLivePlaneService } from '../diagnostics/DiagnosticsQaMigrationLivePlaneService.js';
import { FileDocumentDiffLivePlaneService } from '../workspace/application/FileDocumentDiffLivePlaneService.js';
import { LiveReadinessService } from '../readiness/LiveReadinessService.js';
import { MediaGenerationLivePlaneService } from '../../domain/channels/application/MediaGenerationLivePlaneService.js';
import { MemoryArtifactsRuntimeLiveClosureService } from '../../domain/memory/application/MemoryArtifactsRuntimeLiveClosureService.js';
import { ProviderLongTailActivationService } from '../../domain/providers/application/services/ProviderLongTailActivationService.js';
import { ProviderRuntimeActivationService } from '../../domain/providers/application/services/ProviderRuntimeActivationService.js';
import { SatelliteDeviceLivePlaneService } from '../../application/services/WebRemoteDeviceLivePlaneService.js';
import { SpeechVoiceLivePlaneService } from '../../domain/channels/application/SpeechVoiceLivePlaneService.js';
import { WebResearchLivePlaneService } from '../../domain/ecosystem/application/WebResearchLivePlaneService.js';
import { ProviderMeshReadinessService } from '../providers/application/services/ProviderMeshReadinessService.js';
import { RuntimeFamilyClosureService } from '../infrastructure/application/RuntimeFamilyClosureService.js';
import { ChannelMeshConsistencyService } from '../../domain/channels/application/mesh/ChannelMeshConsistencyService.js';
import { CapabilityNormalizationService } from '../../ecosystem/application/CapabilityNormalizationService.js';
import { DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES } from '../ecosystem/application/CapabilityNormalizationService.js';
import { ProviderMeshReadinessService } from '../providers/application/services/ProviderMeshReadinessService.js';
import { RuntimeFamilyClosureService } from '../infrastructure/application/RuntimeFamilyClosureService.js';
import { ChannelMeshConsistencyService } from '../../domain/channels/application/mesh/ChannelMeshConsistencyService.js';

type LiveReadinessCertificationRuntime = {
  now?: () => Date;
  liveReadinessService?: LiveReadinessService;
  channelLiveActivationService?: ChannelLiveActivationService;
  channelLongTailActivationService?: ChannelLongTailActivationService;
  providerRuntimeActivationService?: ProviderRuntimeActivationService;
  providerLongTailActivationService?: ProviderLongTailActivationService;
  mediaGenerationLivePlaneService?: MediaGenerationLivePlaneService;
  speechVoiceLivePlaneService?: SpeechVoiceLivePlaneService;
  webResearchLivePlaneService?: WebResearchLivePlaneService;
  fileDocumentDiffLivePlaneService?: FileDocumentDiffLivePlaneService;
  diagnosticsQaMigrationLivePlaneService?: DiagnosticsQaMigrationLivePlaneService;
  satelliteDeviceLivePlaneService?: SatelliteDeviceLivePlaneService;
  memoryArtifactsRuntimeLiveClosureService?: MemoryArtifactsRuntimeLiveClosureService;
};

type EvidenceInput = {
  id: LiveReadinessCertificationEvidenceId;
  title: string;
  passed: boolean;
  observed: string;
  required: string;
  command: string;
};

export class LiveReadinessCertificationService {
  private readonly now: () => Date;
  private readonly liveReadiness: LiveReadinessService;
  private readonly channelLiveActivation: ChannelLiveActivationService;
  private readonly channelLongTailActivation: ChannelLongTailActivationService;
  private readonly providerRuntimeActivation: ProviderRuntimeActivationService;
  private readonly providerLongTailActivation: ProviderLongTailActivationService;
  private readonly mediaGeneration: MediaGenerationLivePlaneService;
  private readonly speechVoice: SpeechVoiceLivePlaneService;
  private readonly webResearch: WebResearchLivePlaneService;
  private readonly fileDocumentDiff: FileDocumentDiffLivePlaneService;
  private readonly diagnosticsQaMigration: DiagnosticsQaMigrationLivePlaneService;
  private readonly satelliteDevice: SatelliteDeviceLivePlaneService;
  private readonly memoryArtifacts: MemoryArtifactsRuntimeLiveClosureService;

  constructor(runtime: LiveReadinessCertificationRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.liveReadiness = runtime.liveReadinessService || new LiveReadinessService();
    this.channelLiveActivation = runtime.channelLiveActivationService || new ChannelLiveActivationService();
    this.channelLongTailActivation = runtime.channelLongTailActivationService || new ChannelLongTailActivationService();
    this.providerRuntimeActivation = runtime.providerRuntimeActivationService || new ProviderRuntimeActivationService();
    this.providerLongTailActivation = runtime.providerLongTailActivationService || new ProviderLongTailActivationService();
    this.mediaGeneration = runtime.mediaGenerationLivePlaneService || new MediaGenerationLivePlaneService();
    this.speechVoice = runtime.speechVoiceLivePlaneService || new SpeechVoiceLivePlaneService();
    this.webResearch = runtime.webResearchLivePlaneService || new WebResearchLivePlaneService();
    this.fileDocumentDiff = runtime.fileDocumentDiffLivePlaneService || new FileDocumentDiffLivePlaneService();
    this.diagnosticsQaMigration = runtime.diagnosticsQaMigrationLivePlaneService || new DiagnosticsQaMigrationLivePlaneService();
    this.satelliteDevice = runtime.satelliteDeviceLivePlaneService || new SatelliteDeviceLivePlaneService();
    this.memoryArtifacts = runtime.memoryArtifactsRuntimeLiveClosureService || new MemoryArtifactsRuntimeLiveClosureService();
  }

  public buildSnapshot(): LiveReadinessCertificationSnapshot {
    const generatedAt = this.now().toISOString();

    // Run all evidence checks
    const evidence = this.collectEvidence();
    const phases = this.buildPhaseReports(evidence);
    const gaps = this.buildGapLedger(evidence);
    const exclusions = this.buildExclusionLedger();
    const receipts = this.buildReceipts(evidence);

    const profile = this.computeProfile(evidence);
    const status = this.computeStatus(evidence);

    return {
      version: ZAVORTH_LIVE_READINESS_CERTIFICATION_CONTRACT_VERSION,
      generatedAt,
      profile,
      status,
      phases,
      evidence,
      gapLedger: gaps,
      signedExclusionsLedger: exclusions,
      receipts,
    };
  }

  private collectEvidence(): EvidenceInput[] {
    const evidence: EvidenceInput[] = [];

    // Live readiness evidence
    const liveSnapshot = this.liveReadiness.buildSnapshot();
    evidence.push({
      id: 'live-readiness',
      title: 'Live Readiness Snapshot',
      passed: liveSnapshot.status === 'live-ready',
      observed: `Status: ${liveSnapshot.status}, Profile: ${liveSnapshot.profileFloor}`,
      required: 'Live readiness snapshot shows live-ready status',
      command: 'zvorth readiness snapshot',
    });

    // Channel mesh evidence
    const channelEntry = liveSnapshot.entries.find((e) => e.family === 'channel-mesh');
    if (channelEntry) {
      evidence.push({
        id: 'channel-mesh',
        title: 'Channel Mesh Readiness',
        passed: channelEntry.status === 'live-ready',
        observed: channelEntry.reason,
        required: 'All channels live-ready',
        command: 'zvorth channel list --readiness',
      });
    }

    // Provider mesh evidence
    const providerFamilies = ['model-inference', 'embeddings', 'tool-calling', 'structured-output'];
    for (const family of providerFamilies) {
      const entry = liveSnapshot.entries.find((e) => e.family === family);
      if (entry) {
        evidence.push({
          id: `provider-${family}`,
          title: `Provider ${family} readiness`,
          passed: entry.status === 'live-ready',
          observed: entry.reason,
          required: `All ${family} providers live-ready`,
          command: `zvorth provider list --family ${family}`,
        });
      }
    }

    // Runtime family closure
    const runtimeEntry = liveSnapshot.entries.find((e) => e.family === 'runtime-family-closure');
    if (runtimeEntry) {
      evidence.push({
        id: 'runtime-family-closure',
        title: 'Runtime Family Closure',
        passed: runtimeEntry.status === 'live-ready',
        observed: runtimeEntry.reason,
        required: 'All runtime families closed',
        command: 'zvorth runtime families --closure',
      });
    }

    // Channel activation evidence
    const channelActivation = this.channelLiveActivation.buildSnapshot();
    evidence.push({
      id: 'channel-activation',
      title: 'Channel Activation',
      passed: channelActivation.status === 'live-ready',
      observed: `${channelActivation.ready}/${channelActivation.total} channels activated`,
      required: 'All channels activated',
      command: 'zvorth channel activate --all',
    });

    return evidence;
  }

  private buildPhaseReports(evidence: EvidenceInput[]): LiveReadinessCertificationPhaseReport[] {
    return [
      {
        phaseId: 'readiness' as LiveReadinessCertificationPhaseId,
        title: 'Live Readiness',
        evidence: evidence.filter((e) => ['live-readiness', 'channel-mesh', 'provider-model-inference', 'provider-embeddings', 'provider-tool-calling', 'provider-structured-output'].includes(e.id)),
        status: evidence.filter((e) => ['live-readiness', 'channel-mesh', 'provider-model-inference', 'provider-embeddings', 'provider-tool-calling', 'provider-structured-output'].includes(e.id)).every((e) => e.passed) ? 'passed' : 'failed',
        evidenceCount: evidence.length,
      },
    ];
  }

  private buildGapLedger(evidence: EvidenceInput[]): LiveReadinessCertificationGapLedgerItem[] {
    return evidence
      .filter((e) => !e.passed)
      .map((e) => ({
        id: e.id,
        title: e.title,
        gap: e.required,
        severity: 'critical' as const,
        remediation: e.command,
      }));
  }

  private buildExclusionLedger(): LiveReadinessCertificationExclusionItem[] {
    return [];
  }

  private buildReceipts(evidence: EvidenceInput[]): LiveReadinessCertificationReceipt[] {
    return evidence.map((e) => ({
      id: e.id,
      passed: e.passed,
      timestamp: new Date().toISOString(),
      details: e.observed,
    }));
  }

  private computeProfile(evidence: EvidenceInput[]): LiveReadinessCertificationProfile {
    const allPassed = evidence.every((e) => e.passed);
    return allPassed ? 'certified' : 'needs-improvement';
  }

  private computeStatus(evidence: EvidenceInput[]): LiveReadinessCertificationStatus {
    const allPassed = evidence.every((e) => e.passed);
    return allPassed ? 'certified' : 'pending';
  }
}

type LiveReadinessCertificationStatus = 'certified' | 'pending' | 'failed';
type LiveReadinessCertificationProfile = 'certified' | 'needs-improvement';