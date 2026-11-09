import { action, createMemo, createOptimistic, Errored, Loading, onSettled, Show } from "solid-js";
import { DialogHeader } from "../../../components/solid/dialog-header.tsx";
import "../../../components/modal-dialog.tsx";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { registerDreamingEnglish } from "../../../i18n/locales/en-dreaming.ts";
import { t } from "../../../lib/reactive/i18n.ts";

registerDreamingEnglish();

export type AgentMemoryToggleConfirmationProps = {
  open: boolean;
  enabling: boolean;
  disabled: boolean;
  onConfirm: () => Promise<void> | undefined;
  onCancel: () => void;
  completion?: Promise<void>;
};

export function AgentMemoryToggleConfirmationDialog(props: AgentMemoryToggleConfirmationProps) {
  const headingId = "agent-dreaming-confirmation-heading";
  const explanationId = "agent-dreaming-confirmation-explanation";
  const [isPersisting, setPersisting] = createOptimistic(false, { equals: false });
  const settledResult = createMemo(() => props.completion?.then(() => null));

  const presentTransition = action(function* (pendingPromise: Promise<void>) {
    setPersisting(true);
    yield pendingPromise;
  });

  function triggerConfirmation() {
    const confirmationTask = props.onConfirm();
    if (confirmationTask) {
      onSettled(() => {
        void presentTransition(confirmationTask).catch(() => undefined);
      });
    }
  }

  const directionKey = () => (props.enabling ? "enable" : "disable");
  const dialogHeading = () => t(`dreaming.toggleConfirmation.${directionKey()}Title`);
  const dialogSubtitle = () => t("dreaming.toggleConfirmation.subtitle");
  const dialogDetail = () => t(`dreaming.toggleConfirmation.${directionKey()}Detail`);
  const actionButtonText = () => t(`dreaming.toggleConfirmation.${directionKey()}Confirm`);

  const dismissModal = () => {
    if (!isPersisting()) {
      props.onCancel();
    }
  };

  return (
    <Show when={props.open}>
      <zavorth-modal-dialog
        label={dialogHeading()}
        description={dialogSubtitle()}
        onModal-cancel={dismissModal}
      >
        <div class="zc-dialog">
          <DialogHeader
            title={<span id={headingId}>{dialogHeading()}</span>}
            description={<p id={explanationId}>{dialogSubtitle()}</p>}
            closeDisabled={isPersisting()}
            onClose={dismissModal}
          />
          <div class="zc-dialog__body">
            <Show
              when={props.enabling}
              fallback={<InlineAlert tone="warning">{dialogDetail()}</InlineAlert>}
            >
              <p class="zc-dialog__row-note">{dialogDetail()}</p>
            </Show>
            <Errored
              fallback={() => (
                <InlineAlert tone="danger" role="alert">
                  {t("dreaming.toggleConfirmation.failed")}
                </InlineAlert>
              )}
            >
              <Loading>{settledResult()}</Loading>
            </Errored>
          </div>
          <zavorth-modal-actions class="zc-dialog__footer">
            <button class="btn" disabled={isPersisting()} onClick={dismissModal}>
              {t("common.cancel")}
            </button>
            <button
              class={["btn", { primary: props.enabling, danger: !props.enabling }]}
              disabled={props.disabled || isPersisting()}
              onClick={triggerConfirmation}
            >
              {isPersisting() ? t("dreaming.toggleConfirmation.saving") : actionButtonText()}
            </button>
          </zavorth-modal-actions>
        </div>
      </zavorth-modal-dialog>
    </Show>
  );
}
