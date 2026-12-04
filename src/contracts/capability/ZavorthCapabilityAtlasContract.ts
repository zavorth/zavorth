import { CONTRACTS } from '../registry.js';
export const ZAVORTH_CAPABILITY_ATLAS_CONTRACT_VERSION = CONTRACTS.ZAVORTH_CAPABILITY_ATLAS;

export type ZavorthCapabilityAtlasStatus = 'ready' | 'partial' | 'missing';

export type ZavorthCapabilityAtlasCategory =
  | 'agent-core'
  | 'memory'
  | 'voice'
  | 'channels'
  | 'providers'
  | 'skills'
  | 'automation'
  | 'execution'
  | 'interfaces'
  | 'extensions'
  | 'governance';

export type ZavorthCapabilityAtlasSurface = {
  llm: boolean;
  actionHarness: boolean;
  cli: boolean;
  zavorthControl: boolean;
  tui: boolean;
  docs: boolean;
};

export type ZavorthCapabilityAtlasEntry = {
  id: string;
  title: string;
  shortName: string;
  category: ZavorthCapabilityAtlasCategory;
  description: string;
  dailyUse: string;
  aliases: string[];
  actionIds: string[];
  commands: string[];
  keyFiles: string[];
  docs: string[];
  surfaces: ZavorthCapabilityAtlasSurface;
  status: ZavorthCapabilityAtlasStatus;
  statusReason: string;
  missing: string[];
  riskPosture: 'safe-read' | 'approval-gated' | 'sandboxed' | 'external-gated';
};

export type ZavorthRuntimeCapabilityReadiness = {
  status: 'pass' | 'warn' | 'fail';
  mode?: string;
  reason?: string;
  fixCommand?: string | null;
};

export type ZavorthRuntimeCapabilityLiveState = {
  state: 'dormant' | 'active' | 'degraded' | 'fail-closed';
  detail?: string;
  recordedAt: string;
};

export type ZavorthRuntimeCapabilityEntry = {
  id: string;
  label: string;
  category: ZavorthCapabilityAtlasCategory;
  riskPosture: ZavorthCapabilityAtlasEntry['riskPosture'];
  isPublicSurface: boolean;
  bootProgressStage?: string;
  readiness: ZavorthRuntimeCapabilityReadiness;
  runtimeState?: ZavorthRuntimeCapabilityLiveState;
};

export type ZavorthCapabilityAtlasSnapshot = {
  contractVersion: typeof ZAVORTH_CAPABILITY_ATLAS_CONTRACT_VERSION;
  generatedAt: string;
  surface: 'capability-atlas';
  projectRoot: string;
  status: ZavorthCapabilityAtlasStatus;
  summary: {
    total: number;
    ready: number;
    partial: number;
    missing: number;
    llmVisible: number;
    actionHarnessBacked: number;
    cliVisible: number;
    zavorthControlVisible: number;
    tuiVisible: number;
  };
  categories: Record<ZavorthCapabilityAtlasCategory, number>;
  entries: ZavorthCapabilityAtlasEntry[];
  runtimeCapabilities: ZavorthRuntimeCapabilityEntry[];
  llmContextBlock: string;
  commands: {
    status: string;
    json: string;
    lookup: string;
    actionLookup: string;
  };
  safety: {
    readOnlyInventory: true;
    noSecretsSerialized: true;
    missingMeansNotDiscoverableNotAbsent: true;
    actionHarnessRemainsSourceForMutation: true;
  };
};
