import type { ZavorthConfig } from "./types.zavorth.js";

/** The runtime config owner publishes identity facts before notifying consumers. */
export const runtimeConfigPublication: {
  current?: { config: ZavorthConfig; revision: object };
} = {};
