/**
 * ProviderControlPlaneOpsPort
 *
 * Operations port for the guarded provider control-plane application service
 * (`src/domain/providers/application/services/ProviderControlPlaneService.ts`).
 * The guarded tier cannot import the concrete catalog, selection and runtime
 * ops modules (`src/services`, `src/providers`): it reads them through this
 * port instead.
 *
 * `src/infrastructure/providers/ProviderControlPlaneOpsBridge.ts` implements
 * the port with 1:1 delegation to those concrete modules, which is also the
 * compile-time drift check: if a concrete type moves away from a mirror
 * declared here, tsc fails inside the bridge.
 *
 * Types that already exist canonically in `src/contracts/ModelPickerContract.ts`
 * are reused; everything else is a shallow structural mirror declared alongside
 * this interface (no deep nesting, no imports outside `src/contracts`).
 */

import type {
  AccessRouteCatalog,
  AccessRouteCatalogEntry,
  AccessRouteClass,
  AccessRouteReadinessCode,
  ModelCapabilityKind,
  ModelPickerContract,
  SelectedModelProfile,
} from '../provider/ModelPickerContract.js';
import type {
  CapabilityManifestTemplate,
  CapabilitySourceMapping,
} from '../capability/CapabilityNormalizationContract.js';
import type {
  ProviderProtocol,
  ResolvedModelRoute,
  RuntimeRouteInput,
} from './model/index.js';
import type { TaskRouteEffort } from './TaskRouteContract.js';
import type {
  ChatMessage,
  LlmResponse,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ChannelMeshConsistencySnapshot } from '../channel/ChannelMeshConsistencyContract.js';
import type { LiveReadinessSnapshot } from '../core/LiveReadinessContract.js';
import type { ReleaseCertificationSnapshot } from '../release/ReleaseCertificationContract.js';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';

/** Mirror of `WorkspaceTaskKind` from `src/services/WorkspaceTaskKind.ts`. */
export type WorkspaceTaskKind = 'code' | 'research' | 'design' | 'automation' | 'unknown';

/** Mirror of `WorkspaceTaskSubtype` from `src/services/WorkspaceTaskKind.ts`. */
export type WorkspaceTaskSubtype =
  | 'implementation'
  | 'debugging'
  | 'review'
  | 'testing'
  | 'web_research'
  | 'comparison'
  | 'summarization'
  | 'ui_design'
  | 'figma_design'
  | 'navigation'
  | 'form_fill'
  | 'app_control'
  | 'general'
  | 'unknown';

/** Mirror of `AIGatewayProxyStatus` from `src/services/AIGatewayProxyService.ts`. */
export type AIGatewayProxyStatus = {
  enabled: boolean;
  ready: boolean;
  running: boolean;
  pid: number | null;
  host: string;
  port: number;
  baseUrl: string;
  upstreamBaseUrl: string;
  localOnly: boolean;
  overlayFile: string | null;
  checkedAt: string;
  message: string;
};

/** Mirror of `AccessRouteHealthInput` from the catalog access-route service. */
export type AccessRouteHealthInput = {
  ready?: boolean | null;
  status?: 'healthy' | 'unhealthy' | 'unknown' | 'needs_probe' | 'not_applicable' | string | null;
  message?: string | null;
  checkedAt?: string | null;
};

/** Mirror of `AccessRouteFamilyResolution` from the catalog access-route service. */
export type AccessRouteFamilyResolution = {
  familyId: string;
  label: string;
  routeIds: string[];
  readyRouteIds: string[];
  blockedRouteIds: string[];
  explanation: string[];
};

/** Mirror of `AccessRouteResolutionSummary` from the catalog access-route service. */
export type AccessRouteResolutionSummary = {
  totalRoutes: number;
  readyRoutes: number;
  blockedRoutes: number;
  byReadinessCode: Record<AccessRouteReadinessCode, number>;
  byRouteClass: Record<AccessRouteClass, number>;
};

/** Mirror of `AccessRouteResolutionResult` from the catalog access-route service. */
export type AccessRouteResolutionResult = {
  schemaVersion: 1;
  generatedAt: string;
  routes: AccessRouteCatalogEntry[];
  byFamily: AccessRouteFamilyResolution[];
  summary: AccessRouteResolutionSummary;
};

