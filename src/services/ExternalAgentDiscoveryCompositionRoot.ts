/**
 * ExternalAgentDiscoveryCompositionRoot (Frente P — production wiring).
 *
 * One composition for the whole universal discovery stack: the shared
 * external-agent gateway (P1.a), the eight collectors and the concurrent
 * aggregator with its SQLite probe cache (P1.b), the one-call LLM triage
 * bridged onto the canonical model runtime (P1.b.3), the registration
 * backbone (P1.b.3), the delegated capability arsenal published into the
 * SHARED composed retrieval index (P1.c) and the governed delegating tool
 * with Sentinel taint + TransportSelectionPolicy + isolation preparation
 * (P1.c/P1.d). First call initializes the shared composition (first-wins);
 * every consumer resolves the same instance so the arsenal, the cache and
 * the catalog stay coherent across surfaces.
 */
import { getSharedExternalAgentGateway } from './ExternalAgentGatewayCompositionRoot.js';
import { join } from 'node:path';
import type { ZavorthExternalAgentGatewayService } from './ZavorthExternalAgentGatewayService.js';
import { ExternalAgentDiscoveryCacheStore } from '../infrastructure/discovery/ExternalAgentDiscoveryCacheStore.js';
import { WorkspaceManifestDiscoverySource } from '../infrastructure/discovery/WorkspaceManifestDiscoverySource.js';
import { McpConfigDiscoverySource } from '../infrastructure/discovery/McpConfigDiscoverySource.js';
import { LocalRegistryDiscoverySource } from '../infrastructure/discovery/LocalRegistryDiscoverySource.js';
import { HttpOpenApiDiscoverySource } from '../infrastructure/discovery/HttpOpenApiDiscoverySource.js';
import { AcpPortDiscoverySource } from '../infrastructure/discovery/AcpPortDiscoverySource.js';
import { RunningDaemonDiscoverySource } from '../infrastructure/discovery/RunningDaemonDiscoverySource.js';
import { NetworkServiceDiscoverySource } from '../infrastructure/discovery/NetworkServiceDiscoverySource.js';
import { FederatedRegistryDiscoverySource } from '../infrastructure/discovery/FederatedRegistryDiscoverySource.js';
import { DiscoveryAggregatorService } from '../infrastructure/discovery/DiscoveryAggregatorService.js';
import type { DiscoverySourcePlan } from '../infrastructure/discovery/DiscoveryAggregatorService.js';
import { BatchDiscoveryTriageService } from '../infrastructure/discovery/BatchDiscoveryTriageService.js';
import type { DiscoveryTriageChat } from '../infrastructure/discovery/BatchDiscoveryTriageService.js';
import { LlmRuntimeTriageChat } from '../infrastructure/discovery/LlmRuntimeTriageChat.js';
import { DiscoveryRegistrationService } from '../infrastructure/discovery/DiscoveryRegistrationService.js';
import { computeDiscoveredAgentFingerprint } from '../domain/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveredAgentCandidate } from '../domain/discovery/DiscoveredAgentCandidate.js';
import type { DiscoveryTriageAssessment } from '../domain/discovery/DiscoveryTriage.js';
import type { IsolationPlaneKind } from '../domain/execution/isolation/IsolationPlaneKind.js';
import { IsolationPlaneManagerService } from '../infrastructure/execution/isolation/IsolationPlaneManagerService.js';
import { ProcessDirectIsolationRuntimeAdapter } from '../infrastructure/execution/isolation/ProcessDirectIsolationRuntimeAdapter.js';
import {
  ContainerDockerIsolationRuntimeAdapter,
} from '../infrastructure/execution/isolation/ContainerDockerIsolationRuntimeAdapter.js';
import {
  DeclarativeCliIsolationRuntimeAdapter,
  type DeclarativeEngineDefinition,
} from '../infrastructure/execution/isolation/DeclarativeCliIsolationRuntimeAdapter.js';
import {
  ExecutionEngineRegistry,
  type EngineCapabilityFlags,
} from '../infrastructure/execution/isolation/ExecutionEngineRegistry.js';
import {
  readUserEnginesFile,
  DEFAULT_SANDBOX_IMAGE,
} from '../infrastructure/execution/isolation/UserEnginesConfig.js';
import { AgentIsolationPreparerService } from '../infrastructure/execution/isolation/AgentIsolationPreparerService.js';
import { DelegationStreamCoordinator } from '../domain/execution/streaming/DelegationStreamCoordinator.js';
import { AnsiInlineExecutionRenderer } from '../infrastructure/execution/streaming/AnsiInlineExecutionRenderer.js';
import { DelegationSseBridge } from '../infrastructure/execution/streaming/DelegationSseBridge.js';
import {
  MessagingDelegationDebouncer,
  type DelegationMessageDigest,
} from '../infrastructure/execution/streaming/MessagingDelegationDebouncer.js';
import type { AgentRunRuntimeEventType } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { buildDelegatedCapabilityManifests } from '../domain/orchestration/capabilities/DelegatedCapabilityBridge.js';
import type { DelegatedCapabilityManifest } from '../domain/orchestration/capabilities/DelegatedCapabilityManifest.js';
import { DelegatedCapabilityArsenalService } from '../domain/orchestration/capabilities/DelegatedCapabilityArsenalService.js';
import { DelegatingCapabilityTool } from '../domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import type { BudgetEvent } from '../domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import { AgentReliabilityLedger } from '../domain/execution/health/AgentReliabilityLedger.js';
import {
  createNoopSemanticEnrichmentPort,
  parseSemanticEnrichment,
  type ISemanticEnrichmentPort,
} from '../domain/ecosystem/domain/contracts/ISemanticEnrichmentPort.js';
import { getSharedComposedCapabilitySearchAdapter } from '../domain/ecosystem/infrastructure/retrieval/SharedComposedCapabilitySearchAdapter.js';
import { TransportSelectionPolicy } from '../application/external-agents/TransportSelectionPolicy.js';
import type { TransportCapabilityDeclaration } from '../application/external-agents/TransportSelectionPolicy.js';
import type { TransportKind } from '../domain/external-agents/TransportKind.js';
import { LlmRuntimeService } from '../domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { logger } from '../logger.js';

