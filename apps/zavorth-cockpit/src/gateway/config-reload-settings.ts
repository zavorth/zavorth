import type { GatewayReloadMode } from "../config/types.gateway.js";
import type { ZavorthConfig } from "../config/types.zavorth.js";

export function resolveGatewayReloadSettings(
  cfg: ZavorthConfig,
  debounceMs = 300,
): { mode: GatewayReloadMode; debounceMs: number } {
  return { mode: cfg.gateway?.reload?.mode === "off" ? "off" : "hybrid", debounceMs };
}
