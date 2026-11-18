import { CONTRACTS } from '../../../contracts/registry.js';
import type {
  UniversalAgentChannel,
  UniversalAgentRunStatus,
  UniversalToolRiskLevel,
} from '../../execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { ZavorthLlmBrainSnapshot } from '../../../contracts/runtime/ZavorthLlmBrainContract.js';
import type { ZavorthAgentMaturitySnapshot } from '../../execution/application/ZavorthAgentMaturityService.js';

export const EXPERIENCE_SNAPSHOT_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_SNAPSHOT;
export const EXPERIENCE_COMMAND_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_COMMAND;
export const EXPERIENCE_PLAN_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_PLAN;
export const LEARNING_CANDIDATE_CONTRACT_VERSION = CONTRACTS.LEARNING_CANDIDATE;
export const EXPERIENCE_ACTION_CARD_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_ACTION_CARD;
export const EXPERIENCE_DIFF_REVIEW_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_DIFF_REVIEW;
export const EXPERIENCE_EXECUTION_GRAPH_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_EXECUTION_GRAPH;
export const EXPERIENCE_CONTEXT_RECOVERY_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_CONTEXT_RECOVERY;
export const EXPERIENCE_AUTO_HEALING_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_AUTO_HEALING;
export const EXPERIENCE_PULSE_BRIEF_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_PULSE_BRIEF;
export const EXPERIENCE_RESPONSE_PROFILE_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_RESPONSE_PROFILE;

export type ExperienceSurface = UniversalAgentChannel;

export type ExperienceHealthStatus = 'ready' | 'attention' | 'blocked' | 'offline';

export type ExperienceJourneyKind =
  | 'conversation'
  | 'first-run'
  | 'provider-setup'
  | 'channel-setup'
  | 'workspace-review'
  | 'code-task'
  | 'security-audit'
  | 'explain-block'
  | 'approval'
  | 'memory'
  | 'learning'
  | 'zavorthControl'
  | 'diagnostics'
  | 'release'
  | 'automation';

export type ExperienceLearningCandidateState =
  | 'pending'
  | 'promoted'
  | 'rejected'
  | 'quarantined'
  | 'revoked';

export type ExperienceLearningDecision = 'approve' | 'reject' | 'promote' | 'revoke' | 'reset' | 'export';

export type ExperienceApprovalDecision = 'approve' | 'reject';

export type ExperienceAutonomyMode = 'manual' | 'governed' | 'speculative';

export type ExperienceResponseProfileId = 'short' | 'dev' | 'executive' | 'mentor';

export type ExperienceCommandIntent =
  | 'ask'
  | 'run'
  | 'open-zavorthControl'
  | 'diagnose'
  | 'approve'
  | 'reject'
  | 'learn'
  | 'memory'
  | 'setup'
  | 'unknown';

export type ExperienceCommand = {
  contractVersion: typeof EXPERIENCE_COMMAND_CONTRACT_VERSION;
  text: string;
  intent?: ExperienceCommandIntent;
  surface: ExperienceSurface;
  userId: string;
  sessionId?: string | null;
  workspace?: string | null;
  trustMode?: 'protected' | 'collaborator' | 'autonomous' | 'unknown';
  autonomyMode?: ExperienceAutonomyMode;
  approval?: {
    id: string;
    decision: ExperienceApprovalDecision;
  } | null;
  actionCardDecision?: {
    cardId: string;
    actionId: string;
  } | null;
  diffDecision?: {
    reviewId: string;
    targetId: string;
    decision: 'approve-plan' | 'approve-file' | 'approve-hunk' | 'reject-hunk' | 'retry-without-hunk';
  } | null;
  contextRecoveryDecision?: {
    recoveryId: string;
    optionId: string;
  } | null;
  responseProfile?: ExperienceResponseProfileId | null;
  learning?: {
    candidateId?: string | null;
    decision: ExperienceLearningDecision;
  } | null;
  metadata?: Record<string, unknown>;
};

export type ExperienceAction = {
  id: string;
  label: string;
  kind: 'natural' | 'navigation' | 'approval' | 'learning' | 'diagnostic' | 'safety' | 'execution' | 'diff' | 'context' | 'healing';
  command?: string | null;
  route?: string | null;
  risk: UniversalToolRiskLevel;
  requiresApproval: boolean;
  reason: string;
};

export type ExperiencePlanStep = {
  id: string;
  title: string;
  detail: string;
  status: 'pending' | 'running' | 'done' | 'blocked';
};

