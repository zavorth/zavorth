import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens, registerDynamicToken } from './ServiceTokens.js';
import type { AgentRunRuntimeEventBus } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ExecutionApprovalTokens } from './executionApprovalTokens.js';
import { CompositeAgentRunRuntimeEventBus } from '../domain/execution/infrastructure/agent/CompositeAgentRunRuntimeEventBus.js';
import { CompanionVigilanceService } from '../domain/channels/companion/application/services/CompanionVigilanceService.js';
import { DailyBriefService } from '../domain/channels/companion/application/services/DailyBriefService.js';
import { ConversationCoordinatorService } from '../domain/channels/companion/application/services/ConversationCoordinatorService.js';
import { CompanionBoardService } from '../domain/channels/companion/application/services/CompanionBoardService.js';
import { CompanionModeService } from '../domain/channels/companion/application/services/CompanionModeService.js';
import { CompanionModeServiceToken } from './companionModeServiceToken.js';
import { SwarmScalePlaneService } from '../domain/execution/infrastructure/SwarmScalePlaneService.js';
import type { SwarmScaleLlmRuntimePort } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ToolExecutor } from '@zavorth/domain/execution/infrastructure/executors/ToolExecutor.js';
import { LogRepository } from '@zavorth/shared/infrastructure/storage/LogRepository.js';
import { SemanticClassifierModel } from '@zavorth/domain/governance/policy/SemanticClassifierModel.js';
import { createLlmSemanticJudgeDelegate } from '@zavorth/domain/governance/policy/LlmSemanticJudgeDelegate.js';
import { ProviderFactory } from '../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { CanonicalCompanionApprovalAdapter } from '../infrastructure/companion/adapters/CanonicalCompanionApprovalAdapter.js';
import { McpVigilanceSourceAdapter } from '../infrastructure/companion/adapters/McpVigilanceSourceAdapter.js';
import { McpVigilanceManifestLoader, synthesizeVigilanceSource } from '../domain/channels/companion/infrastructure/McpVigilanceManifest.js';
import type {
  CompanionEventBusPort,
  IVigilanceSource,
} from '../domain/channels/companion/contracts/CompanionVigilanceContracts.js';
import { RuntimeLlmPortAdapter } from '../infrastructure/companion/adapters/RuntimeLlmPortAdapter.js';
import { RuntimeBusListenerAdapter } from '../infrastructure/companion/adapters/RuntimeBusListenerAdapter.js';
import { CentralConversationDeliveryAdapter } from '../infrastructure/companion/adapters/CentralConversationDeliveryAdapter.js';
import { defaultChannelGatewayRegistry } from '../domain/channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { COMPANION_EVENT_CYCLE } from '../domain/channels/companion/contracts/CompanionVigilanceContracts.js';
import { SwarmScalePlanePortAdapter } from '../infrastructure/companion/adapters/SwarmScalePlanePortAdapter.js';
import { SwarmBoardReaderAdapter } from '../infrastructure/companion/adapters/SwarmBoardReaderAdapter.js';
import { SwarmPlaneEventBusAdapter } from '../infrastructure/companion/adapters/SwarmPlaneEventBusAdapter.js';
import type { SwarmPlaneEvent } from '../domain/execution/infrastructure/SwarmPlaneEvents.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { CompanionSpendRecorder } from '../infrastructure/companion/adapters/CompanionSpendRecorder.js';
import { TelemetryLedgerService } from '../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { CompanionOnboardingToken } from './companionOnboardingToken.js';
import { CompanionProfileServiceToken } from './companionProfileToken.js';
import { CompanionOnboardingService } from '../domain/channels/companion/application/services/CompanionOnboardingService.js';
import { CompanionProfileService } from '../domain/channels/companion/application/services/CompanionProfileService.js';
import { McpConnectorDiscoveryAdapter } from '../infrastructure/companion/adapters/McpConnectorDiscoveryAdapter.js';
import { GitRepoDiscoveryAdapter } from '../infrastructure/companion/adapters/GitRepoDiscoveryAdapter.js';
import { logger } from '../logger.js';

