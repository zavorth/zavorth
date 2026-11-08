import type { PluginCompatRecord } from "./types.js";

// The final compatibility day precedes removal in the first January 2027 stable release.
const PREPARATION = {
  status: "deprecated",
  owner: "sdk",
  deprecated: "2026-10-13",
  warningStarts: "2026-10-13",
  removeAfter: "2026-12-31",
  diagnostics: [
    "TypeScript @deprecated annotations and actionable once-per-plugin-and-capability-family warnings per process on legacy use",
  ],
} as const;

export const ASYNC_SQLITE_PREPARATION_COMPAT_RECORDS = [
  {
    ...PREPARATION,
    code: "provider-model-capabilities-sync-read",
    replacement:
      "Await loadOpenRouterModelCapabilities(modelId), then read getLoadedOpenRouterModelCapabilities(modelId). The synchronous getter remains compatible through 2026-12-31; removal ships in the first January 2027 stable release.",
    docsPath: "/plugins/sdk-migration/sqlite-async",
    surfaces: [
      "zavorth/plugin-sdk/provider-stream.getOpenRouterModelCapabilities",
      "zavorth/plugin-sdk/provider-stream-family.getOpenRouterModelCapabilities",
    ],
  },
  {
    ...PREPARATION,
    code: "session-store-sync-readers",
    replacement:
      "Await getSessionEntryAsync, getConversationSessionAsync, readAmbientTranscriptWatermarkAsync, and loadTranscriptEvents. Synchronous readers retain their results during the stable deprecation period. Current entry lookup is not a substitute for historical transcript-key resolution.",
    docsPath: "/plugins/sdk-migration/how-to-migrate#await-session-and-transcript-readers",
    surfaces: [
      "zavorth/plugin-sdk/session-store-runtime.getSessionEntry",
      "zavorth/plugin-sdk/session-store-runtime.getConversationSession",
      "zavorth/plugin-sdk/session-store-runtime.readAmbientTranscriptWatermark",
      "zavorth/plugin-sdk/session-store-runtime.loadTranscriptEventsSync",
      "api.runtime.agent.session.getSessionEntry",
      "api.runtime.agent.session.getConversationSession",
    ],
  },
  {
    ...PREPARATION,
    code: "transcript-session-key-sync-resolution",
    replacement:
      "Await resolveTranscriptSessionKeyBySessionIdAsync from session-store-runtime. It preserves exact historical session-window resolution, including session IDs no longer selected by the current entry.",
    docsPath: "/plugins/sdk-migration/async-transcript-and-tts",
    surfaces: ["zavorth/plugin-sdk/session-store-runtime.resolveTranscriptSessionKeyBySessionId"],
  },
  {
    ...PREPARATION,
    code: "pending-input-sync-completion",
    replacement:
      "Await SessionPendingInputReceipt.completeAsync or UserTurnTranscriptRecorder.completeProcessingAsync before publishing completion. Await waitForPendingInputSettlement when supplied before releasing session admission. Bundled plugins target the current host and use the async companions directly; do not retry async failures synchronously.",
    docsPath: "/plugins/sdk-migration/how-to-migrate#await-session-transcript-persistence",
    surfaces: [
      "SessionPendingInputReceipt.complete",
      "UserTurnTranscriptRecorder.completeProcessing",
    ],
  },
  {
    ...PREPARATION,
    code: "session-catalog-sync-preparation",
    replacement:
      "Await readSessionTranscriptCatalogTitleAsync, prepareSessionCatalogSourceActorProjector, and prepareSessionCatalogGitHubLinker from session-transcript-runtime. Project the prepared facts synchronously and retain current disclosure authority at publication.",
    docsPath: "/plugins/sdk-migration/how-to-migrate#prepare-session-catalog-identities",
    surfaces: [
      "zavorth/plugin-sdk/session-transcript-runtime.readSessionTranscriptCatalogTitle",
      "zavorth/plugin-sdk/session-transcript-runtime.createSessionCatalogSourceActorProjector",
      "zavorth/plugin-sdk/session-transcript-runtime.createSessionCatalogGitHubLinker",
    ],
  },
  {
    ...PREPARATION,
    code: "channel-policy-sync-preparation",
    replacement:
      "Await resolveCommandAuthorizationAsync, resolveStoredModelOverrideAsync, resolveCommandArgMenuAsync, inspectConversationBindingAsync, and loadExecApprovalsReadOnlyAsync. Prepared results never replace live authorization at command execution or external side effects.",
    docsPath:
      "/plugins/sdk-migration/how-to-migrate#migrate-inspection-authorization-and-approval-factories",
    surfaces: [
      "zavorth/plugin-sdk/command-auth-native.resolveCommandAuthorization",
      "zavorth/plugin-sdk/command-auth-native.resolveStoredModelOverride",
      "zavorth/plugin-sdk/command-auth-native.resolveCommandArgMenu",
      "zavorth/plugin-sdk/conversation-binding-inspection-runtime.inspectConversationBinding",
      "zavorth/plugin-sdk/exec-approvals-runtime.loadExecApprovals",
    ],
  },
  {
    ...PREPARATION,
    code: "approval-routing-sync-preparation",
    replacement:
      "Use the Async-suffixed approval factories and resolvers, then await their returned eligibility and routing callbacks. Reuse resolveApprovalRequestSessionDeliveryAsync facts for one route decision. Factories remain synchronous; Async names describe their awaited callbacks. Keep live approval and delivery authority at the effect boundary.",
    docsPath:
      "/plugins/sdk-migration/how-to-migrate#migrate-inspection-authorization-and-approval-factories",
    surfaces: [
      "zavorth/plugin-sdk/approval-delivery-runtime.createApproverRestrictedNativeApprovalCapability",
      "zavorth/plugin-sdk/approval-handler-runtime.createChannelApprovalNativeRuntimeAdapter",
      "zavorth/plugin-sdk/approval-handler-adapter-runtime.createLazyChannelApprovalNativeRuntimeAdapter",
      "zavorth/plugin-sdk/approval-delivery-runtime.createApproverRestrictedNativeApprovalCapabilityFromForwardingRoutes",
      "zavorth/plugin-sdk/approval-native-runtime.createNativeApprovalChannelRouteGates",
      "zavorth/plugin-sdk/approval-native-runtime.createChannelNativeOriginTargetResolver",
      "zavorth/plugin-sdk/approval-client-runtime.createChannelExecApprovalProfile",
      "zavorth/plugin-sdk/approval-native-runtime.createChannelApproverDmTargetResolver",
      "zavorth/plugin-sdk/approval-native-runtime.createNativeApprovalForwardingFallbackSuppressor",
      "zavorth/plugin-sdk/approval-runtime.resolveExecApprovalSessionTarget",
      "zavorth/plugin-sdk/approval-runtime.resolveApprovalRequestSessionTarget",
      "zavorth/plugin-sdk/approval-runtime.resolveApprovalRequestOriginTarget",
      "zavorth/plugin-sdk/approval-native-runtime.resolveApprovalRequestAccountId",
      "zavorth/plugin-sdk/approval-native-runtime.resolveApprovalRequestChannelAccountId",
      "zavorth/plugin-sdk/approval-runtime.doesApprovalRequestMatchChannelAccount",
      "zavorth/plugin-sdk/approval-native-runtime.doesApprovalRequestSelectChannelAccount",
    ],
  },
  {
    ...PREPARATION,
    code: "debug-proxy-sync-capture",
    replacement:
      "Acquire acquireDebugProxyCaptureStoreAsync, await store operations, and await lease.release in finally. Use createDebugProxyCaptureReaderAsync and await reads. Use initializeDebugProxyCaptureAsync, captureHttpExchangeAsync, captureWsEventAsync, and finalizeDebugProxyCaptureAsync, including the context captureWsEventAsync companion. Do not fire and forget persistence or fall back after an async failure.",
    docsPath: "/plugins/sdk-migration/how-to-migrate#await-debug-proxy-capture",
    surfaces: [
      "zavorth/plugin-sdk/proxy-capture.DebugProxyCaptureReader",
      "zavorth/plugin-sdk/proxy-capture.DebugProxyCaptureStore",
      "zavorth/plugin-sdk/proxy-capture.getDebugProxyCaptureStore",
      "zavorth/plugin-sdk/proxy-capture.acquireDebugProxyCaptureStore",
      "zavorth/plugin-sdk/proxy-capture.closeDebugProxyCaptureStore",
      "zavorth/plugin-sdk/proxy-capture.createDebugProxyCaptureReader",
      "zavorth/plugin-sdk/proxy-capture.initializeDebugProxyCapture",
      "zavorth/plugin-sdk/proxy-capture.captureHttpExchange",
      "zavorth/plugin-sdk/proxy-capture.captureWsEvent",
      "zavorth/plugin-sdk/proxy-capture.finalizeDebugProxyCapture",
      "DebugProxyCaptureContext.captureWsEvent",
    ],
  },
] as const satisfies readonly PluginCompatRecord[];
