import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "../../../../i18n/index.ts";
import { registerDreamingEnglish } from "../../../../i18n/locales/en-dreaming.ts";
import { en } from "../../../../i18n/locales/en.ts";
import type { RuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import {
  createAgentDreamingState,
  duplicateDreamingArchivePath,
  evaluateConfiguredDreamingMode,
  executeDreamDiaryOperation,
  fetchDreamingResource,
  mutateDreamingEnabledState,
  type DreamDiaryActionMethod,
  type DreamingStateModel,
} from "../AgentDreamingService.ts";

type MockNetworkHandler = (method: string, payload?: unknown) => Promise<unknown>;
type InspectionConfigCapabilities = Pick<
  RuntimeConfigCapability,
  "lookupSchemaPath" | "patch" | "state"
>;

beforeAll(() => {
  registerDreamingEnglish();
  i18n.registerTranslation("en", en);
});

afterAll(() => {
  i18n.registerTranslation("en", en);
});

function createMockDreamingStateFixture(): {
  state: DreamingStateModel;
  request: ReturnType<typeof vi.fn<MockNetworkHandler>>;
} {
  const requestMock = vi.fn<MockNetworkHandler>();
  const stateFixture: DreamingStateModel = {
    ...createAgentDreamingState({ selectedAgentId: "main" }),
    client: {
      request: requestMock,
    } as unknown as DreamingStateModel["client"],
    connected: true,
    configSnapshot: { hash: "hash-1" },
  };
  return { state: stateFixture, request: requestMock };
}

function constructPluginConfigFixture(
  pluginId: string,
  entryBody: Record<string, unknown>,
  memorySlotKey = pluginId,
) {
  return {
    plugins: {
      slots: { memory: memorySlotKey },
      entries: { [pluginId]: entryBody },
    },
  };
}

function createActionExecutionStateFixture(
  targetMethod: DreamDiaryActionMethod,
  mockPayload: unknown,
  diaryResponse?: { found: boolean; path: string; content?: string },
) {
  const fixture = createMockDreamingStateFixture();
  fixture.state.hello = gatewayHelloForMethods([targetMethod], ["operator.write"]);
  fixture.request.mockImplementation(async (invokedMethod) => {
    if (invokedMethod === targetMethod) {
      return mockPayload;
    }
    if (invokedMethod === "doctor.memory.dreamDiary" && diaryResponse) {
      return diaryResponse;
    }
    if (invokedMethod === "doctor.memory.status") {
      return { dreaming: null };
    }
    return {};
  });
  return fixture;
}

async function verifyActionReloadCycle(
  state: DreamingStateModel,
  requestMock: ReturnType<typeof vi.fn<MockNetworkHandler>>,
  method: DreamDiaryActionMethod,
  expectedContent: string | null,
  shouldExpectDiaryReload = true,
) {
  const agentQuery = { agentId: state.selectedAgentId };
  await expect(executeDreamDiaryOperation(state, method)).resolves.toBe(true);
  expect(requestMock).toHaveBeenCalledWith(method, agentQuery);
  expect(requestMock).toHaveBeenCalledWith("doctor.memory.status", agentQuery);
  if (shouldExpectDiaryReload) {
    expect(requestMock).toHaveBeenCalledWith("doctor.memory.dreamDiary", agentQuery);
  } else {
    expect(requestMock).not.toHaveBeenCalledWith("doctor.memory.dreamDiary", agentQuery);
  }
  expect(state).toMatchObject({
    dreamDiaryContent: expectedContent,
    dreamDiaryActionLoading: false,
  });
}

function createConfigAdapter(state: DreamingStateModel): InspectionConfigCapabilities {
  const configStateMock = {
    client: state.client,
    connected: state.connected,
    configSnapshot: state.configSnapshot,
  } as InspectionConfigCapabilities["state"];

  return {
    state: configStateMock,
    lookupSchemaPath: vi.fn(async () => null),
    patch: vi.fn(async () => true),
  };
}

describe("Sovereign Agent Dreaming Service Suite", () => {
  it("retains the authoritative dreaming status from doctor.memory.status", async () => {
    const { state, request } = createMockDreamingStateFixture();
    const payload = { dreaming: { enabled: true, shortTermCount: 8 } };
    request.mockResolvedValue(payload);

    await fetchDreamingResource(state, "dreamingStatus");

    expect(request).toHaveBeenCalledWith("doctor.memory.status", { agentId: "main" });
    expect(state.dreamingStatus).toBe(payload.dreaming);
    expect(state.resourceReads.dreamingStatus?.pending ?? false).toBe(false);
    expect(state.dreamingStatusError).toBeNull();
  });

  it("does not request agent-scoped resources or actions without a selected agent", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.selectedAgentId = null;
    state.hello = gatewayHelloForMethods(
      ["wiki.importInsights", "wiki.overview", "doctor.memory.backfillDreamDiary"],
      ["operator.write"],
    );

    await Promise.all([
      fetchDreamingResource(state, "dreamingStatus"),
      fetchDreamingResource(state, "dreamDiary"),
      fetchDreamingResource(state, "wikiImportInsights"),
      fetchDreamingResource(state, "wikiOverview"),
    ]);

    await expect(
      executeDreamDiaryOperation(state, "doctor.memory.backfillDreamDiary"),
    ).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("deduplicates status loads while the selected agent request is pending", async () => {
    const { state, request } = createMockDreamingStateFixture();
    const pendingDeferred = createDeferred<unknown>();
    request.mockReturnValue(pendingDeferred.promise);

    const firstLoad = fetchDreamingResource(state, "dreamingStatus");
    await fetchDreamingResource(state, "dreamingStatus");
    expect(request).toHaveBeenCalledExactlyOnceWith("doctor.memory.status", { agentId: "main" });
    expect(state.resourceReads.dreamingStatus?.pending ?? false).toBe(true);

    pendingDeferred.resolve({ dreaming: { enabled: true, shortTermCount: 3 } });
    await firstLoad;
    expect(state.dreamingStatus?.shortTermCount).toBe(3);
    expect(state.resourceReads.dreamingStatus?.pending ?? false).toBe(false);
    expect(state.dreamingStatusError).toBeNull();
  });

  it("falls back to config gating for wiki import insights when methods are not advertised", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.configSnapshot = {
      hash: "hash-1",
      config: { plugins: { entries: { "memory-wiki": { enabled: true } } } },
    };
    request.mockResolvedValue({
      sourceType: "chatgpt",
      totalItems: 1,
      totalClusters: 1,
      clusters: [],
    });

    await fetchDreamingResource(state, "wikiImportInsights");

    expect(request).toHaveBeenCalledWith("wiki.importInsights", { agentId: "main" });
    expect(state).toMatchObject({
      wikiImportInsights: { totalItems: 1, totalClusters: 1 },
    });
  });

  it("skips wiki import insights when memory-wiki is not enabled", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.configSnapshot = {
      hash: "hash-1",
      config: { plugins: {} },
    };
    state.wikiImportInsights = {
      sourceType: "chatgpt",
      totalItems: 1,
      totalClusters: 1,
      truncated: false,
      clusters: [],
    };
    state.resourceReads.wikiImportInsights = { promise: Promise.resolve(), pending: false };

    await fetchDreamingResource(state, "wikiImportInsights");

    expect(request).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      wikiImportInsights: null,
    });
  });

  it("skips wiki import insights when the gateway does not advertise the method", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.hello = gatewayHelloForMethods(["doctor.memory.status"], []);
    state.configSnapshot = {
      hash: "hash-1",
      config: { plugins: { entries: { "memory-wiki": { enabled: true } } } },
    };
    state.wikiImportInsights = {
      sourceType: "chatgpt",
      totalItems: 1,
      totalClusters: 1,
      truncated: false,
      clusters: [],
    };
    state.resourceReads.wikiImportInsights = { promise: Promise.resolve(), pending: false };

    await fetchDreamingResource(state, "wikiImportInsights");

    expect(request).not.toHaveBeenCalled();
    expect(state.wikiImportInsights).toBeNull();
    expect(state.resourceReads.wikiImportInsights).toBeUndefined();
    expect(state.resourceReads.wikiImportInsights?.pending ?? false).toBe(false);
  });

  it("patches config to update global dreaming enablement", async () => {
    const { state } = createMockDreamingStateFixture();
    state.hello = gatewayHelloForMethods(["config.patch"]);
    state.configSnapshot = {
      hash: "hash-1",
      config: constructPluginConfigFixture("memos-local-zavorth-plugin", {
        config: { dreaming: { enabled: true } },
      }),
    };
    const configAdapter = createConfigAdapter(state);

    await expect(mutateDreamingEnabledState(state, configAdapter, false)).resolves.toBe(true);
    expect(configAdapter.patch).toHaveBeenCalledWith({
      note: "Dreaming settings updated from the Dreaming tab.",
      raw: expect.any(Object),
      canDispatch: expect.any(Function),
    });
    expect(vi.mocked(configAdapter.patch).mock.calls[0]?.[0]?.raw).toEqual({
      plugins: {
        entries: { "memos-local-zavorth-plugin": { config: { dreaming: { enabled: false } } } },
      },
    });
    expect(state.dreamingModeSaving).toBe(false);
    expect(state.dreamingStatusError).toBeNull();
  });

  it("does not patch after the caller lifecycle expires during schema lookup", async () => {
    const { state } = createMockDreamingStateFixture();
    const configAdapter = createConfigAdapter(state);
    const lookupDeferred = createDeferred<unknown>();
    let canDispatchFlag = true;
    vi.mocked(configAdapter.lookupSchemaPath).mockReturnValue(lookupDeferred.promise);

    const updatePromise = mutateDreamingEnabledState(
      state,
      configAdapter,
      false,
      () => canDispatchFlag,
    );
    await vi.waitFor(() => expect(configAdapter.lookupSchemaPath).toHaveBeenCalledOnce());
    canDispatchFlag = false;
    lookupDeferred.resolve({
      schema: { type: "object", additionalProperties: true },
      children: [],
    });

    await expect(updatePromise).resolves.toBe(false);
    expect(configAdapter.patch).not.toHaveBeenCalled();
  });

  it("falls back to memory-core when selected memory slot is blank", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.hello = gatewayHelloForMethods(["config.patch"]);
    state.configSnapshot = {
      hash: "hash-1",
      config: {
        plugins: {
          slots: {
            memory: "   ",
          },
        },
      },
    };
    request.mockResolvedValue({ ok: true });
    const configAdapter = createConfigAdapter(state);

    const isUpdated = await mutateDreamingEnabledState(state, configAdapter, true);

    expect(isUpdated).toBe(true);
    expect(vi.mocked(configAdapter.patch).mock.calls[0]?.[0]?.raw).toEqual({
      plugins: {
        entries: {
          "memory-core": {
            config: {
              dreaming: {
                enabled: true,
              },
            },
          },
        },
      },
    });
  });

  it("blocks dreaming patch when selected plugin config rejects unknown keys", async () => {
    const { state } = createMockDreamingStateFixture();
    state.configSnapshot = {
      hash: "hash-1",
      config: { plugins: { slots: { memory: "memory-lancedb" } } },
    };
    const configAdapter = createConfigAdapter(state);
    vi.mocked(configAdapter.lookupSchemaPath).mockResolvedValue({
      path: "plugins.entries.memory-lancedb.config",
      schema: { type: "object", additionalProperties: false },
      children: [
        { key: "retentionDays", path: "plugins.entries.memory-lancedb.config.retentionDays" },
      ],
    });

    await expect(mutateDreamingEnabledState(state, configAdapter, true)).resolves.toBe(false);
    expect(configAdapter.lookupSchemaPath).toHaveBeenCalledWith(
      "plugins.entries.memory-lancedb.config",
    );
    expect(configAdapter.patch).not.toHaveBeenCalled();
    expect(state.dreamingStatusError).toBe(
      'Selected memory plugin "memory-lancedb" does not support dreaming settings.',
    );
  });

  it("reads dreaming enabled state from the selected memory slot plugin", () => {
    expect(
      evaluateConfiguredDreamingMode({
        plugins: {
          slots: {
            memory: "memos-local-zavorth-plugin",
          },
          entries: {
            "memos-local-zavorth-plugin": {
              config: {
                dreaming: {
                  enabled: true,
                },
              },
            },
            "memory-core": {
              config: {
                dreaming: {
                  enabled: false,
                },
              },
            },
          },
        },
      }),
    ).toEqual({
      pluginId: "memos-local-zavorth-plugin",
      enabled: true,
      overridden: true,
      engineOff: false,
    });
  });

  it('falls back to memory-core config but stays operationally off when the slot is "none"', () => {
    expect(
      evaluateConfiguredDreamingMode(
        constructPluginConfigFixture(
          "memory-core",
          { config: { dreaming: { enabled: true } } },
          "none",
        ),
      ),
    ).toEqual({
      pluginId: "memory-core",
      enabled: false,
      overridden: true,
      engineOff: true,
    });
  });

  it("keeps the default enabled while the default engine is active", () => {
    expect(evaluateConfiguredDreamingMode({ plugins: { slots: {} } })).toEqual({
      pluginId: "memory-core",
      enabled: true,
      overridden: false,
      engineOff: false,
    });
  });

  it("uses the runtime enabled default when config omits the override", () => {
    expect(evaluateConfiguredDreamingMode(null)).toEqual({
      pluginId: "memory-core",
      enabled: true,
      overridden: false,
      engineOff: false,
    });
  });

  it("fails gracefully when config hash is missing", async () => {
    const { state } = createMockDreamingStateFixture();
    state.configSnapshot = {};
    const configAdapter = createConfigAdapter(state);

    await expect(mutateDreamingEnabledState(state, configAdapter, true)).resolves.toBe(false);
    expect(configAdapter.patch).not.toHaveBeenCalled();
    expect(configAdapter.lookupSchemaPath).not.toHaveBeenCalled();
    expect(state.dreamingStatusError).toBe("Couldn’t save settings. Refresh and try again.");
  });

  it.each(["## Dream Diary\n- recurring glacier thoughts", null])(
    "loads dream diary content %s",
    async (content) => {
      const { state, request } = createMockDreamingStateFixture();
      request.mockResolvedValue({ found: content !== null, path: "DREAMS.md", content });
      await fetchDreamingResource(state, "dreamDiary");
      expect(request).toHaveBeenCalledWith("doctor.memory.dreamDiary", { agentId: "main" });
      expect(state.dreamDiaryPath).toBe("DREAMS.md");
      expect(state.dreamDiaryContent).toBe(content);
      await expect(state.resourceReads.dreamDiary?.promise).resolves.toBeUndefined();
    },
  );

  it("records dream diary request errors", async () => {
    const { state, request } = createMockDreamingStateFixture();
    request.mockRejectedValue(new Error("dream diary read failed"));

    await fetchDreamingResource(state, "dreamDiary");

    await expect(state.resourceReads.dreamDiary?.promise).rejects.toThrow(
      "dream diary read failed",
    );
    expect(state.resourceReads.dreamDiary?.pending ?? false).toBe(false);
  });

  it("does not run a write action with read-only operator access", async () => {
    const { state, request } = createMockDreamingStateFixture();
    state.hello = gatewayHelloForMethods(["doctor.memory.backfillDreamDiary"], ["operator.read"]);

    await expect(
      executeDreamDiaryOperation(state, "doctor.memory.backfillDreamDiary"),
    ).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("runs dream diary actions and reloads state for the selected agent", async () => {
    const { state, request } = createActionExecutionStateFixture(
      "doctor.memory.backfillDreamDiary",
      { action: "backfill", written: 1 },
      { found: true, path: "DREAMS.md", content: "fish dreams" },
    );
    state.selectedAgentId = "fishing-bot";

    await verifyActionReloadCycle(state, request, "doctor.memory.backfillDreamDiary", "fish dreams");
  });

  it("resets and reloads dream diary state", async () => {
    const { state, request } = createActionExecutionStateFixture(
      "doctor.memory.resetDreamDiary",
      { action: "reset", removedEntries: 79 },
      { found: false, path: "DREAMS.md" },
    );
    const pendingDeferred = createDeferred<unknown>();
    request.mockImplementationOnce(() => pendingDeferred.promise);
    const loadingPromise = fetchDreamingResource(state, "dreamDiary");

    await verifyActionReloadCycle(state, request, "doctor.memory.resetDreamDiary", null);
    pendingDeferred.resolve({ found: true, path: "DREAMS.md", content: "removed entry" });
    await loadingPromise;
    expect(state.dreamDiaryContent).toBeNull();
  });

  it("clears grounded staged entries and reloads only dreaming status", async () => {
    const { state, request } = createActionExecutionStateFixture(
      "doctor.memory.resetGroundedShortTerm",
      {
        action: "resetGroundedShortTerm",
        removedShortTermEntries: 2,
      },
    );
    state.dreamDiaryContent = "keep existing diary";

    await verifyActionReloadCycle(
      state,
      request,
      "doctor.memory.resetGroundedShortTerm",
      "keep existing diary",
      false,
    );
  });

  it("repairs dreaming artifacts and reloads only dreaming status", async () => {
    const { state, request } = createActionExecutionStateFixture(
      "doctor.memory.repairDreamingArtifacts",
      {
        action: "repairDreamingArtifacts",
        changed: true,
        archiveDir: "/tmp/zavorth/.zavorth-repair/dreaming/2026-04-11T22-10-00-000Z",
        archivedSessionCorpus: true,
        archivedSessionIngestion: true,
      },
    );
    state.dreamDiaryContent = "keep existing diary";

    await verifyActionReloadCycle(
      state,
      request,
      "doctor.memory.repairDreamingArtifacts",
      "keep existing diary",
      false,
    );
    expect(state.dreamDiaryActionMessage).toEqual({
      kind: "success",
      text: "Dream cache repair complete: archived session corpus, archived ingestion state. Archive: /tmp/zavorth/.zavorth-repair/dreaming/2026-04-11T22-10-00-000Z",
    });
    expect(state.dreamDiaryActionArchivePath).toBe(
      "/tmp/zavorth/.zavorth-repair/dreaming/2026-04-11T22-10-00-000Z",
    );
  });

  it("dedupes dream diary entries and reloads diary plus status", async () => {
    const { state, request } = createActionExecutionStateFixture(
      "doctor.memory.dedupeDreamDiary",
      {
        action: "dedupeDreamDiary",
        removedEntries: 2,
        keptEntries: 5,
      },
      { found: true, path: "DREAMS.md", content: "deduped diary" },
    );

    await verifyActionReloadCycle(state, request, "doctor.memory.dedupeDreamDiary", "deduped diary");
    expect(state.dreamDiaryActionMessage).toEqual({
      kind: "success",
      text: "Removed 2 duplicate dream entries and kept 5.",
    });
    expect(state.dreamDiaryActionArchivePath).toBeNull();
  });

  it.each([
    { copied: true, kind: "success", text: "Archive path copied." },
    { copied: false, kind: "error", text: "Couldn’t copy the archive path. Try again." },
  ])("reports clipboard result: $kind", async ({ copied, kind, text }) => {
    const { state } = createMockDreamingStateFixture();
    state.dreamDiaryActionArchivePath = "/tmp/zavorth/archive";
    const writeTextMock = copied
      ? vi.fn().mockResolvedValue(undefined)
      : vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText: writeTextMock } } as unknown as Navigator);

    await expect(duplicateDreamingArchivePath(state)).resolves.toBe(copied);
    expect(writeTextMock).toHaveBeenCalledWith("/tmp/zavorth/archive");
    expect(state.dreamDiaryActionMessage).toEqual({ kind, text });
  });
});