/**
 * The slice of `AccessRouteResolutionOptions` the control plane actually
 * feeds into `resolveRoutes`.
 */
export type AccessRouteResolutionRequest = {
  generatedAt?: string;
  includeAdvanced?: boolean;
  credentials?: Record<string, unknown> | null;
  baseUrls?: Record<string, unknown> | null;
  health?: Record<string, AccessRouteHealthInput | null | undefined> | null;
  currentModels?: Record<string, string | null | undefined> | null;
  requireProbeForRouteIds?: string[] | null;
};

/** Structural stand-in for the concrete `AccessRouteResolutionService` resolver. */
export type ProviderAccessRouteResolver = {
  resolveRoutes(options?: AccessRouteResolutionRequest): AccessRouteResolutionResult;
};

/** Mirror of `ModelSelectionServiceInput` from the catalog model-selection service. */
export type ModelSelectionServiceInput = {
  contract: ModelPickerContract;
  selectedFamilyId?: string | null;
  selectedRouteId?: string | null;
  selectedModelId?: string | null;
  selectedTarget?: string | null;
  requestedCapability?: ModelCapabilityKind | null;
  requireReady?: boolean;
  fallbackOrder?: string[];
};

/** Mirror of `ModelSelectionServiceResult` from the catalog model-selection service. */
export type ModelSelectionServiceResult = {
  schemaVersion: 1;
  generatedAt: string;
  primary: SelectedModelProfile;
  selected: SelectedModelProfile;
  secondary: SelectedModelProfile[];
  fallbacks: SelectedModelProfile[];
  compatibility: {
    providerName: string;
    modelName: string | null;
    fallbackOrder: string[];
  };
  explanation: string[];
};

/**
 * Mirror of `ProviderControlPlaneSelection`, the selection payload owned by the
 * control-plane application service itself.
 */
export type ProviderControlPlaneSelectionRequest = {
  selectionKind: 'provider' | 'model';
  requestedTarget: string;
  replyLabel: string;
  effectiveProviderName: string;
  modelName?: string;
};

/**
 * Mirror of `ProviderCatalogEntry`, the catalog entry owned by the
 * control-plane application service itself.
 */
export type ProviderControlPlaneCatalogEntry = {
  id: string;
  kind: 'provider' | 'alias';
  label: string;
  effectiveProviderName: string;
  aliases: string[];
  visibility: 'public' | 'advanced';
  mode: 'cloud' | 'local' | 'hybrid' | 'alias';
  summary: string;
  currentModel: string | null;
  requirements: string[];
  readiness: 'ready' | 'needs_config' | 'needs_probe';
  ready: boolean;
  issue: string | null;
};

/** Mirror of `ProviderProfile`, owned by the control-plane application service. */
export type ProviderControlPlaneProfile = {
  id: 'balanced' | 'coding' | 'research' | 'budget' | 'local-first';
  label: string;
  summary: string;
  preferredOrder: string[];
};

/** Mirror of `ProviderCatalogCompatBuildInput` from the catalog compat layer. */
export type ProviderCatalogContractBuildRequest = {
  generatedAt: string;
  providers: ProviderControlPlaneCatalogEntry[];
  profiles: ProviderControlPlaneProfile[];
  selected: SelectedModelProfile;
  routes?: AccessRouteCatalog | null;
};

/** Mirror of `ProviderCatalogSelectionProfileInput` from the catalog compat layer. */
export type SelectedProfileBuildRequest = {
  source: SelectedModelProfile['source'];
  selection: ProviderControlPlaneSelectionRequest;
  providers: ProviderControlPlaneCatalogEntry[];
  fallbackOrder: string[];
  explanation: string[];
  modelName: string | null;
};

/** The slice of `RegisteredProvider` the guarded tier reads from the registry. */
export type RegisteredProviderCatalogEntry = {
  id: string;
  category: 'cloud' | 'silicon' | 'asian_global' | 'search_rag' | 'local' | 'aggregator';
  protocol: ProviderProtocol;
};

/** Mirror of `WorkspaceLlmStrategy` from `src/services/WorkspaceLlmProfile.ts`. */
export type WorkspaceLlmStrategyResolution = {
  providerName: string;
  modelName?: string;
  allowFallback: boolean;
  fallbackOrder: string[];
  role?: 'default' | 'strong' | 'background' | 'planner' | 'executor';
  roleReason?: string;
  effort?: TaskRouteEffort | null;
  routeKey?: string | null;
};