export type ExperiencePlan = {
  contractVersion: typeof EXPERIENCE_PLAN_CONTRACT_VERSION;
  id: string;
  kind: ExperienceJourneyKind;
  title: string;
  summary: string;
  nextSafeAction: string;
  risk: UniversalToolRiskLevel;
  requiresApproval: boolean;
  shouldExecuteAgent: boolean;
  steps: ExperiencePlanStep[];
  actions: ExperienceAction[];
  metadata?: Record<string, unknown>;
};

export type ExperienceAgentState = {
  status: ExperienceHealthStatus;
  label: string;
  summary: string;
  activeRunId: string | null;
  activeRunStatus: UniversalAgentRunStatus | null;
  modelLabel: string | null;
  providerLabel: string | null;
};

export type ExperienceChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  text: string;
  createdAt: string;
  runId?: string | null;
};

/** Desktop-oriented surface projection for rich approval controls. */
export type ExperienceApprovalSurfaceProjection = {
  shortcuts?: Array<{ key: string; choice?: string | null; optionId?: string; label?: string }>;
  copyTargets?: Array<{ id: string; label: string; value: string }>;
  openReceipt?: { label?: string; href?: string; approvalId?: string } | null;
  surfaceActions?: unknown[];
  keyboardShortcuts?: boolean;
};

export type ExperienceApproval = {
  id: string;
  runId: string;
  title: string;
  reason: string;
  /** Desktop/API alias for reason (ApprovalItem.summary). */
  summary?: string;
  risk: UniversalToolRiskLevel;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  actions: ExperienceAction[];
  /** Rich controls for desktop (and other surface consumers). */
  surfaceProjection?: ExperienceApprovalSurfaceProjection | null;
};

export type ExperienceTimelineItem = {
  id: string;
  runId?: string | null;
  title: string;
  detail: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'blocked';
  kind: 'intent' | 'planning' | 'tool' | 'approval' | 'memory' | 'reply' | 'receipt' | 'learning' | 'status';
  createdAt: string;
};

export type ExperienceReceipt = {
  id: string;
  title: string;
  detail: string;
  status: 'ready' | 'pending' | 'blocked' | 'failed';
  source: 'run' | 'approval' | 'learning' | 'safety' | 'system' | 'self-healing';
  createdAt: string;
};

export type ExperienceMemorySignal = {
  id: string;
  title: string;
  summary: string;
  layer: string;
  confidence?: number | null;
};

export type ExperienceLearningCandidate = {
  contractVersion: typeof LEARNING_CANDIDATE_CONTRACT_VERSION;
  id: string;
  title: string;
  origin: string;
  observedPattern: string;
  recommendation: string;
  confidence: number;
  impact: string;
  dataUsed: string[];
  suggestedAction: string;
  state: ExperienceLearningCandidateState;
  createdAt: string;
  updatedAt: string;
};

export type ExperienceDailySnapshot = {
  summary: string;
  activeTask: string | null;
  health: ExperienceHealthStatus;
  nextSteps: string[];
  pendingApprovals: number;
  pendingLearning: number;
  pulse?: ExperiencePulseBrief;
  responseProfile?: ExperienceResponseProfile;
};

export type ExperienceResponseProfile = {
  contractVersion: typeof EXPERIENCE_RESPONSE_PROFILE_CONTRACT_VERSION;
  id: ExperienceResponseProfileId;
  label: string;
  summary: string;
  tone: string;
  structure: string[];
  defaultDetail: 'compact' | 'balanced' | 'deep';
  appliesTo: ExperienceSurface[];
  commands: string[];
  canChange: boolean;
};

export type ExperiencePulseBrief = {
  contractVersion: typeof EXPERIENCE_PULSE_BRIEF_CONTRACT_VERSION;
  headline: string;
  summary: string;
  lastActivity: string | null;
  activeTask: string | null;
  bestNextAction: ExperienceAction;
  pending: {
    approvals: number;
    learning: number;
    receipts: number;
  };
  highlights: string[];
  risks: string[];
  learning: {
    summary: string;
    pending: number;
  };
  receipts: string[];
  profile: ExperienceResponseProfile;
  generatedAt: string;
};

export type ExperienceActionCard = {
  contractVersion: typeof EXPERIENCE_ACTION_CARD_CONTRACT_VERSION;
  id: string;
  source: 'approval' | 'mutation' | 'sandbox' | 'learning' | 'context-recovery' | 'system' | 'self-healing';
  title: string;
  summary: string;
  risk: UniversalToolRiskLevel;
  status: 'pending' | 'approved' | 'rejected' | 'blocked' | 'ready';
  scope: string;
  sandbox: string;
  affectedFiles: string[];
  affectedCommands: string[];
  ttlSeconds: number | null;
  receiptHint: string;
  actions: ExperienceAction[];
  createdAt: string;
};

export type ExperienceDiffHunk = {
  id: string;
  header: string;
  status: 'pending' | 'approved' | 'rejected';
  addedLines: number;
  removedLines: number;
  preview: string[];
  risk: UniversalToolRiskLevel;
};

