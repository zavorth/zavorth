/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type {
  AgentsFilesListResult,
  CronJob,
  CronJobsListResult,
  ModelCatalogEntry,
  SkillStatusReport,
} from "../../../../api/types.ts";
import { createAgentSelectionCapability } from "../../../../app/agent-selection.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { createAgentCapability } from "../../../../lib/agents/index.ts";
import type { AgentsPanel } from "../../../../lib/agents/panels.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred as sovereignDeferred } from "../../../../test-helpers/promise.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import { agentFileValues } from "../../files/testing/AgentFileStateTestHelpers.ts";
import {
  agentsCapability,
  agentsList,
  agentsRouteData,
  createAgentsPage,
  emitCatalogChanged,
  emitGatewaySnapshot,
  gateway,
  pageContext,
  settingsSelection,
  snapshot,
} from "./AgentPageTestSupport.ts";

const generateFilesResponse = (agentId: string, workspace: string): AgentsFilesListResult => ({
  agentId,
  workspace,
  files: [],
});

function mountSovereignAgentPage(
  client: GatewayBrowserClient | null,
  panel: AgentsPanel = "overview",
  contextOverrides: Partial<ApplicationContext> = {},
) {
  const activeGateway = contextOverrides.gateway ?? gateway(snapshot(client));
  const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
  agents.state.agentsList = {
    ...agentsList,
    agents: [
      ...agentsList.agents,
      ...["worker", "other", "research"].map((id) => ({ id, name: id })),
    ],
  };
  const activeContext = { ...pageContext(activeGateway, agents), ...contextOverrides };
  const pageInstance = createAgentsPage(activeContext, {
    ...agentsRouteData(
      activeGateway,
      activeContext.agents.state.agentsList,
      "main",
      activeContext.settingsAgentSelection,
    ),
    panel,
  });
  return { page: pageInstance, context: activeContext, currentGateway: activeGateway };
}

function refreshTargetPanel(page: ReturnType<typeof createAgentsPage>) {
  if (page.read().readData().agentsPanel === "cron") {
    page.read().cron.onRefresh();
  } else {
    page.read().overview.onModelCatalogOpen?.();
  }
}

function buildCronJobFixture(jobId: string, targetAgentId?: string): CronJob {
  return {
    id: jobId,
    ...(targetAgentId ? { agentId: targetAgentId } : {}),
    name: `Scheduled job ${jobId}`,
    enabled: true,
    createdAtMs: 0,
    updatedAtMs: 0,
    schedule: { kind: "cron", expr: "0 9 * * *" },
    sessionTarget: "main",
    wakeMode: "next-heartbeat",
    payload: { kind: "systemEvent", text: "ping" },
  } as CronJob;
}

function buildCronListResultFixture(
  jobs: CronJob[],
  options: { total?: number; offset?: number; limit?: number } = {},
): CronJobsListResult {
  const totalCount = options.total ?? jobs.length;
  const currentOffset = options.offset ?? 0;
  const currentLimit = options.limit ?? 50;
  const calculatedNextOffset = currentOffset + jobs.length;
  const hasAdditionalPages = calculatedNextOffset < totalCount;
  return {
    jobs,
    snapshotRevision: "sovereign-agent-page-cron-fixture",
    total: totalCount,
    offset: currentOffset,
    limit: currentLimit,
    hasMore: hasAdditionalPages,
    nextOffset: hasAdditionalPages ? calculatedNextOffset : null,
  };
}

