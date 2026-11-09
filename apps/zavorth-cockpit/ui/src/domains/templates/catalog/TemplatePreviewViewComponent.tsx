import { createMemo, createSignal, Errored, For, Loading, Show } from "solid-js";
import {
  FilePreviewDocument,
  filePreviewDocumentLink,
} from "../../../components/file-preview-document.tsx";
import { Icon, type IconName } from "../../../components/solid/icon.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { createPendingFocus } from "../../../lib/reactive/pending-focus.ts";
import { TemplateArtwork } from "./TemplateArtworkComponent.tsx";
import type { TemplatesCatalogViewProps } from "./TemplatesCatalogViewProps.ts";
import { TemplateAddFeedback } from "./TemplatesDetailViewComponent.tsx";
import "../../../styles/template-preview.css";
import { TemplateWorkspaceFiles } from "./TemplatesWorkspaceFilesComponent.tsx";

type PreviewCategory = "instructions" | "skills" | "integrations" | "automations";

const categoryNavigationMeta: Array<{ key: PreviewCategory; labelKey: string; icon: IconName }> = [
  { key: "instructions", labelKey: "workspaceFiles", icon: "fileText" },
  { key: "skills", labelKey: "skillsSection", icon: "book" },
  { key: "integrations", labelKey: "integrations", icon: "plug" },
  { key: "automations", labelKey: "automations", icon: "clock" },
];