/** The structural gateway surface the composition actually consumes. */
export type GatewayCompositionPort = Pick<
  ZavorthExternalAgentGatewayService,
  'invoke' | 'buildRegistrySnapshot' | 'registerProfile'
>;

export interface ExternalAgentDiscoveryComposition {
  readonly gateway: GatewayCompositionPort;
  readonly cacheStore: ExternalAgentDiscoveryCacheStore;
  readonly sources: {
    readonly workspace: WorkspaceManifestDiscoverySource;
    readonly mcpConfig: McpConfigDiscoverySource;
    readonly localRegistry: LocalRegistryDiscoverySource;
    readonly httpOpenApi: HttpOpenApiDiscoverySource;
    readonly acpPort: AcpPortDiscoverySource;
    readonly runningDaemon: RunningDaemonDiscoverySource;
    readonly networkService: NetworkServiceDiscoverySource;
    readonly federatedRegistry: FederatedRegistryDiscoverySource;
  };
  /**
   * Zero-noise default aggregation plans (workspace, mcp-config,
   * local-registry, federated). The opt-in collectors (http probes, ACP
   * ports, process listing, network scan) stay constructed and available
   * for explicit operator plans.
   */
  readonly defaultPlans: readonly DiscoverySourcePlan[];
  readonly aggregator: DiscoveryAggregatorService;
  readonly triage: BatchDiscoveryTriageService;
  readonly registration: DiscoveryRegistrationService;
  readonly arsenal: DelegatedCapabilityArsenalService;
  readonly isolationManager: IsolationPlaneManagerService;
  readonly isolationPreparer: AgentIsolationPreparerService;
  /** Agnostic engine balcão (P7.c): every registered execution engine + honest capabilities. */
  readonly engineRegistry: ExecutionEngineRegistry;
  /** Delegation streaming plane (P7.d): throttled lifecycle + activity events. */
  readonly delegationStream: DelegationStreamCoordinator;
  /** Typed SSE replay bridge (P7.d): Workbench/PrismUI consumption with reconnect. */
  readonly delegationSse: DelegationSseBridge;
  readonly delegatingTool: DelegatingCapabilityTool;
  /** Shared lean reliability ledger (P7.a.2): tool records, arsenal exposes. */
  readonly reliabilityLedger: AgentReliabilityLedger;
  /** Budget lifecycle events (stall_detected / cancelled) — the composition
   * wires adapter- and tool-originated events through this seam. */
  readonly onBudgetEvent: ((event: BudgetEvent) => void) | null;
  /** Republishes every registered agent's capabilities into the arsenal. */
  refreshDelegatedArsenal(): Promise<number>;
}

