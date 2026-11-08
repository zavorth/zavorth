import "@solidjs/web";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-modal-actions": HTMLAttributes<HTMLElement>;
      "workboard-inline-text": HTMLAttributes<HTMLElement>;
      "zavorth-workboard-session-status": HTMLAttributes<HTMLElement>;
      "zavorth-workboard-toast": HTMLAttributes<HTMLElement>;
    }
  }
}
