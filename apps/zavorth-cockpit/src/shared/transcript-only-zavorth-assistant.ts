import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER } from "../../packages/agent-core/src/harness/session/transcript-model.js";
import { MODEL_FALLBACK_NOTICE_KIND } from "./model-fallback-notice.js";

export { ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER } from "../../packages/agent-core/src/harness/session/transcript-model.js";
export const OPENCLAW_TRANSCRIPT_ARTIFACT_PROVIDER = ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER;

export const OPENCLAW_TRANSCRIPT_ARTIFACT_API = "zavorth-transcript" as const;
export const OPENCLAW_DELIVERY_MIRROR_MODEL = "delivery-mirror" as const;
export const SUBAGENT_COMPLETION_DIRECT_DELIVERY_KIND = "subagent-completion-direct" as const;
export const AUTOMATION_RESULT_MODEL = "automation-result" as const;
export const SUBAGENT_COMPLETION_RESULT_KIND = "subagent-completion" as const;
export const CRON_DIRECT_DELIVERY_CONTEXT_KIND = "cron-direct-delivery-context" as const;
export const PLUGIN_NOTICE_KIND = "plugin-notice" as const;
const OPENCLAW_GATEWAY_INJECTED_MODEL = "gateway-injected" as const;

const TRANSCRIPT_ONLY_OPENCLAW_ASSISTANT_MODELS = new Set<string>([
  OPENCLAW_DELIVERY_MIRROR_MODEL,
  OPENCLAW_GATEWAY_INJECTED_MODEL,
]);
const OPENCLAW_DELIVERY_MIRROR_KINDS = new Set([
  "channel-final",
  "channel-final-suppressed",
  "message-tool-source-reply",
  CRON_DIRECT_DELIVERY_CONTEXT_KIND,
  SUBAGENT_COMPLETION_DIRECT_DELIVERY_KIND,
  PLUGIN_NOTICE_KIND,
  MODEL_FALLBACK_NOTICE_KIND,
]);

function isZavorthDeliveryMirrorMarker(value: unknown): boolean {
  const kind = asOptionalRecord(value)?.kind;
  return typeof kind === "string" && OPENCLAW_DELIVERY_MIRROR_KINDS.has(kind);
}

export function isTranscriptOnlyZavorthAssistantModel(provider: unknown, model: unknown): boolean {
  return (
    provider === ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER &&
    typeof model === "string" &&
    TRANSCRIPT_ONLY_OPENCLAW_ASSISTANT_MODELS.has(model)
  );
}

export function isTranscriptOnlyZavorthAssistantMessage(message: unknown): boolean {
  const entry = asOptionalRecord(message);
  if (entry?.role !== "assistant") {
    return false;
  }
  if (isTranscriptOnlyZavorthAssistantModel(entry.provider, entry.model)) {
    return true;
  }
  return isZavorthDeliveryMirrorMarker(entry.openclawDeliveryMirror);
}

export function isZavorthMessageToolMirrorAssistantMessage(message: unknown): boolean {
  const entry = asOptionalRecord(message);
  return entry?.role === "assistant" && entry.openclawMessageToolMirror !== undefined;
}

export function isZavorthDeliveryMirrorAssistantMessage(message: unknown): boolean {
  const entry = asOptionalRecord(message);
  return (
    entry?.role === "assistant" &&
    entry.provider === ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER &&
    entry.model === OPENCLAW_DELIVERY_MIRROR_MODEL
  );
}

export function isZavorthSubagentCompletionMirrorAssistantMessage(message: unknown): boolean {
  const entry = asOptionalRecord(message);
  if (
    entry?.role === "assistant" &&
    entry.provider === ZAVORTH_TRANSCRIPT_ARTIFACT_PROVIDER &&
    entry.model === AUTOMATION_RESULT_MODEL &&
    asOptionalRecord(entry.openclawAutomation)?.kind === SUBAGENT_COMPLETION_RESULT_KIND
  ) {
    return true;
  }
  return (
    isZavorthDeliveryMirrorAssistantMessage(entry) &&
    asOptionalRecord(entry?.openclawDeliveryMirror)?.kind ===
      SUBAGENT_COMPLETION_DIRECT_DELIVERY_KIND
  );
}
