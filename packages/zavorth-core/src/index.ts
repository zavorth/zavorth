/**
 * `@zavorth/core` — the shared domain vocabulary of Zavorth.
 *
 * The Electron desktop and the web cockpit speak the same words because they
 * import the same words from here. Nothing in this package knows about a
 * user interface, an operating system or a transport: it only describes
 * what a Zavorth run is, what it may spend, what it may do and what it
 * hands over.
 */

export type { ActorKind, ActorRef } from './contracts';
export type { InstantMs } from './contracts';
export type { Page, PageRequest } from './contracts';
export type { DomainError, DomainResult } from './contracts';
export type { OperationReceipt } from './contracts';

export { EFFORT_LEVELS, normalizeEffortLevel } from './domain/effort';
export type { EffortLevel } from './domain/effort';
export type { ModelClass } from './domain/effort';
export { mapEffortToProviderReasoning } from './domain/effort';
export type { ProviderReasoningEffort } from './domain/effort';
export { mapEffortToInternalEffort } from './domain/effort';
export type { InternalEffort } from './domain/effort';
export {
  EFFORT_BUDGET_DEFAULTS,
  MAX_EFFORT_BUDGET_CENTS,
  resolveEffortBudget,
  resolveMaxCents,
} from './domain/effort';
export type { EffortBudget, EffortBudgetOverride } from './domain/effort';
export {
  EFFORT_REASONING_SUMMARIES,
  EFFORT_ROUTINGS,
  getEffortReasoningSummary,
  getEffortRouting,
} from './domain/effort';
export type { EffortRouting } from './domain/effort';
export { resolveEffortApproval } from './domain/effort';
export type { EffortApprovalDecision, EffortApprovalReason } from './domain/effort';
export {
  DEFAULT_REASONING_SCALE,
  DEFAULT_REASONING_SCALE_CAP,
  REASONING_SCALE_ORDER,
  decideReasoningScale,
  rankReasoningScale,
} from './domain/effort';
export type {
  ProviderReasoningScale,
  ReasoningScaleDecision,
  ReasoningScaleDecisionReason,
} from './domain/effort';

export type {
  ApprovalChoice,
  ApprovalDecision,
  ApprovalGrant,
  ApprovalGrantScope,
  ApprovalMode,
  ApprovalPosture,
  ApprovalReceipt,
  ApprovalRiskLevel,
  ApprovalSource,
  AutonomyLevel,
  RiskBudgetMode,
} from './domain/approval';
export {
  PENDING_APPROVAL_TTL_MINUTES,
  RISK_MAX_DURATION_MINUTES,
  computeGrantExpiry,
  computePendingApprovalExpiry,
} from './domain/approval';
export { resolvePendingApproval } from './domain/approval';
export type {
  PendingApprovalRequest,
  PendingApprovalResolution,
  PendingApprovalState,
} from './domain/approval';

export { createRosterEntry } from './domain/agents';
export type {
  AgentApprovalBoundary,
  AgentBudgetLimits,
  AgentCapabilityScope,
  AgentComposition,
  AgentEvidencePolicy,
  AgentLifecyclePolicy,
  FilesystemCapability,
  NetworkCapability,
  RosterEntry,
  RosterEntryInput,
} from './domain/agents';
export { createPersona } from './domain/agents';
export type {
  AgentIsolationMode,
  AgentPersona,
  PersonaInput,
  PersonaPosture,
  PersonaRoutine,
} from './domain/agents';
export {
  HANDOFF_ENVELOPE_VERSION,
  createHandoffReceipt,
  createHandoffSnapshot,
  renderHandoffMarkdown,
} from './domain/agents';
export type {
  HandoffReceipt,
  HandoffSection,
  HandoffSectionId,
  HandoffSnapshot,
  HandoffSnapshotInput,
} from './domain/agents';
export { selectUsableModel } from './domain/agents';
export type { ModelScope } from './domain/agents';
export {
  createBlockedSkillScope,
  createScopedSkillScope,
  evaluateSkillScope,
} from './domain/agents';
export type {
  SkillScope,
  SkillScopeDecision,
  SkillScopeInput,
  SkillScopeMode,
  SkillScopeOutcome,
  SkillToolCall,
} from './domain/agents';
export {
  WORKSPACE_AUDIENCE_PROFILE_IDS,
  WORKSPACE_AUDIENCE_PROFILES,
  parseWorkspaceAudienceProfileId,
  resolveWorkspaceAudienceProfile,
  isToolsetRecommendedForAudience,
} from './domain/agents';
export type {
  AudienceCopyTone,
  AudienceInterfaceMode,
  AudienceToolExposurePreset,
  WorkspaceAudienceProfile,
  WorkspaceAudienceProfileId,
  WorkspaceToolsetKey,
} from './domain/agents';

