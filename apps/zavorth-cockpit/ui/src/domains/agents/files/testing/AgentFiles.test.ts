import { describe, expect, it, vi } from "vitest";
import { GatewayRequestError } from "../../../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type {
  AgentsFilesGetResult,
  AgentsFilesListResult,
  AgentsFilesSetResult,
} from "../../../../api/types.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import type { AgentFilesState } from "../AgentFilesContracts.ts";
import { createAgentFilePanel } from "../AgentFilesService.ts";
import { agentFileValues, setAgentFileValues } from "./AgentFileStateTestHelpers.ts";

type FilesStateFixture = Parameters<typeof createAgentFilePanel>[0];

function createFilesPanelFixture(requestDelegate: Parameters<typeof createTestGatewayClient>[0]) {
  const fileCatalogInventory: AgentsFilesListResult = {
    agentId: "main",
    workspace: "workspace",
    files: [{ name: "AGENTS.md", path: "AGENTS.md", missing: false }],
  };

  const reactiveFilesState: FilesStateFixture = {
    agentsSelectedId: "main",
    agentFileActive: null,
    agentFilesList: null,
    agentsPanel: "files",
    client: createTestGatewayClient(requestDelegate),
    connected: true,
    requestGeneration: 0,
    agents: {
      recordFile: vi.fn(() => null),
      files: () => ({ list: null, loading: false, read: null }),
      ensureFiles: vi.fn(async () => fileCatalogInventory),
      refreshFiles: vi.fn(async () => fileCatalogInventory),
    },
    agentFilesLoading: false,
    agentFileRead: null,
    agentFileOutcome: null,
    agentFileEditors: {},
    agentFileConflict: null,
    agentFileSaving: false,
    agentFileWriteRevisions: new Map(),
  };

  const panelCoordinator = createAgentFilePanel(reactiveFilesState, {
    canWrite: () => true,
    isCurrent: () => true,
  });

  const agentFileActions = panelCoordinator.forAgent("main");

  async function initiateFileRefresh() {
    void agentFileActions.onSelectFile("AGENTS.md");
    const antecedentRead = reactiveFilesState.agentFileRead;
    const ongoingRefresh = panelCoordinator.load("main", true);
    await Promise.resolve();
    const admittedRead = reactiveFilesState.agentFileRead;
    if (!admittedRead || admittedRead === antecedentRead) {
      throw new Error("Refresh did not admit a content read");
    }
    return {
      completion: Promise.all([ongoingRefresh, admittedRead]).then(([, resultOutcome]) => resultOutcome.result === true),
    };
  }

  const retrieveTargetEditor = () => reactiveFilesState.agentFileEditors["AGENTS.md"];

  return {
    state: reactiveFilesState,
    actions: agentFileActions,
    startRefresh: initiateFileRefresh,
    editor: retrieveTargetEditor,
  };
}

function buildMockFileResult(fileContent: string, fileHashDigest?: string, isFileMissing = false): AgentsFilesGetResult {
  return {
    agentId: "main",
    workspace: "workspace",
    file: {
      name: "AGENTS.md",
      path: "AGENTS.md",
      missing: isFileMissing,
      content: fileContent,
      ...(fileHashDigest ? { hash: fileHashDigest } : {}),
    },
  };
}

const HASH_STAMP_ALPHA = "a".repeat(64);
const HASH_STAMP_BETA = "b".repeat(64);
const HASH_STAMP_GAMMA = "c".repeat(64);
const OPERATOR_NOTE_PAYLOAD = "original\noperator note";
const APPENDED_AGENT_PAYLOAD = "original\nagent appended";

const createDocumentConflictError = () =>
  new GatewayRequestError({
    code: "INVALID_REQUEST",
    message: 'agent file "AGENTS.md" changed since it was read',
    details: { type: "agent_file_conflict", name: "AGENTS.md", currentHash: HASH_STAMP_BETA },
  });

