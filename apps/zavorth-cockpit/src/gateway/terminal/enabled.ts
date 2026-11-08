// HTTP/CSP paths need the setting without loading the terminal launch policy.
import type { ZavorthConfig } from "../../config/types.zavorth.js";

export function isTerminalConfigEnabled(config: ZavorthConfig | undefined): boolean {
  return config?.gateway?.terminal?.enabled !== false;
}
