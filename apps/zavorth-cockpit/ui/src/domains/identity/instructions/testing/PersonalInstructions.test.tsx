/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { makeBootRoster } from "../../../../app/bootstrap.test-support.ts";
import type { ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import { showConfirmDialog } from "../../../../components/confirm-dialog.ts";
import { i18n } from "../../../../i18n/index.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { createSolidApplicationContextProvider } from "../../../../test-helpers/solid-application-context.tsx";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { PersonalInstructions } from "../ui/PersonalInstructionsComponent.tsx";
import { createConnectedContext } from "../../profile/testing/ProfilePageTestSupport.tsx";

const mockFileBaseline = {
  agentId: "main",
  profileId: "profile-1",
  content: "Keep it concise.",
  hash: "hash-1",
  missing: false,
};

const mockHelloPayload = {
  type: "hello-ok",
  protocol: 3,
  server: { connId: "connection-1" },
  snapshot: {},
  policy: { hasMultipleSessionSharingIdentities: true },
  auth: { role: "operator", scopes: ["operator.read"] },
} satisfies NonNullable<ApplicationGatewaySnapshot["hello"]>;

vi.mock("../../../../components/confirm-dialog.ts", () => ({ showConfirmDialog: vi.fn() }));

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  vi.restoreAllMocks();
});

function mountTestHarness(
  requestMock: GatewayBrowserClient["request"],
  isSignedIn = true,
  supportsMultipleProfiles = true,
  grantedScopes: string[] = mockHelloPayload.auth.scopes,
) {
  const contextHarness = createConnectedContext(
    requestMock,
    isSignedIn ? { id: "profile-1", name: "Ada" } : null,
  );
  const { context } = contextHarness;

  contextHarness.emitHello({
    ...mockHelloPayload,
    auth: { ...mockHelloPayload.auth, scopes: grantedScopes },
    policy: { hasMultipleSessionSharingIdentities: supportsMultipleProfiles },
  });

  context.agents.state.agentsList = makeBootRoster({
    agents: ["main", "other"].map((id) => ({ id })),
  });

  const agentSelectionCapability = context.settingsAgentSelection;
  agentSelectionCapability.set("main");

  const solidProvider = createSolidApplicationContextProvider(context);
  const { container: rootElement } = mountSolid(() => <PersonalInstructions />, {
    wrapper: solidProvider.wrapper,
  });

  return { selection: agentSelectionCapability, emit: contextHarness.emitSnapshot.bind(contextHarness), element: rootElement };
}

type PersonalFileType = Omit<typeof mockFileBaseline, "hash"> & { hash: string | null };

function createQueuedReplies(...outcomesList: (Partial<PersonalFileType> | Promise<PersonalFileType> | Error)[]) {
  const requestFunction = vi.fn();
  for (const outcome of outcomesList) {
    if (outcome instanceof Error) {
      requestFunction.mockRejectedValueOnce(outcome);
    } else if (outcome instanceof Promise) {
      requestFunction.mockReturnValueOnce(outcome);
    } else {
      requestFunction.mockResolvedValueOnce({ ...mockFileBaseline, ...outcome });
    }
  }
  return requestFunction;
}

async function mountLoadedHarness(
  requestMock = createQueuedReplies({}),
  grantedScopes: string[] = mockHelloPayload.auth.scopes,
) {
  const harnessInstance = mountTestHarness(requestMock, true, true, grantedScopes);
  await waitForIdle(harnessInstance.element);
  return { ...harnessInstance, request: requestMock };
}

function createClientMockForFile(filePatch: Partial<PersonalFileType>) {
  return createTestGatewayClient(vi.fn().mockResolvedValue({ ...mockFileBaseline, ...filePatch }));
}

async function saveFileContent(domRoot: HTMLElement, newContent: string) {
  await setEditorContent(domRoot, newContent);
  findButtonByText(domRoot, "Save").click();
  await waitForIdle(domRoot);
}

function waitForIdle(domRoot: HTMLElement) {
  return waitForSolid(() => expect(getBusyElement(domRoot)).toBeNull());
}

const getBusyElement = (domRoot: HTMLElement) => domRoot.querySelector('[aria-busy="true"]');
const getTextarea = (domRoot: HTMLElement) => domRoot.querySelector("textarea");
const getAlertElement = (domRoot: HTMLElement) => domRoot.querySelector('[role="alert"]');
const getEditorValue = (domRoot: HTMLElement) => getTextarea(domRoot)?.value;
const waitForEditorValue = (domRoot: HTMLElement, targetText: string) =>
  waitForSolid(() => expect(getEditorValue(domRoot)).toBe(targetText));

