import type { TemplateDraftReviewItem } from "@zavorth/gateway-protocol";
import {
  action,
  createMemo,
  createOptimistic,
  Errored,
  For,
  Loading,
  Show,
  type Accessor,
} from "solid-js";
import { Checkbox } from "../../../components/solid/checkbox.tsx";
import "../../../components/modal-dialog.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import type { SourceProjection } from "../../../lib/reactive/projection.ts";
import { showToast } from "../../../lib/toast.ts";
import type { TemplateCreator } from "./TemplateCreatorPublicationService.ts";

type CreatorProjection = SourceProjection<TemplateCreator, TemplateCreator>;

const itemSectionCategories = [
  ["file", "templatesDraft.workspaceFiles"],
  ["skill", "templatesDraft.skills"],
  ["plugin", "templatesDraft.plugins"],
  ["mcp", "templatesDraft.mcpServers"],
  ["automation", "templatesDraft.automations"],
] as const;

function ReviewCategorySection(props: {
  flow: TemplateCreator;
  view: CreatorProjection;
  kind: TemplateDraftReviewItem["kind"];
  title: string;
  publishing: boolean;
}) {
  const matchingItems = () =>
    props.view.read().review?.items.filter((item) => item.kind === props.kind) ?? [];

  const isItemIncluded = (entry: TemplateDraftReviewItem) => {
    const excludedIds = props.view.read().choices?.excluded;
    return excludedIds ? !excludedIds.includes(entry.id) : entry.included;
  };

  return (
    <Show when={matchingItems().length > 0}>
      <section class="template-creator__section">
        <h3>
          {props.title} <span>{matchingItems().length}</span>
        </h3>
        <For each={matchingItems()} keyed={(item) => item.id}>
          {(entryItem) => (
            <div class="template-creator__row">
              <label class="template-creator__row-choice">
                <Checkbox
                  checked={isItemIncluded(entryItem())}
                  disabled={props.publishing}
                  onChange={(evt) => {
                    const currentChoices = props.view.read().choices;
                    if (!currentChoices) return;
                    const excludedSet = new Set(currentChoices.excluded);
                    if (evt.currentTarget.checked) {
                      excludedSet.delete(entryItem().id);
                    } else {
                      excludedSet.add(entryItem().id);
                    }
                    props.flow.updateChoices({ ...currentChoices, excluded: [...excludedSet] });
                  }}
                />
                <span>{entryItem().label}</span>
              </label>
              <details>
                <summary>{t("templatesDraft.view")}</summary>
                <pre>{entryItem().detail}</pre>
              </details>
            </div>
          )}
        </For>
      </section>
    </Show>
  );
}

