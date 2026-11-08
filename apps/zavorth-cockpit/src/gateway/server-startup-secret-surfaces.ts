import type { ZavorthConfig } from "../config/types.zavorth.js";
import { isChannelStartupSuppressedByEnvironment } from "./server-sidecar-startup-mode.js";

export function resolveGatewayStartupSourceConfig(
  config: ZavorthConfig,
  env: NodeJS.ProcessEnv,
): ZavorthConfig {
  const skipChannels = isChannelStartupSuppressedByEnvironment(env);
  if (!skipChannels || !config.channels) {
    return config;
  }
  return {
    ...config,
    channels: undefined,
  };
}
