import { CONTRACTS } from '../registry.js';
import type { ChannelMeshSnapshot } from '../channel/ChannelMeshContract.js';
import type { ProviderChannelSmokeProofSnapshot } from '../provider/ProviderChannelSmokeProofContract.js';
import type { ZavorthTerminalBackendSnapshot } from '../runtime/ZavorthTerminalBackendsContract.js';
import type { ZavorthProviderReadinessMatrixSnapshot } from '../provider/ZavorthProviderReadinessMatrixContract.js';

export const ZAVORTH_LIVE_READINESS_EVIDENCE_PROOF_PACK_CONTRACT_VERSION = CONTRACTS.ZAVORTH_LIVE_READINESS_EVIDENCE_PROOF_PACK;

export type ZavorthLiveReadinessEvidenceStatus = 'passed' | 'attention' | 'blocked';

export type ZavorthLiveReadinessEvidenceEntry = {
  id: string;
  label: string;
  kind: 'provider' | 'channel' | 'smoke-proof' | 'policy';
  status: ZavorthLiveReadinessEvidenceStatus;
  total: number;
  liveReady: number;
  defaultRouteAllowed: number;
  catalogReadyButNotLive: number;
  blocked: number;
  evidence: string[];
  operatorAction: string | null;
};

export type ZavorthLiveReadinessOperationalRequirement = {
  id: string;
  label: string;
  status: ZavorthLiveReadinessEvidenceStatus;
  observed: string;
  target: string;
  command: string;
};

export type ZavorthLiveReadinessOperationalClosure = {
  status: 'live-proved' | 'live-proof-required' | 'blocked';
  codeReady: boolean;
  liveProofSatisfied: boolean;
  canClaimOperationalClosure: boolean;
  verdict: string;
  requirements: ZavorthLiveReadinessOperationalRequirement[];
  nextCommands: string[];
};

export type ZavorthLiveReadinessEvidenceProofPackSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_LIVE_READINESS_EVIDENCE_PROOF_PACK_CONTRACT_VERSION;
  source: 'ZavorthLiveReadinessEvidenceProofPackService';
  status: ZavorthLiveReadinessEvidenceStatus;
  mode: 'safe-proof-pack';
  providerMatrix: ZavorthProviderReadinessMatrixSnapshot;
  channelMesh: ChannelMeshSnapshot;
  smokeProof: ProviderChannelSmokeProofSnapshot;
  terminalBackends: ZavorthTerminalBackendSnapshot;
  entries: ZavorthLiveReadinessEvidenceEntry[];
  operationalClosure: ZavorthLiveReadinessOperationalClosure;
  summary: {
    entries: number;
    passed: number;
    attention: number;
    blocked: number;
    providerTotal: number;
    providerLiveReady: number;
    providerDefaultRouteAllowed: number;
    channelTotal: number;
    channelLiveReady: number;
    channelDefaultRouteAllowed: number;
    catalogReadyButNotLive: number;
    smokeProofReceipts: number;
    backendTotal: number;
    backendLiveReady: number;
    strongBackendLiveReady: number;
    liveProofRequired: boolean;
    rawSecretsSerialized: false;
    providerNetworkUsed: false;
    liveChannelSendPerformed: false;
  };
  policy: {
    catalogSupportIsNotLiveProof: true;
    defaultRoutingRequiresLiveProof: true;
    liveProviderProbeRequiresExplicitOperatorAction: true;
    liveChannelActionRequiresPolicyBroker: true;
    smokeProofDoesNotUseExternalIo: true;
    zavorthControlCanExecute: false;
    rawSecretsSerialized: false;
  };
  commands: {
    inspect: 'npm run zavorth:live-readiness-evidence-proof-pack';
    inspectJson: 'npm run zavorth:live-readiness-evidence-proof-pack:json';
    check: 'npm run zavorth:live-readiness-evidence-proof-pack:check --silent';
    providerMatrix: 'npm run zavorth:provider-live-matrix --silent';
    channelMesh: 'npm run channels:mesh --silent';
    smokeProof: 'npm run provider-channel-smoke-proof:check --silent';
    terminalBackends: 'npm run zavorth:terminal-backends:check --silent';
    requireLive: 'npm run zavorth:live-readiness-evidence-proof-pack:json -- --require-live';
    nextAction: 'Final Daily Runtime Closure and Release Gate';
  };
};