export type ExperienceDiffFile = {
  id: string;
  path: string;
  status: 'pending' | 'approved' | 'rejected';
  addedLines: number;
  removedLines: number;
  hunks: ExperienceDiffHunk[];
};

export type ExperienceDiffReview = {
  contractVersion: typeof EXPERIENCE_DIFF_REVIEW_CONTRACT_VERSION;
  id: string;
  runId: string | null;
  title: string;
  summary: string;
  status: 'empty' | 'pending' | 'partially-approved' | 'approved' | 'rejected';
  risk: UniversalToolRiskLevel;
  files: ExperienceDiffFile[];
  actions: ExperienceAction[];
  recomposition?: {
    status: 'ready' | 'needs-sandbox' | 'conflict' | 'blocked';
    selectedHunks: string[];
    rejectedHunks: string[];
    summary: string;
    requiresSandbox: boolean;
  };
};

export type ExperienceExecutionGraphNode = {
  id: string;
  label: string;
  kind: 'prompt' | 'safety' | 'router' | 'llm' | 'tool' | 'sandbox' | 'critic' | 'receipt' | 'approval';
  status: 'pending' | 'running' | 'done' | 'blocked' | 'failed';
  detail: string;
  createdAt: string;
};

export type ExperienceExecutionGraph = {
  contractVersion: typeof EXPERIENCE_EXECUTION_GRAPH_CONTRACT_VERSION;
  nodes: ExperienceExecutionGraphNode[];
  edges: Array<{ from: string; to: string; label: string }>;
};

export type ExperienceContextRecoveryOption = {
  id: string;
  label: string;
  detail: string;
  command: string;
  confidence: number;
};

export type ExperienceContextRecovery = {
  contractVersion: typeof EXPERIENCE_CONTEXT_RECOVERY_CONTRACT_VERSION;
  id: string;
  status: 'idle' | 'needs-selection' | 'resolved';
  question: string;
  options: ExperienceContextRecoveryOption[];
  overflow?: {
    totalOptions: number;
    shownOptions: number;
    hasOverflow: boolean;
    /** @deprecated Use zavorthControlCommand. Kept for cross-surface compatibility. */
    dashboardCommand?: string;
    zavorthControlCommand: string;
  };
};

export type ExperienceAutoHealing = {
  contractVersion: typeof EXPERIENCE_AUTO_HEALING_CONTRACT_VERSION;
  status: 'idle' | 'running' | 'passed' | 'failed' | 'blocked';
  attempt: number;
  maxAttempts: number;
  lastErrorSummary: string | null;
  proposedCorrection: string | null;
  validationCommand: string | null;
  budget?: {
    elapsedMs: number;
    maxElapsedMs: number;
    tokenBudget: number | null;
    tokensUsed: number | null;
    estimatedCostUsd: number | null;
    cancellable: boolean;
    cancelCommand: string | null;
  };
  cancelRequested?: boolean;
};

export type ExperienceReasoningSummary = {
  understood: string;
  risk: UniversalToolRiskLevel;
  tools: string[];
  approvalReason: string | null;
  result: string;
  nextAction: string;
};

export type ExperienceTrustLens = {
  status: ExperienceHealthStatus;
  title: string;
  summary: string;
  risk: UniversalToolRiskLevel;
  approvalCount: number;
  sandbox: {
    mode: string;
    available: boolean;
    detail: string;
  };
  preferences: Array<{
    id: string;
    label: string;
    enabled: boolean;
    revocable: boolean;
  }>;
  actions: ExperienceAction[];
};

export type ExperienceJourneySnapshot = {
  id: string;
  kind: ExperienceJourneyKind;
  title: string;
  summary: string;
  status: 'idle' | 'planning' | 'running' | 'waiting_approval' | 'completed' | 'blocked';
  steps: ExperiencePlanStep[];
};

export type ExperienceFirstRunStep = {
  id: 1 | 2 | 3;
  key: string;
  title: string;
  prompt: string;
  examples: string[];
  done: boolean;
  value: string | null;
};

export type ExperienceFirstRunSnapshot = {
  contractVersion: 'zavorth-first-run-human/1';
  required: boolean;
  completed: boolean;
  currentStep: 1 | 2 | 3 | 4;
  headline: string;
  summary: string;
  nextPrompt: string | null;
  welcomeLines: string[];
  steps: ExperienceFirstRunStep[];
};

export type ExperienceSuperpower = {
  id: string;
  title: string;
  summary: string;
  howToAsk: string;
  examples: string[];
  trustLabel: string;
  ready: boolean;
  nextStep: string | null;
};

