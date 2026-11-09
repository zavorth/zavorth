import {
  createDeferred,
  createMemo,
  Errored,
  isPending,
  latest,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import { registerModelAccountsEnglish } from "../../../../i18n/locales/en-model-accounts.ts";
import { modelAuthEventInvalidates } from "../../../../lib/model-auth-request-state.ts";
import { useApplication } from "../../../../lib/reactive/context.ts";
import { registerEnglishCatalog } from "../../../../lib/reactive/i18n.ts";
import { projectMutableSource } from "../../../../lib/reactive/projection.ts";
import { createModelAccountsActions } from "../ModelAccountsActions.ts";
import {
  ModelAccountsState,
  type ModelAccountsProps,
} from "../ModelAccountsStateModel.ts";
import {
  ModelAccountInventory,
  ModelAccountsSection,
} from "./ModelAccountsSectionComponent.tsx";

registerEnglishCatalog(registerModelAccountsEnglish);

export function ModelAccounts(props: ModelAccountsProps) {
  const applicationContext = useApplication();
  const reactiveState = new ModelAccountsState(applicationContext, props, () => projectedView.publish());
  const projectedView = projectMutableSource(reactiveState, (source) => source);
  const readState = projectedView.read;
  const sovereignActions = createModelAccountsActions(readState);

  const inventoryScopeMemo = createMemo(() => readState().target);
  const inventoryReceiptMemo = createMemo(() => readState().inventoryReceipt);
  const inventoryDeferredRead = createDeferred(() =>
    inventoryReceiptMemo().result.then((errorMessage) => {
      if (errorMessage) {
        throw new Error(errorMessage);
      }
    }),
  );

  const triggerInventoryRead = () => {
    inventoryDeferredRead();
    return null;
  };

  onSettled(() => {
    const targetSource = props.target;
    const synchronizeState = () => {
      reactiveState.applySnapshot(targetSource.read());
      reactiveState.publish();
    };

    const unsubscribeTarget = targetSource.subscribe(synchronizeState);
    const unsubscribeRefresh = targetSource.subscribeRefresh?.(() => void reactiveState.loadAccounts());
    const unsubscribeEvents = applicationContext.gateway.subscribeEvents((eventRecord) => {
      if (modelAuthEventInvalidates(eventRecord)) {
        void reactiveState.loadAccounts();
      }
    });

    synchronizeState();
    return () => {
      unsubscribeEvents();
      unsubscribeRefresh?.();
      unsubscribeTarget();
      reactiveState.dispose();
    };
  });

  return (
    <zavorth-model-accounts aria-busy={sovereignActions.saving() ? "true" : "false"}>
      <Show
        when={readState().target || readState().context.gateway.snapshot.phase === "connected"}
      >
        <ModelAccountsSection
          readState={readState}
          actions={sovereignActions}
          inventory={
            <Errored
              fallback={() => (
                <ModelAccountInventory readState={readState} actions={sovereignActions} pending={false} />
              )}
            >
              <Loading
                on={latest(inventoryScopeMemo)}
                fallback={<ModelAccountInventory readState={readState} actions={sovereignActions} pending />}
              >
                {triggerInventoryRead()}
                <ModelAccountInventory
                  readState={readState}
                  actions={sovereignActions}
                  pending={isPending(inventoryDeferredRead)}
                />
              </Loading>
            </Errored>
          }
        />
      </Show>
    </zavorth-model-accounts>
  );
}