/**
 * Companion bounded-context composition (F0-F5).
 *
 * Tokens are born through registerDynamicToken - the canonical mechanism for
 * bounded contexts that own their registration surface without editing the
 * shared token file. Hand-rolled tokens would be rejected by the registry's
 * anti-forgery validation.
 */
export const CompanionServiceTokens = {
  CompanionVigilanceService: registerDynamicToken<CompanionVigilanceService>('companion.CompanionVigilanceService'),
  DailyBriefService: registerDynamicToken<DailyBriefService>('companion.DailyBriefService'),
  ConversationCoordinatorService: registerDynamicToken<ConversationCoordinatorService>('companion.ConversationCoordinatorService'),
  SwarmScalePlane: registerDynamicToken<SwarmScalePlaneService>('companion.SwarmScalePlane'),
  CompanionBoardService: registerDynamicToken<CompanionBoardService>('companion.CompanionBoardService'),
  CompanionModeService: CompanionModeServiceToken,
  ConnectorVigilanceOnConnect: registerDynamicToken<(serverId: string) => void>('companion.ConnectorVigilanceOnConnect'),
  CompanionSpendRecorder: registerDynamicToken<CompanionSpendRecorder>('companion.CompanionSpendRecorder'),
};

/**
 * The companion registers right after the foundation, but the canonical
 * runtime bus is published later by the surface runtime and the command
 * descriptors resolve companion services before that. Resolving the bus
 * eagerly therefore captured `null` in every real boot and silently severed
 * the companion from the runtime bus. This port resolves it at emit time, so
 * registration order can no longer break the connection.
 */
function resolveRuntimeBusPort(): CompanionEventBusPort {
  return {
    emit: async (type: string, payload?: Record<string, unknown>) => {
      if (!ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)) {
        logger.warn('[Companion] Runtime bus unavailable when publishing a companion event.', { type });
        return;
      }
      await ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus).emit(
        type as Parameters<AgentRunRuntimeEventBus['emit']>[0],
        payload,
      );
    },
  };
}

/**
 * Read-model intake token owned by the plugin composition root's registration
 * name (registerDynamicToken is idempotent per name, so this resolves to the
 * exact token bootstrapToolRuntime.Plugins registers). Structural: the
 * companion only needs the projector's event intake, never the projector class.
 */
const SwarmBoardProjectorEventIntakeToken = registerDynamicToken<{ onPlaneEvent(event: SwarmPlaneEvent): void }>('workspace.SwarmBoardProjector');

/**
 * Late-bound typed fan-out of one plane lifecycle event to the swarm board
 * projector. Resolved per event — registration order can never sever it. A
 * missing or failing projector is a loud warn, never a mission failure: the
 * projector reconciles on the next event (or a manual refresh).
 */