export type ExperienceSuperpowersSnapshot = {
  contractVersion: 'zavorth-human-superpowers/1';
  headline: string;
  summary: string;
  readyCount: number;
  learnedCount: number;
  powers: ExperienceSuperpower[];
};

export type ExperienceReachPath = {
  id: string;
  title: string;
  summary: string;
  statusLabel: string;
  ready: boolean;
  stable: boolean;
  recommended: boolean;
  howToStart: string;
  nextStep: string | null;
  productTier: string;
};

export type ExperienceReachSnapshot = {
  contractVersion: 'zavorth-human-reach/1';
  headline: string;
  summary: string;
  preferredPathId: string | null;
  stableReadyCount: number;
  paths: ExperienceReachPath[];
};

export type ExperienceSnapshot = {
  contractVersion: typeof EXPERIENCE_SNAPSHOT_CONTRACT_VERSION;
  generatedAt: string;
  surface: ExperienceSurface;
  sessionId: string | null;
  workspace: string | null;
  agent: ExperienceAgentState;
  journey: ExperienceJourneySnapshot;
  chat: {
    messages: ExperienceChatMessage[];
    suggestions: string[];
  };
  approvals: ExperienceApproval[];
  timeline: ExperienceTimelineItem[];
  receipts: ExperienceReceipt[];
  memory: {
    signals: ExperienceMemorySignal[];
    summary: string;
  };
  learning: {
    candidates: ExperienceLearningCandidate[];
    summary: string;
    pending: number;
  };
  firstRun?: ExperienceFirstRunSnapshot;
  superpowers?: ExperienceSuperpowersSnapshot;
  reach?: ExperienceReachSnapshot;
  trust: ExperienceTrustLens;
  daily?: ExperienceDailySnapshot;
  responseProfile?: ExperienceResponseProfile;
  actionCards?: ExperienceActionCard[];
  diffReviews?: ExperienceDiffReview[];
  executionGraph?: ExperienceExecutionGraph;
  autoHealing?: ExperienceAutoHealing;
  contextRecovery?: ExperienceContextRecovery;
  reasoningSummary?: ExperienceReasoningSummary;
  llmBrain?: ZavorthLlmBrainSnapshot | null;
  agentMaturity?: ZavorthAgentMaturitySnapshot | null;
  nextActions: ExperienceAction[];
  health: {
    status: ExperienceHealthStatus;
    summary: string;
    warnings: string[];
  };
  /** Runtime workboard projection for Desktop hybrid sync (cold start / home refresh). */
  workboard?: Record<string, unknown> | null;
  raw?: Record<string, unknown>;
};

export type ExperienceCommandResult = {
  ok: boolean;
  handled: boolean;
  plan: ExperiencePlan;
  snapshot: ExperienceSnapshot;
  replies: ExperienceChatMessage[];
  receipts: ExperienceReceipt[];
  error: string | null;
};

export const EXPERIENCE_PROFILE_SELECTION_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_PROFILE_SELECTION;

export type ExperienceProfileOption = {
  id: string;
  label: string;
  description: string;
  active: boolean;
  availableOnSurface: boolean;
  defaultSurface: string;
  allowedSurfaces: string[];
  trustMode: string;
  autonomy: string;
  memoryMode: string;
  planningDepth: 'brief' | 'normal' | 'deep';
  command: string;
};

export type ExperienceProfileSelection = {
  contractVersion: typeof EXPERIENCE_PROFILE_SELECTION_CONTRACT_VERSION;
  activeProfileId: string | null;
  requestedProfileId: string | null;
  persistedProfileId: string | null;
  source: 'requested' | 'persisted' | 'default' | 'missing';
  surface: ExperienceSurface;
  options: ExperienceProfileOption[];
  warnings: string[];
  actions: ExperienceAction[];
};

export const EXPERIENCE_SURFACE_RENDERING_CONTRACT_VERSION = CONTRACTS.EXPERIENCE_SURFACE_RENDERING;

export type ExperienceSurfaceRendering = {
  contractVersion: typeof EXPERIENCE_SURFACE_RENDERING_CONTRACT_VERSION;
  surface: ExperienceSurface;
  profileId: string | null;
  layout: 'zavorthControl-tabs' | 'chatops-card' | 'api-json' | 'chat-first';
  density: 'compact' | 'balanced' | 'rich';
  tone: 'developer' | 'operator' | 'executive' | 'calm';
  headline: string;
  subhead: string;
  promptPlaceholder: string;
  primarySections: string[];
  secondarySections: string[];
  hiddenByDefault: string[];
  navigation: Array<{ id: string; label: string; target: string; active: boolean }>;
  limits: { maxCards: number; maxTimelineItems: number; maxSuggestions: number };
  actions: ExperienceAction[];
  warnings: string[];
};
