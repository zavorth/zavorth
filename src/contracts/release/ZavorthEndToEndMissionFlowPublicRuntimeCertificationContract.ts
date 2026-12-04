import { CONTRACTS } from '../registry.js';
import type {
  CanonicalApprovalsDTO,
  CanonicalChannelMeshDTO,
  CanonicalChatPreviewDTO,
  CanonicalMissionsDTO,
  CanonicalProviderMeshDTO,
  CanonicalReceiptsDTO,
  CanonicalRuntimeHealthDTO,
  CanonicalRuntimeStatusDTO,
} from '../public/rest/runtime-api-v1-dto.js';
import type { PublicRuntimeEvent } from '../public/events/sse.js';
import type { ZavorthSchedulerPerceptionDeviceLiveCompletionSnapshot } from '../scheduler/ZavorthSchedulerPerceptionDeviceLiveCompletionContract.js';
import type { ZavorthSubagentSkillLiveCompletionSnapshot } from '../core/ZavorthSubagentSkillLiveCompletionContract.js';

export const ZAVORTH_END_TO_END_MISSION_FLOW_PUBLIC_RUNTIME_CERTIFICATION_CONTRACT_VERSION = CONTRACTS.ZAVORTH_END_TO_END_MISSION_FLOW_PUBLIC_RUNTIME_CERTIFICATION;

export type ZavorthEndToEndMissionFlowCertificationStatus = 'passed' | 'attention' | 'blocked';

export type ZavorthEndToEndMissionFlowCertificationEntry = {
  id: string;
  label: string;
  status: ZavorthEndToEndMissionFlowCertificationStatus;
  surface: 'runtime-api' | 'mission' | 'approval' | 'receipt' | 'provider' | 'channel' | 'subagent-skill' | 'scheduler-perception-device' | 'events' | 'safety';
  evidence: string[];
  userVisible: boolean;
  zavorthControlCanExecute: false;
  nextAction: string | null;
};

export type ZavorthEndToEndMissionFlowPublicRuntimeCertificationSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_END_TO_END_MISSION_FLOW_PUBLIC_RUNTIME_CERTIFICATION_CONTRACT_VERSION;
  source: 'ZavorthEndToEndMissionFlowPublicRuntimeCertificationService';
  status: ZavorthEndToEndMissionFlowCertificationStatus;
  request: string;
  runtime: {
    status: CanonicalRuntimeStatusDTO;
    health: CanonicalRuntimeHealthDTO;
    providers: CanonicalProviderMeshDTO;
    channels: CanonicalChannelMeshDTO;
    approvals: CanonicalApprovalsDTO;
    receipts: CanonicalReceiptsDTO;
    missions: CanonicalMissionsDTO;
    chat: CanonicalChatPreviewDTO;
    events: {
      schemaVersion: 1;
      surface: 'runtime-events-v1';
      generatedAt: string;
      sessionId: string;
      data: PublicRuntimeEvent[];
      streaming: {
        ssePath: string;
        canonicalEventTypes: PublicRuntimeEvent['type'][];
      };
      safety: {
        zavorthControlCanExecute: false;
        policyBrokerRequiredForMutableActions: true;
        rawSecretsSerialized: false;
      };
    };
  };
  subagentSkillCompletion: ZavorthSubagentSkillLiveCompletionSnapshot;
  schedulerPerceptionDeviceCompletion: ZavorthSchedulerPerceptionDeviceLiveCompletionSnapshot;
  entries: ZavorthEndToEndMissionFlowCertificationEntry[];
  summary: {
    entries: number;
    passed: number;
    attention: number;
    blocked: number;
    previewFirst: boolean;
    approvalRequestVisible: boolean;
    receiptReady: boolean;
    missionTraceable: boolean;
    providerReadinessHonest: boolean;
    channelReadinessHonest: boolean;
    subagentSkillReady: boolean;
    schedulerPerceptionDeviceReady: boolean;
    publicRuntimeCanBypassPolicy: false;
    zavorthControlCanExecute: false;
    dashboardCanExecute?: false;
    rawSecretsSerialized: false;
    workspaceMutationPerformed: false;
    externalIoPerformed: false;
  };
  dailyUseCertification: {
    userCanAskNaturally: boolean;
    userGetsMissionPreview: boolean;
    userGetsApprovalRequestWhenNeeded: boolean;
    userGetsReceiptEvidence: boolean;
    userCanInspectProvidersAndChannels: boolean;
    liveMutationRequiresApprovalAndReadiness: true;
    zavorthControlIsProjectionOnly: true;
    cliAndApiShareRuntimeTruth: true;
  };
  safety: {
    policyBrokerRequired: true;
    previewBeforeLiveExecution: true;
    approvalDoesNotExecuteTargetAction: true;
    receiptsRequiredForTrustDecisions: true;
    noRawSecretsSerialized: true;
    noWorkspaceMutationDuringCertification: true;
    noExternalIoDuringCertification: true;
    noRuntimeBypassFromPublicSurfaces: true;
  };
  commands: {
    inspect: 'npm run zavorth:end-to-end-mission-flow-public-runtime-certification';
    inspectJson: 'npm run zavorth:end-to-end-mission-flow-public-runtime-certification:json';
    check: 'npm run zavorth:end-to-end-mission-flow-public-runtime-certification:check --silent';
    nextAction: 'Certification matrix - Live Readiness Evidence and Channel Provider Proof Pack';
  };
};
