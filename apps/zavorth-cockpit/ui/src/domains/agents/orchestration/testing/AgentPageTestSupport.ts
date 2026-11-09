import { flush } from "solid-js";
import { afterEach, vi } from "vitest";
import type { GatewayBrowserClient, GatewayEventFrame } from "../../../../api/gateway.ts";
import type { AgentsFilesListResult, AgentsListResult } from "../../../../api/types.ts";
import { createAgentSelectionCapability } from "../../../../app/agent-selection.ts";
import { makeBootRoster } from "../../../../app/bootstrap.test-support.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import { createGatewayMetadataObserver } from "../../../../app/gateway-observers.ts";
import { createAgentCapability } from "../../../../lib/agents/index.ts";
import { createChannelCapability } from "../../../../lib/channels/index.ts";
import { invalidateChatMetadataStore } from "../../../../lib/chat/chat-metadata-cache.ts";
import { createInitialConfigState } from "../../../../lib/config/config-state-model.ts";
import { createApplicationGatewaySnapshot } from "../../../../test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import type { AgentsRouteData } from "../../models-cron-routing/AgentRouteContracts.ts";
import { createAgentsPageState } from "../AgentPageStateService.ts";

const AGENTS_PAGE_GATEWAY_HELLO = gatewayHelloForMethods([
  "config.patch",
  "config.set",
  "agents.update",
  "cron.list",
  "cron.status",
  "tools.effective",
  "tools.catalog",
]);

const activePagesPool = new Set<() => void>();
const activeAgentOwnersPool = new Set<() => void>();
type GatewayListener = Parameters<ApplicationContext["gateway"]["subscribe"]>[0];
const registeredGatewayListeners = new WeakMap<ApplicationContext["gateway"], Set<GatewayListener>>();

afterEach(() => {
  for (const disposeFn of activePagesPool) {
    disposeFn();
  }
  activePagesPool.clear();
  for (const disposeFn of activeAgentOwnersPool) {
    disposeFn();
  }
  activeAgentOwnersPool.clear();
});

function assignMissingProperties(targetObject: object, defaultValues: object) {
  for (const [key, value] of Object.entries(defaultValues)) {
    if (Reflect.get(targetObject, key) === undefined) {
      Reflect.set(targetObject, key, value);
    }
  }
}

export function completeContext(context: ApplicationContext) {
  const dummySubscribe = () => () => {};
  const channels = context.acquireChannels?.(createChannelCapability) ?? { state: {}, subscribe: dummySubscribe };
  const defaultAgents = agentsCapability(async () => ({
    agentId: "main",
    workspace: "",
    files: [],
  }));

  assignMissingProperties(context, {
    basePath: context.basePath ?? "",
    agents: context.agents ?? defaultAgents,
    agentIdentity: context.agentIdentity ?? {
      get: (agentId: string) => ({ agentId }),
      entries: () => [],
      ensure: async () => {},
      subscribe: dummySubscribe,
    },
    sessions: context.sessions ?? { state: { result: null, modelOverrides: {} }, subscribe: dummySubscribe },
    runtimeConfig: context.runtimeConfig ?? { state: createInitialConfigState(), subscribe: dummySubscribe },
    acquireChannels: () => channels,
    config: context.config ?? { current: { assistantIdentity: {} }, subscribe: dummySubscribe },
    navigation: context.navigation ?? { snapshot: { pinnedAgentIds: [] }, subscribe: dummySubscribe },
    router: context.router ?? {
      getState: () => ({ matches: [{ routeId: "agents" }], pendingMatches: [] }),
    },
    navigate: context.navigate ?? vi.fn(),
    replace: context.replace ?? vi.fn(),
  });

  for (const source of [
    context.agents,
    context.agentIdentity,
    context.sessions,
    context.runtimeConfig,
    channels,
    context.config,
    context.navigation,
  ]) {
    source.subscribe ??= dummySubscribe;
  }

  assignMissingProperties(context.agents, {
    state: context.agents.state ?? defaultAgents.state,
    files: (agentId: string | null | undefined) => defaultAgents.files(agentId),
    ensureList: context.agents.ensureList ?? (async () => context.agents.state.agentsList),
    refreshList: context.agents.refreshList ?? (async () => context.agents.state.agentsList),
    ensureFiles: context.agents.ensureFiles ?? defaultAgents.ensureFiles,
    refreshFiles:
      context.agents.refreshFiles ?? context.agents.ensureFiles ?? defaultAgents.ensureFiles,
    recordFile: () => {},
  });

  assignMissingProperties(context, {
    settingsAgentSelection:
      context.settingsAgentSelection ?? settingsSelection(context.agents.state.agentsList ?? null),
  });

  assignMissingProperties(context.agentIdentity, {
    entries: () => [],
    ensure: context.agentIdentity.ensure ?? (async () => {}),
  });

  assignMissingProperties(context.runtimeConfig, {
    state: context.runtimeConfig.state ?? createInitialConfigState(),
    ensureLoaded: context.runtimeConfig.ensureLoaded ?? (async () => {}),
  });

  assignMissingProperties(channels, { state: channels.state ?? {} });

  if (!registeredGatewayListeners.has(context.gateway)) {
    const listeners = new Set<GatewayListener>();
    const originalSubscribeGateway = context.gateway.subscribe.bind(context.gateway);
    context.gateway.subscribe = (notify) => {
      listeners.add(notify);
      const stop = originalSubscribeGateway(notify);
      return () => {
        listeners.delete(notify);
        stop();
      };
    };
    registeredGatewayListeners.set(context.gateway, listeners);
  }
}

