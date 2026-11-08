// Real workspace contract for memory engine foundation concerns.

export {
  resolveAgentContextLimits,
  resolveAgentDir,
  resolveAgentWorkspaceDir,
  resolveDefaultAgentId,
  resolveSessionAgentId,
} from "./host/zavorth-runtime-agent.js";
export {
  resolveMemorySearchConfig,
  resolveMemorySearchSyncConfig,
  type ResolvedMemorySearchConfig,
  type ResolvedMemorySearchSyncConfig,
} from "./host/zavorth-runtime-agent.js";
export { parseDurationMs } from "./host/zavorth-runtime-config.js";
export { resolveStateDir } from "./host/zavorth-runtime-config.js";
export { resolveSessionTranscriptsDirForAgent } from "./host/zavorth-runtime-config.js";
export {
  hasConfiguredSecretInput,
  normalizeResolvedSecretInputString,
} from "./host/zavorth-runtime-config.js";
export { root } from "./host/zavorth-runtime-io.js";
export { isPathInside } from "./host/fs-utils.js";
export { createSubsystemLogger } from "./host/zavorth-runtime-io.js";
export { detectMime } from "./host/zavorth-runtime-io.js";
export { resolveGlobalSingleton } from "./host/zavorth-runtime-io.js";
export { onSessionTranscriptUpdate } from "./host/zavorth-runtime-session.js";
export { splitShellArgs } from "./host/zavorth-runtime-io.js";
export { runTasksWithConcurrency } from "./host/zavorth-runtime-io.js";
export {
  shortenHomeInString,
  shortenHomePath,
  resolveUserPath,
  truncateUtf16Safe,
} from "./host/zavorth-runtime-io.js";
export type { ZavorthConfig } from "./host/zavorth-runtime-config.js";
export type { SecretInput } from "./host/zavorth-runtime-config.js";
export type { MemoryCitationsMode } from "./host/zavorth-runtime-config.js";
export type { MemorySearchConfig } from "./host/zavorth-runtime-config.js";
