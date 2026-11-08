import {
  extractAssistantTextForPhase,
  resolveAssistantMessagePhase,
} from "../../../../../src/shared/chat-message-content.js";
import type { MessageGroup } from "../../../lib/chat/chat-types.ts";
import { extractTextCached } from "../../../lib/chat/message-extract.ts";
import { isKeyedAssistantStreamFallbackMessage } from "../../../pages/chat/chat-thread-run-identity.ts";
import { assistantGroupIsIndependentBoundary } from "../../../pages/chat/chat-turn-boundary.ts";
import { extractMessageMediaText } from "../../../pages/chat/components/chat-message-media.ts";
import { readLiveTerminalDisposition } from "../../../pages/chat/terminal-message-identity.ts";

function extractRecord(candidate: unknown): Record<string, unknown> | null {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
    ? (candidate as Record<string, unknown>)
    : null;
}

const INTERRUPT_STOP_REASONS = new Set([
  "aborted",
  "cancelled",
  "canceled",
  "timeout",
  "timed_out",
]);

/**
 * Domain Service evaluating conversational turn lifecycle, phase ownership, and abort signals.
 */
export class AssistantReplyClassifierService {
  static isVoiceTranscriptPayload(message: unknown): boolean {
    const data = extractRecord(message);
    if (!data || data.role !== "assistant") {
      return false;
    }
    const internalMeta = extractRecord(data["__zavorth"]);
    return internalMeta?.voiceTranscript === "provider-owned";
  }

  static isTurnInterrupted(message: unknown): boolean {
    const data = extractRecord(message);
    if (!data) {
      return false;
    }
    const reason = typeof data.stopReason === "string" ? data.stopReason.toLowerCase() : "";
    const hasTerminalDisposition = readLiveTerminalDisposition(message) !== null;
    const hasAbortSignal = extractRecord(data.zavorthAbort)?.aborted === true;
    return hasTerminalDisposition || hasAbortSignal || INTERRUPT_STOP_REASONS.has(reason);
  }

  static determineReplyPhase(message: unknown): "commentary" | "final_answer" | undefined {
    if (isKeyedAssistantStreamFallbackMessage(message)) {
      return "commentary";
    }

    if (extractAssistantTextForPhase(message, { phase: "final_answer" })) {
      return "final_answer";
    }

    const explicitPhase = resolveAssistantMessagePhase(message);
    if (explicitPhase) {
      return explicitPhase;
    }

    const data = extractRecord(message);
    const meta = extractRecord(data?.["__zavorth"]);
    const isAppServerTerminal =
      meta?.mirrorOrigin === "codex-app-server" &&
      meta.runTerminal === true &&
      data?.stopReason === "stop" &&
      !this.isTurnInterrupted(message);

    return isAppServerTerminal ? "final_answer" : undefined;
  }

  static canMessageClaimTurnActions(message: unknown, requireExplicitAnswer = false): boolean {
    const data = extractRecord(message);
    const phase = this.determineReplyPhase(message);
    const reason = data?.stopReason;
    const meta = extractRecord(data?.["__zavorth"]);

    const text = extractTextCached(message)?.trim();
    const media = extractMessageMediaText(message);
    const hasContent = Boolean(text || media);

    if (!hasContent || this.isTurnInterrupted(message) || this.isVoiceTranscriptPayload(message)) {
      return false;
    }

    if (
      phase === "commentary" ||
      reason === "toolUse" ||
      reason === "error" ||
      (meta?.mirrorOrigin === "codex-app-server" && meta.runTerminal !== true)
    ) {
      return false;
    }

    return !requireExplicitAnswer || phase === "final_answer" || reason === "stop";
  }

  static classifyMessageKind(message: unknown, visibleContent: MessageGroup["visibleContent"]) {
    if (this.isVoiceTranscriptPayload(message)) {
      return "voice-transcript";
    }

    const phase = this.determineReplyPhase(message);
    if (phase) {
      return phase;
    }

    const data = extractRecord(message);
    if (data?.stopReason === "toolUse") {
      return "commentary";
    }

    return visibleContent === "none" ? "activity" : "reply";
  }

  static hasRunEndedInFailure(group: MessageGroup): boolean {
    return group.messages.some(({ message }) => {
      const data = extractRecord(message);
      return this.isTurnInterrupted(message) || data?.stopReason === "error";
    });
  }

  static canGroupDisplayActiveRunStatus(group: MessageGroup): boolean {
    const isAssistant = group.role.toLowerCase() === "assistant";
    if (!isAssistant || assistantGroupIsIndependentBoundary(group)) {
      return false;
    }
    const hasVoice = group.messages.some(({ message }) => this.isVoiceTranscriptPayload(message));
    if (hasVoice) {
      return false;
    }
    return group.visibleContent === "text" || group.visibleContent === "non-text";
  }
}
