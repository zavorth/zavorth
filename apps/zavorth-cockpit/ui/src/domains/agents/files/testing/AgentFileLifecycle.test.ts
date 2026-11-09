/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { AgentsFilesGetResult, AgentsFilesListResult } from "../../../../api/types.ts";
import { createAgentCapability } from "../../../../lib/agents/index.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import {
  agentsCapability,
  agentsList,
  agentsRouteData,
  createAgentsPage,
  gateway,
  pageContext,
  snapshot as gatewaySnapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { Agents } from "../../../../pages/agents/view.tsx";

const AGENT_FILE_CAPABILITY_HELLO = gatewayHelloForMethods(["agents.files.set"]);

function createGatewaySnapshot(browserClient: GatewayBrowserClient) {
  return { ...gatewaySnapshot(browserClient), hello: AGENT_FILE_CAPABILITY_HELLO };
}

function constructAgentFilesPage(
  activeGateway: Parameters<typeof pageContext>[0],
  agentsManager: Parameters<typeof pageContext>[1],
) {
  const applicationContext = pageContext(activeGateway, agentsManager);
  return createAgentsPage(
    applicationContext,
    agentsRouteData(activeGateway, agentsList, "main", applicationContext.settingsAgentSelection),
  );
}

function createSampleFileList(): AgentsFilesListResult {
  return {
    agentId: "main",
    workspace: "/tmp/workspace",
    files: [{ name: "AGENTS.md", path: "/tmp/workspace/AGENTS.md", missing: false }],
  };
}

function createSampleFileResult(textContent: string, isMissing = false) {
  const catalogList = createSampleFileList();
  return {
    agentId: "main",
    workspace: catalogList.workspace,
    file: { ...catalogList.files[0], missing: isMissing, content: textContent },
  };
}

