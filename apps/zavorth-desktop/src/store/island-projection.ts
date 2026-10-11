import type { ChatMessage } from '@/lib/chat-messages';
import type { SubagentStatus } from '@/store/subagents';

import type {
  IslandApprovalRequest,
  IslandChatEntry,
  IslandControl,
  IslandStatePayload,
  IslandSubagentSummary,
} from './island-types';

/**
 * ISLAND PROJECTION — the pure mapping from main-window session state to the
 * Dynamic Island's wire payload. This module has ZERO runtime imports (every
 * dependency is a type import, erased at transpile) so the alias-less root
 * test harness can exercise the contract directly. The bridge hook
 * (`use-island-bridge.ts`) owns every store read and injects the one runtime
 * dependency: transcript text extraction.
 */

/** How many trailing chat entries ride each island state push. */
export const ISLAND_CHAT_HISTORY_LIMIT = 20;

/**
 * Provider saturation codes the turn error surface classifies (see
 * `lib/error-surface.ts` ERROR_CODE_KEYS — the gateway stamps these on
 * `message.complete` status "error" frames via agent/error_surface.py).
 */
const RATE_LIMIT_ERROR_CODES: ReadonlySet<string> = new Set([
  'free_tier_rate_limited',
  'rate_limit',
  'upstream_rate_limit',
]);

/**
 * Older backends never send `error_surface`; the terminal frame's raw error
 * text is the documented fallback signal (lib/error-surface.ts advisory
 * contract). Deliberately narrow so a generic server error or timeout never
 * reads as a rate limit.
 */
const RATE_LIMIT_ERROR_TEXT_RE = /rate.?limit|too many requests|\b429\b/i;

/** Subagent rows the bridge resolved from the live subagents store. */
export interface IslandSubagentSource {
  id: string;
  goal?: string;
  status: SubagentStatus;
  currentTool?: string;
}

/**
 * Approval row as the prompts store shapes it. `diffSnippet` is part of the
 * structural contract so a future diff-bearing approval model flows through
 * unchanged; the current gateway approval model simply never sets it.
 */
export interface IslandApprovalSource {
  command: string;
  description?: string;
  diffSnippet?: string;
  requestId?: string;
  serverRequestId?: string;
  sessionId: string | null;
}

export interface IslandPayloadInput {
  activeApproval: IslandApprovalSource | null;
  activeSessionId: string | null;
  activeSubagentsCount: number;
  isAwaiting: boolean;
  isBusy: boolean;
  /** Active session transcript (authoritative slice, or draft while fresh). */
  messages: readonly ChatMessage[];
  /** Injected transcript text extractor — the real `chatMessageText`. */
  messageText: (message: ChatMessage) => string;
  subagents: readonly IslandSubagentSource[];
}

/** Same danger grading the bridge has always applied to approval commands. */
function computeDangerLevel(command: string): 'low' | 'medium' | 'high' {
  const normalized = command.toLowerCase();
  if (
    normalized.includes('rm -rf') ||
    normalized.includes('sudo') ||
    normalized.includes('drop database') ||
    normalized.includes('delete from') ||
    normalized.includes(':(){ :|:& };:')
  ) {
    return 'high';
  }
  if (
    normalized.includes('chmod') ||
    normalized.includes('chown') ||
    normalized.includes('curl') ||
    normalized.includes('wget') ||
    normalized.includes('npm publish') ||
    normalized.includes('git push --force')
  ) {
    return 'medium';
  }
  return 'low';
}

function islandApprovalRequest(activeApproval: IslandApprovalSource): IslandApprovalRequest {
  return {
    id:
      activeApproval.requestId ||
      activeApproval.serverRequestId ||
      `approval-${Date.now()}`,
    requestId: activeApproval.requestId,
    serverRequestId: activeApproval.serverRequestId,
    sessionId: activeApproval.sessionId,
    command: activeApproval.command,
    description:
      activeApproval.description || 'Action requires authorization',
    dangerLevel: computeDangerLevel(activeApproval.command),
    ...(activeApproval.diffSnippet
      ? { diffSnippet: activeApproval.diffSnippet }
      : {}),
  };
}