export function createAgentsPage(context: ApplicationContext, routeData?: AgentsRouteData) {
  completeContext(context);
  let pageStateInstance!: ReturnType<typeof createAgentsPageState>;

  const mountedElement = mountSolid(() => {
    pageStateInstance = createAgentsPageState(context, routeData);
    return document.createElement("zavorth-agents-page");
  });
  flush();

  const disposeController = () => {
    activePagesPool.delete(disposeController);
    mountedElement.unmount();
  };
  activePagesPool.add(disposeController);

  return {
    read: () => pageStateInstance.read(),
    data: () => pageStateInstance.read().readData(),
    setRouteData(nextData?: AgentsRouteData) {
      pageStateInstance.setRouteData(nextData);
      flush();
    },
    dispose: disposeController,
  };
}

export function emitGatewaySnapshot(
  currentGateway: ApplicationContext["gateway"],
  nextSnapshot: ApplicationGatewaySnapshot,
) {
  createGatewayMetadataObserver((cur) => cur === nextSnapshot).synchronize(
    currentGateway.snapshot,
    nextSnapshot,
  );
  Object.assign(currentGateway, { snapshot: nextSnapshot });
  for (const notifyCb of registeredGatewayListeners.get(currentGateway) ?? []) {
    notifyCb(nextSnapshot);
  }
  flush();
}

export function snapshot(
  client: GatewayBrowserClient | null,
  isConnected = true,
): ApplicationGatewaySnapshot {
  return createApplicationGatewaySnapshot({
    client,
    phase: isConnected ? "connected" : "stopped",
    hello: AGENTS_PAGE_GATEWAY_HELLO,
    sessionKey: "main",
  });
}

const activeEventListenersMap = new WeakMap<
  ApplicationContext["gateway"],
  Set<Parameters<ApplicationContext["gateway"]["subscribeEvents"]>[0]>
>();

export function emitCatalogChanged(currentGateway: ApplicationContext["gateway"]) {
  const activeClient = currentGateway.snapshot.client;
  if (activeClient) {
    invalidateChatMetadataStore(activeClient);
  }
  emitGatewayEvent(currentGateway, { type: "event", event: "chat.metadata.changed", payload: {} });
}

export function emitGatewayEvent(
  currentGateway: ApplicationContext["gateway"],
  eventPayload: GatewayEventFrame,
) {
  for (const eventListener of activeEventListenersMap.get(currentGateway) ?? []) {
    eventListener(eventPayload);
  }
}

export function gateway(currentSnapshot: ApplicationGatewaySnapshot): ApplicationContext["gateway"] {
  const eventSubscribers = new Set<Parameters<ApplicationContext["gateway"]["subscribeEvents"]>[0]>();
  const snapshotSubscribers = new Set<GatewayListener>();

  const gatewayInstance = {
    connection: { gatewayUrl: "ws://settings.test" },
    subscribeEvents: (
      listener: Parameters<ApplicationContext["gateway"]["subscribeEvents"]>[0],
    ) => {
      eventSubscribers.add(listener);
      return () => eventSubscribers.delete(listener);
    },
    snapshot: currentSnapshot,
    subscribe: vi.fn((notify: GatewayListener) => {
      snapshotSubscribers.add(notify);
      return () => snapshotSubscribers.delete(notify);
    }),
  } as unknown as ApplicationContext["gateway"];

  activeEventListenersMap.set(gatewayInstance, eventSubscribers);
  registeredGatewayListeners.set(gatewayInstance, snapshotSubscribers);
  return gatewayInstance;
}

