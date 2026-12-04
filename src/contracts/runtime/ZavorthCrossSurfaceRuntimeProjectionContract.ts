import { CONTRACTS } from '../registry.js';
import type {
  ZavorthToolOrchestrationVerificationInput,
  ZavorthToolOrchestrationVerificationSnapshot,
  ZavorthToolOrchestrationVerificationStatus,
  ZavorthToolRouteKind,
} from './ZavorthToolOrchestrationVerificationContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_CROSS_SURFACE_RUNTIME_PROJECTION_CONTRACT_VERSION = CONTRACTS.ZAVORTH_CROSS_SURFACE_RUNTIME_PROJECTION;

export type ZavorthCrossSurfaceProjectionSurface =
  | 'cli'
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'signal'
  | 'imessage'
  | 'web'
  | 'api'
  | 'command_center';

export type ZavorthCrossSurfaceInteractionMode =
  | 'text'
  | 'buttons'
  | 'menu'
  | 'table'
  | 'json'
  | 'dashboard_projection';

export type ZavorthCrossSurfaceProjectionTone =
  | 'neutral'
  | 'success'
  | 'attention'
  | 'danger'
  | 'blocked';

export type ZavorthCrossSurfaceActionKind =
  | 'primary'
  | 'secondary'
  | 'approval'
  | 'setup'
  | 'verification'
  | 'blocked';

export type ZavorthCrossSurfaceRuntimeProjectionInput =
  ZavorthToolOrchestrationVerificationInput & {
    projectionSurfaces?: ZavorthCrossSurfaceProjectionSurface[] | null;
    compact?: boolean | null;
  };

export type ZavorthCrossSurfaceActionProjection = {
  id: string;
  surface: ZavorthCrossSurfaceProjectionSurface;
  kind: ZavorthCrossSurfaceActionKind;
  label: string;
  command: string;
  routeKinds: ZavorthToolRouteKind[];
  enabled: boolean;
  requiresApproval: boolean;
  reason: string;
};

export type ZavorthCrossSurfaceProjectionCard = {
  id: string;
  surface: ZavorthCrossSurfaceProjectionSurface;
  title: string;
  status: ZavorthToolOrchestrationVerificationStatus;
  tone: ZavorthCrossSurfaceProjectionTone;
  modes: ZavorthCrossSurfaceInteractionMode[];
  summary: string;
  metrics: Array<{
    label: string;
    value: string;
    tone: ZavorthCrossSurfaceProjectionTone;
  }>;
  lines: string[];
  actions: ZavorthCrossSurfaceActionProjection[];
  fallbackText: string;
  sameSemanticStatusAsRuntime: true;
};

export type ZavorthCrossSurfaceApiProjection = {
  jsonReady: true;
  noLiveActionExecuted: true;
  endpoints: Array<{
    method: 'GET' | 'POST';
    path: string;
    purpose: string;
    requiresApproval: boolean;
  }>;
  payloadShape: {
    status: ZavorthToolOrchestrationVerificationStatus;
    cards: 'ZavorthCrossSurfaceProjectionCard[]';
    receipts: 'ZavorthCrossSurfaceProjectionReceipt[]';
    safety: 'ZavorthCrossSurfaceProjectionSafety';
  };
};

export type ZavorthDashboardRuntimeProjection = {
  projectionId: string;
  title: string;
  statusPill: ZavorthToolOrchestrationVerificationStatus;
  visualMutationApplied: false;
  requiresOwnerApprovalForVisualChange: true;
  suggestedSlots: Array<'header_summary' | 'route_table' | 'actions_panel' | 'receipts_timeline' | 'channel_fallbacks'>;
  safeViewModelOnly: true;
};

export type ZavorthCrossSurfaceProjectionReceipt = {
  id: string;
  kind:
    | 'gate-5-cross-surface-projection'
    | 'surface-card'
    | 'channel-fallback'
    | 'api-projection'
    | 'dashboard-view-model'
    | 'visual-change-boundary';
  surface: ZavorthCrossSurfaceProjectionSurface | 'all';
  status: 'recorded' | 'requires-verification' | 'requires-approval' | 'blocked';
  summary: string;
};

export type ZavorthCrossSurfaceProjectionSafety = {
  noDashboardVisualMutation: true;
  dashboardIsViewModelOnly: true;
  noLiveActionExecuted: true;
  sameSemanticsAcrossSurfaces: true;
  telegramNotPrivileged: true;
  channelFallbacksRequired: true;
  rawSecretsSerialized: false;
};

export type ZavorthCrossSurfaceRuntimeProjectionSnapshot = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_CROSS_SURFACE_RUNTIME_PROJECTION_CONTRACT_VERSION;
  source: 'ZavorthCrossSurfaceRuntimeProjectionService';
  phase: 'checkpoint-5-cross-surface-runtime-projection';
  status: ZavorthToolOrchestrationVerificationStatus;
  request: {
    surface: string;
    actorId: string | null;
    textPreview: string;
    rawSecretsSerialized: false;
  };
  toolOrchestration: ZavorthToolOrchestrationVerificationSnapshot;
  surfaceCards: ZavorthCrossSurfaceProjectionCard[];
  apiProjection: ZavorthCrossSurfaceApiProjection;
  dashboardProjection: ZavorthDashboardRuntimeProjection;
  channelFallbacks: Record<ZavorthCrossSurfaceProjectionSurface, string>;
  receipts: ZavorthCrossSurfaceProjectionReceipt[];
  safety: ZavorthCrossSurfaceProjectionSafety;
  summary: {
    surfaces: number;
    buttonSurfaces: number;
    fallbackSurfaces: number;
    actionCount: number;
    approvalActions: number;
    disabledActions: number;
    dashboardVisualMutation: boolean;
  };
  commands: {
    report: string;
    json: string;
    check: string;
    nextAction: string;
  };
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
};
