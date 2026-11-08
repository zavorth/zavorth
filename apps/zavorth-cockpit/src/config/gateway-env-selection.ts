import { collectConfigRuntimeEnvVars } from "./env-vars.js";
import type { ZavorthConfig } from "./types.js";

export const GATEWAY_CONFIG_SELECTION_ENV_KEYS: ReadonlySet<string> = new Set([
  "ANDROID_DATA",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "ZAVORTH_AGENT_DIR",
  "ZAVORTH_CONFIG_PATH",
  "ZAVORTH_HOME",
  "ZAVORTH_INCLUDE_ROOTS",
  "ZAVORTH_CONFIG_READONLY",
  "ZAVORTH_NIX_MODE",
  "ZAVORTH_OAUTH_DIR",
  "ZAVORTH_PACKAGE_DIR",
  "ZAVORTH_PROFILE",
  "ZAVORTH_STATE_DIR",
  "ZAVORTH_WORKSPACE_DIR",
  "PI_CODING_AGENT_DIR",
  "PREFIX",
  "USERPROFILE",
]);

/** Rejects config.env changes that would retarget a running Gateway process. */
export function assertGatewayConfigEnvSelectionUnchanged(
  previousConfig: ZavorthConfig,
  nextConfig: ZavorthConfig,
): void {
  const normalize = (config: ZavorthConfig) =>
    new Map(
      Object.entries(collectConfigRuntimeEnvVars(config)).map(([key, value]) => [
        key.toUpperCase(),
        value,
      ]),
    );
  const previous = normalize(previousConfig);
  const next = normalize(nextConfig);
  for (const key of GATEWAY_CONFIG_SELECTION_ENV_KEYS) {
    if (previous.get(key) !== next.get(key)) {
      throw new Error(
        `Config env cannot change process-stable Gateway selector ${key} during reload. Restart with the target environment instead.`,
      );
    }
  }
}
