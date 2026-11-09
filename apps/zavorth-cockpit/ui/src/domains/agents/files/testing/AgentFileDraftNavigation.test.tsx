/* @vitest-environment jsdom */

import { createMemo } from "solid-js";
import { expect, it, vi } from "vitest";
import { GatewayRequestError } from "../../../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import {
  agentsList,
  agentsRouteData,
  createAgentsPage,
  emitGatewaySnapshot,
  gateway,
  ownedAgentsContext,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { Agents } from "../../../../pages/agents/view.tsx";

it.each([
  "file tabs",
  "empty draft",
  "external update",
  "missing file",
  "matching external update",
  "pending save",
  "pending reconnect",
  "connection replacement",
  "reconnect",
])("retains an unsaved file edit across %s", async (lifecycleTransition) => {
  const agentRosterSnapshot = { ...agentsList, agents: [{ id: "main" }, { id: "research" }] };
  let isMainFileMissing = lifecycleTransition === "missing file";

  const constructAgentInventory = (targetAgentId: string) => ({
    agentId: targetAgentId,
    workspace: `/tmp/${targetAgentId}`,
    files: ["AGENTS.md", "SOUL.md"].map((fileName) => ({
      name: fileName,
      path: `/tmp/${targetAgentId}/${fileName}`,
      missing: targetAgentId === "main" && fileName === "AGENTS.md" && isMainFileMissing,
      expectedAbsent: true,
    })),
  });

  let mainStoredFileContent = isMainFileMissing ? "" : "main AGENTS.md saved";
  let mainFileHashDigest = "a".repeat(64);
  const targetDraftPayload = lifecycleTransition === "empty draft" ? "" : "unsaved local instructions";
  const pendingSaveDeferred = createDeferred();

  const mockGatewayRequest = vi.fn(
    async (
      requestMethod: string,
      requestPayload: {
        agentId: string;
        name: string;
        content?: string;
        expectedHash?: string;
        expectedMissing?: true;
      },
    ) => {
      if (requestMethod === "agents.list") {
        return agentRosterSnapshot;
      }
      if (requestMethod === "agents.files.list") {
        return constructAgentInventory(requestPayload.agentId);
      }
      if (requestMethod === "agents.files.set") {
        if (requestPayload.expectedMissing ? !isMainFileMissing : requestPayload.expectedHash !== mainFileHashDigest) {
          throw new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "File changed on disk",
            details: { type: "agent_file_conflict" },
          });
        }
        mainStoredFileContent = requestPayload.content ?? "";
        if (lifecycleTransition === "pending save" || lifecycleTransition === "pending reconnect") {
          mainFileHashDigest = "c".repeat(64);
          await pendingSaveDeferred.promise;
        }
      } else if (requestMethod !== "agents.files.get") {
        throw new Error(`Unexpected method invocation ${requestMethod}`);
      }

      return {
        agentId: requestPayload.agentId,
        workspace: `/tmp/${requestPayload.agentId}`,
        file: {
          name: requestPayload.name,
          path: `/tmp/${requestPayload.agentId}/${requestPayload.name}`,
          missing: requestPayload.agentId === "main" && requestPayload.name === "AGENTS.md" && isMainFileMissing,
          content:
            requestPayload.agentId === "main" && requestPayload.name === "AGENTS.md"
              ? mainStoredFileContent
              : `${requestPayload.agentId} ${requestPayload.name} saved`,
          hash: requestPayload.agentId === "main" && isMainFileMissing ? undefined : mainFileHashDigest,
        },
      };
    },
  );

  const clientInstance = { request: mockGatewayRequest } as unknown as GatewayBrowserClient;
  const connectedGatewayData = { ...snapshot(clientInstance), hello: gatewayHelloForMethods(["agents.files.set"]) };
  const gatewayObservable = gateway(connectedGatewayData);
  const baseExecutionContext = await ownedAgentsContext(gatewayObservable);
  const agentSelectionModel = baseExecutionContext.settingsAgentSelection;

  const appExecutionContext = {
    ...baseExecutionContext,
    basePath: "",
    settingsAgentSelection: agentSelectionModel,
    runtimeConfig: {
      state: { configForm: {}, configSnapshot: {} },
      subscribe: () => () => undefined,
    },
    navigation: { snapshot: { pinnedAgentIds: [] }, subscribe: () => () => undefined },
  } as unknown as ApplicationContext;

  const pageController = createAgentsPage(
    appExecutionContext,
    agentsRouteData(gatewayObservable, agentRosterSnapshot, "main", agentSelectionModel),
  );

  const mountedView = mountSolid(() => {
    const reactiveProps = createMemo(() => pageController.read());
    return <Agents {...reactiveProps()} />;
  });

  const { container } = mountedView;

  const locateTextarea = () => {
    const element = container.querySelector<HTMLTextAreaElement>(".agent-file-textarea");
    expect(element).not.toBeNull();
    return element!;
  };

  const awaitSettleCycle = async () => {
    await vi.waitFor(() => {
      expect(
        pageController.read().readData().agentFileEditors[pageController.read().readData().agentFileActive ?? ""]
          ?.content,
      ).toBeDefined();
      expect(pageController.read().readData().agentFilesList?.agentId).toBe(agentSelectionModel.state.selectedId);
      expect(pageController.read().readData().agentFilesLoading).toBe(false);
      const dataState = pageController.read().readData();
      const editorRecord = dataState.agentFileEditors[dataState.agentFileActive ?? ""];
      expect(container.querySelector<HTMLTextAreaElement>(".agent-file-textarea")?.value).toBe(
        editorRecord?.draft ?? editorRecord?.content,
      );
      expect(
        container.querySelector<HTMLButtonElement>(
          '.agent-file-tabs [role="tab"][aria-selected="true"]',
        )?.disabled,
      ).toBe(false);
    });
  };

  const activateFileTab = (tabValueName: string) => {
    const tabElement = container.querySelector<HTMLButtonElement>(
      `.agent-file-tabs [role="tab"][data-tab-value="${tabValueName}"]`,
    );
    expect(tabElement).not.toBeNull();
    tabElement!.click();
  };

  const locateSaveButton = () => {
    const buttonElement = container.querySelector<HTMLButtonElement>(".agent-file-actions .primary");
    expect(buttonElement).not.toBeNull();
    return buttonElement!;
  };

  try {
    await awaitSettleCycle();
    expect(locateTextarea().value).toBe(mainStoredFileContent);
    const activeEditor = locateTextarea();
    expect(activeEditor.disabled).toBe(false);

    activeEditor.value = targetDraftPayload;
    activeEditor.dispatchEvent(new Event("input", { bubbles: true }));
    expect(locateTextarea().value).toBe(targetDraftPayload);
    await vi.waitFor(() => expect(locateSaveButton().disabled).toBe(false));

    if (lifecycleTransition === "file tabs") {
      activateFileTab("SOUL.md");
      await awaitSettleCycle();
      expect(locateTextarea().value).toBe("main SOUL.md saved");
      activateFileTab("AGENTS.md");
      await awaitSettleCycle();
    } else if (lifecycleTransition !== "reconnect") {
      if (lifecycleTransition === "pending save" || lifecycleTransition === "pending reconnect") {
        locateSaveButton().click();
        await vi.waitFor(() => {
          expect(mockGatewayRequest).toHaveBeenCalledWith("agents.files.set", {
            agentId: "main",
            name: "AGENTS.md",
            content: targetDraftPayload,
            expectedWorkspace: "/tmp/main",
            expectedHash: "a".repeat(64),
          });
          expect(locateSaveButton().textContent).toContain("Saving");
          expect(locateSaveButton().disabled).toBe(true);
        });
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
      }

      if (lifecycleTransition === "pending reconnect") {
        emitGatewaySnapshot(gatewayObservable, { ...connectedGatewayData, phase: "reconnecting" });
        emitGatewaySnapshot(gatewayObservable, connectedGatewayData);
        await awaitSettleCycle();
        expect(locateSaveButton().textContent).not.toContain("Saving");
        expect(locateTextarea().disabled).toBe(false);
        pendingSaveDeferred.resolve();
        return;
      }

      agentSelectionModel.set("research");
      await awaitSettleCycle();
      expect(locateTextarea().value).toBe("research AGENTS.md saved");

      if (lifecycleTransition === "pending save") {
        expect(locateSaveButton().textContent).not.toContain("Saving");
        expect(locateTextarea().disabled).toBe(false);
        pendingSaveDeferred.resolve();
        await mockGatewayRequest.mock.results.find(
          (_, idx) => mockGatewayRequest.mock.calls[idx]?.[0] === "agents.files.set",
        )?.value;
        expect(locateTextarea().value).toBe("research AGENTS.md saved");
      }

      if (
        lifecycleTransition === "external update" ||
        lifecycleTransition === "missing file" ||
        lifecycleTransition === "matching external update"
      ) {
        mainStoredFileContent = lifecycleTransition === "matching external update" ? targetDraftPayload : "changed on disk";
        mainFileHashDigest = "b".repeat(64);
        isMainFileMissing = false;
      } else if (lifecycleTransition === "connection replacement") {
        mainStoredFileContent = "replacement Gateway instructions";
        const replacementClient = { request: mockGatewayRequest } as unknown as GatewayBrowserClient;
        emitGatewaySnapshot(gatewayObservable, { ...connectedGatewayData, client: replacementClient });
        await awaitSettleCycle();
      }

      agentSelectionModel.set("main");
      await awaitSettleCycle();
    } else {
      emitGatewaySnapshot(gatewayObservable, { ...connectedGatewayData, phase: "reconnecting" });
      emitGatewaySnapshot(gatewayObservable, connectedGatewayData);
      await awaitSettleCycle();
    }

    expect(locateTextarea().value).toBe(lifecycleTransition === "connection replacement" ? mainStoredFileContent : targetDraftPayload);

    if (lifecycleTransition !== "pending save") {
      expect(mockGatewayRequest.mock.calls.some(([m]) => m === "agents.files.set")).toBe(false);
    } else {
      expect(locateSaveButton().disabled).toBe(true);
    }

    if (lifecycleTransition === "external update" || lifecycleTransition === "missing file") {
      expect(pageController.read().readData().agentFileEditors["AGENTS.md"]?.content).toBe("changed on disk");
      locateSaveButton().click();
      await vi.waitFor(() => {
        expect(container.textContent).toContain("File changed on disk");
      });
      expect(mockGatewayRequest).toHaveBeenLastCalledWith("agents.files.set", {
        agentId: "main",
        name: "AGENTS.md",
        content: targetDraftPayload,
        expectedWorkspace: "/tmp/main",
        ...(lifecycleTransition === "missing file"
          ? { expectedMissing: true }
          : { expectedHash: "a".repeat(64) }),
      });
      agentSelectionModel.set("research");
      await awaitSettleCycle();
      agentSelectionModel.set("main");
      await awaitSettleCycle();
      expect(locateTextarea().value).toBe(targetDraftPayload);
      expect(container.querySelector(".callout.danger")?.textContent).toContain("Overwrite");
    } else if (lifecycleTransition === "matching external update") {
      expect(locateSaveButton().disabled).toBe(true);
      const succeedingEditor = locateTextarea();
      succeedingEditor.value = "next edit";
      succeedingEditor.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(locateSaveButton().disabled).toBe(false));
      locateSaveButton().click();
      await vi.waitFor(() =>
        expect(pageController.read().readData().agentFileEditors["AGENTS.md"]?.content).toBe("next edit"),
      );
      expect(locateSaveButton().disabled).toBe(true);
      expect(mockGatewayRequest).toHaveBeenLastCalledWith("agents.files.set", {
        agentId: "main",
        name: "AGENTS.md",
        content: "next edit",
        expectedWorkspace: "/tmp/main",
        expectedHash: "b".repeat(64),
      });
    }
  } finally {
    pendingSaveDeferred.resolve();
    pageController.dispose();
    mountedView.unmount();
  }
});
