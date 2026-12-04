import { CONTRACTS } from '../registry.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_CAPABILITY_CERTIFICATION_PACK_CONTRACT_VERSION = CONTRACTS.ZAVORTH_CAPABILITY_CERTIFICATION_PACK;

export type ZavorthCapabilityCertificationStatus = 'passed' | 'attention' | 'blocked';

export type ZavorthCapabilityCertificationStageId =
  | 'freeze-baseline'
  | 'provider-certification'
  | 'cli-tui-premium'
  | 'gateway-multichannel'
  | 'execution-backends'
  | 'skill-ecosystem'
  | 'skill-curator'
  | 'zavorthControl-polish'
  | 'final-certification';

export type ZavorthCapabilityCertificationStage = {
  id: ZavorthCapabilityCertificationStageId;
  label: string;
  status: ZavorthCapabilityCertificationStatus;
  evidence: string[];
  command: string;
};

export type ZavorthGatewayMatrixChannel = {
  id: 'cli' | 'web' | typeof CHANNEL_IDS.telegram | typeof CHANNEL_IDS.discord | 'slack' | 'whatsapp' | 'signal' | 'email' | 'api' | string;
  label: string;
  status: 'live' | 'configured' | 'configurable';
  naturalFirst: boolean;
  smartCommands: boolean;
  approvalIntentResolver: boolean;
  receipts: boolean;
  redaction: boolean;
  richActions: boolean;
  nextCommand: string;
};

export type ZavorthExecutionBackendMatrixEntry = {
  id: 'local-supervised' | 'docker' | 'wsl' | 'ssh' | 'vercel-sandbox' | 'daytona' | 'generic-container';
  label: string;
  status: 'available' | 'configurable' | 'not-configured';
  isolation: 'process' | 'container' | 'vm' | 'remote-container' | 'remote-shell';
  approvalRequiredForHighRisk: true;
  allowedCwdRequired: true;
  timeoutRequired: true;
  envAllowlistRequired: true;
  noSecretDump: true;
  receiptRequired: true;
  liveByDefault: false;
  nextCommand: string;
};

export type ZavorthSkillEcosystemNativeCategory = {
  id:
    | 'dev'
    | 'research'
    | 'ops'
    | 'security'
    | 'browser'
    | 'files-docs'
    | 'data'
    | 'communication'
    | 'finance-transaction-safe'
    | 'media';
  skillId: string;
  title: string;
  risk: 'low' | 'medium' | 'high';
  requiredApproval: 'none' | 'tool-preview' | 'owner-approval';
};

export type ZavorthCapabilityCertificationSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_CAPABILITY_CERTIFICATION_PACK_CONTRACT_VERSION;
  surface: 'capability-certification-pack';
  status: ZavorthCapabilityCertificationStatus;
  summary: {
    stages: number;
    passed: number;
    attention: number;
    blocked: number;
    providerRoutes: number;
    requiredProviderCertificationRoutes: number;
    missingProviderCertificationRoutes: string[];
    gatewayChannels: number;
    executionBackends: number;
    nativeSkillCategories: number;
    conceptualExternalReferenceLeaks: number;
    securityReady: boolean;
  };
  stages: ZavorthCapabilityCertificationStage[];
  providerCertification: {
    requiredRoutes: string[];
    missingRoutes: string[];
    routeCount: number;
    catalogOnlyUntilLiveProof: true;
    noRawSecretsSerialized: true;
  };
  gatewayMatrix: {
    channels: ZavorthGatewayMatrixChannel[];
    safety: {
      allChannelsUseNaturalFirstContract: boolean;
      allSensitiveActionsUseApprovalResolver: boolean;
      notConfiguredIsExplicit: true;
    };
  };
  executionBackends: {
    entries: ZavorthExecutionBackendMatrixEntry[];
    safety: {
      noBackendLiveByDefault: true;
      highRiskRequiresApproval: true;
      receiptRequired: true;
      secretDumpBlocked: true;
    };
  };
  skillEcosystem: {
    nativeCategories: ZavorthSkillEcosystemNativeCategory[];
    draftImportsOnly: true;
    noExternalCodeCopy: true;
    mutationRequiresApproval: true;
  };
  commands: {
    baseline: 'zavorth capability-certification --json';
    providers: 'zavorth providers consistency';
    tui: 'zavorth tui';
    gatewayMatrix: 'zavorth gateway matrix';
    executionBackends: 'zavorth execution-backends';
    skillEcosystem: 'zavorth skill-ecosystem';
    skillCurator: 'zavorth skill-curator';
    check: 'npm run zavorth:capability-certification:check --silent';
  };
  safety: {
    noConceptualExternalReferences: boolean;
    officialModelNamesMayRemain: true;
    noLiveProviderClaimWithoutProof: true;
    noSkillMutationWithoutApproval: true;
    noExternalBackendLiveWithoutExplicitConfig: true;
    noZavorthControlStyleFork: true;
  };
};
