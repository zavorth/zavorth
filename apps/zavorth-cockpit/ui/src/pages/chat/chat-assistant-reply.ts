import {
  extractAssistantTextForPhase,
  resolveAssistantMessagePhase,
} from "../../../../src/shared/chat-message-content.js";
import type { MessageGroup } from "../../lib/chat/chat-types.ts";
import { extractTextCached } from "../../lib/chat/message-extract.ts";
import { isKeyedAssistantStreamFallbackMessage } from "./chat-thread-run-identity.ts";
import { assistantGroupIsIndependentBoundary } from "./chat-turn-boundary.ts";
import { extractMessageMediaText } from "./components/chat-message-media.ts";
import { readLiveTerminalDisposition } from "./terminal-message-identity.ts";

function safeCastDictionary(raw: unknown): Record<string, unknown> | null {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

const TERMINAL_HALT_REASONS = new Set([
  "aborted",
  "cancelled",
  "canceled",
  "timeout",
  "timed_out",
]);

/**
 * SovereignAssistantReplyEvaluator computes conversation semantics, reply ownership,
 * and execution lifecycle states for incoming agent messages in the Zavorth Cockpit.
 */
export class SovereignAssistantReplyEvaluator {
  static isVoiceCallTranscript(candidate: unknown): boolean {
    const payload = safeCastDictionary(candidate);
    if (!payload || payload.role !== "assistant") {
      return false;
    }
    const internalMeta = safeCastDictionary(payload["__zavorth"]);
    return internalMeta?.voiceTranscript === "provider-owned";
  }

  static isRunExecutionInterrupted(candidate: unknown): boolean {
    const payload = safeCastDictionary(candidate);
    if (!payload) {
      return false;
    }
    const stopReasonCode = typeof payload.stopReason === "string" ? payload.stopReason.toLowerCase() : "";
    const isLiveDisposed = readLiveTerminalDisposition(candidate) !== null;
    const isAbortedPayload = safeCastDictionary(payload.zavorthAbort)?.aborted === true;
    const matchesHaltPattern = TERMINAL_HALT_REASONS.has(stopReasonCode);

    return isLiveDisposed || isAbortedPayload || matchesHaltPattern;
  }

  static determineReplyPhase(candidate: unknown): "commentary" | "final_answer" | undefined {
    if (isKeyedAssistantStreamFallbackMessage(candidate)) {
      return "commentary";
    }

    if (extractAssistantTextForPhase(candidate, { phase: "final_answer" })) {
      return "final_answer";
    }

    const intrinsicPhase = resolveAssistantMessagePhase(candidate);
    if (intrinsicPhase) {
      return intrinsicPhase;
    }

    const payload = safeCastDictionary(candidate);
    const metadata = safeCastDictionary(payload?.["__zavorth"]);
    const isCodexTerminalHalt =
      metadata?.mirrorOrigin === "codex-app-server" &&
      metadata.runTerminal === true &&
      payload?.stopReason === "stop" &&
      !this.isRunExecutionInterrupted(candidate);

    return isCodexTerminalHalt ? "final_answer" : undefined;
  }

  static canClaimTurnActions(candidate: unknown, requireExplicitAnswer = false): boolean {
    const payload = safeCastDictionary(candidate);
    const detectedPhase = this.determineReplyPhase(candidate);
    const stopReason = payload?.stopReason;
    const metadata = safeCastDictionary(payload?.["__zavorth"]);

    const textContent = extractTextCached(candidate)?.trim();
    const mediaContent = extractMessageMediaText(candidate);
    const hasVisibleOutput = Boolean(textContent || mediaContent);

    if (!hasVisibleOutput || this.isRunExecutionInterrupted(candidate) || this.isVoiceCallTranscript(candidate)) {
      return false;
    }

    if (
      detectedPhase === "commentary" ||
      stopReason === "toolUse" ||
      stopReason === "error" ||
      (metadata?.mirrorOrigin === "codex-app-server" && metadata.runTerminal !== true)
    ) {
      return false;
    }

    return !requireExplicitAnswer || detectedPhase === "final_answer" || stopReason === "stop";
  }

  static classifyMessageKind(candidate: unknown, displayTier: MessageGroup["visibleContent"]) {
    if (this.isVoiceCallTranscript(candidate)) {
      return "voice-transcript";
    }

    const explicitPhase = this.determineReplyPhase(candidate);
    if (explicitPhase) {
      return explicitPhase;
    }

    const payload = safeCastDictionary(candidate);
    if (payload?.stopReason === "toolUse") {
      return "commentary";
    }

    return displayTier === "none" ? "activity" : "reply";
  }

  static hasTerminalExecutionFailure(group: MessageGroup): boolean {
    return group.messages.some(({ message }) => {
      const payload = safeCastDictionary(message);
      return this.isRunExecutionInterrupted(message) || payload?.stopReason === "error";
    });
  }

  static canPresentActiveRunState(group: MessageGroup): boolean {
    const isAssistant = group.role.toLowerCase() === "assistant";
    if (!isAssistant || assistantGroupIsIndependentBoundary(group)) {
      return false;
    }
    const hasVoiceTranscript = group.messages.some(({ message }) => this.isVoiceCallTranscript(message));
    if (hasVoiceTranscript) {
      return false;
    }
    return group.visibleContent === "text" || group.visibleContent === "non-text";
  }
}

export const isProviderVoiceTranscript = SovereignAssistantReplyEvaluator.isVoiceCallTranscript;
export const assistantMessageIsInterrupted = SovereignAssistantReplyEvaluator.isRunExecutionInterrupted;
export const resolveAssistantReplyPhase = SovereignAssistantReplyEvaluator.determineReplyPhase;
export const assistantMessageCanOwnTurnActions = SovereignAssistantReplyEvaluator.canClaimTurnActions;
export const assistantMessageKind = SovereignAssistantReplyEvaluator.classifyMessageKind;
export const groupEndsRunInFailure = SovereignAssistantReplyEvaluator.hasTerminalExecutionFailure;
export const assistantGroupCanOwnActiveRunStatus = SovereignAssistantReplyEvaluator.canPresentActiveRunState;
