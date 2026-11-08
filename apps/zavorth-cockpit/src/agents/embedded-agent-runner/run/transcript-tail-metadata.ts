import { isTranscriptOnlyZavorthAssistantMessage } from "../../../shared/transcript-only-zavorth-assistant.js";
import type { SessionManager } from "../../sessions/index.js";

export const preserveTrailingTranscriptMetadata = (
  entry: ReturnType<SessionManager["getEntries"]>[number],
) =>
  entry.type === "custom" ||
  entry.type === "label" ||
  entry.type === "session_info" ||
  (entry.type === "message" && isTranscriptOnlyZavorthAssistantMessage(entry.message));