export function TemplatePreviewView(props: { view: TemplatesCatalogViewProps }) {
  const [activeCategory, setActiveCategory] = createSignal<PreviewCategory | null>(null);
  const [activeEntityName, setActiveEntityName] = createSignal<string | null>(null);
  const [displayAllFiles, setDisplayAllFiles] = createSignal(false);

  const targetIdentity = () => props.view.detail ?? props.view.selected;
  const manifestContents = () => props.view.readDetail()?.contents;
  const listItemsByCategory = (catKey: PreviewCategory) => manifestContents()?.[catKey] ?? [];

  const activeCategoryTitle = () => {
    const meta = categoryNavigationMeta.find((c) => c.key === activeCategory());
    return meta ? t(`templatesCatalog.${meta.labelKey}`) : "";
  };

  const selectedItemDetail = createMemo(() => {
    const cat = activeCategory();
    return cat
      ? props.view.detail?.contents[cat].find((entry) => entry.name === activeEntityName())
      : undefined;
  });

  const headerTitle = () =>
    activeEntityName() ??
    (activeCategory()
      ? activeCategoryTitle()
      : (props.view.detail?.agentName ?? targetIdentity()?.displayName ?? t("templatesCatalog.review")));

  let headerHeadingElement: HTMLHeadingElement | undefined;
  let scrollContainerElement: HTMLDivElement | undefined;

  createPendingFocus(() => [activeCategory(), activeEntityName(), displayAllFiles()], {
    requested: (_current, prev) => Boolean(prev),
    focus: () => {
      scrollContainerElement?.scrollTo(0, 0);
      headerHeadingElement?.focus({ preventScroll: true });
    },
  });

  function navigateBackward() {
    if (activeEntityName()) {
      props.view.onClosePreview?.();
      setActiveEntityName(null);
    } else if (displayAllFiles()) {
      setDisplayAllFiles(false);
    } else {
      setActiveCategory(null);
    }
  }

  function inspectEntity(name: string) {
    setActiveEntityName(name);
    const cat = activeCategory();
    if (cat === "instructions" || cat === "skills") {
      props.view.onOpenPreview(cat === "instructions" ? "instruction" : "skill", name);
    }
  }

  const entityDescriptionText = () => {
    const item = selectedItemDetail();
    return item && "excerpt" in item ? item.excerpt : undefined;
  };

  const entityMetadataString = () => {
    const item = selectedItemDetail();
    if (!item) {
      return "";
    }
    if ("schedule" in item) {
      return `${item.schedule} · ${item.timezone}`;
    }
    if ("kind" in item) {
      const typeLabel = item.kind === "plugin" ? t("tabs.plugin") : t("tabs.mcp");
      return item.version ? `${typeLabel} · ${item.version}` : typeLabel;
    }
    return "";
  };

  return (
    <section class="template-preview">
      <header
        class={[
          "template-preview__header",
          { "template-preview__header--detail": Boolean(activeCategory()) },
        ]}
      >
        <Show
          when={activeCategory()}
          fallback={
            <span class="template-preview__art">
              <TemplateArtwork src={targetIdentity()?.iconUrl} />
            </span>
          }
        >
          <button
            type="button"
            class="btn btn--icon"
            aria-label={
              activeEntityName() || displayAllFiles()
                ? t("templatesCatalog.backToCategory", { category: activeCategoryTitle() })
                : t("templatesCatalog.backToTemplate")
            }
            onClick={navigateBackward}
          >
            <Icon name="arrowLeft" />
          </button>
        </Show>
        <div>
          <h2 ref={(el) => (headerHeadingElement = el)} tabindex={-1}>
            {headerTitle()}
          </h2>
          <Show when={!activeCategory()}>
            <Show when={targetIdentity()}>
              <p class="muted">
                {t("templatesCatalog.byCreator", { creator: `@${targetIdentity()!.ownerHandle}` })}
              </p>
            </Show>
            <p>{props.view.detail?.agentDescription ?? targetIdentity()?.summary}</p>
          </Show>
        </div>
        <button
          type="button"
          class="btn btn--icon"
          aria-label={t("common.close")}
          disabled={props.view.applying}
          onClick={() => props.view.onBack()}
        >
          <Icon name="x" />
        </button>
      </header>

      <div ref={(el) => (scrollContainerElement = el)} class="template-preview__body">
        <For each={[props.view.detailRequest ?? props.view.catalogRequest]}>
          {() => (
            <Errored
              fallback={(err) => (
                <InlineAlert tone="danger" role="alert">
                  {formatUiError(err())}
                  <button
                    type="button"
                    class="btn"
                    onClick={() =>
                      props.view.selected ? props.view.onRetryDetail() : props.view.onRetryCatalog()
                    }
                  >
                    {t("common.retry")}
                  </button>
                </InlineAlert>
              )}
            >
              <Loading
                fallback={
                  <p class="template-preview__loading" role="status">
                    {t("templatesCatalog.contentsLoading")}
                  </p>
                }
              >
                <Show when={props.view.readEntries().length === 0}>
                  <span />
                </Show>
                <Show when={manifestContents()}>
                  <Show
                    when={activeCategory()}
                    fallback={
                      <div class="template-preview__contents">
                        <For each={categoryNavigationMeta}>
                          {(catMeta) => (
                            <button
                              type="button"
                              class="template-preview__row"
                              onClick={() => setActiveCategory(catMeta.key)}
                            >
                              <Icon name={catMeta.icon} />
                              <span>
                                <strong>{t(`templatesCatalog.${catMeta.labelKey}`)}</strong>
                                <small>
                                  {listItemsByCategory(catMeta.key)
                                    .map((e) => e.name)
                                    .join(", ") || t("templatesCatalog.noneIncluded")}
                                </small>
                              </span>
                              <span class="template-preview__count">
                                {manifestContents()![catMeta.key].length}
                              </span>
                              <Icon name="chevronRight" />
                            </button>
                          )}
                        </For>
                      </div>
                    }
                  >
                    <Show
                      when={activeEntityName()}
                      fallback={
                        <Show
                          when={activeCategory() === "instructions" && !displayAllFiles()}
                          fallback={
                            <div class="template-preview__list">
                              <For
                                each={activeCategory() ? manifestContents()![activeCategory()!] : []}
                                fallback={<p class="muted">{t("templatesCatalog.noneIncluded")}</p>}
                              >
                                {(item) => (
                                  <button
                                    type="button"
                                    class="template-preview__row"
                                    onClick={() => inspectEntity(item.name)}
                                  >
                                    <span>
                                      <strong>{item.name}</strong>
                                      <small>
                                        {"excerpt" in item
                                          ? item.excerpt
                                          : "schedule" in item
                                            ? `${item.schedule} · ${item.timezone}`
                                            : "version" in item
                                              ? item.version
                                              : ""}
                                      </small>
                                    </span>
                                    <Icon name="chevronRight" />
                                  </button>
                                )}
                              </For>
                            </div>
                          }
                        >
                          <Show
                            when={manifestContents()!.instructions.length > 0}
                            fallback={<p class="muted">{t("templatesCatalog.noneIncluded")}</p>}
                          >
                            <TemplateWorkspaceFiles
                              files={manifestContents()!.instructions}
                              onOpen={(name) => (name ? inspectEntity(name) : setDisplayAllFiles(true))}
                            />
                          </Show>
                        </Show>
                      }
                    >
                      <div class="template-preview__detail">
                        <h3>{t("templatesCatalog.description")}</h3>
                        <p>{entityDescriptionText() || "—"}</p>
                        <h3>{t("templatesCatalog.content")}</h3>
                        <Show
                          when={props.view.preview}
                          fallback={<p>{entityMetadataString() || t("templatesCatalog.noneIncluded")}</p>}
                        >
                          <For each={[props.view.preview?.request]}>
                            {() => (
                              <Errored
                                fallback={(err) => (
                                  <InlineAlert tone="danger" role="alert">
                                    {formatUiError(err())}
                                    <button
                                      type="button"
                                      class="btn"
                                      onClick={() => inspectEntity(activeEntityName()!)}
                                    >
                                      {t("common.retry")}
                                    </button>
                                  </InlineAlert>
                                )}
                              >
                                <Loading fallback={<p role="status">{t("common.loading")}</p>}>
                                  {props.view.readPreview?.()}
                                  <FilePreviewDocument
                                    path={activeCategory() === "skills" ? "SKILL.md" : activeEntityName()!}
                                    content={props.view.preview?.content ?? ""}
                                    markdown
                                    onClick={(evt) => {
                                      const clickedPath = filePreviewDocumentLink(evt, activeEntityName()!);
                                      if (
                                        activeCategory() === "instructions" &&
                                        listItemsByCategory("instructions").some((f) => f.name === clickedPath)
                                      ) {
                                        inspectEntity(clickedPath!);
                                      }
                                    }}
                                  />
                                </Loading>
                              </Errored>
                            )}
                          </For>
                        </Show>
                      </div>
                    </Show>
                  </Show>
                </Show>
              </Loading>
            </Errored>
          )}
        </For>
        <TemplateAddFeedback view={props.view} />
      </div>

      <footer class="template-preview__footer">
        <zavorth-modal-actions>
          <button
            type="button"
            class="btn primary"
            data-templates-confirm
            disabled={
              !props.view.canAdd ||
              !props.view.detail ||
              props.view.applying ||
              Boolean(props.view.consentWarning || props.view.reviewPlan || props.view.addedAgentId)
            }
            onClick={() => void props.view.onConfirm()}
          >
            {t(props.view.applying ? "templatesCatalog.adding" : "templatesCatalog.add")}
          </button>
        </zavorth-modal-actions>
      </footer>
    </section>
  );
}