/** The slice of `ResolveWorkspaceLlmStrategyOptions` the control plane feeds. */
export type ResolveWorkspaceLlmStrategyRequest = {
  configuredProviderName?: string;
  isProviderUsable?: (name: string) => boolean;
  workspaceMemory?: Record<string, unknown> | null | undefined;
};

/** Audit event names the guarded provider tier emits (subset of the closed audit union). */
export type ProviderAuditEventName =
  | 'provider_invocation_started'
  | 'provider_invocation_succeeded'
  | 'provider_invocation_failed'
  | 'provider_runtime_fallback_attempted'
  | 'provider_runtime_fallback_succeeded'
  | 'provider_runtime_fallback_failed'
  | 'provider_route_attempt_started'
  | 'provider_route_attempt_succeeded'
  | 'provider_route_attempt_failed'
  | 'provider_route_fallback_succeeded'
  | 'provider_route_budget_blocked';

/** Payload slice of `SecurityAuditLogger.logWorkspaceEvent` the provider tier uses. */
export type ProviderAuditEventPayload = {
  event: ProviderAuditEventName;
  workspaceId: string;
  providerId?: string;
  durationMs?: number;
  metadata?: Record<string, string | number | boolean | undefined | Record<string, unknown> | unknown[]>;
};

/** Structural stand-in for the concrete `SecurityAuditLogger`. */
export type ProviderAuditLogger = {
  logWorkspaceEvent(payload: ProviderAuditEventPayload): void;
};

/** Mirror of `SafeNormalizedError` from `src/services/ErrorNormalizationService.ts`. */
export type ProviderNormalizedError = {
  code: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
  recoverable: boolean;
  details?: Record<string, string | number | boolean>;
};

/** Structural stand-in for the concrete `ErrorNormalizationService`. */
export type ProviderErrorNormalizer = {
  normalize(error: unknown, fallbackCode?: string): ProviderNormalizedError;
};

/** Mirror of `ResilientRouteTarget` from `src/services/ResilientRoutePolicyService.ts`. */
export type ResilientRouteTarget = {
  providerId: string;
  modelId?: string;
};

/** Mirror of `ResilientRoutePolicy` from `src/services/ResilientRoutePolicyService.ts`. */
export type ResilientRoutePolicy = {
  enabled: boolean;
  primaryProviderId?: string;
  primaryModelId?: string;
  fallbackOrder: ResilientRouteTarget[];
  timeoutMs: number;
  maxAttempts: number;
  dailyBudgetCents?: number;
  retryableErrorCodes: string[];
};

/** Mirror of `ResilientRouteAttempt` from `src/services/ResilientRoutePolicyService.ts`. */
export type ResilientRouteAttempt = {
  providerId: string;
  modelId?: string;
  status: 'started' | 'succeeded' | 'failed' | 'blocked';
  durationMs: number;
  errorCode?: string;
  errorMessage?: string;
};

/** Mirror of `ResilientRouteBudgetDecision` from `src/services/ResilientRoutePolicyService.ts`. */
export type ResilientRouteBudgetDecision = 'allowed' | 'warned' | 'blocked';

/** Mirror of `ResilientRouteBudgetEvaluation` from `src/services/ResilientRoutePolicyService.ts`. */
export type ResilientRouteBudgetEvaluation = {
  decision: ResilientRouteBudgetDecision;
  reason: string;
  dailyBudgetCents?: number;
  receiptLine?: string;
};

/**
 * The slice of `ProviderRuntimeRequest` that flows through the ops bridge.
 * All fields are optional on the concrete request as well, so the subset is
 * assignable in both directions.
 */
export type ProviderRuntimeRequestMirror = {
  providerId?: string;
  modelId?: string;
  allowFallback?: boolean;
  workspaceId?: string;
  resiliencePolicy?: ResilientRoutePolicy;
};

/** Mirror of `ProviderCapability` from the provider model registry. */
export type ProviderRuntimeCapability = 'chat' | 'tool_calling' | 'vision' | 'audio' | 'json' | 'reasoning' | 'embedding';