function deliverSwarmPlaneEventToBoardProjector(event: SwarmPlaneEvent): void {
  if (!ServiceRegistry.has(SwarmBoardProjectorEventIntakeToken)) {
    return;
  }
  try {
    ServiceRegistry.get(SwarmBoardProjectorEventIntakeToken).onPlaneEvent(event);
  } catch (error: unknown) {
    logger.warn('[Companion] Swarm board projector event delivery failed; the board reconciles on the next event.', {
      kind: event.kind,
      runId: event.runId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function registerCompanionServices(): void {
  // One recorder for every companion LLM call. It filters the canonical
  // telemetry ledger (actor 'thea' + the mode of the moment) instead of
  // owning a second meter. The mode is resolved lazily on each stamp because
  // the mode service is registered by this same function.
  ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionSpendRecorder, () =>
    new CompanionSpendRecorder({
      ledger: new TelemetryLedgerService(),
      resolveMode: () => {
        if (!ServiceRegistry.has(CompanionServiceTokens.CompanionModeService)) {
          return 'unknown';
        }
        return ServiceRegistry.get(CompanionServiceTokens.CompanionModeService).snapshot().state;
      },
    }),
  );

  // The profile and the discovery ladder the operator reaches through
  // `/companion setup`. Registration is lazy: nothing scans the machine until
  // the operator asks for a proposal.
  ServiceRegistry.registerOnce(CompanionProfileServiceToken, () => new CompanionProfileService());
  ServiceRegistry.registerOnce(CompanionOnboardingToken, () =>
    new CompanionOnboardingService({
      profileService: ServiceRegistry.get(CompanionProfileServiceToken),
      discoverySources: [new McpConnectorDiscoveryAdapter(), new GitRepoDiscoveryAdapter()],
    }),
  );

  ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionVigilanceService, () => {
    let llm: RuntimeLlmPortAdapter | null = null;
    try {
      const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
      llm = new RuntimeLlmPortAdapter(llmRuntime, {
        onUsage: ServiceRegistry.get(CompanionServiceTokens.CompanionSpendRecorder).onUsage,
      });
    } catch (error: unknown) {
      logger.warn('[Companion] LLM runtime unavailable at composition; vigilance cycles will fail fast until a provider is configured.', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const eventBus = resolveRuntimeBusPort();

    const approval = ServiceRegistry.has(ExecutionApprovalTokens.ProactivePermissionLedger)
      && ServiceRegistry.has(ExecutionApprovalTokens.PendingExecutionStore)
      ? new CanonicalCompanionApprovalAdapter({
          permissionLedger: ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger),
          pendingExecutions: ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore),
        })
      : null;

    if (!approval) {
      logger.warn('[Companion] Canonical approval instances are not registered yet; "ask" insights will downgrade to "tell" until the control surface publishes them.');
    }

    return new CompanionVigilanceService({
      llm,
      approval,
      eventBus,
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.DailyBriefService, () => {
    const bus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;

    const busListener = bus
      ? new RuntimeBusListenerAdapter(bus as never)
      : { onEvent: () => () => {} };

    const eventBus = resolveRuntimeBusPort();

    let llm: RuntimeLlmPortAdapter | null = null;
    try {
      const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
      llm = new RuntimeLlmPortAdapter(llmRuntime, {
        onUsage: ServiceRegistry.get(CompanionServiceTokens.CompanionSpendRecorder).onUsage,
      });
    } catch (error: unknown) {
      logger.warn('[Companion] LLM runtime unavailable at composition; brief will use factual list.', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const delivery = new CentralConversationDeliveryAdapter({ registry: defaultChannelGatewayRegistry });

    return new DailyBriefService({
      busListener,
      llm,
      eventBus,
      delivery,
      targetChannel: 'telegram',
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.SwarmScalePlane, () => {
    const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
    const swarmLlmRuntime: SwarmScaleLlmRuntimePort = {
      chatDetailed: (messages, tools, options) => llmRuntime.chatDetailed(messages, tools, options),
    };
    // The plane GROWS EVENTS: every lifecycle transition is pushed through
    // this sink at emission time. Everything the sink touches resolves LAZILY
    // per event — the resolveRuntimeBusPort discipline — so boot order can
    // never sever the wiring:
    //   1. the canonical runtime bus (registered later by the surface runtime)
    //      receives every event under its 'swarm.*' topic, visible to any bus
    //      consumer (dashboard, channels, listeners);
    //   2. the swarm board projector (registered by the plugin composition
    //      root) receives the typed event directly — the board refreshes
    //      push-based and its polling timer is gone.
    const busAdapter = new SwarmPlaneEventBusAdapter(() =>
      ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
        ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
        : null,
    );
    return new SwarmScalePlaneService({
      llmRuntime: swarmLlmRuntime,
      eventSink: (event: SwarmPlaneEvent) => {
        busAdapter.publish(event);
        deliverSwarmPlaneEventToBoardProjector(event);
      },
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.ConversationCoordinatorService, () => {
    const eventBus = resolveRuntimeBusPort();

    const swarmPlane = ServiceRegistry.get(CompanionServiceTokens.SwarmScalePlane);

    return new ConversationCoordinatorService({
      swarmPlane: new SwarmScalePlanePortAdapter(swarmPlane),
      eventBus,
      defaults: { desiredAgents: 3, maxAgents: 8, maxSteps: 120, maxConcurrency: 3 },
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionBoardService, () => {
    const swarmPlane = ServiceRegistry.get(CompanionServiceTokens.SwarmScalePlane);
    return new CompanionBoardService({ reader: new SwarmBoardReaderAdapter(swarmPlane) });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionModeService, () => {
    const eventBus = resolveRuntimeBusPort();

    const service = new CompanionModeService({ bus: eventBus });
    logger.info('[Companion] CompanionModeService registered.', {
      state: service.snapshot().state,
    });
    return service;
  });
}

/**
 * Registers declarative connector vigilance sources (F6) into the vigilance
 * plane: every enabled entry in config/vigilance-sources.json becomes an
 * IVigilanceSource backed by an MCP tool that already exists in the runtime.
 * Fail-closed: a missing MCP runtime or an invalid manifest means NO sources
 * (the cycle skips with an explicit warning) - never a partial silent state.
 */
export function attachCompanionVigilanceSources(vigilance: { registerSource(source: IVigilanceSource): void }): void {
  const mcpRuntime = ServiceRegistry.has(ServiceTokens.FoundationMcpRuntimeService)
    ? ServiceRegistry.get(ServiceTokens.FoundationMcpRuntimeService)
    : null;
  if (!mcpRuntime) {
    logger.warn('[Companion] MCP runtime is not registered; connector vigilance sources are skipped.');
    return;
  }

  let entries;
  try {
    entries = new McpVigilanceManifestLoader().loadEnabled();
  } catch (error: unknown) {
    logger.warn('[Companion] Vigilance source manifest missing or invalid; no connector sources registered.', {
      error: error instanceof Error ? error.message : String(error),
    });
    return;
  }

  // Born-connected vigilance: only servers that are actually connected get
  // sources now (disconnected presets stay silent instead of warning every
  // cycle), and the on-connect hook registers a source the MOMENT a connector
  // is connected via chat - no user configuration ever.
  const NOT_CONNECTED_STATUSES = new Set(['disabled', 'failed', 'manifest_only', 'stopped']);
  const snapshotServers = (mcpRuntime as { readSnapshot?: () => { entries?: Array<{ id: string; status: string; toolNames?: string[] }> } })
    .readSnapshot?.()?.entries ?? [];
  const connectedIds = new Set(
    snapshotServers
      .filter((server) => !NOT_CONNECTED_STATUSES.has(server.status))
      .map((server) => server.id),
  );

  // The profile is behaviour, not a file: once the operator answered the
  // setup card, only the connectors on that watch list get watch surfaces.
  // Before setup (no profile) the born-vigilant default is untouched.
  const profile = ServiceRegistry.has(CompanionProfileServiceToken)
    ? ServiceRegistry.get(CompanionProfileServiceToken).getProfile()
    : null;
  const watchSet = profile && profile.watchSources.length > 0 ? new Set(profile.watchSources) : null;
  const isWatched = (serverId: string): boolean => watchSet === null || watchSet.has(serverId);
  if (watchSet) {
    logger.info('[Companion] Watch list active: only operator-approved connectors are watched.', {
      approved: watchSet.size,
    });
  }

  const manifestEntries = entries;
  const alreadyRegistered = new Set<string>();
  let registered = 0;
  for (const entry of manifestEntries) {
    if (!connectedIds.has(entry.mcpServer)) continue;
    if (!isWatched(entry.mcpServer)) continue;
    try {
      vigilance.registerSource(new McpVigilanceSourceAdapter(entry, mcpRuntime));
      registered += 1;
    } catch (error: unknown) {
      logger.warn('[Companion] Failed to register connector vigilance source.', {
        sourceId: entry.sourceId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // Born-vigilant: any connected server the operator did not curate gets a
  // SYNTHESIZED source - its own read-only tools become the watch surface,
  // so nothing that connects ever goes unwatched. A curated entry (enabled
  // or not) means the operator already decided; synthesis yields to it.
  const curatedServers = new Set(manifestEntries.map((entry) => entry.mcpServer));
  let synthesized = 0;
  for (const server of snapshotServers) {
    if (NOT_CONNECTED_STATUSES.has(server.status) || curatedServers.has(server.id)) continue;
    if (!isWatched(server.id)) continue;
    const entry = synthesizeVigilanceSource(server.id, server.toolNames ?? []);
    if (!entry) {
      logger.info('[Companion] Connected server has no watchable tool yet; its vigilance source materializes after tool approval.', { serverId: server.id });
      continue;
    }
    try {
      vigilance.registerSource(new McpVigilanceSourceAdapter(entry, mcpRuntime));
      alreadyRegistered.add(entry.sourceId);
      registered += 1;
      synthesized += 1;
    } catch (error: unknown) {
      logger.warn('[Companion] Failed to register synthesized vigilance source.', {
        sourceId: entry.sourceId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const onConnect = (serverId: string): void => {
    let lateRegistered = 0;
    for (const entry of manifestEntries) {
      if (entry.mcpServer !== serverId) continue;
      if (alreadyRegistered.has(entry.sourceId)) continue;
      try {
        vigilance.registerSource(new McpVigilanceSourceAdapter(entry, mcpRuntime));
        alreadyRegistered.add(entry.sourceId);
        lateRegistered += 1;
      } catch (error: unknown) {
        logger.warn('[Companion] Failed to register connector vigilance source on connect.', {
          sourceId: entry.sourceId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    // Born-vigilant on connect too: uncurated servers get their synthesized
    // source the moment they land (fresh snapshot - the tool may have just
    // been approved, which is what fired this hook).
    if (!manifestEntries.some((entry) => entry.mcpServer === serverId)) {
      const fresh = (mcpRuntime as { readSnapshot?: () => { entries?: Array<{ id: string; status: string; toolNames?: string[] }> } })
        .readSnapshot?.()?.entries?.find((server) => server.id === serverId);
      const entry = synthesizeVigilanceSource(serverId, fresh?.toolNames ?? []);
      if (entry !== null && !alreadyRegistered.has(entry.sourceId)) {
        try {
          vigilance.registerSource(new McpVigilanceSourceAdapter(entry, mcpRuntime));
          alreadyRegistered.add(entry.sourceId);
          lateRegistered += 1;
          logger.info('[Companion] Born-vigilant source synthesized on connect.', { serverId, collectTool: entry.collectTool });
        } catch (error: unknown) {
          logger.warn('[Companion] Failed to register synthesized vigilance source on connect.', {
            sourceId: entry.sourceId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
    if (lateRegistered > 0) {
      logger.info('[Companion] Connector vigilance activated automatically on connect.', { serverId, sources: lateRegistered });
    }
  };
  ServiceRegistry.registerOrReplace(CompanionServiceTokens.ConnectorVigilanceOnConnect, onConnect);

  logger.info('[Companion] Connector vigilance sources attached.', {
    registered,
    synthesized,
    sources: entries.filter((entry) => connectedIds.has(entry.mcpServer)).map((entry) => entry.sourceId),
    pendingUntilConnect: entries.filter((entry) => !connectedIds.has(entry.mcpServer)).map((entry) => entry.mcpServer),
  });
}

export function attachCompanionToScheduler(): void {
  if (!ServiceRegistry.has(CompanionServiceTokens.CompanionVigilanceService)) {
    logger.warn('[Companion] CompanionVigilanceService is not registered; scheduler attachment skipped.');
    return;
  }
  if (!ServiceRegistry.has(ServiceTokens.SchedulerEngine)) {
    logger.warn('[Companion] SchedulerEngine is not registered; vigilance cycle will not run automatically.');
    return;
  }

  const vigilance = ServiceRegistry.get(CompanionServiceTokens.CompanionVigilanceService);
  const scheduler = ServiceRegistry.get(ServiceTokens.SchedulerEngine);

  ensureSubscribeCapableBus();
  attachCompanionVigilanceSources(vigilance);
  attachCompanionAskNotifier();

  scheduler.registerTickListener(() => {
    void vigilance.runVigilanceCycle().catch((error: unknown) => {
      logger.error('[Companion] Vigilance cycle failed; the next scheduler tick will retry.', {
        error: error instanceof Error ? error.message : String(error),
      });
    });
  });

  if (ServiceRegistry.has(CompanionServiceTokens.DailyBriefService)) {
    const brief = ServiceRegistry.get(CompanionServiceTokens.DailyBriefService);
    brief.start();
    scheduler.registerTickListener(() => {
      void brief.runDailyBrief().catch((error: unknown) => {
        logger.error('[Companion] Daily brief failed; the next scheduler tick will retry.', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    });
  }

  logger.info('[Companion] Vigilance and brief cycles attached to scheduler ticks (self-throttled).');
}


/**
 * Pushes vigilance "ask" decisions to the user through the CENTRAL channel
 * system the moment they are born: an approval nobody sees is an approval
 * that never happens. Channels stay equal plugins; when none is configured
 * the failure is logged loudly on every ask - never silent.
 */
export function attachCompanionAskNotifier(): void {
  if (!ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)) {
    logger.warn('[Companion] Runtime event bus unavailable; ask notifications are disabled.');
    return;
  }
  // The bus contract only promises emit/snapshot; subscription is an extra
  // capability the composite provides. Declaring it structurally (optional,
  // checked at runtime below) keeps the contract intact and the call typed.
  type SubscribableRuntimeEventBus = {
    emit: AgentRunRuntimeEventBus['emit'];
    snapshot?: AgentRunRuntimeEventBus['snapshot'];
    subscribe?: (
      listener: (type: string, payload?: Record<string, unknown>) => void | Promise<void>,
    ) => unknown;
  };

  const bus: SubscribableRuntimeEventBus = ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus);
  if (typeof bus.subscribe !== 'function') {
    logger.warn('[Companion] Runtime event bus does not support subscriptions; ask notifications are disabled.');
    return;
  }
  const delivery = new CentralConversationDeliveryAdapter({ registry: defaultChannelGatewayRegistry });
  bus.subscribe((type: string, payload?: Record<string, unknown>) => {
    if (type !== COMPANION_EVENT_CYCLE || !payload || payload.kind !== 'ask') return;
    const title = String(payload.title ?? 'Companion decision');
    const reason = String(payload.reason ?? '');
    void delivery
      .deliverNotification(`⚠️ The Companion needs your decision: ${title}\
${reason}\
\
Approve it on the dashboard or reply here.`)
      .then((result) => {
        logger.info('[Companion] Ask notification enqueued.', { channels: result.channel });
      })
      .catch((error: unknown) => {
        logger.warn('[Companion] Ask notification failed to reach any channel.', {
          title,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  });
  logger.info('[Companion] Ask notifier attached to the central channel system.');
}


/**
 * The companion needs to LISTEN to the runtime bus. Whatever bus sits under
 * the token at attach time (composite, container-provided, plain emitter),
 * if it cannot subscribe we join a fresh pub/sub child bus via addBus when
 * the bus supports composition. Order-proof: runs right before the brief,
 * the ask notifier and the vigilance wiring consume the bus.
 */
function ensureSubscribeCapableBus(): void {
  if (!ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)) {
    return;
  }
  // The same structural declaration as the ask notifier: the bus contract
  // promises emit, and subscription/composition are extra capabilities the
  // composite provides. Checked at runtime, typed at the boundary.
  type CompositeCapableBus = {
    emit: AgentRunRuntimeEventBus['emit'];
    snapshot?: AgentRunRuntimeEventBus['snapshot'];
    subscribe?: AgentRunRuntimeEventBus['subscribe'];
    addBus?: (bus: AgentRunRuntimeEventBus) => void;
  };
  const bus: CompositeCapableBus = ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus);
  if (typeof bus.subscribe === 'function') {
    return;
  }
  // The definitive fix: whatever emit-only bus sits under the token, the
  // companion swaps it for a real composite - the old bus is preserved as a
  // child (its consumers keep receiving everything), and the composite adds
  // subscription support for every consumer that resolves the token from
  // now on. Shape-proof, order-proof, origin-proof.
  const upgraded = new CompositeAgentRunRuntimeEventBus();
  if (typeof bus.emit === 'function') {
    upgraded.addBus(bus as unknown as AgentRunRuntimeEventBus);
  }
  ServiceRegistry.registerOrReplace(ServiceTokens.AgentRunRuntimeEventBus, upgraded);
  logger.warn('[Companion] Runtime bus upgraded to a subscribable composite - the previous bus is preserved as a child.');
  return;
}
