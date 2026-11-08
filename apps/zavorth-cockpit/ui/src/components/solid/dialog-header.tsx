import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { t } from "../../lib/reactive/i18n.ts";
import { IconButton } from "./icon-button.tsx";

/** The shared top of an `.zc-dialog`: title, close and a muted description. */
export function DialogHeader(props: {
  title: JSX.Element;
  description?: JSX.Element;
  closeDisabled?: boolean;
  /** Left out when the dialog must not be dismissed, such as an unacknowledged secret. */
  onClose?: () => void;
}) {
  return (
    <div class="zc-dialog__header">
      <h2 class="zc-dialog__title">{props.title}</h2>
      <Show when={props.onClose}>
        <IconButton
          size={28}
          class="zc-dialog__close"
          icon="x"
          label={t("common.close")}
          tooltip={false}
          disabled={props.closeDisabled}
          onClick={() => props.onClose?.()}
        />
      </Show>
      <Show when={props.description}>
        <div class="zc-dialog__description">{props.description}</div>
      </Show>
    </div>
  );
}