/** Mirror of `ResolvedProviderRuntime` from the provider model selection service. */
export type ResolvedProviderRuntimeRoute = {
  providerId: string;
  providerType: string;
  displayName: string;
  modelId: string;
  baseUrl?: string;
  capabilities: ProviderRuntimeCapability[];
  configured: boolean;
  runtimeReady: boolean;
};

/** Mirror of `ProviderInvocationResult` from the provider runtime client factory. */
export type ProviderInvocationOutcome = {
  text: string;
  finishReason?: string;
  routingReceiptId?: string;
  routingAttempts?: ResilientRouteAttempt[];
  fallbackUsed?: boolean;
  budgetDecision?: ResilientRouteBudgetDecision;
  rawError?: never;
};

/** Mirror of `ProviderRuntimeInvoker` from the provider runtime client factory. */
export type ProviderRuntimeInvoker = {
  invoke(request: { messages: unknown[]; stream?: boolean }): Promise<ProviderInvocationOutcome>;
};

/** The slice of `ProviderConfig` the fallback policy reads from the config store. */
export type ConfiguredRuntimeProvider = {
  providerId: string;
  enabled: boolean;
  requiresApiKey: boolean;
  secretRef?: string;
};

/** Structural stand-in for the concrete `ResilientRoutePolicyService`. */
export type ResilientRoutePolicyEngine = {
  policyFromRequest(request: ProviderRuntimeRequestMirror): ResilientRoutePolicy;
  buildReceiptId(workspaceId: string, startedAt?: Date): string;
  evaluateBudget(policy: ResilientRoutePolicy): ResilientRouteBudgetEvaluation;
  applyPrimaryTarget(request: ProviderRuntimeRequestMirror, policy: ResilientRoutePolicy): ProviderRuntimeRequestMirror;
  isRetryableError(errorCode: string, policy: ResilientRoutePolicy): boolean;
};

/**
 * The slice of the composition-root `LlmRuntimeService` the live canary
 * consumes. Route input/output reuse the canonical runtime-model contracts.
 */
export type ProviderLlmRuntimeFacade = {
  isProviderAvailable(name: string): boolean;
  getPreferredProviderName(): string;
  resolveRoute(input?: RuntimeRouteInput): ResolvedModelRoute;
};

/** The chat surface of a provider runtime client, mirroring `ILlmProvider.chat`. */
export type ProviderRuntimeChatClient = {
  chat(messages: ChatMessage[], tools?: ToolDefinition[], options?: ProviderChatOptions): Promise<LlmResponse>;
};

/** Mirror of `ProbeEvidenceInput` from the capability probe evidence store. */
export type ProviderProbeEvidenceInput = {
  providerId: string;
  modelId: string;
  protocol: string;
  capability: string;
  value: boolean | string | number;
  confidence?: number;
  ttlMs?: number;
};

/** Structural stand-in for the concrete `CapabilityProbeEvidenceStore`. */
export type ProviderProbeEvidenceStore = {
  record(input: ProviderProbeEvidenceInput): void;
};

/** Structural stand-in for the concrete `CapabilityNormalizationService`. */
export type CapabilitySourceNormalizer = {
  resolveSourceModule(sourceName: string | null | undefined): CapabilitySourceMapping;
  buildManifestTemplate(sourceName: string): CapabilityManifestTemplate;
};

/** Mirror of `ExtractedToolCall` from the universal tool-calling adapter. */
export type ExtractedToolCallEntry = {
  id: string;
  name: string;
  parameters: Record<string, unknown>;
  rawInvocationSnippet: string;
};

/** Mirror of `ToolCallReceipt` from the universal tool-calling adapter. */
export type ToolCallExtractionReceipt = {
  id: string;
  name: string;
  dialect: string;
  coercedFields: readonly string[];
  schemaViolations: readonly string[];
  jsonRepaired: boolean;
  nameRepaired: boolean;
  argumentsUnparsed: boolean;
};

/** Mirror of `DroppedToolCallCandidate` from the universal tool-calling adapter. */
export type DroppedToolCallCandidate = {
  name: string;
  snippet: string;
};

