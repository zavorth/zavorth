import type { SurfaceResponse } from '../../domain/surface/application/approval-card/index.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_AGENT_PRACTICALITY_COMPLETION_VERSION =
  '2026-05-11.agent-practicality-gate-6' as const;

export type ZavorthAgentPracticalitySurface =
  | 'cli'
  | 'web'
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'signal'
  | 'imessage';

export type ZavorthAgentPracticalityStatus = 'passed' | 'attention' | 'blocked';

export type ZavorthAgentPracticalityAxis = {
  id: string;
  label: string;
  status: ZavorthAgentPracticalityStatus;
  evidence: string;
};

export type ZavorthAgentPracticalitySurfaceProjection = {
  surface: ZavorthAgentPracticalitySurface;
  status: ZavorthAgentPracticalityStatus;
  commandCount: number;
  primaryCommands: string[];
  fallbackTextAvailable: boolean;
  interactiveActionsAvailable: boolean;
  evidence: string;
};

export type ZavorthAgentPracticalityCompletionSnapshot = {
  contractVersion: typeof ZAVORTH_AGENT_PRACTICALITY_COMPLETION_VERSION;
  generatedAt: string;
  source: 'ZavorthAgentPracticalityCompletionService';
  status: ZavorthAgentPracticalityStatus;
  axes: ZavorthAgentPracticalityAxis[];
  surfaceProjections: ZavorthAgentPracticalitySurfaceProjection[];
  runtimeSurface: {
    response: SurfaceResponse;
    commands: string[];
    actionIds: string[];
  };
  zavorthControlProjection: {
    available: boolean;
    operationalFieldsRequired: string[];
    actionsRequired: string[];
    timelineRequired: true;
    receiptsRequired: true;
    noVisualMutation: true;
  };
  safety: {
    noWorkspaceMutation: true;
    noExternalIo: true;
    noRawSecretsSerialized: true;
    mutationStillRequiresApproval: true;
    visualChangesRequireOwnerApproval: true;
  };
  nextArchitectureSuggestion: {
    title: 'Vision, Computer And Device Control Plane';
    shouldSuggestAfterStage6: true;
    scope: string[];
  };
};
