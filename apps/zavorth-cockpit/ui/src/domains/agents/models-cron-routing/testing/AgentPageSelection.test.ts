/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { AgentsFilesListResult, AgentsListResult } from "../../../../api/types.ts";
import { createAgentSelectionCapability } from "../../../../app/agent-selection.ts";
import { createBrowserHistory } from "../../../../app/browser.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import {
  agentsCapability,
  agentsList,
  agentsRouteData,
  createAgentsPage,
  emitGatewaySnapshot,
  gateway,
  pageContext,
  settingsSelection,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { createDeferred as deferred } from "../../../../test-helpers/promise.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import { agentFileValues } from "../../files/testing/AgentFileStateTestHelpers.ts";

const buildAgentFilesFixture = (agentId: string, workspace: string) => ({
  agentId,
  workspace,
  files: [],
});

function createSelectionForSource(sourceRoster: Parameters<typeof createAgentSelectionCapability>[1]) {
  return createAgentSelectionCapability(
    {
      connection: { gatewayUrl: "ws://settings.test" },
      snapshot: { assistantAgentId: "main" },
      subscribe: () => () => undefined,
    },
    sourceRoster,
    undefined,
    undefined,
    { requireConfiguredAgent: true },
  );
}

function subscribeToAgents(
  agentCapability: ApplicationContext["agents"],
  listenerFn: Parameters<ApplicationContext["agents"]["subscribe"]>[0],
  activeListenersSet: Set<() => void>,
) {
  const triggerNotification = () => listenerFn(agentCapability.state);
  activeListenersSet.add(triggerNotification);
  return () => activeListenersSet.delete(triggerNotification);
}

function assembleSelectionContext(
  activeGateway: ApplicationContext["gateway"],
  selectionModel: ApplicationContext["settingsAgentSelection"],
  agentService = agentsCapability(async () => buildAgentFilesFixture("main", "main")),
): ApplicationContext {
  return { ...pageContext(activeGateway, agentService), settingsAgentSelection: selectionModel };
}