/** Mirror of `EmulatedToolParsingResult` from the universal tool-calling adapter. */
export type EmulatedToolParsingOutcome = {
  hasToolCalls: boolean;
  toolCalls: readonly ExtractedToolCallEntry[];
  cleanConversationalText: string;
  dialects: readonly string[];
  droppedByGrounding: number;
  receipts: readonly ToolCallExtractionReceipt[];
  droppedCandidates?: readonly DroppedToolCallCandidate[];
};

/** Mirror of `ExtractionOptions` from the universal tool-calling adapter (pack registry omitted). */
export type ToolCallExtractionOptions = {
  offeredTools?: readonly string[];
  offeredToolSchemas?: ReadonlyMap<string, ToolDefinition['parameters']>;
};

/** Mirror of `ToolInteractionPlan` from the universal tool-calling adapter. */
export type ToolInteractionTrack = 'NATIVE' | 'EMULATED' | 'UNKNOWN';
export type ToolInteractionInjection = 'full' | 'minimal' | 'none';
export type ToolInteractionPlan = {
  readonly track: ToolInteractionTrack;
  readonly injection: ToolInteractionInjection;
  readonly emulationFormat: 'XML_TAGS' | 'JSON_BLOCKS';
};

/** Mirror of `ToolInteractionInputs` from the universal tool-calling adapter. */
export type ToolInteractionInputs = {
  readonly observedTrack?: ToolCallingCapabilityTrack | null;
  readonly capability?: {
    readonly supportsNativeTools: boolean;
    readonly preferredEmulationFormat?: 'XML_TAGS' | 'JSON_BLOCKS';
  };
  readonly forceFullEmulation?: boolean;
  readonly forceMinimalHint?: boolean;
};

/** Structural stand-in for the concrete `ZavorthUniversalToolCallingAdapterService`. */
export type ToolCallingEmulationAdapter = {
  buildPromptToolSpecifications(tools: readonly ToolDefinition[], format?: 'XML_TAGS' | 'JSON_BLOCKS'): string;
  extractToolInvocations(rawText: string, options?: ToolCallExtractionOptions): EmulatedToolParsingOutcome;
  resolveToolInteractionPlan(inputs?: ToolInteractionInputs): ToolInteractionPlan;
};

/** Mirror of `ToolCallingTrack` from the model tool-calling capability tracker. */
export type ToolCallingCapabilityTrack = 'native' | 'emulated' | 'unknown';

/** Mirror of `ToolCallingObservation` from the model tool-calling capability tracker. */
export type ToolCallingObservation = {
  providerName: string;
  modelName: string | null;
  hadNativeToolCalls: boolean;
  hadEmulatedToolCalls: boolean;
  dialect?: string | null;
};

/** Structural stand-in for the concrete `ModelToolCallingCapabilityTracker`. */
export type ToolCallingCapabilityTracker = {
  getTrack(providerName: string, modelName?: string | null): ToolCallingCapabilityTrack;
  record(observation: ToolCallingObservation): ToolCallingCapabilityTrack;
};

/** Structural stand-in for the concrete `DialectLearningService`. */
export type DialectLearningSink = {
  recordObservation(input: { providerName: string; modelName: string | null; rawText: string }): string | null;
};

/** Mirror of `CompressionResult` from the context image compressor. */
export type ContextImageCompressionResult = {
  compressedMessages: ChatMessage[];
  totalBlocksFound: number;
  totalBlocksCompressed: number;
  totalTextTokensSaved: number;
  pagesRendered: number;
  modelSupported: boolean;
  bypassReason?: string;
};

/** Structural stand-in for the concrete `ContextImageCompressor`. */
export type ContextImageCompressorPort = {
  compress(
    messages: ChatMessage[],
    options?: { modelName?: string; providerId?: string; maxColumns?: number; minSavingsRatio?: number },
  ): Promise<ContextImageCompressionResult>;
};

/** Structural stand-in for the concrete `ChannelMeshConsistencyService` snapshot surface. */
export type ChannelMeshConsistencySnapshotBuilder = {
  buildSnapshot(input?: { sourceChannels?: string[] }): ChannelMeshConsistencySnapshot;
};

/** Structural stand-in for the concrete `LiveReadinessService` snapshot surface. */
export type LiveReadinessSnapshotBuilder = {
  buildSnapshot(): LiveReadinessSnapshot;
};

