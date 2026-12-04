import { CONTRACTS } from '../registry.js';
export const ZAVORTH_CAPABILITY_ABSORPTION_CONTRACT_VERSION = CONTRACTS.ZAVORTH_CAPABILITY_ABSORPTION;

export type ZavorthCapabilityAbsorptionStatus =
  | 'native'
  | 'partial'
  | 'cataloged'
  | 'missing'
  | 'requires_credentials'
  | 'requires_app';

export type ZavorthCapabilityAbsorptionSource =
  | 'zavorth'
  | 'catalog-seed'
  | 'zavorth-native'
  | 'ecosystem-signal';

export type ZavorthCapabilityAbsorptionCategory =
  | 'governance'
  | 'onboarding'
  | 'channel'
  | 'provider'
  | 'learning'
  | 'skill'
  | 'zavorthControl'
  | 'cli'
  | 'browser'
  | 'computer-use'
  | 'scheduler'
  | 'execution-backend'
  | 'native-app'
  | 'plugin'
  | 'voice'
  | 'memory'
  | 'qa';

export type ZavorthCapabilityAbsorptionItem = {
  id: string;
  label: string;
  category: ZavorthCapabilityAbsorptionCategory;
  source: ZavorthCapabilityAbsorptionSource;
  desiredOutcome: string;
  status: ZavorthCapabilityAbsorptionStatus;
  zavorthNativeSurface: string;
  currentEvidence: string[];
  missingForFullNative: string[];
  risks: string[];
  nextLane:
    | 'lane-channel-deepening'
    | 'lane-learning-loop'
    | 'lane-zavorth-control'
    | 'lane-browser-computer-use'
    | 'lane-execution-backends'
    | 'lane-satellite-apps'
    | 'lane-plugin-sdk'
    | 'lane-live-product-qa'
    | 'already-native';
};

export type ZavorthCapabilityAbsorptionSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_CAPABILITY_ABSORPTION_CONTRACT_VERSION;
  source: 'ZavorthCapabilityAbsorptionService';
  status: 'passed' | 'attention' | 'blocked';
  items: ZavorthCapabilityAbsorptionItem[];
  summary: {
    total: number;
    native: number;
    partial: number;
    cataloged: number;
    missing: number;
    requiresCredentials: number;
    requiresApp: number;
    catalogSeeded: number;
    zavorthNativeSeeded: number;
    ecosystemSignals: number;
    nextLanes: Record<ZavorthCapabilityAbsorptionItem['nextLane'], number>;
    liveProofStillRequired: number;
    rawSecretsSerialized: false;
    externalIoPerformed: false;
    workspaceMutationPerformed: false;
  };
  policy: {
    catalogIsNotLiveProof: true;
    everyLiveAdapterNeedsCredentialProof: true;
    securityPolicyCannotBeLearnedAway: true;
    channelsRequirePairingOrAllowlist: true;
    appsRequireSeparateSignedArtifacts: true;
    rawSecretsSerialized: false;
  };
  commands: {
    inspect: 'npm run zavorth:capability-absorption';
    inspectJson: 'npm run zavorth:capability-absorption:json';
    check: 'npm run zavorth:capability-absorption:check --silent';
    next: 'Channel Deepening';
  };
};
