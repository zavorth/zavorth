import { resolveToolStatus } from './toolStatus';

export interface TurnMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  at?: string;
  title?: string;
}

export interface MessageTurn {
  /** Stable id taken from the first message of the turn. */
  id: string;
  messages: TurnMessage[];
  /** First user text in the turn, if any. */
  userText: string | null;
  toolCount: number;
  errorCount: number;
  startedAt: number | null;
  endedAt: number | null;
}

/**
 * Group flat thread messages into turns. A new turn starts at every user
 * message; leading non-user messages form their own initial turn. Pure
 * derivation — no invented boundaries.
 */
export function groupMessagesIntoTurns(messages: TurnMessage[]): MessageTurn[] {
  const turns: MessageTurn[] = [];
  let current: TurnMessage[] = [];

  const flush = () => {
    if (current.length === 0) return;
    turns.push(summarizeTurn(current));
    current = [];
  };

  for (const message of messages) {
    if (message.role === 'user' && current.length > 0) {
      flush();
    }
    current.push(message);
  }
  flush();
  return turns;
}

function summarizeTurn(messages: TurnMessage[]): MessageTurn {
  const userText = messages.find((message) => message.role === 'user')?.content?.trim() || null;
  let toolCount = 0;
  let errorCount = 0;
  const stamps: number[] = [];

  for (const message of messages) {
    if (message.role === 'tool') {
      toolCount += 1;
      if (resolveToolStatus(message.content) === 'error') {
        errorCount += 1;
      }
    }
    if (message.at) {
      const parsed = Date.parse(message.at);
      if (Number.isFinite(parsed)) stamps.push(parsed);
    }
  }

  return {
    id: messages[0].id,
    messages,
    userText: userText && userText.length > 0 ? userText : null,
    toolCount,
    errorCount,
    startedAt: stamps.length > 0 ? Math.min(...stamps) : null,
    endedAt: stamps.length > 0 ? Math.max(...stamps) : null,
  };
}

/** Milliseconds between the first and last timestamped message, if known. */
export function turnDurationMs(turn: MessageTurn): number | null {
  if (turn.startedAt == null || turn.endedAt == null) return null;
  return Math.max(0, turn.endedAt - turn.startedAt);
}

/** Short human duration ("45s", "2m", "1h 5m"); null when unknown. */
export function formatTurnDuration(durationMs: number | null): string | null {
  if (durationMs == null) return null;
  const totalSeconds = Math.floor(durationMs / 1000);
  if (totalSeconds < 5) return null;
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `${hours}h ${rest}m` : `${hours}h`;
}

/** One-line excerpt for collapsed turns (no invented content). */
export function turnExcerpt(turn: MessageTurn, maxLength = 80): string {
  const source = (turn.userText || '').replace(/\s+/g, ' ').trim();
  if (!source) return '';
  return source.length > maxLength ? `${source.slice(0, maxLength - 1).trimEnd()}…` : source;
}
