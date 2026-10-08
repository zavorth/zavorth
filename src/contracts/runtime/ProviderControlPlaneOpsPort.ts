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
} from '../ModelPickerContract.js';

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

/** The slice of `RegisteredProvider` the control plane reads from the registry. */
export type RegisteredProviderCatalogEntry = {
  id: string;
  category: 'cloud' | 'silicon' | 'asian_global' | 'search_rag' | 'local' | 'aggregator';
};

/** The slice of `WorkspaceLlmStrategy` the control plane consumes. */
export type WorkspaceLlmStrategyResolution = {
  providerName: string;
  modelName?: string;
  fallbackOrder: string[];
};

/** The slice of `ResolveWorkspaceLlmStrategyOptions` the control plane feeds. */
export type ResolveWorkspaceLlmStrategyRequest = {
  configuredProviderName?: string;
  isProviderUsable?: (name: string) => boolean;
  workspaceMemory?: Record<string, unknown> | null | undefined;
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
  cachedOps = (dynamicRequire('../../infrastructure/providers/ProviderControlPlaneOpsBridge.js') as OpsBridgeModule)
    .providerControlPlaneOpsBridge;
  return cachedOps;
}
