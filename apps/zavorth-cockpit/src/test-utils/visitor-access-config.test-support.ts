import type { ZavorthConfig } from "../config/types.zavorth.js";

export function createVisitorAccessPluginConfig(
  accountId: string,
  appId: string,
  apiToken: string,
): NonNullable<ZavorthConfig["plugins"]> {
  return {
    allow: ["visitor-access"],
    slots: { memory: "none" },
    entries: { "visitor-access": { enabled: true, config: { accountId, appId, apiToken } } },
  };
}