describe("Agent File Lifecycle Sovereign Orchestration", () => {
  it("hydrates a file selected by an early list publication after list loading settles", async () => {
    const catalogList = createSampleFileList();
    const mockRequest = vi.fn(async () => ({
      ...catalogList,
      file: { ...catalogList.files[0], content: "# Instructions" },
    }));
    const pendingInventoryDeferred = createDeferred<AgentsFilesListResult>();

    type AgentSubscriber = Parameters<ReturnType<typeof agentsCapability>["subscribe"]>[0];
    const registeredSubscribers = new Set<AgentSubscriber>();
    let activePublishedList: AgentsFilesListResult | null = null;
    let isCatalogLoading = false;

    const settledReadCompletion = pendingInventoryDeferred.promise.then((result) => {
      isCatalogLoading = false;
      return { result };
    });
    let activeCatalogRead: typeof settledReadCompletion | null = null;

    const agentsCapabilityMock = {
      ...agentsCapability(() => pendingInventoryDeferred.promise),
      files: () => ({ list: activePublishedList, loading: isCatalogLoading, read: activeCatalogRead }),
      ensureFiles: () => {
        isCatalogLoading = true;
        activeCatalogRead = settledReadCompletion;
        return pendingInventoryDeferred.promise;
      },
      recordFile: () => catalogList,
      subscribe: (subscriber: AgentSubscriber) => {
        registeredSubscribers.add(subscriber);
        return () => registeredSubscribers.delete(subscriber);
      },
    };

    const activeGatewayInstance = gateway(createGatewaySnapshot({ request: mockRequest } as unknown as GatewayBrowserClient));
    const pageController = constructAgentFilesPage(activeGatewayInstance, agentsCapabilityMock);

    activePublishedList = catalogList;
    registeredSubscribers.forEach((sub) => sub(agentsCapabilityMock.state));

    expect(pageController.data().agentFileActive).toBe("AGENTS.md");
    expect(mockRequest).not.toHaveBeenCalled();

    pendingInventoryDeferred.resolve(catalogList);
    await vi.waitFor(() =>
      expect(pageController.data().agentFileEditors["AGENTS.md"]?.content).toBe("# Instructions"),
    );
  });

  it("keeps a failed initial inventory visible until explicit retry", async () => {
    const failedInventoryDeferred = createDeferred<AgentsFilesListResult>();
    const retryInventoryDeferred = createDeferred<AgentsFilesListResult>();
    let inventoryRequestInvocations = 0;

    const mockRequest = vi.fn(async (methodName: string) => {
      if (methodName === "agents.files.list") {
        return ++inventoryRequestInvocations === 1 ? failedInventoryDeferred.promise : retryInventoryDeferred.promise;
      }
      if (methodName === "agents.list") {
        return agentsList;
      }
      if (methodName === "agents.files.get") {
        return createSampleFileResult("recovered");
      }
      throw new Error(`Unexpected request invocation: ${methodName}`);
    });

    const activeGatewayInstance = gateway(createGatewaySnapshot({ request: mockRequest } as unknown as GatewayBrowserClient));
    const agentCapabilityInstance = createAgentCapability(activeGatewayInstance);
    await agentCapabilityInstance.ensureList();
    const initialInventoryPromise = agentCapabilityInstance.ensureFiles("main");

    const pageController = constructAgentFilesPage(activeGatewayInstance, agentCapabilityInstance);
    const mountedView = mountSolid(Agents, pageController.read());

    try {
      failedInventoryDeferred.reject(new Error("inventory unavailable"));
      await initialInventoryPromise;

      await vi.waitFor(() => {
        mountedView.update(pageController.read());
        expect(mountedView.container.querySelector(".callout.danger")?.textContent).toBe("inventory unavailable");
      });

      expect(inventoryRequestInvocations).toBe(1);
      pageController.read().agentFiles.onLoadFiles("main");
      expect(inventoryRequestInvocations).toBe(2);

      retryInventoryDeferred.resolve(createSampleFileList());
      await vi.waitFor(() => {
        mountedView.update(pageController.read());
        expect(
          mountedView.container.querySelector<HTMLTextAreaElement>(".agent-file-textarea")?.value,
        ).toBe("recovered");
        expect(mountedView.container.querySelector(".callout.danger")).toBeNull();
      });
    } finally {
      pageController.dispose();
      agentCapabilityInstance.dispose();
      mountedView.dispose();
    }
  });

  it.each(["content read", "file list", "invalidated cache"] as const)(
    "keeps saved file metadata through a pending %s and unrelated agent publication",
    async (pendingScenario) => {
      const absentFileItem = { name: "AGENTS.md", path: "/tmp/workspace/AGENTS.md", missing: true };
      const missingFileList = { ...createSampleFileList(), files: [absentFileItem] };
      const persistedFileItem = { ...absentFileItem, missing: false, content: "saved content", size: 13 };
      const persistedFileList = { ...missingFileList, files: [persistedFileItem] };
      const persistedFileResult = { agentId: "main", workspace: missingFileList.workspace, file: persistedFileItem };

      const contentReadDeferred = createDeferred<AgentsFilesGetResult>();
      const listReadDeferred = createDeferred<AgentsFilesListResult>();
      let fileListCalls = 0;
      let contentReadCalls = 0;

      const mockRequest = vi.fn(async (methodName: string) => {
        if (methodName === "agents.files.list") {
          fileListCalls += 1;
          if (fileListCalls === 1) {
            return missingFileList;
          }
          return pendingScenario === "file list" && fileListCalls === 2
            ? await listReadDeferred.promise
            : persistedFileList;
        }
        if (methodName === "agents.files.get") {
          contentReadCalls += 1;
          if (contentReadCalls === 1) {
            return createSampleFileResult("", true);
          }
          return pendingScenario !== "file list" && contentReadCalls === 2
            ? await contentReadDeferred.promise
            : persistedFileResult;
        }
        if (methodName === "agents.files.set") {
          return { ok: true, ...persistedFileResult };
        }
        if (methodName === "agents.list") {
          return { defaultId: "main", agents: [{ id: "main" }] };
        }
        throw new Error(`Unexpected request invocation: ${methodName}`);
      });

      const clientInstance = { request: mockRequest } as unknown as GatewayBrowserClient;
      const gatewayInstance = gateway(createGatewaySnapshot(clientInstance));
      const agentService = createAgentCapability(gatewayInstance);
      await agentService.ensureFiles("main");
      await agentService.ensureList();

      const pageController = constructAgentFilesPage(gatewayInstance, agentService);
      await vi.waitFor(() =>
        expect(pageController.data().agentFileEditors[absentFileItem.name]?.content).toBe(""),
      );

      pageController.read().agentFiles.onFileDraftChange(absentFileItem.name, persistedFileItem.content);
      pageController.read().agentFiles.onLoadFiles("main");
      if (pendingScenario !== "file list") {
        await vi.waitFor(() => expect(contentReadCalls).toBe(2));
      }

      const verifyPersistedMetadata = () => {
        expect(pageController.data().agentFilesList?.files).toEqual([
          expect.objectContaining({ name: absentFileItem.name, missing: false, size: 13 }),
        ]);
      };

      try {
        expect(pageController.data().agentFilesLoading || agentService.files("main").loading).toBe(true);
        if (pendingScenario === "invalidated cache") {
          agentService.invalidateFiles(["main"]);
        }
        void pageController.read().agentFiles.onFileSave(absentFileItem.name);
        await vi.waitFor(() => {
          expect(pageController.data().agentFileSaving).toBe(false);
          expect(pageController.data().agentFileEditors[absentFileItem.name]?.content).toBe(persistedFileItem.content);
        });
        verifyPersistedMetadata();

        contentReadDeferred.resolve(persistedFileResult);
        listReadDeferred.resolve(missingFileList);
        await vi.waitFor(() => expect(pageController.data().agentFilesLoading).toBe(false));
        verifyPersistedMetadata();
        expect(pageController.data().agentFileActive).toBe(absentFileItem.name);

        await agentService.refreshList();

        verifyPersistedMetadata();
        expect(pageController.data().agentFileEditors[absentFileItem.name]).toMatchObject({
          content: persistedFileItem.content,
          draft: persistedFileItem.content,
        });
        expect((await pageController.data().agentFileOutcome)?.error).toBeUndefined();
      } finally {
        pageController.dispose();
        contentReadDeferred.resolve(persistedFileResult);
        listReadDeferred.resolve(missingFileList);
        agentService.dispose();
      }
    },
  );

  it.each([false, true])(
    "renders a failed cache rebuild without replacing a newer save error: %s",
    async (newerSaveFails) => {
      const standardList = createSampleFileList();
      const savedContentText = "saved content";
      const rebuildErrorMessage = "workspace metadata refresh failed";
      const writeErrorMessage = "newer workspace write failed";
      const rebuildDeferred = createDeferred<AgentsFilesListResult>();
      let fileListCalls = 0;
      let writeInvocations = 0;

      const mockRequest = vi.fn(async (methodName: string) => {
        if (methodName === "agents.files.list") {
          fileListCalls += 1;
          return fileListCalls === 1 ? standardList : await rebuildDeferred.promise;
        }
        if (methodName === "agents.files.set") {
          writeInvocations += 1;
          if (writeInvocations > 1) {
            throw new Error(writeErrorMessage);
          }
          return { ok: true, ...createSampleFileResult(savedContentText) };
        }
        if (methodName === "agents.list") {
          return agentsList;
        }
        if (methodName === "agents.files.get") {
          return createSampleFileResult("original");
        }
        throw new Error(`Unexpected request invocation: ${methodName}`);
      });

      const clientInstance = { request: mockRequest } as unknown as GatewayBrowserClient;
      const gatewayInstance = gateway(createGatewaySnapshot(clientInstance));
      const agentService = createAgentCapability(gatewayInstance);
      await agentService.ensureFiles("main");
      await agentService.ensureList();

      const pageController = constructAgentFilesPage(gatewayInstance, agentService);
      await vi.waitFor(() =>
        expect(pageController.data().agentFileEditors["AGENTS.md"]?.content).toBe("original"),
      );

      pageController.read().agentFiles.onFileDraftChange("AGENTS.md", savedContentText);
      const mountedView = mountSolid(Agents, pageController.read());
      const { container } = mountedView;

      const triggerDraftSave = () => {
        mountedView.update(pageController.read());
        const saveButton = container.querySelector<HTMLButtonElement>(
          ".agent-file-header .agent-file-actions button.primary",
        );
        expect(saveButton?.disabled).toBe(false);
        saveButton?.click();
      };

      try {
        agentService.invalidateFiles(["main"]);
        triggerDraftSave();
        await vi.waitFor(() => {
          expect(pageController.data().agentFileSaving).toBe(false);
          expect(pageController.data().agentFileEditors["AGENTS.md"]?.content).toBe(savedContentText);
          expect(fileListCalls).toBe(2);
        });

        if (newerSaveFails) {
          pageController.read().agentFiles.onFileDraftChange("AGENTS.md", "newer draft");
          triggerDraftSave();
          expect(await pageController.data().agentFileOutcome).toEqual({ error: writeErrorMessage });
        }

        rebuildDeferred.reject(new Error(rebuildErrorMessage));
        await expect(agentService.files("main").read).resolves.toEqual({ error: rebuildErrorMessage });

        mountedView.update(pageController.read());

        await vi.waitFor(() =>
          expect(container.querySelector(".callout.danger")?.textContent).toBe(
            newerSaveFails ? writeErrorMessage : rebuildErrorMessage,
          ),
        );
        expect(container.querySelector<HTMLTextAreaElement>(".agent-file-textarea")?.value).toBe(
          newerSaveFails ? "newer draft" : savedContentText,
        );
        expect(pageController.data().agentFileEditors["AGENTS.md"]?.content).toBe(savedContentText);
      } finally {
        pageController.dispose();
        rebuildDeferred.resolve(standardList);
        agentService.dispose();
        mountedView.dispose();
      }
    },
  );
});
