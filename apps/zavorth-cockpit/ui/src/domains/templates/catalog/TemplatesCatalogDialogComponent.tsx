import { action, createMemo, createOptimistic, createSignal, onSettled, Show } from "solid-js";
import { FilePreviewModal } from "../../../components/file-preview-modal.tsx";
import { ModalDialog } from "../../../components/modal-dialog.tsx";
import { registerTemplatesEnglish } from "../../../i18n/locales/en-templates.ts";
import { useApplication } from "../../../lib/reactive/context.ts";
import { useGatewayPage } from "../../../lib/reactive/gateway-page.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";
import {
  searchTemplates,
  type TemplateCatalogDetail,
  type TemplateCatalogEntry,
} from "./TemplatesCatalogClient.ts";
import {
  TemplatesCatalogStateModel,
  type TemplatesDialogOptions,
} from "./TemplatesCatalogStateModel.ts";
import { TemplatesCatalogView } from "./TemplatesCatalogViewComponent.tsx";

registerEnglishCatalog(registerTemplatesEnglish);

export function TemplatesCatalogDialog(props: TemplatesDialogOptions) {
  const applicationContext = useApplication();
  const [activeCatalogPromise, setActiveCatalogPromise] = createSignal<Promise<TemplateCatalogEntry[]>>();
  let cancelActiveSearch = () => {};
  const [activeDetailPromise, setActiveDetailPromise] = createSignal<Promise<TemplateCatalogDetail | null>>();
  const [stateVersion, setStateVersion] = createSignal(0, { ownedWrite: true });
  const [isApplyingOptimistic, setApplyingOptimistic] = createOptimistic(false);

  const presentMutationSequence = action(function* (completionPromise: Promise<void>) {
    setApplyingOptimistic(true);
    yield completionPromise;
  });

  const stateModel = new Proxy(
    new TemplatesCatalogStateModel(applicationContext, props, (requestPromise) => {
      void setActiveDetailPromise(requestPromise);
    }),
    {
      set(target, propKey, newValue) {
        if (Object.is(Reflect.get(target, propKey), newValue)) {
          return true;
        }
        Reflect.set(target, propKey, newValue);
        setStateVersion((cur) => cur + 1);
        return true;
      },
    },
  );

  stateModel.gateway = useGatewayPage({
    getGateway: () => applicationContext.gateway,
    onIdentityChange: () => stateModel.onIdentityChange(),
    invalidateRequests: () => {
      cancelActiveSearch();
      setActiveCatalogPromise(undefined);
      stateModel.invalidateRequests();
    },
    ensureInitialData: () => initiateCatalogRetrieval(),
  });

  onSettled(() => () => {
    cancelActiveSearch();
    stateModel.dispose();
  });

  function initiateCatalogRetrieval() {
    cancelActiveSearch();
    const gatewayScope = stateModel.gateway.capture();
    if (!gatewayScope) return;

    const packageNameQuery = props.initialPackageName;
    let isRequestCancelled = false;
    cancelActiveSearch = () => {
      isRequestCancelled = true;
    };
    const isStillActive = () => !isRequestCancelled && stateModel.gateway.isCurrent(gatewayScope);

    void setActiveCatalogPromise(
      (async () => {
        if (!isStillActive()) return [];
        const entries = await searchTemplates(gatewayScope.client, packageNameQuery, 100);
        if (isStillActive()) {
          const matchedTarget = entries.find((e) => e.packageName === packageNameQuery);
          if (!matchedTarget) {
            throw new Error(t("templatesCatalog.unavailable"));
          }
          stateModel.select(matchedTarget);
        }
        return entries;
      })(),
    );
  }

  const catalogEntriesMemo = createMemo(() => {
    const activeReq = activeCatalogPromise();
    if (!activeReq && !stateModel.gateway.connected) {
      throw new Error(t("templatesCatalog.unavailable"));
    }
    return activeReq ?? [];
  });

  const catalogDetailMemo = createMemo(() => activeDetailPromise() ?? null);

  const viewPropsMemo = createMemo(() => {
    stateVersion();
    return stateModel.view();
  });

  function executeGuardedMutation(mutationFn: () => void | Promise<void>) {
    const wasAlreadyApplying = stateModel.applying;
    const gatewayScope = stateModel.gateway.capture();
    const operationPromise = mutationFn();
    if (wasAlreadyApplying || !stateModel.applying || !gatewayScope || !operationPromise) {
      return;
    }
    onSettled(() => {
      if (stateModel.gateway.isCurrent(gatewayScope) && stateModel.applying) {
        void presentMutationSequence(operationPromise);
      }
    });
  }

  const activePreviewMemo = createMemo(() => {
    stateVersion();
    return stateModel.preview;
  });

  const previewInventoryReader = createMemo(() =>
    activePreviewMemo()?.kind === "skill" ? activePreviewMemo()?.request : null,
  );
  const previewFileReader = createMemo(() => activePreviewMemo()?.request ?? null);
  const computePreviewFilePath = () =>
    activePreviewMemo()?.kind === "skill" ? "SKILL.md" : (activePreviewMemo()?.name ?? "");

  const fileManifestList = () => {
    const cur = activePreviewMemo();
    if (!cur) return [];
    if (cur.kind === "instruction") {
      return (stateModel.detail?.contents.instructions ?? []).map((instr) => ({
        path: instr.name,
        size: "",
        contents: instr.name === cur.name ? (cur.content ?? "") : "",
      }));
    }
    return cur.content === null ? [] : [{ path: computePreviewFilePath(), size: "", contents: cur.content }];
  };

  const catalogViewContent = (
    <TemplatesCatalogView
      {...viewPropsMemo()}
      modal={props.modal}
      readPreview={previewFileReader}
      readEntries={catalogEntriesMemo}
      catalogRequest={activeCatalogPromise()}
      readDetail={catalogDetailMemo}
      detailRequest={activeDetailPromise()}
      onRetryCatalog={() => initiateCatalogRetrieval()}
      applying={isApplyingOptimistic() && viewPropsMemo().applying}
      onConfirm={() => executeGuardedMutation(viewPropsMemo().onConfirm)}
      onConfirmConsent={() => executeGuardedMutation(viewPropsMemo().onConfirmConsent)}
      onConfirmReview={() => executeGuardedMutation(viewPropsMemo().onConfirmReview)}
      onRetryOpenChat={() => executeGuardedMutation(viewPropsMemo().onRetryOpenChat)}
    />
  );

  return (
    <zavorth-templates-catalog-dialog>
      <Show when={props.modal} fallback={catalogViewContent}>
        <ModalDialog
          label={t("templatesCatalog.review")}
          open
          style={{ "--zavorth-modal-width": "960px" }}
          onModal-cancel={(evt: Event) => {
            if (stateModel.applying) {
              evt.preventDefault();
            } else {
              props.onClose?.();
            }
          }}
        >
          {catalogViewContent}
        </ModalDialog>
      </Show>

      <Show when={!props.modal && activePreviewMemo()}>
        {(currentPreview) => (
          <FilePreviewModal
            label={
              currentPreview().kind === "instruction"
                ? t("templatesCatalog.workspaceFiles")
                : currentPreview().name
            }
            files={fileManifestList()}
            activePath={computePreviewFilePath()}
            layout="document"
            readInventory={previewInventoryReader}
            inventoryRequest={() =>
              currentPreview().kind === "skill" ? currentPreview().request : undefined
            }
            readFile={previewFileReader}
            fileRequest={() => currentPreview().request}
            onFile-preview-select={(evt: CustomEvent<string>) => {
              if (currentPreview().kind === "instruction" && evt.detail !== currentPreview().name) {
                void stateModel.openPreview("instruction", evt.detail);
              }
            }}
            onFile-preview-retry={() =>
              void stateModel.openPreview(currentPreview().kind, currentPreview().name)
            }
            onFile-preview-close={() => stateModel.closePreview()}
          />
        )}
      </Show>
    </zavorth-templates-catalog-dialog>
  );
}
