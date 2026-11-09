import type { CronHistoryResult } from "@zavorth/gateway-protocol";
import { readChatThreadMessageIdentity } from "../../../lib/chat/history-message-identity.ts";
import { visibleChatHistoryMessages } from "../../../lib/chat/message-visibility.ts";
import { attachHistoryActivity } from "../../../pages/chat/chat-history-request.ts";

export { ChatHistoryBoundary } from "../../../pages/chat/components/chat-history-boundary.tsx";

function getTranscriptEntryKey(message: unknown): string | undefined {
  const identity = readChatThreadMessageIdentity(message);
  if (!identity) {
    return undefined;
  }
  return identity.externalSource
    ? `external:${identity.externalSource}`
    : identity.id
      ? `id:${identity.id}`
      : identity.sequence == null
        ? undefined
        : `seq:${identity.sequence}`;
}

export function prepareCronRunTranscriptMessages(result: CronHistoryResult, laterMessages?: unknown[]) {
  const visibleMessages = visibleChatHistoryMessages(attachHistoryActivity(result).messages);
  if (!laterMessages) {
    return visibleMessages;
  }
  const laterKeys = new Set(laterMessages.map(getTranscriptEntryKey).filter(Boolean));
  const overlapIndex = visibleMessages.findIndex((msg) => {
    const key = getTranscriptEntryKey(msg);
    return key !== undefined && laterKeys.has(key);
  });

  return [
    ...visibleMessages.slice(0, overlapIndex < 0 ? visibleMessages.length : overlapIndex),
    ...laterMessages,
  ];
}
