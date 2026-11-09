import { asNullableRecord } from "@zavorth/normalization-core/record-coerce";
import { createMemo, createSignal } from "solid-js";
import type { GatewayBrowserClient, GatewayEventFrame } from "../../../api/gateway.ts";
import type { ToolsCatalogResult, ToolsEffectiveResult } from "../../../api/types.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { readToolsEffective, type AgentsState } from "../../../lib/agents/index.ts";
import { modelCatalogEventInvalidation } from "../../../lib/model-catalog-cache.ts";
import {
  uiConversationMatches,
  type UiSessionDefaultsHost,
} from "../../../lib/sessions/session-key.ts";
import {
  readSessionChangedEvent,
  sessionChangedSnapshots,
} from "../../../lib/sessions/session-row-reconcile.ts";
import type {
  AgentToolReadOptions,
  CatalogRequestState,
  EffectiveRequestState,
} from "./AgentToolsSkillsContracts.ts";

export function agentEffectiveToolsEventInvalidates(
  eventNotification: GatewayEventFrame,
  matchingScope: UiSessionDefaultsHost & { agentId: string; sessionKey: string },
): boolean {
  if (eventNotification.event === "chat.metadata.changed") {
    const eventPayloadRecord = asNullableRecord(eventNotification.payload);
    if (
      eventPayloadRecord?.authChanged === false &&
      eventPayloadRecord.commandsChanged === false &&
      eventPayloadRecord.modelSelectionChanged !== true
    ) {
      return false;
    }
  }
  return Boolean(
    modelCatalogEventInvalidation(eventNotification, { agentId: matchingScope.agentId }) ||
    (eventNotification.event === "sessions.changed" &&
      sessionChangedSnapshots(eventNotification.payload).some((snapshotItem) => {
        const sessionMutation = readSessionChangedEvent(snapshotItem);
        return (
          !sessionMutation ||
          uiConversationMatches(
            matchingScope,
            matchingScope.sessionKey,
            sessionMutation.key,
            sessionMutation.agentId,
            matchingScope.agentId,
          )
        );
      })),
  );
}

export function createAgentToolsCatalog(catalogOptions: AgentToolReadOptions) {
  let pendingRequestState: CatalogRequestState | null = null;
  let confirmedRequestState: CatalogRequestState | null = null;

  const [activeRequestSignal, setActiveRequestSignal] = createSignal<{
    result: Promise<ToolsCatalogResult | null>;
  } | null>(null);

  const isCurrentRequestActive = (currentCandidate: CatalogRequestState) =>
    pendingRequestState === currentCandidate &&
    catalogOptions.canRead() &&
    catalogOptions.isCurrent(currentCandidate.client, currentCandidate.generation, currentCandidate.agentId);

  const memoizedCatalogRead: () => ToolsCatalogResult | null = createMemo(
    async () => activeRequestSignal()?.result ?? null,
  );

  async function executeCatalogLoad(targetRequest: CatalogRequestState) {
    try {
      const fetchedCatalog = await targetRequest.client.request<ToolsCatalogResult>("tools.catalog", {
        agentId: targetRequest.agentId,
        includePlugins: true,
      });
      if (!isCurrentRequestActive(targetRequest)) {
        return null;
      }
      confirmedRequestState = targetRequest;
      return fetchedCatalog;
    } catch (loadError) {
      if (!isCurrentRequestActive(targetRequest)) {
        return null;
      }
      pendingRequestState = null;
      throw loadError;
    }
  }

  function resetCatalogState() {
    pendingRequestState = null;
    confirmedRequestState = null;
    setActiveRequestSignal(null);
  }

  return {
    read: memoizedCatalogRead,
    request: activeRequestSignal,
    ensure(targetAgentId: string) {
      if (!catalogOptions.canRead()) {
        resetCatalogState();
        return;
      }
      const { client: currentClient, connected: isClientConnected, requestGeneration: generationIndex } =
        catalogOptions.scope();
      if (!currentClient || !isClientConnected) {
        return;
      }
      if (
        pendingRequestState?.client === currentClient &&
        pendingRequestState.agentId === targetAgentId &&
        (pendingRequestState.generation === generationIndex || pendingRequestState === confirmedRequestState)
      ) {
        return;
      }
      confirmedRequestState = null;
      pendingRequestState = { client: currentClient, generation: generationIndex, agentId: targetAgentId };
      const ongoingPromise = executeCatalogLoad(pendingRequestState);
      void ongoingPromise.catch(() => undefined);
      setActiveRequestSignal({ result: ongoingPromise });
    },
    reset: resetCatalogState,
    invalidate() {
      if (pendingRequestState !== confirmedRequestState) {
        resetCatalogState();
      }
    },
  };
}

type EffectiveToolsScope = Pick<
  AgentsState,
  "client" | "connected" | "requestGeneration" | "agentsSelectedId" | "agentsList"
> & { sessionKey: string };