export interface ExternalAgentDiscoveryCompositionRootRuntime {
  readonly projectRoot?: string;
  readonly registryFile?: string;
  /** Overrides the shared gateway (tests, alternative compositions). */
  readonly gateway?: GatewayCompositionPort;
  /** Triage chat port; default bridges the canonical LLM runtime. null disables triage (fail-closed). */
  readonly triageChat?: DiscoveryTriageChat | null;
  /** Isolation degradation policy (default: fail-closed, no degradation). */
  readonly allowDegradationTo?: IsolationPlaneKind | null;
  /**
   * Registration-time semantic enrichment (P7.a.2): when provided, runs
   * ONCE per discovered capability inside refreshDelegatedArsenal —
   * never in the query path. Default is the no-op port; null disables.
   */
  readonly semanticEnrichment?: ISemanticEnrichmentPort | null;
  /** Budget lifecycle events (stall_detected / cancelled) for the runtime bus. */
  readonly onBudgetEvent?: (event: BudgetEvent) => void;
  /** Composition-level stall guard (P7.b): applied when the delegation hints none. */
  readonly idleTimeoutMs?: number;
  /** Path to the user-declared engines file (P7.c). Default: <root>/data/runtime/execution-engines.json. */
  readonly userEnginesConfigPath?: string;
  /** Default sandbox image for the built-in Docker engine (P7.c). */
  readonly dockerImage?: string;
  /**
   * Canonical runtime event bus (P7.d): the delegation stream flows into it
   * so chat, channels and every other subscriber see the same facts.
   */
  readonly runtimeBus?: {
    readonly emit: (
      type: AgentRunRuntimeEventType,
      payload?: Record<string, unknown>,
    ) => void | Promise<void>;
  } | null;
  /** CLI in-place ANSI stream (P7.d): when provided, the renderer draws live status. */
  readonly ansiStream?: { readonly write: (text: string) => void } | null;
  /** Messaging attribution (P7.d): resolves a delegation event to a channel chat. */
  readonly messagingRouting?: ((event: { readonly agentId: string; readonly capabilityId: string }) => {
    readonly channel: string;
    readonly chatId: string;
  } | null) | null;
  /** Messaging dispatch (P7.d): sends/edits one aggregated digest on a channel. */
  readonly messagingDispatch?: ((digest: DelegationMessageDigest) => void | Promise<void>) | null;
  readonly now?: () => Date;
}