/** Structural stand-in for the concrete `ReleaseCertificationService` snapshot surface. */
export type ReleaseCertificationSnapshotBuilder = {
  buildSnapshot(): ReleaseCertificationSnapshot;
};

/**
 * Mirror of `LlmRunOptions` from `src/services/llm/LlmRuntimeService.ts`, restricted
 * to the fields the conversational wrapper feeds into `chat`.
 */
export type ZavorthLlmChatRunOptions = {
  providerName?: string;
  modelName?: string;
  allowFallback?: boolean;
  timeoutMs?: number;
};

/** Structural stand-in for the chat surface of the concrete `LlmRuntimeService`. */
export type ZavorthLlmChatRuntime = {
  chat(messages: ChatMessage[], tools?: unknown, options?: ZavorthLlmChatRunOptions): Promise<LlmResponse>;
  getPreferredProviderName(): string;
  isProviderAvailable(name: string): boolean;
};

/** Mirror of `ProviderConfig` from the provider config store. */
export type ProviderRuntimeConnectionConfig = {
  providerId: string;
  type: typeof PROVIDER_IDS.openai | typeof PROVIDER_IDS.anthropic | 'google' | 'openrouter' | 'ollama' | 'openai-compatible';
  displayName: string;
  baseUrl?: string;
  defaultModel?: string;
  enabled: boolean;
  requiresApiKey: boolean;
  secretRef?: string;
};

/**
 * Ops surface consumed by the guarded control-plane service. Every method is a
 * 1:1 delegation target; see `ProviderControlPlaneOpsBridge` for the concrete
 * wiring.
 */
