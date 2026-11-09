import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, onSettled, type Accessor } from "solid-js";
import type { ZavorthModalDialog } from "../../../components/modal-dialog.tsx";
import { listen } from "../../../lib/reactive/listener.ts";
import type { AgentFilePreviewScope } from "./AgentFilesContracts.ts";

export function AgentFilePreview<T>(props: {
  scope: AgentFilePreviewScope;
  snapshot: () => T;
  children: (snapshot: Accessor<T>) => JSX.Element;
}) {
  let mountingAnchorSpan!: HTMLSpanElement;
  let attachedModalDialog: ZavorthModalDialog | null = null;
  let cachedScopeTuple: AgentFilePreviewScope | undefined;
  const [isModalPresented, setModalPresented] = createSignal(false);

  const memoizedSnapshot = createMemo((previousState: T | undefined) => {
    const currentScope = props.scope;
    const scopeHasDiverged =
      !cachedScopeTuple ||
      currentScope.some((dimensionValue, idx) => dimensionValue !== cachedScopeTuple?.[idx]);
    cachedScopeTuple = currentScope;
    const activePresentation = isModalPresented();
    return scopeHasDiverged || activePresentation ? props.snapshot() : previousState!;
  });

  const onOverlayPresented = (ev: Event) => {
    if (ev.target === attachedModalDialog) {
      setModalPresented(true);
    }
  };

  const onOverlayDismissed = (ev: Event) => {
    if (ev.target === attachedModalDialog) {
      setModalPresented(false);
    }
  };

  onSettled(() => {
    attachedModalDialog = mountingAnchorSpan.closest<ZavorthModalDialog>("zavorth-modal-dialog");
    if (!attachedModalDialog) {
      throw new Error("Agent file preview must be a modal child");
    }
    setModalPresented(attachedModalDialog.open);
    const teardownListeners = [
      listen(attachedModalDialog, "overlay-show", onOverlayPresented),
      listen(attachedModalDialog, "overlay-hide", onOverlayDismissed),
    ];
    return () => teardownListeners.forEach((stopListening) => stopListening());
  });

  return (
    <span
      ref={(elementNode) => {
        mountingAnchorSpan = elementNode;
      }}
      style={{ display: "contents" }}
    >
      {props.children(memoizedSnapshot)}
    </span>
  );
}
