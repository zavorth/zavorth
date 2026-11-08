import "@solidjs/web";

// The remaining custom elements own their children and behavior during the page cutover.
declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-plugin-manager": HTMLAttributes<HTMLElement>;
      "zavorth-plugin-catalog-skeleton": HTMLAttributes<HTMLElement>;
      "zavorth-plugin-settings-editor": HTMLAttributes<HTMLElement>;
      "zavorth-plugin-credential-editor": HTMLAttributes<HTMLElement>;
    }
  }
}
