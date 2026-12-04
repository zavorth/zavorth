import { CONTRACTS } from '../../../../contracts/registry.js';
import type {
  ZavorthProviderReadinessMatrixSnapshot,
  ZavorthProviderReadinessStatus,
  ZavorthProviderProbeStatus,
} from '../../../../contracts/provider/ZavorthProviderReadinessMatrixContract.js';

export const ZAVORTH_ZAVORTH_CONTROL_PROVIDER_DASHBOARD_CONTRACT_VERSION = CONTRACTS.ZAVORTH_ZAVORTH_CONTROL_PROVIDER_DASHBOARD;
export const ZAVORTH_ZAVORTH_CONTROL_PROVIDER_COCKPIT_CONTRACT_VERSION = CONTRACTS.ZAVORTH_ZAVORTH_CONTROL_PROVIDER_DASHBOARD;

export type ZavorthControlProviderDashboardStatus = 'ready' | 'attention' | 'blocked';
export type ZavorthControlProviderCockpitStatus = ZavorthControlProviderDashboardStatus;

export type ZavorthControlProviderDashboardAction = {
  id: string;
  label: string;
  command: string;
  kind: 'read' | 'probe_packet' | 'live_probe' | 'configure' | 'select';
  providerId: string | null;
  risk: 'read' | 'sensitive';
  requiresApproval: boolean;
  zavorthControlCanExecute: false;
  summary: string;
};
export type ZavorthControlProviderCockpitAction = ZavorthControlProviderDashboardAction;

export type ZavorthControlProviderDashboardCard = {
  id: string;
  providerId: string;
  title: string;
  status: ZavorthProviderReadinessStatus;
  liveStatus: ZavorthProviderProbeStatus;
  priority: 'primary' | 'normal' | 'blocked';
  model: string | null;
  summary: string;
  evidence: {
    liveNetworkUsed: boolean;
    target: string | null;
    httpStatus: number | null;
    durationMs: number | null;
    modelCount: number | null;
    evidenceHash: string | null;
  };
  actions: ZavorthControlProviderDashboardAction[];
};
export type ZavorthControlProviderCockpitCard = ZavorthControlProviderDashboardCard;

export type ZavorthControlProviderDashboardProjection = {
  contractVersion: typeof ZAVORTH_ZAVORTH_CONTROL_PROVIDER_DASHBOARD_CONTRACT_VERSION;
  schemaVersion: 1;
  surface: 'zavorthControl-provider-dashboard' | 'zavorthControl-provider-cockpit';
  generatedAt: string;
  status: ZavorthControlProviderDashboardStatus;
  sourceMatrixContractVersion: ZavorthProviderReadinessMatrixSnapshot['contractVersion'];
  visualMutationApplied: false;
  executionAuthority: false;
  selectedProviderId: string | null;
  summary: {
    totalProviders: number;
    readyProviders: number;
    livePassed: number;
    liveFailed: number;
    liveBlocked: number;
    missingAuth: number;
    missingBaseUrl: number;
    needsProbe: number;
  };
  cards: ZavorthControlProviderCockpitCard[];
  actions: ZavorthControlProviderCockpitAction[];
  healthChecks: Array<{
    id: string;
    label: string;
    status: ZavorthControlProviderCockpitStatus;
    detail: string;
  }>;
  receipts: Array<{
    id: string;
    kind: 'matrix' | 'live-evidence' | 'safety';
    status: 'recorded' | 'not-run' | 'blocked';
    providerId: string | null;
    detail: string;
    evidenceHash: string | null;
  }>;
  zavorthControlProjection: {
    route: '/control';
    endpoint: '/api/providers/readiness';
    renderMode: 'projection-only';
    visualApprovalRequired: true;
    canRenderCardsAfterApproval: true;
  };
  safety: {
    noRawProviderSecrets: true;
    normalRenderMakesNoNetworkCalls: true;
    liveProbeRequiresExplicitOperatorAction: true;
    zavorthControlCannotExecuteProviderCalls: true;
  };
  nextAction: string;
};

export type ZavorthControlProviderCockpitProjection = ZavorthControlProviderDashboardProjection;