export {
  DEFAULT_MARKETPLACE_CATEGORIES,
  DEFAULT_MARKETPLACE_CONFIG,
} from './domain/marketplace';
export type {
  AgentAdapterKind,
  AgentMarketplaceEntry,
  MarketplaceConfig,
  SkillMarketplaceEntry,
  SkillRiskLevel,
  SkillTrustLevel,
} from './domain/marketplace';
export {
  filterAgentCatalogueByConfig,
  rankAgentCatalogue,
  rankSkillCatalogue,
  searchAgentCatalogue,
  searchSkillCatalogue,
} from './domain/marketplace';
export type { CatalogueQuery } from './domain/marketplace';

export {
  createGatewayFailure,
  createGatewayRequest,
  createGatewaySuccess,
} from './infrastructure/gateway';
export type {
  GatewayClient,
  GatewayError,
  GatewayErrorCode,
  GatewayOutcome,
  GatewayRequestEnvelope,
  GatewayResponseEnvelope,
  GatewayTransport,
} from './infrastructure/gateway';
export { GatewayRequestError, isGatewayRequestError } from './infrastructure/gateway';

// Failure domain
export {
  ERROR_SURFACE_LAYERS,
  ERROR_CODE_KEYS,
  isFreeTierSurface,
  isOAuthReauthSurface,
  isApiKeyRejectedSurface,
  parseErrorSurface,
  errorCardKey,
  errorRecoveryPlan,
  formatErrorDiagnostics,
} from './domain/failure';

export type {
  ErrorSurfaceLayer,
  ErrorCodeKey,
  ErrorSurface,
  ErrorCardKey,
  ErrorRecoveryPlan,
  ErrorDiagnosticsInput,
} from './domain/failure';

// Actions domain
export {
  ACTION_CATEGORIES,
  ActionRegistry,
  defaultActionRegistry,
  BUILTIN_ACTION_DEFINITIONS,
  KEYBIND_READONLY,
  PROFILE_SLOT_COUNT,
  SESSION_SLOT_COUNT,
  initializeDefaultActions,
} from './domain/actions';

export type {
  ActionCategory,
  ActionDefinition,
  ActionHandler,
  KeybindReadonly,
  RegisteredAction,
  RegisterActionOptions,
} from './domain/actions';

// Keybinds domain
export {
  IS_MAC,
  comboFromEvent,
  canonicalizeCombo,
  formatModifierToken,
  comboTokens,
  formatCombo,
  isEditableTarget,
  actionAllowedInInput,
  findBarKeyAction,
  formatFindMatchLabel,
  createFindInPageController,
} from './domain/keybinds';

export type {
  KeyInputEvent,
  FindBarAction,
  FindInPagePort,
  FindInPageController,
  FindInPageOptions,
  FindInPageStopAction,
  FindInPageResult,
} from './domain/keybinds';

export {
  STATUS_STACK_NESTING_STEP_REM,
  defaultCollapsedForKind,
  orderStatusStackGroups,
  computeNestingIndentRem,
  normalizeLifecycleSnapshot,
  createTurnUndoHistory,
  createComposerDraftUndoStack,
  DEFAULT_MAX_DRAFT_UNDO_DEPTH,
  DEFAULT_TYPING_COALESCE_MS,
  parseReferenceToken,
  resolveReferences,
} from './domain/chat';

