import { zavorthIdDocumentConfig } from "./zavorth-id-document.ts";

/**
 * True when an embedding loader carries this document's Gateway traffic
 * (the Zavorth ID zavorth loader). That loader's Service Worker owns the origin's
 * root scope, so the Control UI must not register its own worker there.
 */
export function hasEmbedderTransport(): boolean {
  return (
    typeof window !== "undefined" &&
    window["__zavorthTransport"] !== undefined &&
    zavorthIdDocumentConfig() !== null
  );
}

export function isRemoteControlUiIngress(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-zavorth-remote-ingress") === "true"
  );
}
