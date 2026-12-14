import { atom } from 'nanostores';
import type { MessageReactParams } from '@zavorth/gateway-client-core';

/**
 * Message reactions.
 *
 * One reaction per author (a re-tap retracts), and incoming agent reactions
 * are keyed by the durable row id so they survive a re-render. The wire
 * request is built here so the UI never spells the protocol by hand.
 */

/** The gateway names exactly two authors; anything else is treated as agent. */
export type ReactionAuthor = 'user' | 'agent';

/**
 * The six iOS-style tapbacks the message menu offers, in display order. They
 * live here, in the reaction domain, so the UI never spells a glyph inline and
 * the set stays the single source of truth for rendering and migration.
 */
export const TAPBACK_REACTIONS = ['❤️', '👍', '👎', '😂', '‼️', '❓'] as const;
export type TapbackReaction = (typeof TAPBACK_REACTIONS)[number];

export const TAPBACK_UP = '👍';
export const TAPBACK_DOWN = '👎';

const TAPBACK_SET: ReadonlySet<string> = new Set(TAPBACK_REACTIONS);

export function isTapbackReaction(value: string): value is TapbackReaction {
  return TAPBACK_SET.has(value);
}

/** Legacy thumbs-only storage values migrate to their tapback glyphs. */
export function migrateLegacyReaction(value: string): string {
  if (value === 'up') return TAPBACK_UP;
  if (value === 'down') return TAPBACK_DOWN;
  return value;
}

/** Translation key for the two tapbacks that have a named intent. */
export function tapbackLabelKey(
  reaction: string,
): 'chat.action.helpful' | 'chat.action.notHelpful' | null {
  if (reaction === TAPBACK_UP) return 'chat.action.helpful';
  if (reaction === TAPBACK_DOWN) return 'chat.action.notHelpful';
  return null;
}

export interface MessageReactionEntry {
  readonly emoji: string;
  readonly author: ReactionAuthor;
}

export interface PersistedReaction {
  readonly emoji: string;
  readonly author?: string;
}

export const $agentReactionsByRow = atom<Readonly<Record<string, readonly MessageReactionEntry[]>>>({});

export function applyAuthorReaction(
  reactions: readonly MessageReactionEntry[] | undefined,
  emoji: string | null,
  author: ReactionAuthor,
): readonly MessageReactionEntry[] {
  const without = (reactions ?? []).filter((entry) => entry.author !== author);
  if (!emoji) return without;
  return [...without, { emoji, author }];
}

/** The local half of a tapback: the same glyph retracts, a new one replaces. */
export function toggleUserReaction(previous: string | null | undefined, emoji: string): string | null {
  return previous === emoji ? null : emoji;
}

export function applyIncomingAgentReaction(rowId: string, emoji: string): void {
  const clean = emoji.trim();
  if (!rowId.trim() || !clean) return;
  const current = $agentReactionsByRow.get();
  const existing = current[rowId] ?? [];
  $agentReactionsByRow.set({
    ...current,
    [rowId]: applyAuthorReaction(existing, clean, 'agent'),
  });
}

/**
 * Adopt the authoritative list a successful `message.react` returns: the
 * agent half lands in the shared store, the user half is returned for the
 * caller's local map.
 */
export function applyPersistedReactions(
  rowId: number,
  reactions: readonly PersistedReaction[],
): { readonly userEmoji: string | null } {
  const key = String(rowId);
  const agentEntries: MessageReactionEntry[] = [];
  let userEmoji: string | null = null;

  for (const reaction of reactions) {
    const emoji = typeof reaction.emoji === 'string' ? reaction.emoji.trim() : '';
    if (!emoji) continue;
    if (reaction.author === 'user') {
      userEmoji = emoji;
      continue;
    }
    agentEntries.push({ emoji, author: 'agent' });
  }

  const current = $agentReactionsByRow.get();
  if (agentEntries.length === 0) {
    if (key in current) {
      const next = { ...current };
      delete next[key];
      $agentReactionsByRow.set(next);
    }
  } else {
    $agentReactionsByRow.set({ ...current, [key]: agentEntries });
  }

  return { userEmoji };
}

export function clearAgentReactions(rowId?: string): void {
  if (!rowId) {
    if (Object.keys($agentReactionsByRow.get()).length === 0) return;
    $agentReactionsByRow.set({});
    return;
  }
  const current = $agentReactionsByRow.get();
  if (!(rowId in current)) return;
  const next = { ...current };
  delete next[rowId];
  $agentReactionsByRow.set(next);
}

export interface ReactionRequestInput {
  readonly sessionId: string;
  readonly rowId?: number | null;
  readonly newestRole?: 'user' | 'assistant';
  readonly emoji: string | null;
  readonly author?: ReactionAuthor;
}

/** Wire params for `message.react`; snake_case is the gateway contract. */
export function reactionRequestParams(input: ReactionRequestInput): MessageReactParams {
  return {
    session_id: input.sessionId,
    ...(typeof input.rowId === 'number' && Number.isFinite(input.rowId)
      ? { row_id: input.rowId }
      : input.newestRole
        ? { newest_role: input.newestRole }
        : {}),
    emoji: input.emoji,
    author: input.author ?? 'user',
  };
}

/** A message id that addresses a persisted row, or null for optimistic rows. */
export function persistedRowId(messageId: string): number | null {
  const parsed = Number(messageId);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export interface MessageReactResultLike {
  readonly row_id?: unknown;
  readonly reactions?: readonly PersistedReaction[];
}

/** Normalize the untrusted response before it reaches renderer state. */
export function readMessageReactResult(result: unknown): {
  readonly rowId: number | null;
  readonly reactions: readonly PersistedReaction[];
} {
  const record = result && typeof result === 'object' ? (result as Record<string, unknown>) : {};
  const rowId =
    typeof record.row_id === 'number' && Number.isInteger(record.row_id) && record.row_id > 0
      ? record.row_id
      : null;
  const reactions = Array.isArray(record.reactions)
    ? (record.reactions as readonly PersistedReaction[])
    : [];
  return { rowId, reactions };
}