function TemplateReviewDialog(props: {
  flow: TemplateCreator;
  view: CreatorProjection;
  reviewRead: Accessor<null>;
  reviewReceipt: TemplateCreator["reviewRead"];
}) {
  const currentState = () => props.view.read();
  const currentReview = () => currentState().review!;
  const currentChoices = () => currentState().choices;
  const [isPublishingOptimistic, setPublishingOptimistic] = createOptimistic(false);

  const isPublishBusy = () => isPublishingOptimistic() || currentState().busy === "publishing";

  const presentPublishSequence = action(function* (pendingPromise: Promise<void>, retiredPromise: Promise<void>) {
    setPublishingOptimistic(true);
    try {
      yield Promise.race([pendingPromise, retiredPromise]);
    } catch (publishErr) {
      showToast({ severity: "error", message: formatUiError(publishErr) });
    }
  });

  async function executePublishTransaction() {
    const retirementPromise = props.flow.presentationLifetime.promise;
    const publishingPromise = props.flow.publish();
    await Promise.resolve();
    await presentPublishSequence(publishingPromise, retirementPromise);
  }

  return (
    <zavorth-modal-dialog
      label={t("templatesDraft.reviewTitle")}
      style={{ "--zavorth-modal-width": "720px" }}
      onModal-cancel={(evt: Event) => {
        evt.preventDefault();
        props.flow.close();
      }}
    >
      <div class="exec-approval-card template-creator">
        <h2>{t("templatesDraft.reviewTitle")}</h2>
        <p class="template-creator__intro">{t("templatesDraft.intro")}</p>
        <div class="template-creator__identity">
          <label>
            <span>{t("templatesDraft.name")}</span>
            <input
              class="settings-input"
              value={currentChoices()?.displayName ?? ""}
              onInput={(e) => {
                const c = currentChoices();
                if (c) {
                  props.flow.updateChoices({ ...c, displayName: e.currentTarget.value });
                }
              }}
            />
          </label>
          <label>
            <span>{t("templatesDraft.description")}</span>
            <textarea
              class="settings-input"
              rows={2}
              value={currentChoices()?.description ?? ""}
              onInput={(e) => {
                const c = currentChoices();
                if (c) {
                  props.flow.updateChoices({ ...c, description: e.currentTarget.value });
                }
              }}
            />
          </label>
        </div>

        <section class="template-creator__section">
          <h3>{t("templatesDraft.behavior")}</h3>
          <details class="template-creator__summary">
            <summary>{currentReview().scope.job}</summary>
            <dl>
              <dt>{t("templatesDraft.input")}</dt>
              <dd>{currentReview().scope.input}</dd>
              <dt>{t("templatesDraft.output")}</dt>
              <dd>{currentReview().scope.output}</dd>
              <dt>{t("templatesDraft.authority")}</dt>
              <dd>{currentReview().scope.authority}</dd>
            </dl>
          </details>
        </section>

        <For each={itemSectionCategories}>
          {([catKind, translationKey]) => (
            <ReviewCategorySection
              flow={props.flow}
              view={props.view}
              kind={catKind}
              title={t(translationKey)}
              publishing={isPublishBusy()}
            />
          )}
        </For>

        <section class="template-creator__section">
          <h3>
            {t("templatesDraft.packageContents")} <span>{currentReview().files.length}</span>
          </h3>
          <p>{t("templatesDraft.packageNote")}</p>
          <Show when={currentState().reviewCurrent}>
            <For each={currentReview().files} keyed={(file) => file.path}>
              {(fileItem) => (
                <details class="template-creator__archive-file">
                  <summary>{fileItem().path}</summary>
                  <pre>{fileItem().content}</pre>
                </details>
              )}
            </For>
          </Show>
        </section>

        <Show when={currentState().error}>
          {(errorText) => (
            <InlineAlert tone="danger" role="alert">
              {errorText()}
            </InlineAlert>
          )}
        </Show>

        <Show when={!currentState().reviewCurrent}>
          <Loading
            on={props.reviewReceipt}
            fallback={
              <p role="status" class="template-creator__status">
                {t("templatesDraft.updating")}
              </p>
            }
          >
            <Errored
              fallback={
                <p role="status" class="template-creator__status">
                  {t("templatesDraft.reviewNeeded")}
                </p>
              }
            >
              {props.reviewRead()}
              <p role="status" class="template-creator__status">
                {t("templatesDraft.reviewNeeded")}
              </p>
            </Errored>
          </Loading>
        </Show>

        <zavorth-modal-actions>
          <button type="button" class="btn" onClick={() => props.flow.close()}>
            {t("templatesDraft.askChanges")}
          </button>
          <Show when={!currentState().reviewCurrent && currentState().busy === null}>
            <button type="button" class="btn" onClick={() => props.flow.retryReview()}>
              {t("templatesDraft.refreshReview")}
            </button>
          </Show>
          <button
            type="button"
            class="btn primary"
            disabled={isPublishBusy() || !currentState().reviewCurrent || currentState().busy !== null}
            aria-busy={isPublishBusy() ? "true" : undefined}
            onClick={() => void executePublishTransaction()}
          >
            <Show when={isPublishBusy()}>
              <span class="btn__spinner" aria-hidden="true" />
            </Show>
            {t(isPublishBusy() ? "templatesDraft.publishing" : "templatesDraft.publish")}
          </button>
        </zavorth-modal-actions>
      </div>
    </zavorth-modal-dialog>
  );
}

export function TemplateCreatorReviewView(props: { flow: TemplateCreator; view: CreatorProjection }) {
  const activeFlow = () => props.flow;
  const activeView = () => props.view;
  const reviewReceiptMemo = createMemo(() => activeView().read().reviewRead);
  const reviewReadMemo = createMemo(async () => {
    await reviewReceiptMemo()?.result;
    return null;
  });

  return (
    <>
      <Show when={activeView().read().modalOpen && activeView().read().review}>
        <TemplateReviewDialog
          flow={activeFlow()}
          view={activeView()}
          reviewRead={reviewReadMemo}
          reviewReceipt={reviewReceiptMemo()}
        />
      </Show>

      <Show
        when={
          activeView().read().hasActiveDraft &&
          !activeView().read().modalOpen &&
          !activeView().read().publication &&
          activeView().read().error
        }
      >
        {(err) => (
          <div class="template-creator__notice template-creator__notice--error" role="alert">
            {err()}
            <button class="btn btn--sm" onClick={() => activeFlow().retryReview()}>
              {t("templatesDraft.retryReview")}
            </button>
          </div>
        )}
      </Show>

      <Show
        when={
          activeView().read().review &&
          !activeView().read().modalOpen &&
          !activeView().read().publication &&
          !activeView().read().error
        }
      >
        <button class="template-creator__reopen btn btn--sm" onClick={() => activeFlow().reopen()}>
          {t("templatesDraft.reopen")}
        </button>
      </Show>
    </>
  );
}