function islandSubagentSummaries(
  subagents: readonly IslandSubagentSource[]
): IslandSubagentSummary[] {
  return subagents.slice(0, 32).map((s) => ({
    id: s.id,
    goal: s.goal || 'Processing subagent workload',
    status: s.status,
    currentTool: s.currentTool,
  }));
}

/**
 * Bounded user/assistant mirror of the active transcript: hidden rows,
 * non-conversational roles (system/tool), and empty-text bubbles are skipped;
 * only the trailing `ISLAND_CHAT_HISTORY_LIMIT` entries ride the payload.
 */
export function islandChatHistory(
  messages: readonly ChatMessage[],
  messageText: (message: ChatMessage) => string
): IslandChatEntry[] {
  // Only the trailing window can enter the history; bound the scan so long
  // transcripts don't pay full-text extraction on every streaming flush.
  const candidates = messages.slice(-ISLAND_CHAT_HISTORY_LIMIT * 3);
  const entries: IslandChatEntry[] = [];

  for (const message of candidates) {
    if (
      message.hidden ||
      (message.role !== 'user' && message.role !== 'assistant')
    ) {
      continue;
    }

    const content = messageText(message).trim();

    if (!content) {
      continue;
    }

    entries.push({ id: entries.length, role: message.role, content });
  }

  return entries.slice(-ISLAND_CHAT_HISTORY_LIMIT);
}

/**
 * Whether the transcript's terminal state is a provider rate-limit failure.
 * The last visible row decides: a rate-limited failure only counts while
 * nothing has happened after it — a retry, a fresh prompt, or a successful
 * turn clears the mood on the next push. Structured `error_surface` codes win
 * (newer gateways); the raw error text is the narrow legacy fallback.
 */
export function islandRateLimited(messages: readonly ChatMessage[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];

    if (message.hidden) {
      continue;
    }

    if (message.role !== 'assistant') {
      return false;
    }

    const surface = message.errorSurface;

    if (surface && RATE_LIMIT_ERROR_CODES.has(surface.code)) {
      return true;
    }

    if (
      !surface &&
      message.error &&
      RATE_LIMIT_ERROR_TEXT_RE.test(message.error)
    ) {
      return true;
    }

    return false;
  }

  return false;
}

/** Project the main window's live session state into the island payload. */
export function buildIslandStatePayload(
  input: IslandPayloadInput
): IslandStatePayload {
  return {
    activeSessionId: input.activeSessionId,
    isBusy: input.isBusy,
    isAwaiting: input.isAwaiting,
    activeSubagentsCount: input.activeSubagentsCount,
    subagents: islandSubagentSummaries(input.subagents),
    approvalRequest: input.activeApproval
      ? islandApprovalRequest(input.activeApproval)
      : null,
    chatHistory: islandChatHistory(input.messages, input.messageText),
    ...(islandRateLimited(input.messages)
      ? { moodOverride: 'ratelimit' as const }
      : {}),
  };
}

/** Chat-submit wiring shared with the main composer. */
export interface IslandChatSubmitDeps {
  /** The main composer's submit path (`usePromptActions().submitText`). */
  submitText: (text: string) => Promise<unknown> | unknown;
  /** Stage file paths as composer attachments (the existing file-drop flow). */
  attachFilePaths: (filePaths: readonly string[]) => void;
}

/**
 * Forward an island chat query into the main window: the text rides the SAME
 * submit machinery the composer uses, and an island-dropped file context is
 * staged as a composer attachment first — exactly what file-drop already
 * does — so submit-time attachment sync carries it into the turn.
 */
export function dispatchIslandChatQuery(
  control: Extract<IslandControl, { type: 'chat-query' }>,
  deps: IslandChatSubmitDeps
): void {
  const query = control.query.trim();

  if (!query) {
    return;
  }

  if (control.fileContext) {
    deps.attachFilePaths([control.fileContext]);
  }

  try {
    void Promise.resolve(deps.submitText(query)).catch((err: unknown) => {
      console.error('[IslandBridge] Failed to submit island chat query:', err);
    });
  } catch (err) {
    console.error('[IslandBridge] Failed to submit island chat query:', err);
  }
}
