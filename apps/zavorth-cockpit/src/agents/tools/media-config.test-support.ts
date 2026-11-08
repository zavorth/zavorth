import { setRuntimeConfigSnapshot } from "../../config/runtime-snapshot.js";
import type { ZavorthConfig } from "../../config/types.zavorth.js";

export function configWithDefaults(
  defaults: NonNullable<NonNullable<ZavorthConfig["agents"]>["defaults"]>,
): ZavorthConfig {
  const config = { agents: { defaults } };
  setRuntimeConfigSnapshot(config, config);
  return config;
}