function expectPendingSaveState(domRoot: HTMLElement, requestMock: ReturnType<typeof createQueuedReplies>) {
  return waitForSolid(() => {
    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(getBusyElement(domRoot)).not.toBeNull();
    expect(findButtonByText(domRoot, "Saving…")).toMatchObject({ disabled: true });
  });
}

function assertSaveRequest(
  requestMock: ReturnType<typeof createQueuedReplies>,
  savedContent: string,
  expectedHash: string | null,
) {
  expect(requestMock).toHaveBeenLastCalledWith("users.personalFile.set", {
    agentId: "main",
    content: savedContent,
    expectedHash,
  });
}

function findButtonByText(domRoot: HTMLElement, targetLabel: string) {
  return [...domRoot.querySelectorAll("button")].find((el) => el.textContent?.trim() === targetLabel)!;
}

async function setEditorContent(domRoot: HTMLElement, textToInsert: string) {
  const editorArea = getTextarea(domRoot)!;
  editorArea.value = textToInsert;
  editorArea.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

describe("Sovereign Personal Instructions Component", () => {
  it.each(["operator.read", "operator.sessions.read"])(
    "creates the signed-in personal file with %s",
    async (permissionScope) => {
      const initialBlankFile = { ...mockFileBaseline, content: "", hash: null, missing: true };
      const updatedContent = "New file";
      const requestMock = createQueuedReplies(initialBlankFile, { content: updatedContent, hash: "hash-2" });
      const { element: domRoot } = await mountLoadedHarness(requestMock, [permissionScope]);

      expect(requestMock).toHaveBeenCalledWith("users.personalFile.get", { agentId: "main" });
      expect(findButtonByText(domRoot, "Save").disabled).toBe(true);
      expect(findButtonByText(domRoot, "Reload")).toBeUndefined();

      const editor = getTextarea(domRoot);
      expect(editor?.getAttribute("aria-label")).toBe("Personal instructions");
      expect(editor?.getAttribute("aria-describedby")).toBe("personal-instructions-guidance");
      expect(domRoot.textContent).toContain("created when you save");

      await setEditorContent(domRoot, "x".repeat(4001));
      expect(findButtonByText(domRoot, "Save").disabled).toBe(true);
      expect(getAlertElement(domRoot)?.textContent).toContain("4,000");

      await saveFileContent(domRoot, updatedContent);
      assertSaveRequest(requestMock, updatedContent, initialBlankFile.hash);
      expect(domRoot.textContent).toContain("Saved");
    },
  );

  it.each([
    [false, true],
    [true, false],
  ])(
    "never loads personal files with sign-in=%s and multiple profiles=%s",
    async (isSignedIn, isMultiProfile) => {
      const requestMock = isSignedIn ? vi.fn().mockResolvedValue(mockFileBaseline) : vi.fn();
      const { element: domRoot } = mountTestHarness(requestMock, isSignedIn, isMultiProfile);
      await waitForIdle(domRoot);

      expect(requestMock).not.toHaveBeenCalled();
      expect(getTextarea(domRoot)).toBeNull();

      if (!isSignedIn) {
        expect(domRoot.textContent).toContain(
          "Sign in with your personal profile to edit your instructions.",
        );
        expect(domRoot.textContent).not.toContain("operator.");
      }
      if (!isMultiProfile) {
        expect(domRoot.textContent?.trim()).toBe("");
      }
    },
  );

  it("asks a signed-in person for access instead of another sign-in", async () => {
    const requestMock = vi.fn();
    const { element: domRoot } = mountTestHarness(requestMock, true, true, []);
    await waitForSolid(() => {
      expect(domRoot.textContent).toContain(
        "You need permission to view your own sessions to edit your instructions.",
      );
    });
    expect(domRoot.textContent).not.toContain("Sign in");
    expect(domRoot.textContent).not.toContain("operator.");
    expect(getTextarea(domRoot)).toBeNull();
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("preserves a conflicting draft, confirms reload, and keeps it when reload fails", async () => {
    const requestMock = createQueuedReplies(
      {},
      new Error("Personal USER.md changed since read"),
      new Error("Offline"),
      { content: "External edit", hash: "hash-new" },
    );
    const { element: domRoot } = await mountLoadedHarness(requestMock);
    await saveFileContent(domRoot, "My draft");

    expect(getEditorValue(domRoot)).toBe("My draft");
    expect(getAlertElement(domRoot)?.textContent).toContain("changed since read");

    const confirmDialogMock = vi.mocked(showConfirmDialog).mockResolvedValue(false);
    findButtonByText(domRoot, "Reload").click();
    await waitForIdle(domRoot);
    expect(requestMock).toHaveBeenCalledTimes(2);

    confirmDialogMock.mockResolvedValue(true);
    findButtonByText(domRoot, "Reload").click();
    await vi.waitFor(() => expect(requestMock).toHaveBeenCalledTimes(3));
    await waitForIdle(domRoot);
    expect(getEditorValue(domRoot)).toBe("My draft");

    findButtonByText(domRoot, "Reload").click();
    await vi.waitFor(() => expect(getEditorValue(domRoot)).toBe("External edit"));
    expect(findButtonByText(domRoot, "Reload")).toBeUndefined();
  });

  it("never restores a former person's cached draft after an account change", async () => {
    const requestMock = createQueuedReplies({}, { agentId: "other", content: "Other agent" });
    const { element: domRoot, selection, emit } = await mountLoadedHarness(requestMock);

    await setEditorContent(domRoot, "Former person's draft");
    selection.set("other");
    await waitForIdle(domRoot);

    emit({
      selfUser: { id: "profile-2" },
      client: createClientMockForFile({ profileId: "profile-2", agentId: "other", content: "New person" }),
    });
    await waitForIdle(domRoot);

    selection.set("main");
    await waitForIdle(domRoot);
    expect(getEditorValue(domRoot)).not.toBe("Former person's draft");
  });

  it.each([
    ["agent", "other", "profile-1", false],
    ["profile", "main", "profile-2", false],
    ["connection hello", "main", "profile-1", false],
    ["connection hello", "main", "profile-1", true],
    ["access revoked", "main", "profile-1", false],
  ] as const)(
    "retires reads after %s (%s/%s, pending: %s)",
    async (changeKind, targetAgentId, targetProfileId, isPendingResolution) => {
      const oldDeferred = createDeferred<PersonalFileType>();
      const replacementDeferred = createDeferred<PersonalFileType>();
      const activeFileState = { ...mockFileBaseline, agentId: targetAgentId, profileId: targetProfileId, content: "Current instructions" };
      const requestMock = createQueuedReplies(oldDeferred.promise, isPendingResolution ? replacementDeferred.promise : activeFileState);

      const { element: domRoot, selection, emit } = mountTestHarness(requestMock);
      await waitForSolid(() => {
        expect(requestMock).toHaveBeenCalledWith("users.personalFile.get", { agentId: "main" });
        expect(getBusyElement(domRoot)).not.toBeNull();
      });

      if (changeKind === "agent") {
        selection.set("other");
      } else if (changeKind === "profile") {
        emit({ client: createClientMockForFile(activeFileState), selfUser: { id: "profile-2" } });
      } else if (changeKind === "access revoked") {
        emit({ hello: { ...mockHelloPayload, auth: { role: "operator", scopes: [] } } });
      } else {
        emit({ hello: { ...mockHelloPayload, server: { connId: "connection-2" } } });
      }

      if (isPendingResolution) {
        await waitForSolid(() => expect(requestMock).toHaveBeenCalledTimes(2));
      } else {
        await waitForIdle(domRoot);
      }

      oldDeferred.resolve(mockFileBaseline);
      await oldDeferred.promise;

      if (isPendingResolution) {
        flush();
        expect(getTextarea(domRoot)).toBeNull();
        expect(findButtonByText(domRoot, "Save").disabled).toBe(true);
        replacementDeferred.resolve(activeFileState);
      }

      await waitForIdle(domRoot);
      if (changeKind === "access revoked") {
        expect(getTextarea(domRoot)).toBeNull();
        return;
      }

      expect(getEditorValue(domRoot)).toBe(activeFileState.content);
      if (isPendingResolution) {
        await setEditorContent(domRoot, "New draft");
        expect(getEditorValue(domRoot)).toBe("New draft");
        expect(findButtonByText(domRoot, "Save").disabled).toBe(false);
      }
    },
  );

  it("retains the unsettled draft but ignores an old save completion after reconnecting", async () => {
    const savingDeferred = createDeferred<typeof mockFileBaseline>();
    const requestMock = createQueuedReplies({}, savingDeferred.promise);
    const { element: domRoot, emit } = await mountLoadedHarness(requestMock);

    await setEditorContent(domRoot, "Old draft");
    const saveButton = findButtonByText(domRoot, "Save");
    saveButton.click();
    saveButton.click();

    expect(requestMock).toHaveBeenCalledTimes(2);
    await expectPendingSaveState(domRoot, requestMock);
    assertSaveRequest(requestMock, "Old draft", mockFileBaseline.hash);

    emit({ client: createClientMockForFile({ content: "Current connection" }) });
    await waitForIdle(domRoot);

    savingDeferred.resolve({ ...mockFileBaseline, content: "Old draft" });
    await savingDeferred.promise;
    await waitForIdle(domRoot);

    expect(getEditorValue(domRoot)).toBe("Old draft");
    expect(domRoot.textContent).toContain("Unsaved changes");
  });

  it.each(["success", "failure"])(
    "preserves newer edits after returning to a pending save: %s",
    async (saveOutcome) => {
      const savingDeferred = createDeferred<typeof mockFileBaseline>();
      const requestMock = createQueuedReplies(
        {},
        savingDeferred.promise,
        { agentId: "other", content: "Other instructions" },
        { content: saveOutcome === "success" ? mockFileBaseline.content : "Second edit", hash: "hash-3" },
      );

      const { element: domRoot, selection } = await mountLoadedHarness(requestMock);
      expect(getEditorValue(domRoot)).toBe(mockFileBaseline.content);

      await setEditorContent(domRoot, "First edit");
      findButtonByText(domRoot, "Save").click();
      await expectPendingSaveState(domRoot, requestMock);

      selection.set("other");
      await waitForEditorValue(domRoot, "Other instructions");

      selection.set("main");
      await waitForEditorValue(domRoot, "First edit");

      await setEditorContent(domRoot, "Second edit");
      if (saveOutcome === "success") {
        savingDeferred.resolve({ ...mockFileBaseline, content: "First edit", hash: "hash-2" });
        await savingDeferred.promise;
        flush();
      } else {
        savingDeferred.reject(new Error("Save rejected after returning"));
        await waitForSolid(() => expect(getAlertElement(domRoot)?.textContent).toContain("Save rejected"));
      }

      expect(getEditorValue(domRoot)).toBe("Second edit");
      expect(domRoot.textContent).toContain("Unsaved changes");
      expect(findButtonByText(domRoot, "Save").disabled).toBe(false);

      if (saveOutcome === "success") {
        await setEditorContent(domRoot, mockFileBaseline.content);
        expect(findButtonByText(domRoot, "Save").disabled).toBe(false);
      }

      findButtonByText(domRoot, "Save").click();
      assertSaveRequest(
        requestMock,
        saveOutcome === "success" ? mockFileBaseline.content : "Second edit",
        saveOutcome === "success" ? "hash-2" : mockFileBaseline.hash,
      );
      await waitForSolid(() => expect(domRoot.textContent).toContain("Saved"));
    },
  );

  it("rejects a response for a different profile rather than enabling a save", async () => {
    const requestMock = vi.fn().mockResolvedValue({ ...mockFileBaseline, profileId: "someone-else" });
    const { element: domRoot } = await mountLoadedHarness(requestMock);
    expect(getTextarea(domRoot)).toBeNull();
    expect(findButtonByText(domRoot, "Save").disabled).toBe(true);
    expect(getAlertElement(domRoot)?.textContent).toContain("does not match");
  });

  it("clears a prior profile read error while the replacement read is pending", async () => {
    const { element: domRoot, emit } = await mountLoadedHarness(createQueuedReplies(new Error("Previous profile read failed")));
    expect(getAlertElement(domRoot)?.textContent).toContain("Previous profile");

    const replacementDeferred = createDeferred<PersonalFileType>();
    emit({
      selfUser: { id: "profile-2" },
      client: createTestGatewayClient(vi.fn().mockReturnValue(replacementDeferred.promise)),
    });

    await waitForSolid(() => {
      expect(getAlertElement(domRoot)).toBeNull();
      expect(getBusyElement(domRoot)).not.toBeNull();
    });

    replacementDeferred.resolve({ ...mockFileBaseline, profileId: "profile-2", content: "Current profile instructions" });
    await waitForIdle(domRoot);
    expect(getEditorValue(domRoot)).toBe("Current profile instructions");
  });

  it("retains drafts privately while offline and restores them only for the same profile", async () => {
    const requestMock = vi.fn().mockResolvedValue(mockFileBaseline);
    const { element: domRoot, emit } = await mountLoadedHarness(requestMock);

    await setEditorContent(domRoot, "Keep my unsaved instructions");
    emit({ phase: "offline", selfUser: null });
    await waitForIdle(domRoot);
    expect(getTextarea(domRoot)).toBeNull();

    emit({ phase: "connected", selfUser: null });
    await waitForIdle(domRoot);
    expect(getTextarea(domRoot)).toBeNull();
    expect(requestMock).toHaveBeenCalledTimes(1);

    emit({ phase: "connected", selfUser: { id: "profile-1" } });
    await waitForIdle(domRoot);
    expect(getEditorValue(domRoot)).toBe("Keep my unsaved instructions");
    expect(requestMock).toHaveBeenCalledTimes(1);

    emit({ phase: "offline", selfUser: null });
    emit({ phase: "connected", selfUser: null });
    await waitForIdle(domRoot);
    expect(getTextarea(domRoot)).toBeNull();

    emit({
      client: createClientMockForFile({ profileId: "profile-2", content: "Other person" }),
      selfUser: { id: "profile-2" },
    });
    await waitForIdle(domRoot);
    expect(getEditorValue(domRoot)).toBe("Other person");
  });
});
