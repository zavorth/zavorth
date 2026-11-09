import type { ChatMessage } from '@/lib/chat-messages';
import type { SubagentStatus } from '@/store/subagents';
import type { UsageStats } from '@/types/zavorth';

import type {
  IslandApprovalRequest,
  IslandChatEntry,
  IslandControl,
  IslandLiveDiff,
  IslandPlanUsage,
  IslandStatePayload,
  IslandSubagentSummary,
} from './island-types';

/**
 * ISLAND PROJECTION — the pure mapping from main-window session state to the
 * Dynamic Island's wire payload. This module has ZERO runtime imports (every
 * dependency is a type import, erased at transpile) so the alias-less root
 * test harness can exercise the contract directly. The bridge hook
 * (`use-island-bridge.ts`) owns every store read and injects the runtime
 * dependencies: transcript text extraction and the per-tool-call inline
 * diff lookup (`store/tool-diffs.ts`).
 */

/** How many trailing chat entries ride each island state push. */
export const ISLAND_CHAT_HISTORY_LIMIT = 20;

/** How many leading lines of the turn's most recent diff ride the payload. */
export const ISLAND_LIVE_DIFF_SNIPPET_LINES = 20;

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

/**
 * Server-truth usage snapshot for the island's plan-usage seam. The bridge
 * derives it from the ACTIVE session's `UsageStats` — the gateway's
 * `message.complete` `payload.usage`, mirrored in `$currentUsage` and the
 * per-session cached state (session.ts / session-states) — so no surface
 * ever mints its own token counter. `tokensUsed` rides only when the
 * server reported a usable number (see `islandPlanUsageSourceFromUsage`).
 */
export interface IslandPlanUsageSource {
  /** Tokens consumed by the active session (usage.total, or input+output). */
  tokensUsed?: number;
}

export interface IslandPayloadInput {
  activeApproval: IslandApprovalSource | null;
  /**
   * Model of the active session, as the gateway reports it (session.info
   * `payload.model`, mirrored per-runtime in `ClientSessionState.model`).
   * Injected by the bridge like every other runtime dependency; undefined
   * when the active session has no state or no model — never fabricated.
   */
  activeModel?: string;
  activeSessionId: string | null;
  activeSubagentsCount: number;
  isAwaiting: boolean;
  isBusy: boolean;
  /** Active session transcript (authoritative slice, or draft while fresh). */
  messages: readonly ChatMessage[];
  /** Injected transcript text extractor — the real `chatMessageText`. */
  messageText: (message: ChatMessage) => string;
  /**
   * Injected server-truth usage for the active session, shaped by
   * `islandPlanUsageSourceFromUsage` from the gateway's `UsageStats`.
   * Same injection seam as `messageText`/`toolDiff`: pure data in, no
   * store reads inside the projection.
   */
  planUsageSource?: IslandPlanUsageSource;
  /** Injected inline-diff lookup — the real `getToolDiff` (tool-diffs.ts). */
  toolDiff: (toolCallId: string) => string;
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
 * Assistant rows carry `model` — the active session's injected model string,
 * relayed verbatim with zero provider sniffing; user rows never do. Absent
 * `activeModel` keeps every entry model-less, so the old wire contract stays
 * intact.
 */
export function islandChatHistory(
  messages: readonly ChatMessage[],
  messageText: (message: ChatMessage) => string,
  activeModel?: string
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

    entries.push({
      id: entries.length,
      role: message.role,
      content,
      ...(message.role === 'assistant' && activeModel
        ? { model: activeModel }
        : {}),
    });
  }

  return entries.slice(-ISLAND_CHAT_HISTORY_LIMIT);
}

/**
 * The matched provider saturation code for the transcript's terminal state,
 * or null when the conversation isn't rate-limited. The last visible row
 * decides: a rate-limited failure only counts while nothing has happened
 * after it — a retry, a fresh prompt, or a successful turn clears it on the
 * next push. Structured `error_surface` codes win (newer gateways); the raw
 * error text is the narrow legacy fallback (reported as 'rate_limit').
 */
export function islandRateLimitCode(
  messages: readonly ChatMessage[]
): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];

    if (message.hidden) {
      continue;
    }

    if (message.role !== 'assistant') {
      return null;
    }

    const surface = message.errorSurface;

    if (surface && RATE_LIMIT_ERROR_CODES.has(surface.code)) {
      return surface.code;
    }

    if (
      !surface &&
      message.error &&
      RATE_LIMIT_ERROR_TEXT_RE.test(message.error)
    ) {
      return 'rate_limit';
    }

    return null;
  }

  return null;
}

/**
 * Whether the transcript's terminal state is a provider rate-limit failure
 * (see `islandRateLimitCode` for the terminal-state semantics).
 */
export function islandRateLimited(messages: readonly ChatMessage[]): boolean {
  return islandRateLimitCode(messages) !== null;
}

/** Unified-diff line counters: `+` adds, `-` removes, `+++`/`---` headers
 * and everything else (context, `@@` hunks) count toward neither. Derived
 * from the diff text because the gateway's tool events carry no line
 * metrics — only the raw inline diff. */
function diffLineCounts(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;

  for (const line of diff.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) {
      continue;
    }
    if (line.startsWith('+')) {
      added += 1;
    } else if (line.startsWith('-')) {
      removed += 1;
    }
  }

  return { added, removed };
}