export type {
  StatusGroupKind,
  StatusStackItem,
  StatusStackGroup,
  CheckpointRecord,
  CompactionNoticeState,
  GatewayLifecycleSnapshot,
  TurnSnapshot,
  TurnUndoHistory,
  ComposerDraftAttachment,
  ComposerDraftPoint,
  ComposerDraftUndoOptions,
  RecordUndoPointOptions,
  ComposerDraftUndoStack,
  ReferenceTrigger,
  ReferenceKind,
  ReferenceCandidate,
  ParsedReferenceToken,
  ReferenceResolverPort,
  ReferenceResolutionResult,
} from './domain/chat';

export { createMarginaliaEngine } from './domain/marginalia';
export type {
  MarginaliaTargetKind,
  MarginaliaAnnotation,
  MarginaliaSummary,
  MarginaliaEngine,
} from './domain/marginalia';

// System prompt composition (run-scoped lineage)
export {
  SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES,
  SYSTEM_PROMPT_COMPOSITION_MAX_ID_CHARS,
  SYSTEM_PROMPT_COMPOSITION_MAX_STAGES,
  SYSTEM_PROMPT_COMPOSITION_VERSION,
  SYSTEM_PROMPT_LAYERS,
  SYSTEM_PROMPT_STAGES,
  SYSTEM_PROMPT_SCOPES,
  SYSTEM_PROMPT_SUBMISSIONS,
  SYSTEM_PROMPT_DISPOSITIONS,
  SYSTEM_PROMPT_CACHE_REGIONS,
  SYSTEM_PROMPT_CONFLICT_OUTCOMES,
  systemPromptScopeUnit,
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  classifyBootstrapInjectionDisposition,
  createSystemPromptComposition,
  isSystemPromptIdentity,
  normalizeSessionSystemPromptComposition,
  buildSystemPromptLineage,
  buildSessionContextWeight,
  buildContextBreakdown,
  estimateTokens,
} from './domain/system-prompt';
export type {
  SessionSystemPromptCacheRegion,
  SessionSystemPromptComposition,
  SessionSystemPromptCompositionEntry,
  SessionSystemPromptCompositionStage,
  SessionSystemPromptConflict,
  SessionSystemPromptDisposition,
  SessionSystemPromptLayer,
  SessionSystemPromptScope,
  SessionSystemPromptStage,
  SessionSystemPromptSubmission,
  SystemPromptCompositionEntryInput,
  SystemPromptCompositionStageInput,
  SystemPromptLineage,
  SystemPromptLineageEntry,
  SystemPromptLineageStage,
  SessionContextFileOrigin,
  SessionContextToolSource,
  SessionContextWeight,
  SessionContextWeightDeferredTool,
  SessionContextWeightFile,
  SessionContextWeightSkill,
  SessionContextWeightTool,
  ContextBreakdown,
  ContextBreakdownCategory,
  ContextBreakdownCategoryId,
  ContextBreakdownEntry,
  ContextBreakdownInput,
} from './domain/system-prompt';

export {
  stableSubagentHash,
  proceduralSubagentName,
  formatSubagentDisplayName,
  allocateSubagentIdentity,
} from './domain/agents';
export type { AllocatedSubagentIdentity } from './domain/agents';

export {
  APPROVAL_TRANSPORT_KINDS,
  EXECUTION_MODES,
  EXECUTION_SECURITY_TIERS,
  EXECUTION_TARGET_KINDS,
  TURN_TRUST_LEVELS,
  mapExecutionModeToSecurityTier,
  normalizeExecutionMode,
} from './domain/execution-contracts';
export type {
  ApprovalTransportKind,
  ExecutionMode,
  ExecutionSecurityTier,
  ExecutionTargetKind,
  MemoryScopeId,
  ParticipantAddress,
  PermissionModeUpdateResult,
  PermissionModeUpdateStatus,
  TurnTrustContext,
  TurnTrustLevel,
} from './domain/execution-contracts';