function firstNonEmpty(...values: ReadonlyArray<string | null | undefined>): string | null {
  for (const value of values) {
    const normalized = value === null || value === undefined ? '' : String(value).trim();
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

function transportDeclarationsFor(
  gateway: GatewayCompositionPort,
  agentId: string,
): readonly TransportCapabilityDeclaration[] {
  try {
    const snapshot = gateway.buildRegistrySnapshot();
    const profile = snapshot.profiles.find((entry) => entry.id === agentId);
    if (!profile) {
      return [];
    }
    const kinds = new Set<string>([String(profile.adapter)]);
    for (const entry of profile.transports ?? []) {
      if (entry && typeof entry === 'object') {
        const kind = (entry as { kind?: unknown }).kind;
        if (typeof kind === 'string' && kind) {
          kinds.add(kind);
        }
      }
    }
    return [...kinds].map((kind) => ({ kind: kind as TransportKind, supported: true }));
  } catch {
    return [];
  }
}

async function refreshDelegatedArsenalFromRegistry(
  gateway: GatewayCompositionPort,
  arsenal: DelegatedCapabilityArsenalService,
  enrichment: ISemanticEnrichmentPort | null,
): Promise<number> {
  let profiles: ReturnType<ZavorthExternalAgentGatewayService['buildRegistrySnapshot']>['profiles'];
  try {
    profiles = gateway.buildRegistrySnapshot().profiles;
  } catch (error: unknown) {
    logger.warn('[ExternalAgentDiscoveryCompositionRoot] Registry snapshot failed during arsenal refresh', error);
    return 0;
  }
  let published = 0;
  for (const profile of profiles) {
    const fingerprint = computeDiscoveredAgentFingerprint({
      transport: String(profile.adapter || ''),
      endpoint: firstNonEmpty(profile.endpoint, profile.command, profile.root) ?? String(profile.id || ''),
      resourcePath: firstNonEmpty(profile.root) ?? undefined,
    });
    if (!fingerprint) {
      continue;
    }
    const candidate: DiscoveredAgentCandidate = {
      fingerprint,
      sourceKind: 'local-registry',
      evidence: [`registered agent profile "${profile.id}" (adapter=${profile.adapter})`],
      rawManifest: profile,
      ...(profile.allowedCapabilities.length > 0
        ? { declaredCapabilities: [...profile.allowedCapabilities] }
        : {}),
    };
    const assessment: DiscoveryTriageAssessment = {
      fingerprint,
      verdict: 'agent',
      preferredTransport: String(profile.adapter || ''),
      capabilities: [...profile.allowedCapabilities],
      operationalConstraints: [],
      rationale: `registered external agent profile (adapter ${profile.adapter})`,
    };
    let manifests = buildDelegatedCapabilityManifests(profile.id, [{ candidate, assessment }]);
    if (enrichment !== null && manifests.length > 0) {
      manifests = await enrichManifestsWithSemanticTags(manifests, enrichment);
    }
    published += await arsenal.publish(manifests);
  }
  return published;
}

/**
 * Index-time semantic enrichment (P7.a.2): runs ONCE per discovered
 * capability inside the refresh — never in the query path. Rejected
 * (hallucinated) or failing enrichment degrades to the un-enriched
 * manifest with a warning: the catalog never blocks on semantics.
 */
async function enrichManifestsWithSemanticTags(
  manifests: readonly DelegatedCapabilityManifest[],
  enrichment: ISemanticEnrichmentPort,
): Promise<readonly DelegatedCapabilityManifest[]> {
  const enriched: DelegatedCapabilityManifest[] = [];
  for (const manifest of manifests) {
    try {
      const raw = await enrichment.enrich(manifest);
      const parsed = parseSemanticEnrichment(raw);
      if (!parsed) {
        logger.warn(
          `[ExternalAgentDiscoveryCompositionRoot] Semantic enrichment rejected for ${manifest.capabilityId}; publishing un-enriched`,
        );
        enriched.push(manifest);
        continue;
      }
      enriched.push({
        ...manifest,
        tags: [...new Set([...manifest.tags, ...parsed.semanticTags])],
      });
    } catch (error: unknown) {
      logger.warn(
        `[ExternalAgentDiscoveryCompositionRoot] Semantic enrichment failed for ${manifest.capabilityId}; publishing un-enriched`,
        error,
      );
      enriched.push(manifest);
    }
  }
  return enriched;
}

function buildComposition(
  runtime: ExternalAgentDiscoveryCompositionRootRuntime,
): ExternalAgentDiscoveryComposition {
  const now = runtime.now ?? (() => new Date());
  const projectRoot = runtime.projectRoot ?? process.cwd();

  const gateway =
    runtime.gateway ??
    getSharedExternalAgentGateway({
      projectRoot,
      ...(runtime.registryFile ? { registryFile: runtime.registryFile } : {}),
    });

  const cacheStore = new ExternalAgentDiscoveryCacheStore({ projectRoot, now });
  const sources = {
    workspace: new WorkspaceManifestDiscoverySource({ projectRoot }),
    mcpConfig: new McpConfigDiscoverySource({ projectRoot }),
    localRegistry: new LocalRegistryDiscoverySource({
      projectRoot,
      ...(runtime.registryFile ? { registryFile: runtime.registryFile } : {}),
    }),
    httpOpenApi: new HttpOpenApiDiscoverySource({}),
    acpPort: new AcpPortDiscoverySource({}),
    runningDaemon: new RunningDaemonDiscoverySource({}),
    networkService: new NetworkServiceDiscoverySource({}),
    federatedRegistry: new FederatedRegistryDiscoverySource({ projectRoot }),
  };
  const defaultPlans: DiscoverySourcePlan[] = [
    { source: sources.workspace },
    { source: sources.mcpConfig },
    { source: sources.localRegistry },
    { source: sources.federatedRegistry },
  ];

  const aggregator = new DiscoveryAggregatorService({ cacheStore, now });
  const triage = new BatchDiscoveryTriageService({
    chat:
      runtime.triageChat === undefined
        ? new LlmRuntimeTriageChat(new LlmRuntimeService())
        : runtime.triageChat,
  });
  // The ledger consumes an epoch-ms clock; the composition's injectable
  // now() returns a Date — the boundary converts once, here.
  const reliabilityLedger = new AgentReliabilityLedger({ now: () => now().getTime() });
  const registration = new DiscoveryRegistrationService({ gateway });
  const arsenal = new DelegatedCapabilityArsenalService({
    port: getSharedComposedCapabilitySearchAdapter().forSource('delegated-arsenal'),
    health: reliabilityLedger,
  });

  // Delegation streaming plane (P7.d): one canonical emission fans out to
  // every surface — the runtime bus (chat/channels subscribe to the same
  // facts), the typed SSE bridge (Workbench/PrismUI with replay), the CLI
  // ANSI in-place renderer and the messaging debouncer (rate-limit shield).
  const delegationSse = new DelegationSseBridge();
  // CLI in-place renderer (P7.e plug): ON by default — the renderer itself
  // degrades (TTY in-place; TERM=dumb/CI/piped = clean append), so every
  // consumer of this composition gets live delegation status for free.
  // Surfaces opt out explicitly with ansiStream: null.
  const ansiWriter = runtime.ansiStream === undefined
    ? { write: (text: string) => process.stdout.write(text) }
    : runtime.ansiStream;
  const delegationAnsi = ansiWriter
    ? new AnsiInlineExecutionRenderer({ write: ansiWriter.write })
    : null;
  const delegationDebouncer =
    runtime.messagingRouting && runtime.messagingDispatch
      ? new MessagingDelegationDebouncer({ dispatch: runtime.messagingDispatch })
      : null;
  const runtimeBus = runtime.runtimeBus ?? null;
  const delegationStream = new DelegationStreamCoordinator({
    sink: (event) => {
      try {
        const emitted = runtimeBus?.emit(
          event.kind as AgentRunRuntimeEventType,
          event as unknown as Record<string, unknown>,
        );
        if (emitted instanceof Promise) {
          emitted.catch(() => {
            // the bus must never break the stream
          });
        }
      } catch {
        // the bus must never break the stream
      }
      delegationSse.publish(event);
      delegationAnsi?.consume(event);
      const routing = delegationDebouncer ? (runtime.messagingRouting?.(event) ?? null) : null;
      if (delegationDebouncer && routing) {
        delegationDebouncer.offer(event, routing);
      }
    },
    now,
  });
  const onIsolationActivity = (detail: {
    readonly handleId: string;
    readonly stream: 'stdout' | 'stderr';
    readonly chunkBytes: number;
    readonly tail: string;
  }) => {
    const agentId = isolationPreparer.agentIdForHandle(detail.handleId);
    if (agentId) {
      delegationStream.recordActivity(agentId, detail.chunkBytes, detail.tail);
    }
  };

  const isolationManager = new IsolationPlaneManagerService();
  const onBudgetEvent = runtime.onBudgetEvent ?? null;
  const engineRegistry = new ExecutionEngineRegistry();
  const onIsolationStall = ({ handleId, idleTimeoutMs }: { handleId: string; idleTimeoutMs: number }) => {
    const agentId = isolationPreparer.agentIdForHandle(handleId) ?? '';
    onBudgetEvent?.({
      type: 'agent.budget.stall_detected',
      executionId: handleId,
      agentId,
      detail: `output silent beyond the ${idleTimeoutMs}ms idle budget`,
    });
  };

  // User-declared engines register FIRST: registration order is preference
  // order, so a user engine overrides the built-in for its plane kind.
  let userEngines: readonly DeclarativeEngineDefinition[] = [];
  let userDockerImage: string | null = null;
  try {
    const userEnginesPath =
      runtime.userEnginesConfigPath ??
      join(runtime.projectRoot ?? process.cwd(), 'data', 'runtime', 'execution-engines.json');
    const userEnginesFile = readUserEnginesFile(userEnginesPath);
    userEngines = userEnginesFile.engines;
    userDockerImage = userEnginesFile.dockerImage;
  } catch (error) {
    logger.warn(
      'user execution-engines config rejected; proceeding with built-in engines only',
      { error: error instanceof Error ? error.message : String(error) },
    );
    userEngines = [];
    userDockerImage = null;
  }
  for (const def of userEngines) {
    engineRegistry.register({
      kind: def.kind,
      label: def.label,
      capabilities: def.capabilities,
      adapter: new DeclarativeCliIsolationRuntimeAdapter({
        now,
        definition: def,
        onStall: onIsolationStall,
        onActivity: onIsolationActivity,
      }),
    });
  }

  engineRegistry.register({
    kind: 'process-direct',
    label: 'host-child-process',
    // Honest capabilities: a direct child process has no network, memory,
    // or filesystem boundary of its own.
    capabilities: { networking: false, memoryCap: false, ephemeralFs: false, gpu: false },
    adapter: new ProcessDirectIsolationRuntimeAdapter({
      now,
      onStall: onIsolationStall,
      onActivity: onIsolationActivity,
    }),
  });
  engineRegistry.register({
    kind: 'container-docker',
    label: 'docker-one-shot',
    // Docker enforces a real network boundary (--network none), a memory
    // cap (--memory via spec) and an ephemeral filesystem (--tmpfs /tmp).
    capabilities: { networking: true, memoryCap: true, ephemeralFs: true, gpu: false },
    adapter: new ContainerDockerIsolationRuntimeAdapter({
      now,
      image: runtime.dockerImage ?? userDockerImage ?? DEFAULT_SANDBOX_IMAGE,
      onStall: onIsolationStall,
      onActivity: onIsolationActivity,
    }),
  });

  for (const adapter of engineRegistry.preferredEngines()) {
    isolationManager.register(adapter);
  }
  const isolationPreparer = new AgentIsolationPreparerService({
    manager: isolationManager,
    listProfiles: gateway,
    allowDegradationTo: runtime.allowDegradationTo ?? null,
    idleTimeoutMs: runtime.idleTimeoutMs,
  });

  const transportPolicy = new TransportSelectionPolicy();
  const delegatingTool = new DelegatingCapabilityTool({
    arsenal,
    gateway,
    selectTransport: (agentId: string) =>
      transportPolicy.select(transportDeclarationsFor(gateway, agentId)),
    isolation: isolationPreparer,
    reliabilityLedger,
    emit: onBudgetEvent,
    delegationStream,
  });

  const semanticEnrichment =
    runtime.semanticEnrichment === undefined
      ? createNoopSemanticEnrichmentPort()
      : runtime.semanticEnrichment;
  const refreshDelegatedArsenal = (): Promise<number> =>
    refreshDelegatedArsenalFromRegistry(gateway, arsenal, semanticEnrichment);

  const composition: ExternalAgentDiscoveryComposition = {
    gateway,
    cacheStore,
    sources,
    defaultPlans,
    aggregator,
    triage,
    registration,
    arsenal,
    isolationManager,
    isolationPreparer,
    engineRegistry,
    delegationStream,
    delegationSse,
    delegatingTool,
    reliabilityLedger,
    onBudgetEvent,
    refreshDelegatedArsenal,
  };

  // First composition triggers an arsenal refresh so registered agents
  // surface immediately; explicit callers may await a later refresh.
  void refreshDelegatedArsenal().catch((error: unknown) => {
    logger.warn('[ExternalAgentDiscoveryCompositionRoot] Initial arsenal refresh failed', error);
  });
  return composition;
}

let sharedComposition: ExternalAgentDiscoveryComposition | null = null;

export function getSharedExternalAgentDiscoveryComposition(
  runtime: ExternalAgentDiscoveryCompositionRootRuntime = {},
): ExternalAgentDiscoveryComposition {
  if (!sharedComposition) {
    sharedComposition = buildComposition(runtime);
  }
  return sharedComposition;
}

/** Test-only seam: drops the shared composition so the next call re-creates it. */
export function resetSharedExternalAgentDiscoveryCompositionForTests(): void {
  sharedComposition = null;
}