export interface ProviderControlPlaneOpsPort {
  /** Constructs the default access-route resolver (no injected runtime). */
  createAccessRouteResolver(): ProviderAccessRouteResolver;
  /** Delegates to `buildProviderCatalogContract` in the catalog compat layer. */
  buildProviderCatalogContract(input: ProviderCatalogContractBuildRequest): ModelPickerContract;
  /** Delegates to `toSelectedModelProfile` in the catalog compat layer. */
  toSelectedModelProfile(input: SelectedProfileBuildRequest): SelectedModelProfile;
  /** Delegates to `new ModelSelectionService().resolve`. */
  resolveModelSelection(input: ModelSelectionServiceInput): ModelSelectionServiceResult;
  /** Delegates to `new ZavorthProviderLiveProofStoreService().readFreshHealthMap`. */
  readProviderLiveProofHealthMap(): Record<string, AccessRouteHealthInput>;
  /** Delegates to `ProviderFactory.clearCache`. */
  clearProviderFactoryCache(): void;
  /** Delegates to `providerCatalogRegistry.getAll`. */
  listRegisteredProviders(): RegisteredProviderCatalogEntry[];
  /** Delegates to `resolveWorkspaceLlmStrategy`. */
  resolveWorkspaceLlmStrategy(
    taskKind: WorkspaceTaskKind,
    taskSubtype: WorkspaceTaskSubtype,
    options?: ResolveWorkspaceLlmStrategyRequest,
  ): WorkspaceLlmStrategyResolution;
  /** Delegates to `providerCatalogRegistry.get`. */
  findRegisteredProvider(id: string): RegisteredProviderCatalogEntry | null;
  /** Delegates to `ProviderFactory.normalizeProviderName`. */
  normalizeProviderName(input: string): string;
  /** Delegates to `new SecurityAuditLogger()`. */
  createSecurityAuditLogger(): ProviderAuditLogger;
  /** Delegates to `ErrorNormalizationService.getInstance()`. */
  getProviderErrorNormalizer(): ProviderErrorNormalizer;
  /** Delegates to `new ResilientRoutePolicyService()`. */
  createResilientRoutePolicyEngine(): ResilientRoutePolicyEngine;
  /** Delegates to `getRuntimeCompositionRoot('service').getLlmRuntimeService()`. */
  getLlmRuntime(): ProviderLlmRuntimeFacade;
  /** Delegates to `ProviderFactory.create(providerName)`. */
  createProviderRuntimeChatClient(providerName: string): ProviderRuntimeChatClient;
  /** Delegates to `CapabilityProbeEvidenceStore.getInstance()`. */
  getCapabilityProbeEvidenceStore(): ProviderProbeEvidenceStore;
  /** Delegates to `new CapabilityNormalizationService()`. */
  createCapabilityNormalizationService(): CapabilitySourceNormalizer;
  /** Delegates to `DEFAULT_PRIVATE_CAPABILITY_SOURCE_MODULES`. */
  getDefaultPrivateCapabilitySourceModules(): string[];
  /** Delegates to `new ZavorthUniversalToolCallingAdapterService()`. */
  createToolCallingEmulationAdapter(): ToolCallingEmulationAdapter;
  /** Delegates to `hasLikelyToolIntent`. */
  hasLikelyToolIntent(rawText: string, offeredTools?: readonly string[]): boolean;
  /** Delegates to `ModelToolCallingCapabilityTracker.getInstance()`. */
  getToolCallingCapabilityTracker(): ToolCallingCapabilityTracker;
  /** Delegates to `DialectLearningService.getInstance()`. */
  getDialectLearningService(): DialectLearningSink;
  /** Delegates to `new ContextImageCompressor()`. */
  createContextImageCompressor(): ContextImageCompressorPort;
  /** Delegates to `ProviderInvocationService.getInstance().invoke`. */
  invokeProviderRuntime(request: ProviderRuntimeRequestMirror, messages: unknown[]): Promise<ProviderInvocationOutcome>;
  /** Delegates to `ProviderRuntimeRouter.getInstance().route`. */
  routeProviderRuntime(request: ProviderRuntimeRequestMirror): Promise<ResolvedProviderRuntimeRoute>;
  /** Delegates to `ProviderRuntimeClientFactory.getInstance().createInvoker`. */
  createProviderRuntimeInvoker(resolved: ResolvedProviderRuntimeRoute): Promise<ProviderRuntimeInvoker>;
  /** Delegates to `ProviderConfigService.getInstance().getProviders`. */
  getConfiguredRuntimeProviders(): Promise<ConfiguredRuntimeProvider[]>;
  /** Delegates to `new ChannelMeshConsistencyService({ now })`. */
  createChannelMeshConsistencySnapshotBuilder(now: () => Date): ChannelMeshConsistencySnapshotBuilder;
  /** Delegates to `new LiveReadinessService({ now })`. */
  createLiveReadinessSnapshotBuilder(now: () => Date): LiveReadinessSnapshotBuilder;
  /** Delegates to `new ReleaseCertificationService({ now })`. */
  createReleaseCertificationSnapshotBuilder(now: () => Date): ReleaseCertificationSnapshotBuilder;
  /** Delegates to `new LlmRuntimeService(preferredProviderName)`. */
  createZavorthLlmChatRuntime(preferredProviderName?: string): ZavorthLlmChatRuntime;
  /** Delegates to `ProviderConfigService.getInstance().getProvider`. */
  getRuntimeProviderConnectionConfig(providerId: string): Promise<ProviderRuntimeConnectionConfig | null>;
  /** Delegates to `LocalEncryptedProviderSecretStore.getInstance().getSecret`. */
  getRuntimeProviderSecret(secretRef: string): Promise<string | null>;
}

/** Raised when the ops bridge cannot be reached from the current loader. */
export class ProviderControlPlaneOpsUnavailableError extends Error {
  public constructor() {
    super('Provider control plane ops are unavailable: the ops bridge could not be loaded in this process.');
    this.name = 'ProviderControlPlaneOpsUnavailableError';
  }
}

type OpsBridgeModule = { providerControlPlaneOpsBridge: ProviderControlPlaneOpsPort };

let cachedOps: ProviderControlPlaneOpsPort | null = null;

/**
 * Reads the ops port. The concrete bridge is reached lazily so this contract
 * keeps no static dependency on `src/services` or `src/providers`, which is
 * what lets the guarded domain tier import it without violating the boundary.
 */
export function readProviderControlPlaneOps(): ProviderControlPlaneOpsPort {
  if (cachedOps) {
    return cachedOps;
  }
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ProviderControlPlaneOpsUnavailableError();
  }
  cachedOps = (dynamicRequire('../../shared/infrastructure/providers/ProviderControlPlaneOpsBridge.js') as OpsBridgeModule)
    .providerControlPlaneOpsBridge;
  return cachedOps;
}