const buildExpectedSetPayload = (
  textPayload: string,
  versionConstraint: { expectedHash: string } | { expectedMissing: true } = { expectedHash: HASH_STAMP_ALPHA },
) => [
  "agents.files.set",
  { agentId: "main", name: "AGENTS.md", content: textPayload, expectedWorkspace: "workspace", ...versionConstraint },
];

describe("Agent Files Sovereign Service", () => {
  it.each(["pending", "failed"] as const)(
    "does not replace an unread file while its initial read is %s, then accepts a loaded empty file",
    async (lifecyclePhase) => {
      const readDeferred = createDeferred<AgentsFilesGetResult>();
      const mockRequest = vi
        .fn()
        .mockReturnValueOnce(readDeferred.promise)
        .mockResolvedValue(buildMockFileResult("", HASH_STAMP_ALPHA));

      const { state, actions, editor } = createFilesPanelFixture(mockRequest);
      const loadingPromise = actions.onSelectFile("AGENTS.md");

      if (lifecyclePhase === "failed") {
        readDeferred.reject(new Error("workspace read failed"));
        expect(await loadingPromise).toBe(false);
      }

      expect(await actions.onFileSave("AGENTS.md")).toBe(false);
      expect(mockRequest).toHaveBeenCalledTimes(1);
      expect(agentFileValues(state, "content")).toEqual({});

      if (lifecyclePhase === "pending") {
        readDeferred.resolve(buildMockFileResult("", HASH_STAMP_ALPHA));
        expect(await loadingPromise).toBe(true);
      } else {
        expect(await state.agentFileOutcome).toEqual({ error: "workspace read failed" });
        expect(await actions.onSelectFile("AGENTS.md")).toBe(true);
      }

      mockRequest.mockResolvedValueOnce({
        ok: true,
        ...buildMockFileResult("new instructions", HASH_STAMP_BETA),
      });

      actions.onFileDraftChange("AGENTS.md", "new instructions");
      expect(await actions.onFileSave("AGENTS.md")).toBe(true);
      expect(editor()?.content).toBe("new instructions");
    },
  );

  it.each(["", "retained instructions"])(
    "keeps a retained draft editable and guarded by its hash while rereading: %j",
    async (retainedDraftPayload) => {
      const readDeferred = createDeferred<AgentsFilesGetResult>();
      const mockRequest = vi
        .fn()
        .mockReturnValueOnce(readDeferred.promise)
        .mockResolvedValue({
          ok: true,
          ...buildMockFileResult(retainedDraftPayload, HASH_STAMP_BETA),
        });

      const { state, actions, editor } = createFilesPanelFixture(mockRequest);
      setAgentFileValues(state, "draft", { "AGENTS.md": retainedDraftPayload });
      setAgentFileValues(state, "version", { "AGENTS.md": { hash: HASH_STAMP_ALPHA } });

      const loadingPromise = actions.onSelectFile("AGENTS.md");
      actions.onFileReset("AGENTS.md");
      expect(editor()?.draft).toBe(retainedDraftPayload);
      expect(editor()?.version).toEqual({ hash: HASH_STAMP_ALPHA });

      expect(await actions.onFileSave("AGENTS.md")).toBe(true);
      expect(mockRequest).toHaveBeenLastCalledWith("agents.files.set", {
        agentId: "main",
        name: "AGENTS.md",
        content: retainedDraftPayload,
        expectedHash: HASH_STAMP_ALPHA,
      });

      readDeferred.resolve(buildMockFileResult("older content", HASH_STAMP_ALPHA));
      expect(await loadingPromise).toBe(false);
      expect(editor()).toMatchObject({ draft: retainedDraftPayload, content: retainedDraftPayload });
    },
  );

  it.each([false, true])(
    "adopts the refreshed base when Reset replaces a dirty draft (initially missing: %s)",
    async (startsMissing) => {
      const mockRequest = vi
        .fn()
        .mockResolvedValueOnce(
          buildMockFileResult(startsMissing ? "" : "original", startsMissing ? undefined : HASH_STAMP_ALPHA, startsMissing),
        )
        .mockResolvedValueOnce(buildMockFileResult("external update", HASH_STAMP_BETA))
        .mockResolvedValueOnce({ ok: true, ...buildMockFileResult("edited after reset", HASH_STAMP_GAMMA) });

      const { state, actions, startRefresh, editor } = createFilesPanelFixture(mockRequest);

      await actions.onSelectFile("AGENTS.md");
      setAgentFileValues(state, "draft", { "AGENTS.md": "dirty draft" });
      await (await startRefresh()).completion;

      expect(editor()?.draft).toBe("dirty draft");
      expect(editor()?.version).toEqual(startsMissing ? { missing: true } : { hash: HASH_STAMP_ALPHA });

      actions.onFileReset("AGENTS.md");
      expect(editor()?.draft).toBe("external update");
      setAgentFileValues(state, "draft", { "AGENTS.md": "edited after reset" });
      await actions.onFileSave("AGENTS.md");

      expect(mockRequest).toHaveBeenLastCalledWith("agents.files.set", {
        agentId: "main",
        name: "AGENTS.md",
        content: "edited after reset",
        expectedWorkspace: "workspace",
        expectedHash: HASH_STAMP_BETA,
      });
    },
  );

  it.each(["client", "capability", "generation"] as const)(
    "does not continue Overwrite after its read retires the %s scope",
    async (scopeDomain) => {
      const mockRequest = vi.fn(async (method: string) =>
        method === "agents.files.get"
          ? buildMockFileResult("workspace version", HASH_STAMP_BETA)
          : { ok: true, ...buildMockFileResult("old draft", HASH_STAMP_GAMMA) },
      );
      const replacementRequest = vi.fn(async () => ({
        ok: true,
        ...buildMockFileResult("old draft", HASH_STAMP_GAMMA),
      }));

      const { state, actions } = createFilesPanelFixture(mockRequest);
      setAgentFileValues(state, "draft", { "AGENTS.md": "old draft" });

      state.agents.recordFile = vi.fn(() => {
        if (scopeDomain === "client") {
          state.client = createTestGatewayClient(replacementRequest);
        } else if (scopeDomain === "capability") {
          state.agents = { ...state.agents, recordFile: vi.fn() };
        } else {
          state.requestGeneration += 1;
        }
      });

      await actions.onFileOverwrite("AGENTS.md");

      expect(mockRequest.mock.calls.map(([methodName]) => methodName)).toEqual(["agents.files.get"]);
      expect(replacementRequest).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["before", "result"],
    ["before", "error"],
    ["during", "result"],
    ["during", "error"],
  ] as const)("retires a read started %s a write, even on read %s", async (sequenceTiming, executionOutcome) => {
    const readDeferred = createDeferred<AgentsFilesGetResult>();
    const writeDeferred = createDeferred<AgentsFilesSetResult>();
    const mockRequest = vi.fn((methodName: string) =>
      methodName === "agents.files.get" ? readDeferred.promise : writeDeferred.promise,
    );

    const { state, actions, startRefresh } = createFilesPanelFixture(mockRequest);
    setAgentFileValues(state, "content", { "AGENTS.md": "original" });
    setAgentFileValues(state, "draft", { "AGENTS.md": sequenceTiming === "before" ? "original" : "saved" });

    const initialRead = sequenceTiming === "before" ? (await startRefresh()).completion : null;
    setAgentFileValues(state, "draft", { "AGENTS.md": "saved" });

    const savePromise = actions.onFileSave("AGENTS.md");
    const loadPromise = initialRead ?? (await startRefresh()).completion;

    if (sequenceTiming === "during" && executionOutcome === "error") {
      readDeferred.reject(new Error("refresh failed"));
      expect(await loadPromise).toBe(false);
    }

    writeDeferred.resolve({ ok: true, ...buildMockFileResult("saved") });
    expect(await savePromise).toBe(true);

    if (sequenceTiming === "before" || executionOutcome === "result") {
      if (executionOutcome === "error") {
        readDeferred.reject(new Error("obsolete read failed"));
      } else {
        readDeferred.resolve(buildMockFileResult("original"));
      }
      expect(await loadPromise).toBe(false);
    }

    expect(agentFileValues(state, "content")).toEqual({ "AGENTS.md": "saved" });
    expect(agentFileValues(state, "draft")).toEqual({ "AGENTS.md": "saved" });
    expect(state).toMatchObject({ agentFilesLoading: false, agentFileSaving: false });
    expect(await state.agentFileOutcome).toEqual({ result: true });
  });

  it("allows another file's read and a fresh post-save refresh", async () => {
    const readDeferred = createDeferred<AgentsFilesGetResult>();
    const mockRequest = vi
      .fn()
      .mockReturnValueOnce(readDeferred.promise)
      .mockResolvedValueOnce({ ok: true, ...buildMockFileResult("saved") })
      .mockResolvedValueOnce(buildMockFileResult("external update"));

    const { state, actions, startRefresh, editor } = createFilesPanelFixture(mockRequest);
    setAgentFileValues(state, "content", { "AGENTS.md": "original" });

    const loadPromise = actions.onSelectFile("SOUL.md");
    actions.onFileDraftChange("AGENTS.md", "saved");
    await actions.onFileSave("AGENTS.md");

    readDeferred.resolve({
      ...buildMockFileResult("soul"),
      file: { ...buildMockFileResult("soul").file, name: "SOUL.md" },
    });
    expect(await loadPromise).toBe(true);
    expect(agentFileValues(state, "draft")).toEqual({ "AGENTS.md": "saved", "SOUL.md": "soul" });

    expect(await (await startRefresh()).completion).toBe(true);
    expect(editor()?.draft).toBe("external update");
  });

  it.each(["before", "during"])(
    "keeps a failed save visible after a read starts %s the write",
    async (sequenceTiming) => {
      const readDeferred = createDeferred<AgentsFilesGetResult>();
      const writeDeferred = createDeferred<AgentsFilesSetResult>();
      const mockRequest = vi.fn((methodName: string) =>
        methodName === "agents.files.get" ? readDeferred.promise : writeDeferred.promise,
      );

      const { state, actions, startRefresh, editor } = createFilesPanelFixture(mockRequest);
      setAgentFileValues(state, "content", { "AGENTS.md": "original" });
      setAgentFileValues(state, "draft", { "AGENTS.md": "unsaved" });

      const initialLoad = sequenceTiming === "before" ? (await startRefresh()).completion : null;
      const savePromise = actions.onFileSave("AGENTS.md");
      const refreshPromise = initialLoad ?? (await startRefresh()).completion;

      writeDeferred.reject(new Error("workspace write failed"));
      expect(await savePromise).toBe(false);

      readDeferred.resolve(buildMockFileResult("old"));
      expect(await refreshPromise).toBe(false);

      expect(editor()).toMatchObject({ content: "original", draft: "unsaved" });
      expect(await state.agentFileOutcome).toEqual({ error: "workspace write failed" });
    },
  );

  it("does not let an old-client read overwrite or finish a replacement read", async () => {
    const antecedentRead = createDeferred<AgentsFilesGetResult>();
    const successorRead = createDeferred<AgentsFilesGetResult>();
    const originalRequest = vi.fn(() => antecedentRead.promise);
    const modernClient = {
      request: vi.fn(() => successorRead.promise),
    } as unknown as GatewayBrowserClient;

    const { state, actions } = createFilesPanelFixture(originalRequest);

    const originalSelection = actions.onSelectFile("AGENTS.md");
    state.client = modernClient;
    state.requestGeneration += 1;
    state.agentFilesLoading = false;
    const modernSelection = actions.onSelectFile("AGENTS.md");

    antecedentRead.resolve(buildMockFileResult("old"));
    await originalSelection;
    expect(agentFileValues(state, "content")).toEqual({});
    expect(state.agentFilesLoading).toBe(true);

    successorRead.resolve(buildMockFileResult("new"));
    await modernSelection;
    expect(agentFileValues(state, "content")).toEqual({ "AGENTS.md": "new" });
    expect(state.agentFilesLoading).toBe(false);
  });

  it.each(["client", "capability"] as const)("ignores an old-%s save completion", async (governorScope) => {
    const saveDeferred = createDeferred<AgentsFilesSetResult>();
    const mockRequest = vi.fn(() => saveDeferred.promise);
    const { state, actions } = createFilesPanelFixture(mockRequest);
    setAgentFileValues(state, "draft", { "AGENTS.md": "old" });

    const savePromise = actions.onFileSave("AGENTS.md");

    if (governorScope === "client") {
      state.client = { request: vi.fn() } as unknown as GatewayBrowserClient;
      state.requestGeneration += 1;
    } else {
      state.agents = { ...state.agents, recordFile: vi.fn() };
    }

    state.agentFileSaving = false;
    saveDeferred.resolve({ ok: true, ...buildMockFileResult("old") });
    await savePromise;

    expect(agentFileValues(state, "content")).toEqual({});
    expect(state.agentFileSaving).toBe(false);
    expect(state.agents.recordFile).not.toHaveBeenCalled();
  });

  it("preserves edits made while a save is pending", async () => {
    const saveDeferred = createDeferred<AgentsFilesSetResult>();
    const mockRequest = vi.fn(() => saveDeferred.promise);
    const { state, actions } = createFilesPanelFixture(mockRequest);

    setAgentFileValues(state, "content", { "AGENTS.md": "original" });
    setAgentFileValues(state, "draft", { "AGENTS.md": "submitted" });

    const savePromise = actions.onFileSave("AGENTS.md");
    setAgentFileValues(state, "draft", { "AGENTS.md": "typed while saving" });

    saveDeferred.resolve({ ok: true, ...buildMockFileResult("submitted") });
    await savePromise;

    expect(agentFileValues(state, "content")).toEqual({ "AGENTS.md": "submitted" });
    expect(agentFileValues(state, "draft")).toEqual({ "AGENTS.md": "typed while saving" });
    expect(state.agentFileSaving).toBe(false);
  });

  it.each([
    ["retry", false],
    ["refresh before save", false],
    ["refresh after conflict", false],
    ["reload", false],
    ["reload", true],
    ["overwrite", false],
    ["overwrite", true],
  ] as const)(
    "preserves conflict ancestry through %s (missing: %s)",
    async (workflowStrategy, isTargetMissing) => {
      const mockRequest = vi.fn().mockResolvedValueOnce(buildMockFileResult("original", HASH_STAMP_ALPHA));
      const refreshedPayload = buildMockFileResult(
        isTargetMissing ? "" : APPENDED_AGENT_PAYLOAD,
        isTargetMissing ? undefined : HASH_STAMP_BETA,
        isTargetMissing,
      );

      if (workflowStrategy === "refresh before save") {
        mockRequest.mockResolvedValueOnce(refreshedPayload).mockRejectedValueOnce(createDocumentConflictError());
      } else {
        mockRequest.mockRejectedValueOnce(createDocumentConflictError());
        if (workflowStrategy === "retry") {
          mockRequest.mockRejectedValueOnce(createDocumentConflictError());
        } else {
          mockRequest.mockResolvedValueOnce(refreshedPayload);
          if (workflowStrategy === "overwrite") {
            mockRequest.mockResolvedValueOnce({ ok: true, ...buildMockFileResult(OPERATOR_NOTE_PAYLOAD, HASH_STAMP_GAMMA) });
          }
        }
      }

      const { state, actions, startRefresh, editor } = createFilesPanelFixture(mockRequest);
      expect(await actions.onSelectFile("AGENTS.md")).toBe(true);
      setAgentFileValues(state, "draft", { "AGENTS.md": OPERATOR_NOTE_PAYLOAD });

      if (workflowStrategy === "refresh before save") {
        expect(await (await startRefresh()).completion).toBe(true);
        expect(editor()).toMatchObject({ content: APPENDED_AGENT_PAYLOAD, draft: OPERATOR_NOTE_PAYLOAD });
        expect(editor()?.version).toEqual({ hash: HASH_STAMP_ALPHA });
      }

      expect(await actions.onFileSave("AGENTS.md")).toBe(false);
      expect(state.agentFileConflict).toBe("AGENTS.md");

      if (workflowStrategy === "retry") {
        expect(await actions.onFileSave("AGENTS.md")).toBe(false);
        expect(mockRequest.mock.calls.slice(1)).toEqual([
          buildExpectedSetPayload(OPERATOR_NOTE_PAYLOAD),
          buildExpectedSetPayload(OPERATOR_NOTE_PAYLOAD),
        ]);
        expect(editor()).toMatchObject({ content: "original", draft: OPERATOR_NOTE_PAYLOAD });
        expect(editor()?.version).toEqual({ hash: HASH_STAMP_ALPHA });
        expect((await state.agentFileOutcome)?.error).toContain("changed since it was read");
        expect(state).toMatchObject({ agentFileSaving: false, agentFilesLoading: false });
      } else if (workflowStrategy === "refresh after conflict") {
        expect(await (await startRefresh()).completion).toBe(true);
        expect(state.agentFileConflict).toBe("AGENTS.md");
        expect(editor()?.version).toEqual({ hash: HASH_STAMP_ALPHA });
      } else if (workflowStrategy === "reload") {
        expect(await actions.onFileReload("AGENTS.md")).toBe(true);
        expect(mockRequest.mock.calls[2]).toEqual([
          "agents.files.get",
          { agentId: "main", name: "AGENTS.md" },
        ]);
        expect(editor()).toMatchObject({
          content: isTargetMissing ? "" : APPENDED_AGENT_PAYLOAD,
          draft: isTargetMissing ? "" : APPENDED_AGENT_PAYLOAD,
        });
        expect(editor()?.version).toEqual(isTargetMissing ? { missing: true } : { hash: HASH_STAMP_BETA });
        expect(state.agentFileConflict).toBeNull();
      } else if (workflowStrategy === "overwrite") {
        expect(await actions.onFileOverwrite("AGENTS.md")).toBe(true);
        expect(mockRequest.mock.calls[3]).toEqual(
          buildExpectedSetPayload(
            OPERATOR_NOTE_PAYLOAD,
            isTargetMissing ? { expectedMissing: true } : { expectedHash: HASH_STAMP_BETA },
          ),
        );
        expect(editor()?.content).toBe(OPERATOR_NOTE_PAYLOAD);
        expect(editor()?.version).toEqual({ hash: HASH_STAMP_GAMMA });
        expect(state.agentFileConflict).toBeNull();
        expect(await state.agentFileOutcome).toEqual({ result: true });
      }
    },
  );

  it("adopts the refreshed hash when an ordinary refresh rebases a clean draft", async () => {
    const mockRequest = vi
      .fn()
      .mockResolvedValueOnce(buildMockFileResult("original", HASH_STAMP_ALPHA))
      .mockResolvedValueOnce(buildMockFileResult(APPENDED_AGENT_PAYLOAD, HASH_STAMP_BETA));

    const { actions, startRefresh, editor } = createFilesPanelFixture(mockRequest);
    expect(await actions.onSelectFile("AGENTS.md")).toBe(true);
    expect(await (await startRefresh()).completion).toBe(true);
    expect(editor()?.draft).toBe(APPENDED_AGENT_PAYLOAD);
    expect(editor()?.version).toEqual({ hash: HASH_STAMP_BETA });
  });
});
