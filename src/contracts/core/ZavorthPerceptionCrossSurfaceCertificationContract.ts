import type { SurfaceResponse } from '../../domain/surface/application/approval-card/index.js';
import type { ZavorthPerceptionInvocationPlan } from '../runtime/ZavorthPerceptionInvocationContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_PERCEPTION_CROSS_SURFACE_CERTIFICATION_VERSION =
  '2026-05-11.perception-cross-surface-gate-6' as const;

export type ZavorthPerceptionCrossSurfaceStatus = 'passed' | 'attention' | 'blocked';

export type ZavorthPerceptionCrossSurfaceName =
  | 'cli'
  | 'web'
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'signal'
  | 'imessage';

export type ZavorthPerceptionProjectionTargetKind =
  | 'pc'
  | 'browser'
  | 'android'
  | 'device'
  | 'subagent';

export type ZavorthPerceptionCertificationScenarioId =
  | 'pc-screenshot'
  | 'browser-dom'
  | 'browser-screenshot'
  | 'adb-screenshot'
  | 'adb-ui-dump'
  | 'blocked-terminal-automation'
  | 'blocked-secrets-screen'
  | 'approval-required-tap-type-click'
  | 'cancel-pause'
  | 'receipts-retention';

export type ZavorthPerceptionSurfaceProjection = {
  surface: ZavorthPerceptionCrossSurfaceName;
  status: ZavorthPerceptionCrossSurfaceStatus;
  fallbackTextAvailable: true;
  interactiveActionsAvailable: boolean;
  commandCount: number;
  primaryCommands: string[];
  evidence: string;
};

export type ZavorthPerceptionZavorthControlTarget = {
  id: string;
  kind: ZavorthPerceptionProjectionTargetKind;
  label: string;
  status: ZavorthPerceptionCrossSurfaceStatus;
  activeObservation: boolean;
  pendingPlan: boolean;
  approvalRequired: boolean;
  artifactCount: number;
  lastScreenshotRef: string | null;
  commandHint: string;
};

export type ZavorthPerceptionZavorthControlProjection = {
  contractVersion: typeof ZAVORTH_PERCEPTION_CROSS_SURFACE_CERTIFICATION_VERSION;
  generatedAt: string;
  source: 'ZavorthPerceptionCrossSurfaceCertificationService';
  status: ZavorthPerceptionCrossSurfaceStatus;
  targets: ZavorthPerceptionZavorthControlTarget[];
  activeObservation: {
    route: string;
    targetKind: string;
    summary: string;
    readOnly: true;
  };
  pendingPlans: Array<{
    id: string;
    targetId: string;
    status: 'planned' | 'approval-required' | 'blocked';
    approvalRequired: boolean;
    commandHint: string;
  }>;
  approvals: Array<{
    reason: string;
  }>;
  artifacts: Array<{
    id: string;
    targetId: string;
    kind: 'screenshot' | 'ui-dump' | 'dom' | 'pdf' | 'vision' | 'receipt';
    redacted: true;
    rawContentStored: false;
    retentionTtlMs: number;
    commandHint: string;
  }>;
  liveSafetyStatus: {
    liveCanaryDisabledByDefault: true;
    explicitApprovalRequired: true;
    mutationRequiresApproval: true;
    hardBlocksPreserved: true;
    noVisualMutationWithoutOwnerApproval: true;
  };
  surface: {
    apiPath: '/api/zavorthControl/perception-control';
    zavorthControlPath: '/zavorthControl...sector=perception';
    channelCommand: '/vision status';
    cliCommand: 'node scripts/zavorth-perception-certification.ts';
    visualMutationApplied: false;
  };
  receipts: Array<{
    rawSecretSerialized: false;
  }>;
};

export type ZavorthPerceptionCertificationMatrixRow = {
  id: ZavorthPerceptionCertificationScenarioId;
  label: string;
  status: ZavorthPerceptionCrossSurfaceStatus;
  evidence: string;
  commandHint: string;
};

export type ZavorthPerceptionCrossSurfaceCertificationSnapshot = {
  contractVersion: typeof ZAVORTH_PERCEPTION_CROSS_SURFACE_CERTIFICATION_VERSION;
  generatedAt: string;
  source: 'ZavorthPerceptionCrossSurfaceCertificationService';
  status: ZavorthPerceptionCrossSurfaceStatus;
  naturalPlan: ZavorthPerceptionInvocationPlan;
  surfaceResponse: SurfaceResponse;
  surfaceProjections: ZavorthPerceptionSurfaceProjection[];
  zavorthControlProjection: ZavorthPerceptionZavorthControlProjection;
  certificationMatrix: ZavorthPerceptionCertificationMatrixRow[];
  liveCanary: {
    enabled: false;
    requiresExplicitFlag: true;
    requiresOwnerApproval: true;
    safeMockUsedForPhaseGate: true;
  };
  safety: {
    noWorkspaceMutation: true;
    noExternalIo: true;
    noRawSecretsSerialized: true;
    visualChangesRequireOwnerApproval: true;
    mutationStillRequiresApproval: true;
    canaryLiveOnlyWithExplicitApproval: true;
  };
  nextSafeAction: string;
  commands: {
    report: 'npm run qa:perception-surface-certification --silent';
    inspectJson: 'npm run qa:perception-surface-certification:json --silent';
    check: 'npm run qa:perception-surface-certification:check --silent';
    inspectTarget: 'npm run qa:perception-surface-certification:target --silent --id=<id>';
    nextStep: 'Perception cross-surface certification matrix matches gate-6';
  };
};
