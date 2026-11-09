import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { i18n } from "../../../../i18n/index.ts";
import { getRenderedModalDialog } from "../../../../test-helpers/modal-dialog.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import "../../../../styles.css";
import "../../../../styles/settings.css";
import "../../../../styles/agents.css";
import "../../../../styles/sidebar-markdown.css";
import { createAgentViewTestProps } from "../../../../pages/agents/agents-view.test-helpers.ts";
import { AgentFiles } from "../AgentFilesPanelComponent.tsx";
import { createAgentFileEditors } from "./AgentFileStateTestHelpers.ts";

const isBrowserExecutionEnvironment = "__vitest_browser__" in globalThis;
let testRootContainer: HTMLDivElement;

type AgentFilesParameters = Parameters<typeof AgentFiles>[0] &
  Pick<
    ReturnType<Parameters<typeof AgentFiles>[0]["readData"]>,
    | "agentFilesList"
    | "agentFileActive"
    | "agentFileEditors"
    | "agentFilesLoading"
    | "agentFileRead"
    | "agentFileOutcome"
    | "agentFileSaving"
    | "agentFileConflict"
  >;

let activeSolidMountHandle: ReturnType<typeof mountSolid<Parameters<typeof AgentFiles>[0]>> | undefined;
let tooltipHostElement: HTMLElement;
let originalScreenViewport: { width: number; height: number };

beforeEach(() => {
  activeSolidMountHandle = undefined;
  originalScreenViewport = { width: window.innerWidth, height: window.innerHeight };
  testRootContainer = document.createElement("div");
  testRootContainer.className = "settings-page";
  tooltipHostElement = document.createElement("zavorth-tooltip-provider");
  tooltipHostElement.append(testRootContainer);
  document.body.append(tooltipHostElement);
});

afterEach(async () => {
  activeSolidMountHandle?.dispose();
  tooltipHostElement.remove();
  await i18n.setLocale("en");
  if (isBrowserExecutionEnvironment) {
    const { page } = await import("vitest/browser");
    await page.viewport(originalScreenViewport.width, originalScreenViewport.height);
  }
});

function monitorOverlayTransition(
  modalDialog: HTMLElement,
  transitionEvent: "overlay-after-show" | "overlay-after-hide",
): Promise<void> {
  return new Promise((signalCompletion) => {
    const handleTransitionEnd = (incomingEvent: Event) => {
      if (incomingEvent.target !== modalDialog) {
        return;
      }
      modalDialog.removeEventListener(transitionEvent, handleTransitionEnd);
      setTimeout(signalCompletion, 0);
    };
    modalDialog.addEventListener(transitionEvent, handleTransitionEnd);
  });
}

function findRequiredButton(cssSelector: string): HTMLButtonElement {
  const matchingButton = testRootContainer.querySelector<HTMLButtonElement>(cssSelector);
  if (!matchingButton) {
    throw new Error(`Missing required preview action button: ${cssSelector}`);
  }
  return matchingButton;
}

function renderFilePreviewSession(
  draftTextPayload: string,
  onDraftAltered: (_docName: string, _updatedContent: string) => void = () => {},
  configurationOverrides: Partial<AgentFilesParameters> = {},
) {
  const mergedComponentProps: AgentFilesParameters = {
    readData() {
      return { ...createAgentViewTestProps().readData(), ...this };
    },
    presentationRetired: createAgentViewTestProps().presentationRetired,
    agentId: "main",
    listRead: null,
    agentFilesList: {
      agentId: "main",
      workspace: "/synthetic/workspace",
      files: [{ name: "AGENTS.md", path: "/synthetic/workspace/AGENTS.md", missing: false }],
    },
    agentFilesLoading: false,
    agentFileRead: null,
    agentFileOutcome: null,
    agentFileActive: "AGENTS.md",
    agentFileSaving: false,
    agentFileConflict: null,
    canWrite: true,
    onLoadFiles: () => undefined,
    onSelectFile: () => undefined,
    onFileDraftChange: (fileName, alteredText) => {
      onDraftAltered(fileName, alteredText);
      renderFilePreviewSession(alteredText, onDraftAltered, configurationOverrides);
    },
    onFileReset: () => undefined,
    onFileSave: () => undefined,
    onFileReload: () => undefined,
    onFileOverwrite: () => undefined,
    ...configurationOverrides,
    agentFileEditors: {
      "AGENTS.md": {
        content: "Saved instructions",
        draft: draftTextPayload,
        ...configurationOverrides.agentFileEditors?.["AGENTS.md"],
      },
    },
  };

  if (activeSolidMountHandle) {
    activeSolidMountHandle.update(mergedComponentProps);
  } else {
    activeSolidMountHandle = mountSolid(AgentFiles, mergedComponentProps, testRootContainer);
  }
}

