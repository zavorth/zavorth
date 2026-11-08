import { createRequire } from "node:module";

export function loadProxyline(): typeof import("@zavorth/proxyline") {
  const require = createRequire(import.meta.url);
  // SAFETY: The pinned package's public root is described by this import type.
  return require("@zavorth/proxyline") as typeof import("@zavorth/proxyline");
}
