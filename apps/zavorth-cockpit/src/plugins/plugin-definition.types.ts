import type { ZavorthPluginApi } from "./plugin-api.types.js";
import type { ZavorthPluginConfigSchema } from "./plugin-config-schema.types.js";
import type { PluginKind } from "./plugin-kind.types.js";
import type {
  ZavorthPluginReloadRegistration,
  ZavorthPluginSecurityAuditCollector,
} from "./plugin-registration.types.js";
import type { ZavorthPluginNodeHostCommand } from "./types.node-host.js";

/** Module-level plugin definition loaded from a native plugin entry file. */
export type ZavorthPluginDefinition = {
  id?: string;
  name?: string;
  description?: string;
  version?: string;
  /**
   * @deprecated Declare exclusive plugin kind in `zavorth.plugin.json` via
   * manifest `kind`. Runtime-exported `kind` is kept as a compatibility
   * fallback for older plugins and may require loading plugin runtime on
   * metadata-only command paths.
   */
  kind?: PluginKind | PluginKind[];
  configSchema?: ZavorthPluginConfigSchema;
  reload?: ZavorthPluginReloadRegistration;
  nodeHostCommands?: ZavorthPluginNodeHostCommand[];
  securityAuditCollectors?: ZavorthPluginSecurityAuditCollector[];
  register?: (api: ZavorthPluginApi) => void;
};

export type ZavorthPluginModule = ZavorthPluginDefinition | ((api: ZavorthPluginApi) => void);
