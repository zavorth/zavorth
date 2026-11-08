import { isDeepStrictEqual } from "node:util";
import { isRecord } from "@zavorth/normalization-core/record-coerce";
import {
  isZavorthDeliveryMirrorAssistantMessage,
  ZAVORTH_TRANSCRIPT_ARTIFACT_API,
} from "../../shared/transcript-only-zavorth-assistant.js";

export function messagesMatchForIdempotentReplay(stored: unknown, candidate: unknown): boolean {
  const storedDelivery = isRecord(stored) ? stored.zavorthDelivery : undefined;
  // Shipped core and SDK mirrors did not retain URLs. Compare their original representation
  // without rewriting accepted bytes; an explicit mediaUrls field stays strict.
  const legacyMediaMirror =
    isRecord(stored) &&
    isZavorthDeliveryMirrorAssistantMessage(stored) &&
    (stored.api === ZAVORTH_TRANSCRIPT_ARTIFACT_API || stored.api === "openai-responses") &&
    (storedDelivery === undefined ||
      (isRecord(storedDelivery) && !Object.hasOwn(storedDelivery, "mediaUrls")));
  const serializedShape = (message: unknown, projectLegacyMedia = false): unknown => {
    if (!isRecord(message)) {
      return message;
    }
    const { timestamp: _timestamp, ...stable } = message;
    if (
      projectLegacyMedia &&
      isRecord(stable.zavorthDelivery) &&
      Array.isArray(stable.zavorthDelivery.mediaUrls) &&
      stable.zavorthDelivery.mediaUrls.every((url) => typeof url === "string")
    ) {
      const { mediaUrls: _mediaUrls, ...delivery } = stable.zavorthDelivery;
      if (storedDelivery === undefined && Object.keys(delivery).length === 0) {
        delete stable.zavorthDelivery;
      } else {
        stable.zavorthDelivery = delivery;
      }
    }
    const serialized = JSON.stringify(stable);
    return serialized === undefined ? undefined : JSON.parse(serialized);
  };
  return isDeepStrictEqual(serializedShape(stored), serializedShape(candidate, legacyMediaMirror));
}