export function settingsSelection(
  roster: AgentsListResult | null,
  selectedAgentId: string | null = "main",
) {
  const selectionCapability = createAgentSelectionCapability(
    {
      connection: { gatewayUrl: "ws://settings.test" },
      snapshot: { assistantAgentId: "main" },
      subscribe: () => () => undefined,
    },
    { state: { agentsList: roster }, subscribe: () => () => undefined },
    undefined,
    undefined,
    { requireConfiguredAgent: true },
  );
  selectionCapability.set(selectedAgentId);
  return selectionCapability;
}

export const agentsList: AgentsListResult = makeBootRoster({
  agents: [{ id: "main", name: "Main" }],
});

export function agentsRouteData(
  _currentGateway: ApplicationContext["gateway"],
  roster: AgentsListResult | null = agentsList,
  requestedAgentId: string | null = "main",
  selection: ApplicationContext["settingsAgentSelection"] = settingsSelection(roster),
): AgentsRouteData {
  const targetPath = requestedAgentId ? `/settings/agents/${requestedAgentId}` : "/settings/agents";
  return {
    location: { pathname: targetPath, search: "", hash: "" },
    requestedAgentId,
    settingsAgentSelection: selection,
    selectionIntentRevision: selection.intentRevision,
    panel: "files",
  };
}

export function agentsCapability(ensureFiles: () => Promise<AgentsFilesListResult>) {
  return {
    state: {
      client: null,
      connected: true,
      agentsLoading: false,
      agentsError: null,
      agentsList,
    },
    listRead: null,
    files: () => ({ list: null, loading: false, error: null, read: null }),
    ensureList: vi.fn(async () => agentsList),
    refreshList: vi.fn(async () => agentsList),
    ensureFiles,
    refreshFiles: ensureFiles,
    subscribe: vi.fn(() => () => undefined),
  } as unknown as ApplicationContext["agents"];
}

export function pageContext(
  currentGateway: ApplicationContext["gateway"],
  agents: ApplicationContext["agents"],
  options?: {
    agentIdentity?: ApplicationContext["agentIdentity"];
    sessions?: ApplicationContext["sessions"];
  },
): ApplicationContext {
  const dummySubscribe = vi.fn(() => () => undefined);
  const channels = { state: {}, subscribe: dummySubscribe };

  return {
    gateway: currentGateway,
    agents,
    settingsAgentSelection: settingsSelection(agents.state.agentsList),
    router: { getState: () => ({ matches: [{ routeId: "agents" }], pendingMatches: [] }) },
    navigate: vi.fn(),
    replace: vi.fn(),
    agentIdentity:
      options?.agentIdentity ??
      ({
        get: () => ({ agentId: "main" }),
        entries: () => [],
        ensure: vi.fn(async () => undefined),
        subscribe: dummySubscribe,
      } as unknown as ApplicationContext["agentIdentity"]),
    sessions:
      options?.sessions ??
      ({
        state: { result: null, modelOverrides: {} },
        subscribe: dummySubscribe,
      } as unknown as ApplicationContext["sessions"]),
    acquireChannels: () => channels,
    runtimeConfig: { subscribe: dummySubscribe },
  } as unknown as ApplicationContext;
}

export async function ownedAgentsContext(
  currentGateway: ApplicationContext["gateway"],
  options?: Parameters<typeof pageContext>[2],
): Promise<ApplicationContext> {
  const agentsInstance = createAgentCapability(currentGateway);
  const selectionCapability = createAgentSelectionCapability(
    currentGateway,
    agentsInstance,
    undefined,
    undefined,
    { requireConfiguredAgent: true },
  );

  activeAgentOwnersPool.add(() => {
    selectionCapability.dispose();
    agentsInstance.dispose();
  });

  await agentsInstance.ensureList();
  return { ...pageContext(currentGateway, agentsInstance, options), settingsAgentSelection: selectionCapability };
}
