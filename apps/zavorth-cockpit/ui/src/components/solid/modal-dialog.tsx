import type { JSX } from "@solidjs/web";

/** The caller's content range and transient overlays have separate DOM owners. */
export function ModalDialogContent(props: {
  label: string;
  description: string;
  children?: JSX.Element;
  bindDialog: (element: HTMLDialogElement) => void;
  bindOverlayContainer: (element: HTMLElement) => void;
}) {
  return (
    <dialog
      ref={props.bindDialog}
      class="zc-modal-dialog"
      role="dialog"
      aria-modal="true"
      aria-label={props.label || undefined}
      aria-description={props.description || undefined}
    >
      <span class="zc-modal-dialog__focus-guard" data-modal-focus-edge="start" tabindex={0} />
      <div class="zc-modal-dialog__body">{props.children}</div>
      <div ref={props.bindOverlayContainer} class="zc-modal-dialog__overlay-content" />
      <span class="zc-modal-dialog__focus-guard" data-modal-focus-edge="end" tabindex={0} />
    </dialog>
  );
}
