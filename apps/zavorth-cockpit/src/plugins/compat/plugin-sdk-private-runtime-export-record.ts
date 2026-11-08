import type { PluginCompatRecord } from "./types.js";

/**
 * JavaScript-only SDK facades are not typed contracts, but published plugins link these names;
 * the contract test asserts each surface stays exported from its packaged subpath.
 */
export const PLUGIN_SDK_PRIVATE_RUNTIME_EXPORT_COMPAT_RECORD = {
  code: "plugin-sdk-private-runtime-shipped-exports",
  status: "deprecated",
  owner: "sdk",
  deprecated: "2026-10-15",
  warningStarts: "2026-10-15",
  removeAfter: "2027-01-15",
  replacement:
    "Import the helper from a typed public SDK subpath that exports it, or keep a plugin-local copy; these JavaScript-only runtime facades are not a typed third-party contract",
  docsPath: "/plugins/sdk-migration/compatibility-policy#private-runtime-facade-exports",
  surfaces: [
    "zavorth/plugin-sdk/acp-runtime.getAcpRuntimeBackend",
    "zavorth/plugin-sdk/approval-reaction-runtime.readApprovalReactionDeliveryMetadata",
    "zavorth/plugin-sdk/fetch-runtime.hasEnvHttpProxyConfigured",
    "zavorth/plugin-sdk/image-generation-core.resolveAgentModelPrimaryValue",
    "zavorth/plugin-sdk/image-generation-core.resolveApiKeyForProvider",
    "zavorth/plugin-sdk/memory-core-host-engine-embeddings.fetchRemoteEmbeddingVectors",
    "zavorth/plugin-sdk/memory-core-host-engine-embeddings.listMemoryEmbeddingProviders",
    "zavorth/plugin-sdk/memory-core-host-engine-storage.chunkMarkdown",
    "zavorth/plugin-sdk/memory-core-host-engine-storage.ensureDir",
    "zavorth/plugin-sdk/memory-core-host-runtime-files.listMemoryFiles",
    "zavorth/plugin-sdk/memory-core-host-runtime-files.normalizeExtraMemoryPaths",
    "zavorth/plugin-sdk/poll-runtime.resolvePollMaxSelections",
    "zavorth/plugin-sdk/provider-stream.createOpenRouterSystemCacheWrapper",
    "zavorth/plugin-sdk/provider-stream.resolveMoonshotThinkingType",
    "zavorth/plugin-sdk/provider-web-fetch.enablePluginInConfig",
    "zavorth/plugin-sdk/provider-web-fetch.jsonResult",
    "zavorth/plugin-sdk/provider-web-fetch.withTrustedWebToolsEndpoint",
    "zavorth/plugin-sdk/provider-web-fetch.wrapExternalContent",
    "zavorth/plugin-sdk/provider-web-fetch.wrapWebContent",
    "zavorth/plugin-sdk/provider-web-search.DEFAULT_TIMEOUT_SECONDS",
    "zavorth/plugin-sdk/provider-web-search.markdownToText",
    "zavorth/plugin-sdk/provider-web-search.setScopedCredentialValue",
    "zavorth/plugin-sdk/provider-web-search.setTopLevelCredentialValue",
    "zavorth/plugin-sdk/retry-runtime.createRateLimitRetryRunner",
    "zavorth/plugin-sdk/speech.readResponseTextLimited",
    "zavorth/plugin-sdk/speech.truncateErrorDetail",
    "zavorth/plugin-sdk/thread-bindings-runtime.resolveThreadBindingConversationIdFromBindingId",
    "zavorth/plugin-sdk/thread-bindings-runtime.resolveThreadBindingFarewellText",
    "zavorth/plugin-sdk/thread-bindings-runtime.resolveThreadBindingLifecycle",
  ],
  diagnostics: [
    "TypeScript @deprecated annotations and the private runtime shipped-export contract test",
  ],
} as const satisfies PluginCompatRecord;
