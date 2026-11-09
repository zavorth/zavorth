import type { JSX } from "@solidjs/web";
import {
  action,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  For,
  isPending,
  latest,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import type { AgentFileEntry } from "../../../api/types.ts";
import type { ZavorthModalDialog } from "../../../components/modal-dialog.tsx";
import { HubTabs } from "../../../components/solid/hub-tabs.tsx";
import { Icon } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { MarkdownHtml } from "../../../components/solid/markdown-html.tsx";
import { RefreshButton } from "../../../components/solid/refresh-button.tsx";
import "../../../components/modal-dialog.tsx";
import { SettingsEmpty, SettingsSection } from "../../../components/solid/settings-ui.tsx";
import "../../../components/tooltip.ts";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { formatBytes } from "../../../lib/agents/display.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { formatRelativeTimestamp } from "../../../lib/format.ts";
import { pathDisplayName } from "../../../lib/path-display.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import type { AgentsPageView } from "../../../pages/agents/agents-page-state.ts";
import { AgentPanelAction } from "../../../pages/agents/panel-ui.tsx";
import { AgentReadNotice, createAgentReadPending } from "../../../pages/agents/read-status.tsx";
import { AgentFilePreview } from "./AgentFilePreviewComponent.tsx";
import type { AgentFileOutcome } from "./AgentFilesContracts.ts";
import { hasAgentFileContent, isAgentFileDirty } from "./AgentFilesService.ts";

registerEnglishCatalog(registerSettingsEnglish);

function AgentFileStatusBoundary(props: {
  request: Promise<AgentFileOutcome> | null;
  fallback: (errorMessage: string) => JSX.Element;
  children: JSX.Element;
}) {
  return (
    <For each={props.request ? [props.request] : []} fallback={props.children}>
      {(targetRequest) => (
        <Errored fallback={(err) => props.fallback(formatUiError(err()))}>
          <Loading>
            <AgentFileCompletionBoundary request={targetRequest}>
              {props.children}
            </AgentFileCompletionBoundary>
          </Loading>
        </Errored>
      )}
    </For>
  );
}

function AgentFileCompletionBoundary(props: {
  request: Promise<AgentFileOutcome>;
  children: JSX.Element;
}) {
  const settledCompletion = createMemo(async () => {
    const outcomeResult = await props.request;
    if (outcomeResult.error !== undefined) {
      throw new Error(outcomeResult.error);
    }
    return null;
  });
  return (
    <>
      {settledCompletion()}
      {props.children}
    </>
  );
}

function resolveWorkspacePathRelative(pathFragment: string, rootWorkspace: string | null | undefined): string {
  const cleanPath = pathFragment.trim();
  const cleanWorkspace = rootWorkspace?.trim();
  if (!cleanPath) {
    return "";
  }
  if (cleanWorkspace && cleanPath === cleanWorkspace) {
    return ".";
  }
  if (cleanWorkspace && cleanPath.startsWith(`${cleanWorkspace}/`)) {
    return cleanPath.slice(cleanWorkspace.length + 1) || ".";
  }
  return pathDisplayName(cleanPath);
}

function generateCleanDomIdentifier(rawName: string): string {
  const sanitized = rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return sanitized.replace(/^-+|-+$/g, "") || "preview";
}

function createPreviewChipElement(chipContent: string, isSecondaryPriority = false) {
  return (
    <span
      class="md-preview-dialog__chip"
      data-priority={isSecondaryPriority ? "secondary" : "essential"}
    >
      {chipContent}
    </span>
  );
}

export function AgentFilesPanelComponent(
  props: AgentsPageView["agentFiles"] &
    Pick<AgentsPageView, "readData" | "presentationRetired"> & {
      agentId: string;
      canWrite: boolean;
    },
) {
  const isInventoryReadPending = createAgentReadPending(() => props.listRead);
  const activeContentRequestMemo = createMemo(
    () => ({ request: props.readData().agentFileRead }),
    { equals: (prev, curr) => prev.request === curr.request },
  );
  const memoizedContentRead = createMemo(
    () => activeContentRequestMemo().request ?? undefined,
    { loadingValue: undefined },
  );

  const isOperationLoading = () =>
    props.readData().agentFilesLoading ||
    isInventoryReadPending() ||
    (props.readData().agentFileRead !== null &&
      (isPending(memoizedContentRead) || latest(memoizedContentRead) === undefined));

  const [optimisticSavingActive, setOptimisticSaving] = createOptimistic(false);
  const isSavingFile = () => optimisticSavingActive() || props.readData().agentFileSaving;

  const savingOperationAction = action(function* (
    completionPromise: Promise<boolean>,
    lifecycleRetiredPromise: Promise<void>,
  ) {
    setOptimisticSaving(true);
    yield Promise.race([completionPromise, lifecycleRetiredPromise]);
  });

  const triggerSaveOperation = (targetName: string, overwriteCollision = false) => {
    const retirementCancellation = props.presentationRetired();
    const taskPromise = overwriteCollision
      ? props.onFileOverwrite(targetName)
      : props.onFileSave(targetName);
    if (taskPromise) {
      onSettled(() => {
        void savingOperationAction(taskPromise, retirementCancellation);
      });
    }
  };

  const currentFilesList = () =>
    props.readData().agentFilesList?.agentId === props.agentId
      ? props.readData().agentFilesList
      : null;

  const declaredFilesCollection = () => currentFilesList()?.files ?? [];
  const currentActiveFileName = createMemo(() => props.readData().agentFileActive ?? null);

  const isMissingFileCreatable = (fileEntry: AgentFileEntry) =>
    fileEntry.missing && fileEntry.expectedAbsent === true && fileEntry.name !== currentActiveFileName();

  const primaryTabFiles = createMemo(() =>
    declaredFilesCollection().filter((entry) => !isMissingFileCreatable(entry)),
  );
  const secondaryCreatableFiles = createMemo(() =>
    declaredFilesCollection().filter(isMissingFileCreatable),
  );

  const selectedFileEntry = createMemo(
    () => {
      const activeName = currentActiveFileName();
      return activeName
        ? declaredFilesCollection().find((entry) => entry.name === activeName) ?? null
        : null;
    },
    { equals: false },
  );

  const activeConflictIdentifier = createMemo(() => {
    const activeName = currentActiveFileName();
    return activeName && props.readData().agentFileConflict === activeName ? activeName : null;
  });

  const shouldShowMissingNotice = () =>
    selectedFileEntry()?.missing && !activeConflictIdentifier();

  const doesFileHaveActiveContent = createMemo(() => {
    const activeName = currentActiveFileName();
    return activeName ? hasAgentFileContent(props.readData(), activeName) : false;
  });

  const activeEditorDescriptor = () => {
    const activeName = currentActiveFileName();
    return activeName ? props.readData().agentFileEditors[activeName] : undefined;
  };

  const hasPersistedBase = () => {
    const editor = activeEditorDescriptor();
    return Boolean(editor && Object.hasOwn(editor, "content"));
  };

  const persistedBaseContent = () => activeEditorDescriptor()?.content ?? "";
  const workingDraftContent = createMemo(
    () => activeEditorDescriptor()?.draft ?? persistedBaseContent(),
  );
  const isDocumentUncommitted = createMemo(() => isAgentFileDirty(activeEditorDescriptor()));

  return (
    <>
      <Show
        when={activeConflictIdentifier()}
        fallback={
          <AgentFileStatusBoundary
            request={props.readData().agentFileOutcome}
            fallback={(errorNotice) => (
              <InlineAlert tone="danger" role="alert">
                {errorNotice}
              </InlineAlert>
            )}
          >
            <AgentReadNotice request={props.listRead} />
          </AgentFileStatusBoundary>
        }
      >
        {(conflictDocName) => (
          <InlineAlert tone="danger" role="alert">
            <AgentFileStatusBoundary
              request={props.readData().agentFileOutcome}
              fallback={(notice) => <span>{notice}</span>}
            >
              <span>{t("agents.files.conflictHint")}</span>
            </AgentFileStatusBoundary>
            <div class="agent-file-actions">
              <button
                class="btn btn--sm"
                type="button"
                disabled={isOperationLoading() || isSavingFile()}
                onClick={() => void props.onFileReload(conflictDocName())}
              >
                {t("common.reload")}
              </button>
              <button
                class="btn btn--sm"
                type="button"
                disabled={isOperationLoading() || isSavingFile() || !props.canWrite}
                onClick={() => triggerSaveOperation(conflictDocName(), true)}
              >
                {t("agents.files.overwrite")}
              </button>
            </div>
          </InlineAlert>
        )}
      </Show>

      <SettingsSection
        title={t("agents.files.coreFilesTitle")}
        description={
          currentFilesList() ? (
            <>
              {t("agents.files.coreFilesSubtitle")} {t("agents.files.workspace")}:
              <code>{currentFilesList()?.workspace}</code>
            </>
          ) : (
            t("agents.files.coreFilesSubtitle")
          )
        }
        actions={
          <RefreshButton
            label={t("common.refresh")}
            busy={isOperationLoading()}
            onClick={() => props.onLoadFiles(props.agentId)}
          />
        }
      >
        {!currentFilesList() ? (
          <SettingsEmpty message={t("agents.files.loadHint")} />
        ) : declaredFilesCollection().length === 0 ? (
          <SettingsEmpty message={t("agents.files.empty")} />
        ) : (
          <div class="agents-panel-body">
            <div class="agent-file-tabs">
              <HubTabs
                {...{
                  id: "agent-files",
                  active: currentActiveFileName(),
                  tabs: primaryTabFiles().map((fileEntry) => ({
                    value: fileEntry.name,
                    label: fileEntry.name.replace(/\.md$/i, ""),
                    badge:
                      fileEntry.missing &&
                      fileEntry.expectedAbsent !== true &&
                      fileEntry.name !== activeConflictIdentifier()
                        ? t("agents.files.missing")
                        : undefined,
                    disabled: isOperationLoading(),
                  })),
                  ariaLabel: t("agents.files.coreFilesTitle"),
                  panelId: "agent-file-panel",
                  variant: "sub",
                  onSelect: (fileName) => void props.onSelectFile(fileName),
                }}
              />
              {secondaryCreatableFiles().length === 0 ? undefined : (
                <select
                  class="agent-tab-add"
                  aria-label={t("agents.files.addFile")}
                  value={""}
                  disabled={isOperationLoading()}
                  onChange={(changeEvent) => {
                    const selectElement = changeEvent.currentTarget;
                    const selectedName = selectElement.value;
                    selectElement.value = "";
                    if (selectedName) {
                      void props.onSelectFile(selectedName);
                    }
                  }}
                >
                  <option value="">{t("agents.files.addFile")}</option>
                  <For each={secondaryCreatableFiles()} keyed={(file) => file.name}>
                    {(fileItem) => (
                      <option value={fileItem().name}>
                        {fileItem().name.replace(/\.md$/i, "")}
                      </option>
                    )}
                  </For>
                </select>
              )}
            </div>

            <div
              id="agent-file-panel"
              role="tabpanel"
              aria-labelledby={
                currentActiveFileName() ? `agent-files-tab-${currentActiveFileName()}` : undefined
              }
            >
              <Show
                when={selectedFileEntry()}
                fallback={<SettingsEmpty message={t("agents.files.selectFile")} />}
              >
                {(activeEntryRecord) => {
                  let previewModalDialog: ZavorthModalDialog | undefined;
                  let editorTextareaElement: HTMLTextAreaElement | undefined;
                  const [isFullscreenView, setFullscreenView] = createSignal(false);
                  const computeFullscreenLabel = () =>
                    t(
                      isFullscreenView()
                        ? "agents.files.collapsePreview"
                        : "agents.files.expandPreview",
                    );

                  const dismissPreviewModal = (restoreFocusToEditor = false) => {
                    if (restoreFocusToEditor) {
                      previewModalDialog?.setReturnFocusTarget(editorTextareaElement ?? null);
                    }
                    previewModalDialog?.hide();
                    setFullscreenView(false);
                  };

                  return (
                    <>
                      <div class="agent-file-header">
                        <div>
                          <div class="agent-file-sub mono">{activeEntryRecord().path}</div>
                        </div>
                        <div class="agent-file-actions">
                          <button
                            class="btn btn--sm"
                            disabled={!doesFileHaveActiveContent()}
                            onClick={() => previewModalDialog?.show()}
                          >
                            <Icon name="eye" /> {t("agents.files.preview")}
                          </button>
                          <AgentPanelAction
                            label={t("common.reset")}
                            disabled={!props.canWrite || !hasPersistedBase() || !isDocumentUncommitted()}
                            onClick={() => props.onFileReset(activeEntryRecord().name)}
                          />
                          <button
                            class="btn btn--sm primary"
                            disabled={
                              !props.canWrite ||
                              !doesFileHaveActiveContent() ||
                              isSavingFile() ||
                              !isDocumentUncommitted()
                            }
                            onClick={() => triggerSaveOperation(activeEntryRecord().name)}
                          >
                            {isSavingFile() ? t("common.saving") : t("common.save")}
                          </button>
                        </div>
                      </div>

                      {shouldShowMissingNotice() ? (
                        <InlineAlert tone="info">
                          {activeEntryRecord().expectedAbsent === true
                            ? t("agents.files.createHint")
                            : t("agents.files.missingHint")}
                        </InlineAlert>
                      ) : undefined}

                      <label class="field agent-file-field">
                        <span>{t("agents.files.content")}</span>
                        <textarea
                          ref={(textareaRef) => (editorTextareaElement = textareaRef)}
                          class="agent-file-textarea"
                          disabled={!props.canWrite || !doesFileHaveActiveContent()}
                          placeholder={
                            doesFileHaveActiveContent()
                              ? undefined
                              : isOperationLoading()
                                ? t("common.loading")
                                : t("agents.files.loadHint")
                          }
                          value={workingDraftContent()}
                          onInput={(inputEvent) =>
                            props.onFileDraftChange(
                              activeEntryRecord().name,
                              inputEvent.currentTarget.value,
                            )
                          }
                        />
                      </label>

                      <zavorth-modal-dialog
                        ref={(modalRef) => (previewModalDialog = modalRef)}
                        class={["agent-file-preview", { fullscreen: isFullscreenView() }]}
                        manual
                        label={activeEntryRecord().name}
                        style={{ "--zavorth-modal-width": "min(1040px, calc(100vw - 32px))" }}
                        onModal-cancel={() => setFullscreenView(false)}
                      >
                        <AgentFilePreview
                          scope={[
                            props.agentId,
                            activeEntryRecord().name,
                            doesFileHaveActiveContent(),
                          ]}
                          snapshot={() => {
                            const markdownText = workingDraftContent();
                            const formattedByteSize = formatBytes(
                              new TextEncoder().encode(workingDraftContent()).length,
                            );
                            const trimmedPayload = workingDraftContent().trim();
                            const calculatedWordCount = trimmedPayload
                              ? trimmedPayload.split(/\s+/).length
                              : 0;
                            const totalLineCount =
                              workingDraftContent().length === 0
                                ? 0
                                : workingDraftContent().split(/\r?\n/).length;
                            const estimatedReadingTime =
                              calculatedWordCount <= 0
                                ? t("agents.files.emptyDraft")
                                : t("agents.files.minRead", {
                                    count: String(
                                      Math.max(1, Math.round(calculatedWordCount / 220)),
                                    ),
                                  });
                            const relativeWorkspaceLabel = resolveWorkspacePathRelative(
                              activeEntryRecord().path,
                              currentFilesList()?.workspace,
                            );
                            const modalTitleId = `agent-file-preview-title-${generateCleanDomIdentifier(
                              activeEntryRecord().name,
                            )}`;
                            const resolvedStatusBadge = shouldShowMissingNotice()
                              ? t("agents.files.willCreateOnSave")
                              : isDocumentUncommitted() || activeConflictIdentifier()
                                ? t("agents.files.liveDraftPreview")
                                : t("agents.files.savedPreview");
                            const updatedTimestampNotice = activeEntryRecord()?.updatedAtMs
                              ? t("agents.files.updated", {
                                  time: formatRelativeTimestamp(
                                    activeEntryRecord().updatedAtMs!,
                                  ),
                                })
                              : shouldShowMissingNotice()
                                ? t("agents.files.notCreatedYet")
                                : t("agents.files.updatedUnknown");

                            return {
                              markdownText,
                              formattedByteSize,
                              calculatedWordCount,
                              totalLineCount,
                              estimatedReadingTime,
                              relativeWorkspaceLabel,
                              modalTitleId,
                              resolvedStatusBadge,
                              updatedTimestampNotice,
                              entryTitle: activeEntryRecord().name,
                            };
                          }}
                        >
                          {(previewState) => (
                            <div
                              class={[
                                "zc-dialog md-preview-dialog__panel",
                                { fullscreen: isFullscreenView() },
                              ]}
                            >
                              <div class="zc-dialog__header md-preview-dialog__header">
                                <h2
                                  id={previewState().modalTitleId}
                                  class="zc-dialog__title md-preview-dialog__title"
                                  translate="no"
                                >
                                  {previewState().entryTitle}
                                </h2>
                                <div class="md-preview-dialog__actions">
                                  <zavorth-tooltip prop:content={computeFullscreenLabel()}>
                                    <button
                                      type="button"
                                      class={[
                                        "zc-icon-button zc-icon-button--28 zc-dialog__close md-preview-expand-btn",
                                        { "is-fullscreen": isFullscreenView() },
                                      ]}
                                      aria-label={computeFullscreenLabel()}
                                      aria-pressed={isFullscreenView() ? "true" : "false"}
                                      onClick={() => setFullscreenView((prev) => !prev)}
                                    >
                                      <span class="when-normal" aria-hidden="true">
                                        <Icon name="maximize" />
                                      </span>
                                      <span class="when-fullscreen" aria-hidden="true">
                                        <Icon name="minimize" />
                                      </span>
                                    </button>
                                  </zavorth-tooltip>
                                  <zavorth-tooltip prop:content={t("agents.files.closePreview")}>
                                    <button
                                      type="button"
                                      class="zc-icon-button zc-icon-button--28 zc-dialog__close"
                                      aria-label={t("agents.files.closePreview")}
                                      onClick={() => dismissPreviewModal()}
                                    >
                                      <span aria-hidden="true">
                                        <Icon name="x" />
                                      </span>
                                    </button>
                                  </zavorth-tooltip>
                                </div>
                                {previewState().relativeWorkspaceLabel !==
                                previewState().entryTitle ? (
                                  <div
                                    class="zc-dialog__description md-preview-dialog__path mono"
                                    translate="no"
                                  >
                                    {previewState().relativeWorkspaceLabel}
                                  </div>
                                ) : null}
                                <div class="md-preview-dialog__meta">
                                  {createPreviewChipElement(previewState().resolvedStatusBadge)}
                                  {createPreviewChipElement(previewState().estimatedReadingTime)}
                                  {createPreviewChipElement(
                                    t("agents.files.words", {
                                      count: String(previewState().calculatedWordCount),
                                    }),
                                    true,
                                  )}
                                  {createPreviewChipElement(
                                    `${previewState().totalLineCount} ${t("agents.files.lines")}`,
                                    true,
                                  )}
                                  {createPreviewChipElement(previewState().formattedByteSize)}
                                  {createPreviewChipElement(
                                    previewState().updatedTimestampNotice,
                                    true,
                                  )}
                                </div>
                              </div>
                              <div class="md-preview-dialog__body">
                                <MarkdownHtml
                                  as="article"
                                  class="md-preview-dialog__reader sidebar-markdown"
                                  markdown={previewState().markdownText}
                                  options={{ codeBlockChrome: "none", mode: "document" }}
                                />
                              </div>
                              <zavorth-modal-actions class="zc-dialog__footer md-preview-dialog__footer">
                                <button
                                  type="button"
                                  class="btn btn--sm"
                                  aria-label={t("agents.files.editFile")}
                                  onClick={() => dismissPreviewModal(true)}
                                >
                                  <Icon name="edit" /> {t("agents.files.editFile")}
                                </button>
                              </zavorth-modal-actions>
                            </div>
                          )}
                        </AgentFilePreview>
                      </zavorth-modal-dialog>
                    </>
                  );
                }}
              </Show>
            </div>
          </div>
        )}
      </SettingsSection>
    </>
  );
}

export const AgentFiles = AgentFilesPanelComponent;

