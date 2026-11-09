import {
  action,
  affects,
  createMemo,
  createOptimistic,
  createSignal,
  createStore,
  Errored,
  isPending,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import type { CronScratchGetResult, CronScratchSetResult } from "../../../api/types.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { readGatewayOperatorAccess } from "../../../app/operator-access.ts";
import { registerCronEnglish } from "../../../i18n/locales/en-cron.ts";
import { redactToolDetail } from "../../../lib/browser-redact.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { useGatewayPage } from "../../../lib/reactive/gateway-page.ts";
import { registerEnglishCatalog, t } from "../../../lib/reactive/i18n.ts";

registerEnglishCatalog(registerCronEnglish);

export type AutomationScratchEditorProps = {
  jobId: string;
  gateway: ApplicationContext["gateway"] | null;
  getRetired: () => Promise<void>;
};

type ScratchScope = { jobId: string; gateway: ApplicationContext["gateway"]; epoch: number };

export function AutomationScratchEditorComponent(props: AutomationScratchEditorProps) {
  let sessionLifecycle = Promise.withResolvers<void>();
  const retireCurrentSession = () => {
    sessionLifecycle.resolve();
    sessionLifecycle = Promise.withResolvers<void>();
  };

  const gatewayPage = useGatewayPage({
    getGateway: () => props.gateway,
    invalidateRequests: retireCurrentSession,
    onSnapshot: ({ snapshot }) => {
      if (!readGatewayOperatorAccess(snapshot).canAdmin) {
        retireCurrentSession();
        gatewayPage.invalidate();
      }
    },
  });

  onSettled(() => retireCurrentSession);

  const activeScope = createMemo<ScratchScope | null>(
    () => {
      const gw = props.gateway;
      return gw &&
        gw === gatewayPage.gateway &&
        readGatewayOperatorAccess(gatewayPage.snapshot).canAdmin
        ? { gateway: gw, jobId: props.jobId, epoch: gatewayPage.epoch }
        : null;
    },
    {
      equals: (a, b) => a?.gateway === b?.gateway && a?.jobId === b?.jobId && a?.epoch === b?.epoch,
    },
  );

  return (
    <zavorth-cron-scratch-editor>
      <Show when={activeScope()} keyed>
        {(scopeOwner) => (
          <ScratchEditorSurface
            scope={scopeOwner}
            connected={gatewayPage.connected}
            getRetired={props.getRetired}
            getConnectionRetired={() => sessionLifecycle.promise}
            isCurrent={() =>
              props.gateway === scopeOwner.gateway &&
              props.jobId === scopeOwner.jobId &&
              gatewayPage.readEpoch() === scopeOwner.epoch &&
              scopeOwner.gateway.snapshot.phase === "connected" &&
              readGatewayOperatorAccess(scopeOwner.gateway.snapshot).canAdmin
            }
          />
        )}
      </Show>
    </zavorth-cron-scratch-editor>
  );
}

function ScratchEditorSurface(props: {
  scope: ScratchScope;
  connected: boolean;
  isCurrent: () => boolean;
  getRetired: () => Promise<void>;
  getConnectionRetired: () => Promise<void>;
}) {
  const [editorState, setEditorState] = createStore<{
    snapshot: CronScratchGetResult | null;
    draft: string;
    message: string;
    conflict: boolean;
    redacted: boolean;
  }>({
    snapshot: null,
    draft: "",
    message: "",
    conflict: false,
    redacted: false,
  });

  const [operationReceipt, setOperationReceipt] = createSignal<Promise<void>>();
  const readPromiseMemo = createMemo(() => operationReceipt());
  const evaluateReadResult = () => {
    readPromiseMemo();
    return null;
  };

  let isOperationPending = false;
  let isDisposed = false;
  onSettled(() => () => {
    isDisposed = true;
  });

  const encodedDraftLength = createMemo(() => new TextEncoder().encode(editorState.draft).length);
  const snapshotMemo = createMemo(() => editorState.snapshot);
  const [isPersisting, setIsPersisting] = createOptimistic(false);

  const isEditorDisabled = () =>
    isPersisting() || isPending(readPromiseMemo) || !props.connected || editorState.conflict;
  const isStillValid = () => !isDisposed && props.isCurrent();

  const presentSaveAction = action(function* (
    result: Promise<void>,
    retired: Promise<void>,
    ownsPresentation: () => boolean,
  ) {
    if (ownsPresentation()) {
      setIsPersisting(true);
      affects(snapshotMemo);
    }
    yield Promise.race([result.catch(() => undefined), retired]);
    if (ownsPresentation()) {
      yield refresh(snapshotMemo);
    }
  });

  async function saveScratchContent(contentPayload: string | null) {
    const parentRetirement = props.getRetired();
    const connectionRetirement = props.getConnectionRetired();
    const ownsPresentation = () =>
      isStillValid() &&
      props.getRetired() === parentRetirement &&
      props.getConnectionRetired() === connectionRetirement;

    const requestPromise = executeScratchRpc(contentPayload);
    if (!requestPromise) {
      return;
    }
    await Promise.resolve();
    return presentSaveAction(requestPromise, Promise.race([parentRetirement, connectionRetirement]), ownsPresentation);
  }

  function executeScratchRpc(contentPayload?: string | null) {
    const client = props.scope.gateway.snapshot.client;
    const currentSnapshot = editorState.snapshot;
    const isSaveOperation = contentPayload !== undefined;

    if (!client || !props.scope.jobId || isOperationPending || !isStillValid()) {
      return undefined;
    }
    if (isSaveOperation && (!currentSnapshot || editorState.conflict)) {
      return undefined;
    }
    if (typeof contentPayload === "string" && editorState.redacted) {
      return undefined;
    }
    if (
      typeof contentPayload === "string" &&
      currentSnapshot &&
      new TextEncoder().encode(contentPayload).length > currentSnapshot.maxBytes
    ) {
      setEditorState((state) => {
        state.message = t("cron.scratch.tooLarge");
      });
      return undefined;
    }

    isOperationPending = true;
    setEditorState((state) => {
      state.message = "";
    });

    const completionPromise = (async () => {
      try {
        const response = isSaveOperation
          ? await client.request<CronScratchSetResult>("cron.scratch.set", {
              id: props.scope.jobId,
              content: contentPayload,
              expectedRevision: currentSnapshot?.currentRevision,
            })
          : await client.request<CronScratchGetResult>("cron.scratch.get", {
              id: props.scope.jobId,
            });

        if (!isStillValid()) {
          return;
        }

        if ("reason" in response) {
          setEditorState((state) => {
            state.conflict = true;
            state.message = t("cron.scratch.conflict");
          });
          return;
        }

        const rawContent = response.scratch?.content ?? "";
        const sanitizedDraft = redactToolDetail(rawContent);

        setEditorState((state) => {
          state.snapshot = {
            ...response,
            scratch: response.scratch ? { ...response.scratch, content: "" } : null,
          };
          state.draft = sanitizedDraft;
          state.redacted = sanitizedDraft !== rawContent;
          state.conflict = false;
          state.message = isSaveOperation
            ? t(contentPayload === null ? "cron.scratch.removed" : "cron.scratch.saved")
            : "";
        });
      } catch (err) {
        if (isStillValid()) {
          throw err;
        }
      } finally {
        isOperationPending = false;
      }
    })();

    void setOperationReceipt(completionPromise);
    void completionPromise.catch(() => undefined);
    return completionPromise;
  }

  function handleLoadScratch() {
    if (!isOperationPending && isStillValid()) {
      void executeScratchRpc();
    }
  }

  return (
    <Loading>
      <section class="settings-section">
        <details>
          <summary class="settings-section__heading">{t("cron.scratch.title")}</summary>
          <p class="settings-section__desc">{t("cron.scratch.help")}</p>
          <button
            type="button"
            class="btn btn--sm"
            disabled={isPersisting() || isPending(readPromiseMemo) || !props.connected}
            onClick={handleLoadScratch}
          >
            {t(editorState.snapshot ? "cron.scratch.reload" : "cron.scratch.load")}
          </button>
          <Show when={snapshotMemo()}>
            <Show when={!snapshotMemo()?.scratch}>
              <p class="cron-help">{t("cron.scratch.empty")}</p>
            </Show>
            <label class="field">
              <span>{t("cron.scratch.content")}</span>
              <textarea
                class="settings-input mono"
                rows={8}
                value={editorState.draft}
                readonly={isEditorDisabled() || editorState.redacted}
                maxlength={snapshotMemo()?.maxBytes}
                onInput={(evt) => {
                  const val = evt.currentTarget.value;
                  setEditorState((state) => {
                    state.draft = val;
                  });
                }}
              />
            </label>
            <p class="cron-help">
              {t("cron.scratch.limit", {
                bytes: String(encodedDraftLength()),
                max: String(snapshotMemo()?.maxBytes),
              })}
            </p>
            <Show when={editorState.redacted}>
              <p class="cron-help">{t("cron.scratch.redacted")}</p>
            </Show>
            <button
              type="button"
              class="btn btn--sm"
              disabled={
                isEditorDisabled() || editorState.redacted || encodedDraftLength() > (snapshotMemo()?.maxBytes ?? 0)
              }
              onClick={() => void saveScratchContent(editorState.draft)}
            >
              {t("cron.scratch.save")}
            </button>{" "}
            <button
              type="button"
              class="btn btn--sm danger"
              disabled={isEditorDisabled() || !snapshotMemo()?.scratch}
              onClick={() => void saveScratchContent(null)}
            >
              {t("cron.scratch.clear")}
            </button>
          </Show>
          <Loading on={operationReceipt()}>
            <Errored
              fallback={(err) => (
                <p class="cron-help" role="status">
                  {formatUiError(err())}
                </p>
              )}
            >
              {evaluateReadResult()}
            </Errored>
          </Loading>
          <Show when={editorState.message}>
            <p class="cron-help" role="status">
              {editorState.message}
            </p>
          </Show>
        </details>
      </section>
    </Loading>
  );
}

export const CronScratchEditor = AutomationScratchEditorComponent;