/**
 * File-edit footprint of the ACTIVE turn — everything after the transcript's
 * last visible user message. Each tool-call part in that window resolves its
 * recorded inline diff (keyed by the same `tool_id` the gateway stamps on
 * both the transcript part and the diff record); added/removed accumulate
 * across the whole turn while the snippet previews the most recent diff.
 * A new user message starts a fresh window, so the previous turn's diff
 * clears exactly when the session advances. Undefined when no tool in the
 * turn reported a diff.
 */
export function islandLiveDiff(
  messages: readonly ChatMessage[],
  toolDiff: (toolCallId: string) => string
): IslandLiveDiff | undefined {
  let turnStart = -1;

  for (let i = messages.length - 1; i >= 0; i--) {
    if (!messages[i].hidden && messages[i].role === 'user') {
      turnStart = i;
      break;
    }
  }

  if (turnStart < 0) {
    return undefined;
  }

  let added = 0;
  let removed = 0;
  let latestDiff = '';

  for (let i = turnStart + 1; i < messages.length; i++) {
    const message = messages[i];

    if (message.hidden) {
      continue;
    }

    for (const part of message.parts) {
      if (part.type !== 'tool-call') {
        continue;
      }

      const toolCallId = part.toolCallId;

      if (typeof toolCallId !== 'string' || !toolCallId) {
        continue;
      }

      const diff = toolDiff(toolCallId).trim();

      if (!diff) {
        continue;
      }

      const counts = diffLineCounts(diff);
      added += counts.added;
      removed += counts.removed;
      latestDiff = diff;
    }
  }

  if (!latestDiff) {
    return undefined;
  }

  const snippet = latestDiff
    .split('\n')
    .slice(0, ISLAND_LIVE_DIFF_SNIPPET_LINES)
    .join('\n');

  return {
    added,
    removed,
    ...(snippet ? { snippet } : {}),
  };
}

/**
 * Shape the active session's server-truth `UsageStats` into the seam's
 * `IslandPlanUsageSource`: the reported `total` when it is a finite
 * positive number, else the `input + output` sum when both parts are
 * finite (a broken total with sane parts must not zero the count), else
 * no token number at all. Pure so the alias-less root harness can test
 * the fallback ladder directly — the bridge injects it, the projection
 * validates it.
 */
export function islandPlanUsageSourceFromUsage(
  usage: Partial<Pick<UsageStats, 'input' | 'output' | 'total'>>
): IslandPlanUsageSource {
  const total = usage.total;

  if (typeof total === 'number' && Number.isFinite(total) && total > 0) {
    return { tokensUsed: total };
  }

  const input = usage.input;
  const output = usage.output;

  if (
    typeof input === 'number' &&
    Number.isFinite(input) &&
    typeof output === 'number' &&
    Number.isFinite(output)
  ) {
    return { tokensUsed: input + output };
  }

  return {};
}

/**
 * Plan usage for the island, from what the runtime really exposes. Two
 * independent signals, neither invented:
 *
 * - `saturated`/`windowLabel`: the provider rate-limit failure the turn
 *   error surface classifies (derivation unchanged — see
 *   `islandRateLimitCode`); 'Free tier' for the Zavorth free tier,
 *   'Provider rate limit' otherwise.
 * - `tokensUsed`: the server-truth token count injected via
 *   `planUsageSource`, accepted only as a finite number > 0.
 *
 * `tokensLimit` stays deliberately unset: the backend publishes no
 * token-quota window (no used/limit fields anywhere in the gateway
 * contract) — a documented gap, not a value to fabricate. Omitted entirely
 * when neither signal has anything real to report.
 */
export function islandPlanUsage(
  messages: readonly ChatMessage[],
  planUsageSource?: IslandPlanUsageSource
): IslandPlanUsage | undefined {
  const code = islandRateLimitCode(messages);
  const tokensUsed = planUsageSource?.tokensUsed;
  const hasTokensUsed =
    typeof tokensUsed === 'number' &&
    Number.isFinite(tokensUsed) &&
    tokensUsed > 0;

  if (!code && !hasTokensUsed) {
    return undefined;
  }

  const windowLabel =
    code === 'free_tier_rate_limited'
      ? 'Free tier'
      : code
        ? 'Provider rate limit'
        : undefined;

  return {
    saturated: code !== null,
    ...(windowLabel ? { windowLabel } : {}),
    ...(hasTokensUsed ? { tokensUsed } : {}),
  };
}

/** Project the main window's live session state into the island payload. */
export function buildIslandStatePayload(
  input: IslandPayloadInput
): IslandStatePayload {
  const liveDiff = islandLiveDiff(input.messages, input.toolDiff);
  const planUsage = islandPlanUsage(input.messages, input.planUsageSource);

  return {
    activeSessionId: input.activeSessionId,
    isBusy: input.isBusy,
    isAwaiting: input.isAwaiting,
    activeSubagentsCount: input.activeSubagentsCount,
    subagents: islandSubagentSummaries(input.subagents),
    approvalRequest: input.activeApproval
      ? islandApprovalRequest(input.activeApproval)
      : null,
    chatHistory: islandChatHistory(input.messages, input.messageText, input.activeModel),
    ...(islandRateLimited(input.messages)
      ? { moodOverride: 'ratelimit' as const }
      : {}),
    ...(liveDiff ? { liveDiff } : {}),
    ...(planUsage ? { planUsage } : {}),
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