describe.runIf(isBrowserExecutionEnvironment)("Agent File Preview Interactive Modal", () => {
  it.each([
    [false, null, "Saved", "Update time unknown"],
    [true, null, "Will create on save", "Not created yet"],
    [true, "AGENTS.md", "Live draft", "Update time unknown"],
    [true, "SOUL.md", "Will create on save", "Not created yet"],
  ] as const)(
    "opens a sanitized document with current metadata (missing %s, conflict %s)",
    async (isFileMissing, conflictFileKey, expectedBadgeText, expectedTimestampNotice) => {
      const { userEvent } = await import("vitest/browser");
      const sampleMarkdownDocument =
        "# User Profile\n\nHello world\n\n```ts\nconst answer = 42;\n```\n\n<script>alert(1)</script>\n\n![Remote](https://example.invalid/image.png)";

      renderFilePreviewSession(sampleMarkdownDocument, undefined, {
        agentFilesList: {
          agentId: "main",
          workspace: "/synthetic/workspace",
          files: [{ name: "AGENTS.md", path: "/synthetic/workspace/AGENTS.md", missing: isFileMissing }],
        },
        agentFileEditors: createAgentFileEditors({
          content: { "AGENTS.md": sampleMarkdownDocument },
        }),
        agentFileConflict: conflictFileKey,
      });

      const { modal } = await getRenderedModalDialog(testRootContainer);
      const modalShownPromise = monitorOverlayTransition(modal, "overlay-after-show");
      await userEvent.click(findRequiredButton(".agent-file-header .agent-file-actions button"));
      await modalShownPromise;

      expect(testRootContainer.querySelector(".md-preview-dialog__path")).toBeNull();
      expect(testRootContainer.querySelector(".md-preview-dialog__chip")?.textContent?.trim()).toBe(expectedBadgeText);
      expect(testRootContainer.querySelector(".md-preview-dialog__meta")?.textContent).toContain(expectedTimestampNotice);

      const markdownReaderHost = testRootContainer.querySelector(".md-preview-dialog__reader")!;
      expect(markdownReaderHost.querySelector("img")?.getAttribute("src")).toBe("https://example.invalid/image.png");
      expect(markdownReaderHost.querySelector("pre code")?.textContent).toBe("const answer = 42;\n");
      expect(markdownReaderHost.querySelector(".code-block-copy, script")).toBeNull();

      const previewActionButtons = Array.from(
        testRootContainer.querySelectorAll<HTMLButtonElement>(".md-preview-dialog__actions button"),
      );
      expect(previewActionButtons.map((btn) => btn.getAttribute("aria-label"))).toEqual([
        "Expand preview",
        "Close preview",
      ]);

      const dialogFooter = testRootContainer.querySelector("zavorth-modal-actions.md-preview-dialog__footer");
      expect(dialogFooter?.parentElement?.lastElementChild).toBe(dialogFooter);
      expect(dialogFooter?.querySelector("button")?.textContent?.trim()).toBe("Edit file");

      const modalHiddenPromise = monitorOverlayTransition(modal, "overlay-after-hide");
      await userEvent.keyboard("{Escape}");
      await modalHiddenPromise;
    },
  );

  it.each(["edit", "close"] as const)(
    "returns focus to the intended owner after %s and retained reopen",
    async (dismissalMode) => {
      const { userEvent } = await import("vitest/browser");
      const trackedModifications: string[] = [];
      let anticipatedDraftContent = "Unsaved file preview draft\n\n".repeat(80);

      renderFilePreviewSession(anticipatedDraftContent, (_name, updatedText) => trackedModifications.push(updatedText));
      const sourceTextarea = testRootContainer.querySelector<HTMLTextAreaElement>(".agent-file-textarea");
      if (!sourceTextarea) {
        throw new Error("Missing agent file editor");
      }
      const previewButton = findRequiredButton(".agent-file-header .agent-file-actions button");
      const { modal, dialog } = await getRenderedModalDialog(testRootContainer);
      expect(dialog.open).toBe(false);
      expect(sourceTextarea.value).toBe(anticipatedDraftContent);

      let offscreenMutationCount = 0;
      const mutationObserver = new MutationObserver((records) => {
        if (!modal.open) {
          offscreenMutationCount += records.length;
        }
      });
      mutationObserver.observe(modal, { childList: true, subtree: true, characterData: true });

      for (let iterationIndex = 0; iterationIndex < 2; iterationIndex += 1) {
        sourceTextarea.setSelectionRange(sourceTextarea.value.length, sourceTextarea.value.length);
        previewButton.focus();

        const dialogShownPromise = monitorOverlayTransition(modal, "overlay-after-show");
        await userEvent.keyboard("{Enter}");
        await dialogShownPromise;
        expect(dialog.open).toBe(true);

        expect(
          testRootContainer
            .querySelector(".md-preview-dialog__reader")
            ?.textContent?.replace(/\s+/g, " ")
            .trim(),
        ).toBe(anticipatedDraftContent.replace(/\s+/g, " ").trim());

        const modalSurfacePanel = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__panel")!;
        const modalScrollableBody = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__body")!;
        const dialogGeometry = dialog.getBoundingClientRect();

        expect(modalSurfacePanel.getBoundingClientRect().top).toBeGreaterThanOrEqual(dialogGeometry.top - 1);
        expect(modalSurfacePanel.getBoundingClientRect().bottom).toBeLessThanOrEqual(dialogGeometry.bottom + 1);
        expect(modalScrollableBody.clientHeight).toBeGreaterThan(0);
        expect(modalScrollableBody.scrollHeight).toBeGreaterThan(modalScrollableBody.clientHeight);

        const expandButton = findRequiredButton(".md-preview-expand-btn");
        expect(expandButton.getAttribute("aria-pressed")).toBe("false");
        expect(modalSurfacePanel.classList.contains("fullscreen")).toBe(false);

        await userEvent.click(expandButton);
        expect(expandButton.getAttribute("aria-pressed")).toBe("true");
        expect(expandButton.getAttribute("aria-label")).toBe("Collapse preview");
        expect(modalSurfacePanel.classList.contains("fullscreen")).toBe(true);
        expect(modal.classList.contains("fullscreen")).toBe(true);

        const dialogClosedPromise = monitorOverlayTransition(modal, "overlay-after-hide");
        await userEvent.click(
          findRequiredButton(
            dismissalMode === "edit" ? '[aria-label="Edit file"]' : '[aria-label="Close preview"]',
          ),
        );
        await dialogClosedPromise;
        expect(dialog.open).toBe(false);
        expect(modal.isConnected).toBe(true);

        if (dismissalMode === "edit") {
          await userEvent.keyboard("-continued");
          anticipatedDraftContent += "-continued";
          expect(sourceTextarea.value).toBe(anticipatedDraftContent);
          expect(trackedModifications.at(-1)).toBe(anticipatedDraftContent);
          expect(document.activeElement).toBe(sourceTextarea);
          expect(offscreenMutationCount).toBe(0);
        } else {
          expect(document.activeElement).toBe(previewButton);
          expect(sourceTextarea.value).toBe(anticipatedDraftContent);
          expect(trackedModifications).toEqual([]);
        }
      }
      mutationObserver.disconnect();
    },
  );

  it.each([
    [320, "ru"],
    [390, "en"],
    [1440, "en"],
  ] as const)(
    "keeps actions aligned and shows metadata by priority in each preview mode at %ipx (%s)",
    async (layoutViewportWidth, targetLanguageLocale) => {
      const { page, userEvent } = await import("vitest/browser");
      await page.viewport(layoutViewportWidth, 900);
      await i18n.setLocale(targetLanguageLocale);
      testRootContainer.classList.add("shell--settings");

      renderFilePreviewSession(
        "# Workspace operating instructions\n\n" + "Readable document content.\n\n".repeat(80),
      );

      const previewTriggerButton = findRequiredButton(".agent-file-header .agent-file-actions button");
      const { modal, dialog } = await getRenderedModalDialog(testRootContainer);
      const overlayDisplayPromise = monitorOverlayTransition(modal, "overlay-after-show");
      await userEvent.click(previewTriggerButton);
      await overlayDisplayPromise;
      expect(dialog.open).toBe(true);

      const documentIdentityHeader = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__title")!;
      const headerActionButtonsCluster = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__actions")!;
      const metadataContainer = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__meta")!;
      const primaryEssentialPills = metadataContainer.querySelectorAll<HTMLDivElement>('[data-priority="essential"]');
      const secondarySupplementaryPills = metadataContainer.querySelectorAll<HTMLElement>('[data-priority="secondary"]');

      expect(primaryEssentialPills).toHaveLength(3);
      expect(secondarySupplementaryPills).toHaveLength(3);

      const contentScrollContainer = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__body")!;
      const originalLeftInset = getComputedStyle(contentScrollContainer).paddingInlineStart;
      const modalBottomFooter = testRootContainer.querySelector<HTMLElement>(".md-preview-dialog__footer")!;
      const editDocumentButton = modalBottomFooter.querySelector<HTMLButtonElement>("button")!;

      for (const layoutPresentationMode of ["normal", "fullscreen", "return"]) {
        if (layoutPresentationMode !== "normal") {
          await userEvent.click(findRequiredButton(".md-preview-expand-btn"));
        }
        await expect.poll(() => documentIdentityHeader.getBoundingClientRect().width).toBeGreaterThan(1);
        const headerRect = documentIdentityHeader.getBoundingClientRect();
        const actionsRect = headerActionButtonsCluster.getBoundingClientRect();

        expect(headerRect.right).toBeLessThanOrEqual(actionsRect.left);
        expect(actionsRect.top).toBeLessThan(headerRect.bottom);
        expect(actionsRect.bottom).toBeGreaterThan(headerRect.top);
        expect(actionsRect.right).toBeLessThanOrEqual(dialog.getBoundingClientRect().right);

        for (const chipElement of primaryEssentialPills) {
          await expect.element(chipElement).toBeVisible();
        }
        for (const metaElement of secondarySupplementaryPills) {
          if (layoutViewportWidth <= 400) {
            await expect.element(metaElement).not.toBeVisible();
          } else {
            await expect.element(metaElement).toBeVisible();
          }
        }

        expect(getComputedStyle(contentScrollContainer).paddingInlineStart).toBe(originalLeftInset);
        const footerOffsetTop = modalBottomFooter.getBoundingClientRect().top;
        expect(footerOffsetTop).toBeGreaterThanOrEqual(contentScrollContainer.getBoundingClientRect().bottom - 1);
        expect(editDocumentButton.getBoundingClientRect().right).toBeLessThanOrEqual(dialog.getBoundingClientRect().right);
        expect(modalBottomFooter.getBoundingClientRect().bottom).toBeLessThanOrEqual(dialog.getBoundingClientRect().bottom + 1);

        await expect.element(editDocumentButton).toBeVisible();
        contentScrollContainer.scrollTop = contentScrollContainer.scrollHeight;
        expect(modalBottomFooter.getBoundingClientRect().top).toBe(footerOffsetTop);
        expect(contentScrollContainer.scrollTop).toBeGreaterThan(0);
        contentScrollContainer.scrollTop = 0;
      }

      if (layoutViewportWidth <= 400) {
        await page.viewport(1440, 900);
        for (const metaElement of secondarySupplementaryPills) {
          await expect.element(metaElement).toBeVisible();
        }
      }

      const overlayDismissedPromise = monitorOverlayTransition(modal, "overlay-after-hide");
      await userEvent.keyboard("{Escape}");
      await overlayDismissedPromise;
      expect(dialog.open).toBe(false);
      expect(document.activeElement).toBe(previewTriggerButton);
    },
  );
});