describe("Sovereign Agent Page Orchestration Lifecycle", () => {
  it("retires issued skill reads across a same-client reconnect", async () => {
    const staleSkillsPromise = sovereignDeferred<SkillStatusReport>();
    const currentReport: SkillStatusReport = {
      workspaceDir: "/workspace/current",
      managedSkillsDir: "/skills/current",
      skills: [],
    };
    let skillQueryCounter = 0;
    const requestHandler = vi.fn(async (method: string) => {
      if (method === "skills.status") {
        return ++skillQueryCounter === 1 ? staleSkillsPromise.promise : currentReport;
      }
      return {};
    });
    const client = createTestGatewayClient(requestHandler);
    const { page, currentGateway } = mountSovereignAgentPage(client, "skills");
    const activeSkillRead = page.read().readData().agentSkillsRead;
    expect(activeSkillRead?.agentId).toBe("main");
    page.read().agentSkills.onRefresh();
    expect(skillQueryCounter).toBe(1);

    emitGatewaySnapshot(currentGateway, snapshot(client, false));
    emitGatewaySnapshot(currentGateway, snapshot(client));
    await waitForFast(() => expect(page.read().readData().agentSkillsReport).toBe(currentReport));
    expect(skillQueryCounter).toBe(2);
    staleSkillsPromise.resolve({ ...currentReport, workspaceDir: "/workspace/retired" });
    await activeSkillRead?.result;
    expect(page.read().readData().agentSkillsReport).toBe(currentReport);
    expect(page.read().readData().agentSkillsRead).not.toBe(activeSkillRead);
  });

  it("does not stage a default-agent change after a same-client reconnect", async () => {
    const pendingLoad = sovereignDeferred<void>();
    const mockClient = {} as GatewayBrowserClient;
    const activeGateway = gateway(snapshot(mockClient));
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    const stageDefaultAgentSpy = vi.fn(() => true);
    const saveSpy = vi.fn(async () => true);
    const baseContext = pageContext(activeGateway, agents);
    const customConfiguredContext = {
      ...baseContext,
      runtimeConfig: {
        state: { configFormDirty: false, configSnapshot: { config: {} } },
        ensureLoaded: vi.fn(() => pendingLoad.promise),
        stageDefaultAgent: stageDefaultAgentSpy,
        save: saveSpy,
        subscribe: vi.fn(() => () => undefined),
      },
    } as unknown as ApplicationContext;
    const { page } = mountSovereignAgentPage(mockClient, "overview", customConfiguredContext);
    vi.mocked(customConfiguredContext.runtimeConfig.ensureLoaded).mockClear();

    const pendingSetDefaultPromise = page.read().onSetDefault("research");
    expect(customConfiguredContext.runtimeConfig.ensureLoaded).toHaveBeenCalledOnce();
    emitGatewaySnapshot(activeGateway, snapshot(mockClient, false));
    emitGatewaySnapshot(activeGateway, snapshot(mockClient));
    pendingLoad.resolve();
    await pendingSetDefaultPromise;

    expect(stageDefaultAgentSpy).not.toHaveBeenCalled();
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it("invalidates a queued agent skills clear across a same-client reconnect", async () => {
    const patchResultDeferred = sovereignDeferred<boolean>();
    const client = createTestGatewayClient(vi.fn(async () => ({ skills: [] })));
    const activeGateway = gateway(snapshot(client));
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    const patchSpy = vi.fn(
      (_options: Parameters<ApplicationContext["runtimeConfig"]["patch"]>[0]) =>
        patchResultDeferred.promise,
    );
    const runtimeConfig = {
      state: {},
      agentEntry: vi.fn(() => ({
        path: ["agents", "entries", "main"],
        entry: { skills: ["coding-agent"] },
      })),
      patch: patchSpy,
      subscribe: vi.fn(() => () => undefined),
    } as unknown as ApplicationContext["runtimeConfig"];
    const { page } = mountSovereignAgentPage(client, "skills", {
      ...pageContext(activeGateway, agents),
      runtimeConfig,
    });

    const clearPromise = page.read().agentSkills.onClear("main");
    let presentationSettled = false;
    void clearPromise?.then(() => {
      presentationSettled = true;
    });
    await waitForFast(() => expect(patchSpy).toHaveBeenCalledOnce());
    const canDispatchPredicate = vi.mocked(patchSpy).mock.calls[0]?.[0]?.canDispatch;
    expect(canDispatchPredicate?.()).toBe(true);

    emitGatewaySnapshot(activeGateway, snapshot(client, false));
    emitGatewaySnapshot(activeGateway, snapshot(client));

    expect(canDispatchPredicate?.()).toBe(false);
    await waitForFast(() => expect(presentationSettled).toBe(true));
    patchResultDeferred.reject(new Error("Retired reset failed."));
    await patchResultDeferred.promise.catch(() => undefined);
    await expect(clearPromise).resolves.toBeUndefined();
  });

  it("returns reset outcomes while retaining an admitted pending skill read", async () => {
    const pendingSkillsDeferred = sovereignDeferred<SkillStatusReport>();
    const client = createTestGatewayClient(vi.fn(() => pendingSkillsDeferred.promise));
    const activeGateway = gateway(snapshot(client));
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    const runtimeConfig = {
      state: { lastError: "Gateway rejected the patch." },
      agentEntry: vi.fn(() => ({
        path: ["agents", "entries", "main"],
        entry: { skills: ["coding-agent"] },
      })),
      patch: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
      subscribe: vi.fn(() => () => undefined),
    } as unknown as ApplicationContext["runtimeConfig"];
    const { page } = mountSovereignAgentPage(client, "skills", {
      ...pageContext(activeGateway, agents),
      runtimeConfig,
    });

    await expect(page.read().agentSkills.onClear("main")).rejects.toThrow(
      "Gateway rejected the patch.",
    );
    const capturedRead = page.read().readData().agentSkillsRead;
    await expect(page.read().agentSkills.onClear("main")).resolves.toBeUndefined();
    expect(page.read().readData().agentSkillsRead).toBe(capturedRead);
    pendingSkillsDeferred.resolve({
      workspaceDir: "/workspace/synthetic",
      managedSkillsDir: "/skills",
      skills: [],
    });
    await capturedRead?.result;
  });

  it("re-reads config along with the roster on page Refresh", async () => {
    const client = createTestGatewayClient(vi.fn(async () => ({ models: [] })));
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    const refreshListSpy = vi.fn(async () => agentsList);
    agents.refreshList = refreshListSpy;
    const refreshSpy = vi.fn(async () => undefined);
    const activeContext = pageContext(gateway(snapshot(client)), agents);
    Object.assign(activeContext.runtimeConfig, { refresh: refreshSpy });
    const { page } = mountSovereignAgentPage(client, "overview", activeContext);
    page.read().onRefresh();
    expect(refreshListSpy).toHaveBeenCalledOnce();
    expect(refreshSpy).toHaveBeenCalledWith({ background: true });
  });

  it("loads the selected agent's configured model catalog once for the overview model picker", async () => {
    const modelEntries = [
      {
        id: "claude-opus-4-8",
        name: "Opus 4.8",
        alias: "opus",
        provider: "anthropic",
      },
    ];
    const rpcRequestSpy = vi.fn(async () => ({ models: modelEntries }));
    const { page } = mountSovereignAgentPage({ request: rpcRequestSpy } as unknown as GatewayBrowserClient, "overview");

    refreshTargetPanel(page);
    refreshTargetPanel(page);

    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(modelEntries));
    expect(rpcRequestSpy).toHaveBeenCalledOnce();
    expect(rpcRequestSpy).toHaveBeenCalledWith("models.list", { view: "configured", agentId: "main" });
  });

  it("reads separate configured model catalogs when switching default and worker agents", async () => {
    const defaultAgentModels = [
      { id: "default-model", name: "Default account model", provider: "openai" },
    ];
    const workerAgentModels = [
      { id: "worker-model", name: "Worker private model", provider: "anthropic" },
    ];
    const rpcHandler = vi.fn(async (_method: string, params?: { agentId?: string }) => ({
      models: params?.agentId === "worker" ? workerAgentModels : defaultAgentModels,
    }));
    const { page, context } = mountSovereignAgentPage({ request: rpcHandler } as unknown as GatewayBrowserClient, "overview");

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(defaultAgentModels));

    context.settingsAgentSelection.set("worker");
    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(workerAgentModels));

    context.settingsAgentSelection.set("main");
    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(defaultAgentModels));
    expect(rpcHandler).toHaveBeenCalledTimes(2);
    expect(rpcHandler).toHaveBeenNthCalledWith(1, "models.list", {
      view: "configured",
      agentId: "main",
    });
    expect(rpcHandler).toHaveBeenNthCalledWith(2, "models.list", {
      view: "configured",
      agentId: "worker",
    });
  });

  it.each([false, true])(
    "keeps returned choices and reports catalog failure until recovery (retained rows: %s)",
    async (hasRetainedRows) => {
      const activeModels = hasRetainedRows ? [{ id: "current", name: "Current model", provider: "fixture" }] : [];
      const multiPhaseRequest = vi
        .fn()
        .mockResolvedValueOnce({
          models: [{ id: "old", name: "Old model", provider: "fixture" }],
        })
        .mockResolvedValueOnce({ models: activeModels, refreshFailed: true })
        .mockResolvedValueOnce({ models: [] });
      const { page, currentGateway } = mountSovereignAgentPage(createTestGatewayClient(multiPhaseRequest));

      refreshTargetPanel(page);
      await waitForFast(() => expect(page.read().overview.modelCatalog[0]?.id).toBe("old"));
      emitCatalogChanged(currentGateway);
      await waitForFast(async () =>
        expect(page.read().readData().chatModelCatalogRead).rejects.toThrow(
          hasRetainedRows
            ? "Couldn’t refresh some models. Open Models to try again."
            : "Models unavailable",
        ),
      );
      expect(page.read().overview.modelCatalog).toEqual(activeModels);

      page.read().overview.onModelCatalogOpen?.();
      await waitForFast(async () =>
        expect(page.read().readData().chatModelCatalogRead).resolves.toBeUndefined(),
      );
      expect(page.read().overview.modelCatalog).toEqual([]);
      expect(multiPhaseRequest.mock.calls.map(([method, params]) => ({ method, params }))).toEqual(
        Array.from({ length: 3 }, () => ({
          method: "models.list",
          params: { agentId: "main", view: "configured" },
        })),
      );
    },
  );

  it("rejects a stale default-agent catalog after switching to a worker agent", async () => {
    const defaultModels = [
      { id: "default-model", name: "Default account model", provider: "openai" },
    ];
    const workerModels = [
      { id: "worker-model", name: "Worker private model", provider: "anthropic" },
    ];
    const defaultDeferred = sovereignDeferred<{ models: ModelCatalogEntry[] }>();
    const requestSpy = vi.fn((_method: string, params?: { agentId?: string }) =>
      params?.agentId === "worker"
        ? Promise.resolve({ models: workerModels })
        : defaultDeferred.promise,
    );
    const { page, context } = mountSovereignAgentPage({ request: requestSpy } as unknown as GatewayBrowserClient, "overview");

    refreshTargetPanel(page);
    context.settingsAgentSelection.set("worker");
    refreshTargetPanel(page);

    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(workerModels));
    defaultDeferred.resolve({ models: defaultModels });
    await defaultDeferred.promise;
    await Promise.resolve();

    expect(page.read().overview.modelCatalog).toEqual(workerModels);
    expect(requestSpy).toHaveBeenCalledTimes(2);
    expect(requestSpy).toHaveBeenNthCalledWith(2, "models.list", {
      view: "configured",
      agentId: "worker",
    });
  });

  it("keeps picker opens cached and reloads after a catalog publication", async () => {
    const oldModels = [{ id: "old", name: "Old Model", alias: "opus", provider: "anthropic" }];
    const nextModels = [{ id: "new", name: "Opus 4.8", alias: "opus", provider: "anthropic" }];
    const catalogRequest = vi
      .fn()
      .mockResolvedValueOnce({ models: oldModels })
      .mockResolvedValueOnce({ models: nextModels });
    const { page, currentGateway } = mountSovereignAgentPage(
      { request: catalogRequest } as unknown as GatewayBrowserClient,
      "overview",
    );

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(oldModels));

    page.read().overview.onModelCatalogOpen?.();
    expect(catalogRequest).toHaveBeenCalledTimes(1);

    page.read().overview.onModelCatalogOpen?.();
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(oldModels));
    expect(catalogRequest).toHaveBeenCalledTimes(1);

    emitCatalogChanged(currentGateway);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(nextModels));
    expect(catalogRequest).toHaveBeenCalledTimes(2);
  });

  it.each(["client", "reconnect", "gateway source", "publication"] as const)(
    "rejects an old model read after a newer %s",
    async (replacementMode) => {
      const oldModels = [{ id: "old", name: "Old Model", alias: "opus", provider: "anthropic" }];
      const nextModels = [{ id: "new", name: "Opus 4.8", alias: "opus", provider: "anthropic" }];
      const initialReadDeferred = sovereignDeferred<{ models: ModelCatalogEntry[] }>();
      let initialReadsCount = 0;
      const initialClientRequest = vi.fn((method: string) => {
        if (method === "agents.list") {
          return Promise.resolve(agentsList);
        }
        if (method === "models.list") {
          return initialReadsCount++ === 0
            ? initialReadDeferred.promise
            : Promise.resolve({ models: nextModels });
        }
        throw new Error(`Unexpected gateway method: ${method}`);
      });
      const replacementClientRequest = vi.fn(async (method: string) => {
        if (method === "agents.list") {
          return agentsList;
        }
        if (method === "models.list") {
          return { models: nextModels };
        }
        throw new Error(`Unexpected gateway method: ${method}`);
      });
      const firstClient = createTestGatewayClient(initialClientRequest);
      const secondClient = createTestGatewayClient(replacementClientRequest);
      const disposeHolders: Array<() => void> = [];
      const mountScopedHarness = async () => {
        const activeGw = gateway(snapshot(firstClient));
        const agentCap = createAgentCapability(activeGw);
        const agentSel = createAgentSelectionCapability(
          activeGw,
          agentCap,
          undefined,
          undefined,
          { requireConfiguredAgent: true },
        );
        disposeHolders.push(() => {
          agentSel.dispose();
          agentCap.dispose();
        });
        await agentCap.ensureList();
        return mountSovereignAgentPage(firstClient, "overview", {
          gateway: activeGw,
          agents: agentCap,
          settingsAgentSelection: agentSel,
        });
      };
      const initialMount = await mountScopedHarness();
      let page = initialMount.page;
      const currentGateway = initialMount.currentGateway;

      try {
        refreshTargetPanel(page);
        if (replacementMode === "publication") {
          emitCatalogChanged(currentGateway);
        } else {
          if (replacementMode === "reconnect") {
            emitGatewaySnapshot(currentGateway, snapshot(firstClient, false));
          }
          if (replacementMode === "gateway source") {
            page.dispose();
            ({ page } = await mountScopedHarness());
          } else {
            emitGatewaySnapshot(
              currentGateway,
              snapshot(replacementMode === "client" ? secondClient : firstClient),
            );
          }
          refreshTargetPanel(page);
        }

        await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(nextModels));
        initialReadDeferred.resolve({ models: oldModels });
        await initialReadDeferred.promise;
        await Promise.resolve();

        expect(page.read().overview.modelCatalog).toEqual(nextModels);
        expect(
          [...initialClientRequest.mock.calls, ...replacementClientRequest.mock.calls].filter(
            ([method]) => method === "models.list",
          ),
        ).toHaveLength(2);
      } finally {
        initialReadDeferred.resolve({ models: oldModels });
        page.dispose();
        disposeHolders.forEach((dispose) => dispose());
      }
    },
  );

  it("refreshes a settled model catalog after a same-client reconnect", async () => {
    const oldModels = [{ id: "old", name: "Old Model", alias: "opus", provider: "anthropic" }];
    const nextModels = [{ id: "new", name: "Opus 4.8", alias: "opus", provider: "anthropic" }];
    const request = vi
      .fn()
      .mockResolvedValueOnce({ models: oldModels })
      .mockResolvedValueOnce({ models: nextModels });
    const client = { request } as unknown as GatewayBrowserClient;
    const { page, currentGateway } = mountSovereignAgentPage(client, "overview");

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(oldModels));

    emitGatewaySnapshot(currentGateway, snapshot(client, false));
    expect(page.read().overview.modelCatalog).toEqual([]);
    emitCatalogChanged(currentGateway);
    emitGatewaySnapshot(currentGateway, snapshot(client));
    refreshTargetPanel(page);

    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(nextModels));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, "models.list", {
      view: "configured",
      agentId: "main",
    });
  });

  it("surfaces a rejected agent-scoped metadata RPC and retries without marking an empty catalog loaded", async () => {
    const models = [{ id: "new", name: "Opus 4.8", alias: "opus", provider: "anthropic" }];
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("model catalog unavailable"))
      .mockResolvedValueOnce({ models });
    const { page } = mountSovereignAgentPage({ request } as unknown as GatewayBrowserClient, "overview");

    refreshTargetPanel(page);
    await waitForFast(async () => {
      await expect(page.read().readData().chatModelCatalogRead).rejects.toThrow(
        "model catalog unavailable",
      );
    });
    expect(page.read().overview.modelCatalog).toEqual([]);

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().overview.modelCatalog).toEqual(models));

    await expect(page.read().readData().chatModelCatalogRead).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(2, "models.list", {
      view: "configured",
      agentId: "main",
    });
  });

  it("does not refresh the agent cron panel without operator read access", async () => {
    const requestSpy = vi.fn(async () => ({}));
    const client = createTestGatewayClient(requestSpy);
    const configuredGatewaySnapshot = {
      ...snapshot(client),
      hello: gatewayHelloForMethods(["cron.list", "cron.status"], ["operator.sessions.read"]),
    };
    const { page } = mountSovereignAgentPage(client, "cron", { gateway: gateway(configuredGatewaySnapshot) });
    page.read().cron.onRefresh();
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it("requests the selected agent's implicit default cron job before the first 50 unrelated jobs", async () => {
    const otherAgentJobs = Array.from({ length: 50 }, (_, index) =>
      buildCronJobFixture(`other-${index}`, "other"),
    );
    const globalNextWakeAtMs = Date.now() + 60_000;
    const scopedNextWakeAtMs = globalNextWakeAtMs + 3_600_000;
    const implicitDefaultJob = {
      ...buildCronJobFixture("default-job"),
      state: { nextRunAtMs: scopedNextWakeAtMs },
    };
    const request = vi.fn(async (method: string, params?: { agentId?: string; limit?: number }) => {
      if (method === "cron.status") {
        return { enabled: true, jobs: 51, nextWakeAtMs: globalNextWakeAtMs };
      }
      if (method === "cron.list") {
        const isScopedToMain = params?.agentId === "main";
        return buildCronListResultFixture(isScopedToMain ? [implicitDefaultJob] : otherAgentJobs, {
          total: isScopedToMain ? 1 : 51,
          limit: params?.limit,
        });
      }
      throw new Error(`Unexpected gateway method: ${method}`);
    });
    const client = { request } as unknown as GatewayBrowserClient;
    const { page } = mountSovereignAgentPage(client, "cron");

    refreshTargetPanel(page);

    await waitForFast(() => {
      expect(page.read().readData().cron.cronJobs).toEqual([implicitDefaultJob]);
      expect(page.read().readData().cron.cronScopedTotal).toBe(1);
      expect(page.read().readData().cron.cronScopedNextWakeAtMs).toBe(scopedNextWakeAtMs);
    });
    expect(page.read().readData().cron.cronStatus).toEqual({
      enabled: true,
      jobs: 51,
      nextWakeAtMs: globalNextWakeAtMs,
    });
    expect(request).toHaveBeenCalledWith(
      "cron.list",
      expect.objectContaining({ agentId: "main", limit: 50, offset: 0 }),
    );
    expect(request).toHaveBeenCalledWith(
      "cron.list",
      expect.objectContaining({ agentId: "main", limit: 1, enabled: "enabled" }),
    );
  });

  it("loads the selected agent's remaining cron jobs after preserving the first-page total", async () => {
    const initialJobs = Array.from({ length: 50 }, (_, index) => buildCronJobFixture(`main-${index}`, "main"));
    const trailingJob = buildCronJobFixture("main-50", "main");
    const request = vi.fn(
      async (method: string, params?: { agentId?: string; limit?: number; offset?: number }) => {
        if (method === "cron.status") {
          return { enabled: true, jobs: 80, nextWakeAtMs: null };
        }
        if (params?.limit === 1) {
          return buildCronListResultFixture([initialJobs[0]!], { total: 51, limit: 1 });
        }
        if (params?.offset === 50) {
          return buildCronListResultFixture([trailingJob], { total: 51, offset: 50 });
        }
        return buildCronListResultFixture(initialJobs, { total: 51 });
      },
    );
    const client = { request } as unknown as GatewayBrowserClient;
    const { page } = mountSovereignAgentPage(client, "cron");

    refreshTargetPanel(page);

    await waitForFast(() => {
      expect(page.read().readData().cron.cronJobs).toHaveLength(50);
      expect(page.read().readData().cron.cronJobsTotal).toBe(51);
      expect(page.read().readData().cron.cronScopedTotal).toBe(51);
    });
    expect(page.read().readData().cron.cronJobsHasMore).toBe(true);

    page.read().cron.onLoadMore();
    await waitForFast(() => expect(page.read().readData().cron.cronJobs).toHaveLength(51));

    expect(page.read().readData().cron.cronJobs).toHaveLength(51);
    expect(page.read().readData().cron.cronJobs.at(-1)).toEqual(trailingJob);
    expect(page.read().readData().cron.cronJobsTotal).toBe(51);
    expect(page.read().readData().cron.cronScopedTotal).toBe(51);
    expect(page.read().readData().cron.cronJobsHasMore).toBe(false);
    expect(request).toHaveBeenCalledWith(
      "cron.list",
      expect.objectContaining({ agentId: "main", limit: 50, offset: 50 }),
    );
  });

  it("reloads cron jobs when the selected agent changes", async () => {
    const request = vi.fn(async (method: string, params?: { agentId?: string }) => {
      if (method === "cron.status") {
        return { enabled: true, jobs: 2, nextWakeAtMs: null };
      }
      return buildCronListResultFixture([buildCronJobFixture(`${params?.agentId}-job`, params?.agentId)]);
    });
    const client = { request } as unknown as GatewayBrowserClient;
    const { page, context } = mountSovereignAgentPage(client, "cron");

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().readData().cron.cronJobs[0]?.id).toBe("main-job"));

    context.settingsAgentSelection.set("other");
    refreshTargetPanel(page);
    expect(page.read().readData().cron.cronJobs).toEqual([]);

    await waitForFast(() => expect(page.read().readData().cron.cronJobs[0]?.id).toBe("other-job"));
    expect(request).toHaveBeenCalledWith(
      "cron.list",
      expect.objectContaining({ agentId: "other" }),
    );
  });

  it("keeps an in-flight scoped cron request attached to a same-client gateway snapshot", async () => {
    const targetJob = buildCronJobFixture("same-client-job", "main");
    const deferredListResult = sovereignDeferred<CronJobsListResult>();
    const request = vi.fn((method: string, params?: { limit?: number }) => {
      if (method === "cron.status") {
        return Promise.resolve({ enabled: true, jobs: 1, nextWakeAtMs: null });
      }
      if (params?.limit === 50) {
        return deferredListResult.promise;
      }
      return Promise.resolve(buildCronListResultFixture([targetJob]));
    });
    const client = { request } as unknown as GatewayBrowserClient;
    const { page, currentGateway } = mountSovereignAgentPage(client, "cron");

    refreshTargetPanel(page);
    await waitForFast(() => expect(page.read().readData().cron.cronLoading).toBe(true));

    emitGatewaySnapshot(currentGateway, snapshot(client));
    expect(page.read().readData().cron.cronLoading).toBe(true);
    expect(
      request.mock.calls.filter(
        ([method, params]) => method === "cron.list" && params?.limit === 50,
      ),
    ).toHaveLength(1);

    deferredListResult.resolve(buildCronListResultFixture([targetJob]));
    await waitForFast(() => {
      expect(page.read().readData().cron.cronJobs).toEqual([targetJob]);
      expect(page.read().readData().cron.cronLoading).toBe(false);
    });
  });

  it("immediately publishes cron loading and ignores a second refresh while the first is pending", async () => {
    const testJob = buildCronJobFixture("double-refresh-job", "main");
    const pendingResult = sovereignDeferred<CronJobsListResult>();
    const request = vi.fn((method: string, params?: { limit?: number }) => {
      if (method === "cron.status") {
        return Promise.resolve({ enabled: true, jobs: 1, nextWakeAtMs: null });
      }
      if (params?.limit === 50) {
        return pendingResult.promise;
      }
      return Promise.resolve(buildCronListResultFixture([testJob]));
    });
    const client = { request } as unknown as GatewayBrowserClient;
    const { page } = mountSovereignAgentPage(client, "cron");
    expect(page.read().readData().cron.cronLoading).toBe(true);
    page.read().cron.onRefresh();
    expect(
      request.mock.calls.filter(
        ([method, params]) => method === "cron.list" && params?.limit === 50,
      ),
    ).toHaveLength(1);

    pendingResult.resolve(buildCronListResultFixture([testJob]));
    await waitForFast(() => expect(page.read().readData().cron.cronLoading).toBe(false));

    expect(page.read().readData().cron.cronLoading).toBe(false);
    expect(page.read().readData().cron.cronJobs).toEqual([testJob]);
  });

  it("reads the current owner roster and hydrates only its selection across provider replacement", async () => {
    const client = {} as GatewayBrowserClient;
    const activeGateway = gateway(snapshot(client, false));
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    agents.state.agentsList = {
      ...agentsList,
      agents: [
        ...agentsList.agents,
        { id: "research", name: "Research" },
        { id: "ordinary-looking-id", kind: "system" },
      ],
    };
    const selection = settingsSelection(agents.state.agentsList);
    const route = agentsRouteData(activeGateway, agentsList, "main", selection);
    const context = { ...pageContext(activeGateway, agents), settingsAgentSelection: selection };
    const ensureIdentitiesSpy = vi.fn<ApplicationContext["agentIdentity"]["ensure"]>(async () => {});
    context.agentIdentity.ensure = ensureIdentitiesSpy;
    const page = createAgentsPage(context, route);
    expect(page.read().readData().agentsList).toBe(agents.state.agentsList);
    expect(page.read().selectedAgentId).toBe("main");
    expect(new Set(ensureIdentitiesSpy.mock.calls.flatMap(([ids]) => ids))).toEqual(new Set(["main"]));

    ensureIdentitiesSpy.mockClear();
    selection.set("research");
    await waitForFast(() => {
      expect(page.read().selectedAgentId).toBe("research");
      expect(new Set(ensureIdentitiesSpy.mock.calls.flatMap(([ids]) => ids))).toEqual(
        new Set(["research"]),
      );
    });

    page.dispose();
    const replacementAgents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    replacementAgents.state.agentsList = null;
    const replacementPage = createAgentsPage(
      {
        ...context,
        agents: replacementAgents,
        gateway: gateway(snapshot(client, false)),
        settingsAgentSelection: settingsSelection(null, null),
      },
      route,
    );
    expect(replacementPage.read().readData().agentsList).toBeNull();
    expect(replacementPage.read().selectedAgentId).toBeNull();
  });

  it("loads the current owner after a same-client gateway source replacement", async () => {
    const client = {} as GatewayBrowserClient;
    const preloadedSnapshot = snapshot(client);
    const preloadedGateway = gateway(preloadedSnapshot);
    const currentGateway = gateway(preloadedSnapshot);
    const ensureListSpy = vi.fn(async () => null);
    const agents = agentsCapability(async () => generateFilesResponse("main", "unused"));
    agents.state.agentsList = null;
    agents.ensureList = ensureListSpy;
    const context = pageContext(currentGateway, agents);
    const page = createAgentsPage(context, agentsRouteData(preloadedGateway));
    await Promise.resolve();
    expect(page.read().readData().agentsList).toBeNull();
    expect(ensureListSpy).toHaveBeenCalledOnce();
  });

  it("does not let an old-client file load overwrite a replacement load", async () => {
    const initialFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    const successorFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    let fileReadsCounter = 0;
    const request = vi.fn(async (method: string) => {
      if (method === "agents.list") {
        return agentsList;
      }
      if (method === "agents.files.list") {
        return ++fileReadsCounter === 1 ? initialFilesDeferred.promise : successorFilesDeferred.promise;
      }
      throw new Error(`Unexpected request: ${method}`);
    });
    const oldClient = createTestGatewayClient(request);
    const nextClient = createTestGatewayClient(request);
    const currentGateway = gateway(snapshot(oldClient));
    const agents = createAgentCapability(currentGateway);
    await agents.ensureList();
    const { page } = mountSovereignAgentPage(oldClient, "files", { gateway: currentGateway, agents });
    try {
      emitGatewaySnapshot(currentGateway, snapshot(nextClient));
      await waitForFast(() => expect(fileReadsCounter).toBe(2));

      initialFilesDeferred.resolve(generateFilesResponse("main", "old"));
      await initialFilesDeferred.promise;
      await Promise.resolve();
      expect(page.read().readData().agentFilesList).toBeNull();
      successorFilesDeferred.resolve(generateFilesResponse("main", "new"));
      await waitForFast(() => expect(page.read().readData().agentFilesList?.workspace).toBe("new"));
    } finally {
      page.dispose();
      agents.dispose();
    }
  });

  it("selects and loads AGENTS.md when the file list opens", async () => {
    const fileListPayload: AgentsFilesListResult = {
      agentId: "main",
      workspace: "/synthetic/workspace",
      files: [
        { name: "AGENTS.md", path: "/synthetic/workspace/AGENTS.md", missing: false },
        { name: "SOUL.md", path: "/synthetic/workspace/SOUL.md", missing: false },
      ],
    };
    const request = vi.fn(async () => ({
      file: { ...fileListPayload.files[0], content: "# Instructions" },
    }));
    const { page } = mountSovereignAgentPage(createTestGatewayClient(request), "files", {
      agents: agentsCapability(async () => fileListPayload),
    });
    await waitForFast(() =>
      expect(page.read().readData().agentFileEditors["AGENTS.md"]?.content).toBe("# Instructions"),
    );
    expect(page.read().readData().agentFileActive).toBe("AGENTS.md");
    expect(request).toHaveBeenCalledWith("agents.files.get", {
      agentId: "main",
      name: "AGENTS.md",
    });
  });

  it("retries an in-flight panel load after a same-client disconnect", async () => {
    const initialFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    const successorFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    const cachedFileItem = { name: "cached.md", path: "/synthetic/cached.md", missing: false };
    let fileReadsCount = 0;
    const request = vi.fn(async (method: string) => {
      if (method === "agents.list") {
        return agentsList;
      }
      if (method === "agents.files.list") {
        return ++fileReadsCount === 1 ? initialFilesDeferred.promise : successorFilesDeferred.promise;
      }
      if (method === "agents.files.get") {
        return { file: { ...cachedFileItem, content: "keep" } };
      }
      throw new Error(`Unexpected request: ${method}`);
    });
    const client = createTestGatewayClient(request);
    const currentGateway = gateway(snapshot(client));
    const agents = createAgentCapability(currentGateway);
    await agents.ensureList();
    const { page } = mountSovereignAgentPage(client, "files", { gateway: currentGateway, agents });
    try {
      await page.read().agentFiles.onSelectFile("cached.md");
      await waitForFast(() =>
        expect(agentFileValues(page.read().readData(), "content")).toEqual({ "cached.md": "keep" }),
      );
      emitGatewaySnapshot(currentGateway, snapshot(client, false));
      expect(agentFileValues(page.read().readData(), "content")).toEqual({ "cached.md": "keep" });
      emitGatewaySnapshot(currentGateway, snapshot(client));
      await waitForFast(() => expect(fileReadsCount).toBe(2));

      initialFilesDeferred.resolve(generateFilesResponse("main", "old"));
      await initialFilesDeferred.promise;
      await Promise.resolve();
      expect(page.read().readData().agentFilesList).toBeNull();
      successorFilesDeferred.resolve(generateFilesResponse("main", "new"));
      await waitForFast(() => expect(page.read().readData().agentFilesList?.workspace).toBe("new"));
    } finally {
      page.dispose();
      agents.dispose();
    }
  });

  it("rejects a file result from a replaced agents capability", async () => {
    const firstFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    const secondFilesDeferred = sovereignDeferred<AgentsFilesListResult>();
    const client = {} as GatewayBrowserClient;
    const currentGateway = gateway(snapshot(client));
    const context = pageContext(
      currentGateway,
      agentsCapability(() => firstFilesDeferred.promise),
    );
    const page = createAgentsPage(context, agentsRouteData(currentGateway));
    page.dispose();
    const replacementPage = createAgentsPage(
      { ...context, agents: agentsCapability(() => secondFilesDeferred.promise) },
      agentsRouteData(currentGateway),
    );
    firstFilesDeferred.resolve(generateFilesResponse("main", "old"));
    await firstFilesDeferred.promise;
    await Promise.resolve();
    expect(replacementPage.read().readData().agentFilesList).toBeNull();
    secondFilesDeferred.resolve(generateFilesResponse("main", "new"));
    await waitForFast(() =>
      expect(replacementPage.read().readData().agentFilesList?.workspace).toBe("new"),
    );
  });

  it("shows only replacement identities when the old capability settles", async () => {
    const oldEnsureDeferred = sovereignDeferred();
    const nextEnsureDeferred = sovereignDeferred();
    const client = {} as GatewayBrowserClient;
    const currentGateway = gateway(snapshot(client));
    const createMockIdentity = (
      pendingPromise: Promise<void>,
      identityLabel: string,
    ): ApplicationContext["agentIdentity"] => {
      const records: Array<{ agentId: string; name: string }> = [];
      return {
        get: () => records[0] ?? null,
        entries: () => records,
        invalidate: () => {},
        ensure: vi.fn(async () => {
          await pendingPromise;
          records.push({ agentId: "main", name: identityLabel });
        }),
        subscribe: () => () => {},
      };
    };
    const oldIdentityCap = createMockIdentity(oldEnsureDeferred.promise, "Old identity");
    const baseContext = pageContext(
      currentGateway,
      agentsCapability(async () => generateFilesResponse("main", "unused")),
      { agentIdentity: oldIdentityCap },
    );
    const page = createAgentsPage(baseContext);
    page.dispose();
    const nextIdentityCap = createMockIdentity(nextEnsureDeferred.promise, "New identity");
    const replacementPage = createAgentsPage({ ...baseContext, agentIdentity: nextIdentityCap });
    expect(replacementPage.read().agentIdentityById).toEqual({});
    oldEnsureDeferred.resolve();
    await oldEnsureDeferred.promise;
    await Promise.resolve();
    expect(replacementPage.read().agentIdentityById).toEqual({});
    nextEnsureDeferred.resolve();
    await waitForFast(() =>
      expect(replacementPage.read().agentIdentityById).toEqual({
        main: { agentId: "main", name: "New identity" },
      }),
    );
  });
});
