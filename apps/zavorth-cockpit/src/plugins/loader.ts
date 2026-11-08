/** Stable public facade for plugin loading and runtime-registry resolution. */
import { loadZavorthPlugins } from "./loader-runtime-load.js";
import type { PluginLoadOptions } from "./loader-types.js";
export { resolveCompatibleRuntimePluginRegistry } from "./active-runtime-registry.js";
export {
  clearPluginRegistryLoadCache,
  isPluginRegistryLoadInFlight,
  resolvePluginRegistryLoadCacheKey,
} from "./loader-cache.js";
export {
  resolveRuntimePluginRegistry,
  acquirePluginRegistryForInspection,
  loadAndActivateRootPluginRegistry,
  loadZavorthPluginsAsync,
} from "./loader-runtime-load.js";

/** Loads a caller-owned registry value without changing the process-wide active registry. */
export function loadPluginRegistryHandle(options: PluginLoadOptions = {}) {
  return loadZavorthPlugins({ ...options, activate: false });
}

/** Collects CLI descriptors through the same validation and instance owner as runtime loading. */
export async function loadZavorthPluginCliRegistry(options: PluginLoadOptions = {}) {
  return loadZavorthPlugins({
    ...options,
    mode: "cli-metadata",
    activate: false,
  });
}

export { loadZavorthPlugins };
export type { PluginLoadOptions };