export function createAgentEffectiveTools(
  toolsOptions: Omit<AgentToolReadOptions, "scope"> & {
    scope: () => EffectiveToolsScope;
    isSessionAgent: (agentId: string) => boolean;
    isPresented: () => boolean;
    key: (agentId: string, sessionKey: string) => string;
    changed: () => void;
  },
) {
  let pendingEffectiveRequest: EffectiveRequestState | null = null;
  let acknowledgedEffectiveRequest: EffectiveRequestState | null = null;
  let cachedEffectiveSnapshot: ToolsEffectiveResult | null = null;
  let isRefreshRequested = false;

  const [effectiveRequestSignal, setEffectiveRequestSignal] = createSignal<{
    result: Promise<ToolsEffectiveResult | null>;
  } | null>(null);

  const isEffectiveCurrent = (candidate: EffectiveRequestState) =>
    pendingEffectiveRequest === candidate &&
    toolsOptions.canRead() &&
    toolsOptions.isCurrent(candidate.client, candidate.generation, candidate.agentId);

  const memoizedEffectiveRead: () => ToolsEffectiveResult | null = createMemo(
    async () => effectiveRequestSignal()?.result ?? null,
  );

  async function executeEffectiveLoad(candidateRequest: EffectiveRequestState) {
    try {
      const retrievedEffectiveResult = await readToolsEffective(candidateRequest.client, {
        agentId: candidateRequest.agentId,
        sessionKey: candidateRequest.sessionKey,
      });
      if (!isEffectiveCurrent(candidateRequest)) {
        return null;
      }
      acknowledgedEffectiveRequest = candidateRequest;
      cachedEffectiveSnapshot = retrievedEffectiveResult;
      toolsOptions.changed();
      return retrievedEffectiveResult;
    } catch (effectiveLoadError) {
      if (!isEffectiveCurrent(candidateRequest)) {
        return null;
      }
      pendingEffectiveRequest = null;
      throw effectiveLoadError;
    }
  }

  function ensureEffectiveTools(forceRefresh = false) {
    if (!toolsOptions.canRead()) {
      resetEffectiveState();
      return;
    }
    const {
      client: activeClient,
      connected: isClientConnected,
      requestGeneration: currentGeneration,
      agentsSelectedId: selectedAgentIdentifier,
      sessionKey: activeSessionKey,
    } = toolsOptions.scope();

    if (!selectedAgentIdentifier) {
      return;
    }
    if (!toolsOptions.isSessionAgent(selectedAgentIdentifier)) {
      resetEffectiveState();
      return;
    }
    isRefreshRequested ||= forceRefresh;
    if (!toolsOptions.isPresented() || document.visibilityState === "hidden") {
      return;
    }
    const shouldForceFetch = isRefreshRequested;
    isRefreshRequested = false;

    const sanitizedAgentId = selectedAgentIdentifier.trim();
    const sanitizedSessionKey = activeSessionKey.trim();
    if (!activeClient || !isClientConnected || !sanitizedAgentId || !sanitizedSessionKey) {
      return;
    }
    const compositeSessionKey = toolsOptions.key(sanitizedAgentId, sanitizedSessionKey);
    if (
      pendingEffectiveRequest?.client === activeClient &&
      pendingEffectiveRequest.generation === currentGeneration &&
      pendingEffectiveRequest.key === compositeSessionKey &&
      (!shouldForceFetch || pendingEffectiveRequest !== acknowledgedEffectiveRequest)
    ) {
      return;
    }

    const previousRequestRecord = pendingEffectiveRequest ?? acknowledgedEffectiveRequest;
    if (
      previousRequestRecord?.client !== activeClient ||
      previousRequestRecord.generation !== currentGeneration ||
      previousRequestRecord.key !== compositeSessionKey
    ) {
      cachedEffectiveSnapshot = null;
    }

    pendingEffectiveRequest = {
      client: activeClient,
      generation: currentGeneration,
      agentId: sanitizedAgentId,
      sessionKey: sanitizedSessionKey,
      key: compositeSessionKey,
    };
    const ongoingLoadPromise = executeEffectiveLoad(pendingEffectiveRequest);
    void ongoingLoadPromise.catch(() => undefined);
    setEffectiveRequestSignal({ result: ongoingLoadPromise });
  }

  function resetEffectiveState() {
    pendingEffectiveRequest = null;
    acknowledgedEffectiveRequest = null;
    cachedEffectiveSnapshot = null;
    isRefreshRequested = false;
    setEffectiveRequestSignal(null);
  }

  return {
    read: memoizedEffectiveRead,
    get cached() {
      return cachedEffectiveSnapshot;
    },
    request: effectiveRequestSignal,
    ensure: ensureEffectiveTools,
    reset: resetEffectiveState,
    subscribe(gatewayObservable: Pick<ApplicationContext["gateway"], "subscribeEvents" | "snapshot">) {
      return gatewayObservable.subscribeEvents((eventNotification) => {
        const currentExecutionScope = toolsOptions.scope();
        const activeAgentId = currentExecutionScope.agentsSelectedId;
        if (
          activeAgentId &&
          agentEffectiveToolsEventInvalidates(eventNotification, {
            agentId: activeAgentId,
            sessionKey: currentExecutionScope.sessionKey,
            agentsList: currentExecutionScope.agentsList,
            hello: gatewayObservable.snapshot.hello,
          })
        ) {
          ensureEffectiveTools(true);
        }
      });
    },
  };
}