describe("AgentsPage routing and selection sovereign domain", () => {
  const compositeRoster: AgentsListResult = {
    ...agentsList,
    agents: [...agentsList.agents, { id: "research", name: "Research" }],
  };

  it.each([
    { requestedAgentId: "research", selectedId: "main", expectedAgentId: "research" },
    { requestedAgentId: "missing", selectedId: "research", expectedAgentId: "main" },
    { requestedAgentId: null, selectedId: "research", expectedAgentId: "research" },
  ])(
    "resolves $requestedAgentId with the shared Settings selection",
    ({ requestedAgentId, selectedId, expectedAgentId }) => {
      const activeGateway = gateway(snapshot(null, false));
      const selectionModel = settingsSelection(compositeRoster, selectedId);
      const agentService = agentsCapability(async () => buildAgentFilesFixture(selectedId, selectedId));
      agentService.state.agentsList = compositeRoster;

      const runtimeContext = assembleSelectionContext(activeGateway, selectionModel, agentService);
      const pageController = createAgentsPage(runtimeContext);

      pageController.read().agentFiles.onFileDraftChange("AGENTS.md", "Previous agent's file");
      pageController.setRouteData({
        ...agentsRouteData(activeGateway, null, requestedAgentId, selectionModel),
        panel: "tools",
      });

      expect(pageController.data().agentsPanel).toBe("tools");
      expect(pageController.read().memoryTarget.read()).toBe(expectedAgentId);
      expect(selectionModel.state.selectedId).toBe(expectedAgentId);
      expect(agentFileValues(pageController.data(), "draft")).toEqual(
        selectedId === expectedAgentId ? { "AGENTS.md": "Previous agent's file" } : {},
      );
    },
  );

  it("publishes admitted memory targets from the retained page owner", () => {
    const activeGateway = gateway(snapshot(null, false));
    const selectionModel = settingsSelection(compositeRoster, "main");
    const agentService = agentsCapability(async () => buildAgentFilesFixture("main", "main"));
    agentService.state.agentsList = compositeRoster;

    const runtimeContext = assembleSelectionContext(activeGateway, selectionModel, agentService);
    const pageController = createAgentsPage(
      runtimeContext,
      agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
    );

    const memoryTargetObservable = pageController.read().memoryTarget;
    const targetSpy = vi.fn((agentId: string | null) => agentId);
    const unsubscribeObserver = memoryTargetObservable.subscribe(() =>
      targetSpy(memoryTargetObservable.read()),
    );

    try {
      expect(memoryTargetObservable.read()).toBe("main");
      const staleRoutePayload = agentsRouteData(
        activeGateway,
        compositeRoster,
        "research",
        selectionModel,
      );

      selectionModel.set("research");
      expect(targetSpy).toHaveBeenLastCalledWith("research");

      selectionModel.set("main");
      expect(targetSpy).toHaveBeenLastCalledWith("main");

      pageController.setRouteData(staleRoutePayload);
      expect(memoryTargetObservable.read()).toBe("main");
      expect(pageController.read().memoryTarget).toBe(memoryTargetObservable);
      expect(selectionModel.state.selectedId).toBe("main");
      expect(pageController.read().selectedAgentId).toBe("main");
      expect(runtimeContext.replace).toHaveBeenCalledWith("agents", {
        pathname: "/settings/agents/main/files",
        search: "",
        hash: "",
      });

      unsubscribeObserver();
      targetSpy.mockClear();
      selectionModel.set("research");
      expect(targetSpy).not.toHaveBeenCalled();
    } finally {
      unsubscribeObserver();
      pageController.dispose();
      selectionModel.dispose();
    }
  });

  it("keeps Back at Settings when the roster defaults after Agents route data", async () => {
    const initialLocationUrl = window.location.href;
    const initialHistoryState: unknown = window.history.state;
    const browserHistoryInstance = createBrowserHistory();
    const rosterListeners = new Set<() => void>();

    const rosterMockSource = {
      state: { agentsList: null as AgentsListResult | null },
      subscribe: (listener: () => void) => {
        rosterListeners.add(listener);
        return () => rosterListeners.delete(listener);
      },
    };

    const selectionModel = createSelectionForSource(rosterMockSource);
    const activeGateway = gateway(snapshot(null, false));
    const context: ApplicationContext = {
      ...assembleSelectionContext(activeGateway, selectionModel),
      basePath: "",
      settingsAgentSelection: selectionModel,
      navigate: (_routeId, options) =>
        browserHistoryInstance.push({
          pathname: options?.pathname ?? "/settings/agents",
          search: options?.search ?? "",
          hash: options?.hash ?? "",
        }),
    };

    const pageController = createAgentsPage(context);
    try {
      window.history.replaceState({}, "", "/settings");
      browserHistoryInstance.push({ pathname: "/settings/agents", search: "", hash: "" });

      pageController.setRouteData({
        ...agentsRouteData(activeGateway, null, null, selectionModel),
        panel: "overview",
      });

      rosterMockSource.state.agentsList = compositeRoster;
      rosterListeners.forEach((fn) => fn());
      expect(pageController.read().selectedAgentId).toBe("main");

      const historyPopPromise = new Promise<void>((resolve) => {
        window.addEventListener("popstate", () => resolve(), { once: true });
      });
      window.history.back();
      await historyPopPromise;
      expect(window.location.pathname).toBe("/settings");
    } finally {
      pageController.dispose();
      selectionModel.dispose();
      window.history.replaceState(initialHistoryState, "", initialLocationUrl);
    }
  });

  it("navigates only for explicit selection intent after the roster changes its default", () => {
    const rosterListeners = new Set<() => void>();
    const rosterMockSource = {
      state: { agentsList: compositeRoster as AgentsListResult | null },
      subscribe: (listener: () => void) => {
        rosterListeners.add(listener);
        return () => rosterListeners.delete(listener);
      },
    };

    const selectionModel = createSelectionForSource(rosterMockSource);
    const activeGateway = gateway(snapshot(null, false));
    const runtimeContext = assembleSelectionContext(activeGateway, selectionModel);
    const pageController = createAgentsPage(
      runtimeContext,
      agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
    );

    try {
      rosterMockSource.state.agentsList = { ...compositeRoster, agents: [{ id: "research" }] };
      rosterListeners.forEach((fn) => fn());

      expect(pageController.read().selectedAgentId).toBe("research");

      rosterMockSource.state.agentsList = compositeRoster;
      rosterListeners.forEach((fn) => fn());
      expect(pageController.read().selectedAgentId).toBe("main");

      selectionModel.set("research");

      expect(runtimeContext.navigate).toHaveBeenCalledExactlyOnceWith("agents", {
        pathname: "/settings/agents/research/files",
      });
    } finally {
      pageController.dispose();
      selectionModel.dispose();
    }
  });

  it.each([false, true])(
    "preserves Files while a reused page awaits route data (newer intent: %s)",
    async (isNewerIntentPresent) => {
      const agentListeners = new Set<() => void>();
      const requestMock = vi.fn(async () => ({ models: [] }));
      const clientMock = { request: requestMock } as unknown as GatewayBrowserClient;
      const activeGateway = gateway(snapshot(clientMock));
      const agentService = agentsCapability(async () => buildAgentFilesFixture("main", "main"));

      agentService.state.agentsList = compositeRoster;
      agentService.ensureFiles = vi.fn(async (id) => buildAgentFilesFixture(id, id));
      agentService.subscribe = (cb) => subscribeToAgents(agentService, cb, agentListeners);

      const selectionModel = createSelectionForSource(agentService);
      const baseContext = pageContext(activeGateway, agentService);
      const testAppContext: ApplicationContext = {
        ...baseContext,
        settingsAgentSelection: selectionModel,
        runtimeConfig: {
          ...baseContext.runtimeConfig,
          state: { configSnapshot: {}, configLoading: false },
        },
      } as unknown as ApplicationContext;

      const pageController = createAgentsPage(
        testAppContext,
        agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
      );

      try {
        await waitForFast(() =>
          expect(pageController.data().agentFilesList?.workspace).toBe("main"),
        );

        agentService.state.agentsList = null;
        agentListeners.forEach((fn) => fn());
        expect(selectionModel.state.selectedId).toBeNull();

        const upcomingData = agentsRouteData(activeGateway, compositeRoster, "research", selectionModel);
        pageController.setRouteData(undefined);
        agentService.state.agentsList = compositeRoster;
        agentListeners.forEach((fn) => fn());

        expect(selectionModel.state.selectedId).toBe("main");
        expect(requestMock).not.toHaveBeenCalled();

        if (isNewerIntentPresent) {
          selectionModel.set("main");
        }
        pageController.setRouteData(upcomingData);

        const anticipatedId = isNewerIntentPresent ? "main" : "research";
        expect(selectionModel.state.selectedId).toBe(anticipatedId);
        expect(pageController.data().agentsPanel).toBe("files");
        await waitForFast(() =>
          expect(pageController.data().agentFilesList?.workspace).toBe(anticipatedId),
        );

        expect(testAppContext.navigate).not.toHaveBeenCalled();
        if (isNewerIntentPresent) {
          expect(testAppContext.replace).toHaveBeenCalledWith("agents", {
            pathname: "/settings/agents/main/files",
            search: "",
            hash: "",
          });
        } else {
          expect(testAppContext.replace).not.toHaveBeenCalled();
        }
      } finally {
        pageController.dispose();
        selectionModel.dispose();
      }
    },
  );

  it("retires the prior agent's pending file request when the sidebar selection changes", async () => {
    const pendingFilesDeferred = deferred<AgentsFilesListResult>();
    const clientStub = {} as GatewayBrowserClient;
    const activeGateway = gateway(snapshot(clientStub));
    const selectionModel = settingsSelection(compositeRoster, "main");

    const agentService = {
      ...agentsCapability(() => pendingFilesDeferred.promise),
      ensureFiles: vi.fn((id: string) =>
        id === "main"
          ? pendingFilesDeferred.promise
          : Promise.resolve(buildAgentFilesFixture("research", "research")),
      ),
    };

    const runtimeContext = assembleSelectionContext(activeGateway, selectionModel, agentService);
    const pageController = createAgentsPage(
      runtimeContext,
      agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
    );

    selectionModel.set("research");
    pendingFilesDeferred.resolve(buildAgentFilesFixture("main", "retired-main-workspace"));
    await pendingFilesDeferred.promise;

    expect(pageController.read().selectedAgentId).toBe("research");
    await waitForFast(() =>
      expect(pageController.data().agentFilesList?.workspace).toBe("research"),
    );
    expect(runtimeContext.navigate).toHaveBeenCalledWith("agents", {
      pathname: "/settings/agents/research/files",
    });

    pageController.dispose();
  });

  it.each(["same target", "different target", "excluded target"])(
    "retains an identity draft for its original agent and profile through selection changes (%s)",
    (transitionMode) => {
      const activeListeners = new Set<() => void>();
      const clientMock = {
        request: vi.fn(async () => ({ models: [] })),
      } as unknown as GatewayBrowserClient;
      const activeGateway = gateway(snapshot(clientMock));
      const agentService = agentsCapability(async () => buildAgentFilesFixture("main", "main"));
      agentService.state.agentsList = compositeRoster;
      agentService.subscribe = (fn) => subscribeToAgents(agentService, fn, activeListeners);

      const selectionModel = createSelectionForSource(agentService);
      const runtimeContext = assembleSelectionContext(activeGateway, selectionModel, agentService);
      const pageController = createAgentsPage(
        runtimeContext,
        agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
      );

      try {
        pageController.read().overview.onIdentityFieldChange("name", "Drafted name");
        expect(pageController.data().identityDraft.name).toBe("Drafted name");

        if (transitionMode === "different target") {
          selectionModel.set("research");
          expect(pageController.data().identityDraft.name).toBeNull();
          selectionModel.set("main");
          expect(pageController.data().identityDraft.name).toBe("Drafted name");
        } else if (transitionMode === "excluded target") {
          agentService.state.agentsList = {
            ...compositeRoster,
            agents: [{ id: "research", name: "Research" }],
          };
          activeListeners.forEach((fn) => fn());
          expect(pageController.data().identityDraft.name).toBeNull();
          agentService.state.agentsList = compositeRoster;
          activeListeners.forEach((fn) => fn());
          expect(pageController.data().identityDraft.name).toBe("Drafted name");
        } else {
          selectionModel.set("main");
          expect(pageController.data().identityDraft.name).toBe("Drafted name");
        }
      } finally {
        pageController.dispose();
        selectionModel.dispose();
      }
    },
  );

  it.each(["request", "roster refresh"])(
    "retires an identity save during its %s without losing the draft or settling a newer save",
    async (executionStage) => {
      const previousRequestDeferred = deferred();
      const previousRefreshDeferred = deferred<AgentsListResult>();
      const currentRequestDeferred = deferred();

      const requestHandlerMock = vi
        .fn()
        .mockImplementationOnce(() => previousRequestDeferred.promise)
        .mockImplementationOnce(() => currentRequestDeferred.promise);

      const simulatedClient = { request: requestHandlerMock } as unknown as GatewayBrowserClient;
      const activeGateway = gateway(snapshot(simulatedClient));
      const agentService = agentsCapability(async () => buildAgentFilesFixture("main", "main"));

      if (executionStage === "roster refresh") {
        vi.mocked(agentService.refreshList).mockImplementationOnce(() => previousRefreshDeferred.promise);
      }

      const runtimeContext = pageContext(activeGateway, agentService);
      const trackedMutations: Promise<unknown>[] = [];

      const customMutationRunner: ApplicationContext["runtimeConfig"]["runExternalMutation"] = (
        actionTask,
      ) => {
        const taskOutcome = actionTask(simulatedClient).then((res) => ({
          ok: true as const,
          value: res,
          refresh: { ok: true as const },
        }));
        trackedMutations.push(taskOutcome);
        return taskOutcome;
      };

      runtimeContext.agentIdentity.invalidate = vi.fn();
      runtimeContext.runtimeConfig.runExternalMutation = customMutationRunner;
      const pageController = createAgentsPage(runtimeContext);

      pageController.read().overview.onIdentityFieldChange("name", "Lunar museum guide");
      pageController.read().overview.onIdentitySave();
      await waitForFast(() => expect(requestHandlerMock).toHaveBeenCalledOnce());

      if (executionStage === "roster refresh") {
        previousRequestDeferred.resolve();
        await waitForFast(() => expect(agentService.refreshList).toHaveBeenCalledOnce());
      }

      emitGatewaySnapshot(activeGateway, snapshot(simulatedClient, false));
      emitGatewaySnapshot(activeGateway, snapshot(simulatedClient));

      expect(pageController.data().identityDraft.name).toBe("Lunar museum guide");
      expect(pageController.data().identitySaving).toBe(false);

      pageController.read().overview.onIdentityFieldChange("name", "Lunar museum curator");
      pageController.read().overview.onIdentitySave();
      await waitForFast(() => expect(requestHandlerMock).toHaveBeenCalledTimes(2));

      const preservedOutcomeRef = pageController.data().identityOutcome;
      if (executionStage === "request") {
        previousRequestDeferred.reject(new Error("Retired identity request"));
        await trackedMutations[0]?.catch(() => undefined);
      } else {
        vi.mocked(runtimeContext.agentIdentity.ensure).mockClear();
        previousRefreshDeferred.resolve(agentsList);
        await waitForFast(() =>
          expect(runtimeContext.agentIdentity.ensure).toHaveBeenCalledWith(["main"]),
        );
      }

      await Promise.resolve();
      expect(pageController.data()).toMatchObject({
        identitySaving: true,
        identityDraft: { name: "Lunar museum curator" },
      });
      expect(pageController.data().identityOutcome).toBe(preservedOutcomeRef);

      currentRequestDeferred.resolve();
      await waitForFast(() => expect(pageController.data().identitySaving).toBe(false));
      expect(pageController.data().identityDraft).toEqual({
        name: null,
        emoji: null,
        avatar: null,
      });
      expect(await pageController.data().identityOutcome).toBeNull();
    },
  );

  it("does not dispatch a queued identity write after the Settings target changes", async () => {
    const gateDeferred = deferred();
    const requestHandlerMock = vi.fn();
    const simulatedClient = { request: requestHandlerMock } as unknown as GatewayBrowserClient;
    const activeGateway = gateway(snapshot(simulatedClient));
    const selectionModel = settingsSelection(compositeRoster, "main");

    const customMutationRunner = vi.fn<ApplicationContext["runtimeConfig"]["runExternalMutation"]>(
      async (mutationTask, options) => {
        await gateDeferred.promise;
        if (!options?.canDispatch?.()) {
          return { ok: false, reason: "rejected", error: "Target or access changed." };
        }
        return { ok: true, value: await mutationTask(simulatedClient), refresh: { ok: true } };
      },
    );

    const runtimeContext = {
      ...assembleSelectionContext(activeGateway, selectionModel),
      runtimeConfig: { subscribe: () => () => undefined, runExternalMutation: customMutationRunner },
    } as unknown as ApplicationContext;

    const pageController = createAgentsPage(runtimeContext, {
      ...agentsRouteData(activeGateway, compositeRoster, "main", selectionModel),
      panel: "memory",
    });

    pageController.read().overview.onIdentityFieldChange("name", "Private draft");
    pageController.read().overview.onIdentitySave();
    await waitForFast(() => expect(customMutationRunner).toHaveBeenCalledOnce());

    selectionModel.set("research");
    gateDeferred.resolve();
    await customMutationRunner.mock.results[0]?.value;

    expect(requestHandlerMock).not.toHaveBeenCalled();
    expect(pageController.data().identityDraft).toEqual({ name: null, emoji: null, avatar: null });
    pageController.dispose();
  });
});
