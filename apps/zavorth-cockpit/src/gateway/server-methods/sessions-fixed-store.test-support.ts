import type { ZavorthConfig } from "../../config/types.zavorth.js";

export function fixedStoreOwnershipConfig(storePath: string, owned = true): ZavorthConfig {
  return {
    session: { scope: "global", store: storePath },
    agents: {
      ownership: "explicit",
      ...(owned ? { defaults: { sessionStore: { agentId: "ops" } } } : {}),
      entries: { ops: {}, research: {} },
    },
  };
}
