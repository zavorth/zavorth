export interface HistoryRecallMessage {
  readonly id?: string;
  readonly role: string;
  readonly content: string;
}

export interface HistoryRecallSession {
  readonly id: string;
  readonly title: string;
  readonly messages: readonly HistoryRecallMessage[];
}

export interface HistoryRecallQueryMatch {
  readonly query: string;
  readonly startIndex: number;
  readonly endIndex: number;
}

export interface HistoryRecallHit {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly messageId: string;
  readonly role: string;
  readonly snippet: string;
  readonly score: number;
}

export function extractHistoryRecallQuery(prompt: string): HistoryRecallQueryMatch | null {
  const match = /(?:^|\s)@history(?:\s+([^\n]*))?$/i.exec(prompt);
  if (!match) {
    return null;
  }
  const fullMatch = match[0];
  const leadingSpace = fullMatch.startsWith(' ') || fullMatch.startsWith('\t') ? 1 : 0;
  const startIndex = match.index + leadingSpace;
  const endIndex = prompt.length;
  const query = (match[1] ?? '').trim();
  return {
    query,
    startIndex,
    endIndex,
  };
}

export function searchLocalSessionHistory(
  query: string,
  sessions: readonly HistoryRecallSession[],
  limit = 6,
): readonly HistoryRecallHit[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);

  const hits: HistoryRecallHit[] = [];

  for (const session of sessions) {
    const titleLower = (session.title || '').toLowerCase();
    for (let idx = session.messages.length - 1; idx >= 0; idx -= 1) {
      const msg = session.messages[idx];
      if (!msg || typeof msg.content !== 'string') continue;
      const content = msg.content.trim();
      if (!content) continue;

      const contentLower = content.toLowerCase();
      let score = 0;

      if (tokens.length === 0) {
        score = 1;
      } else {
        let matchedAll = true;
        for (const token of tokens) {
          const inContent = contentLower.includes(token);
          const inTitle = titleLower.includes(token);
          if (!inContent && !inTitle) {
            matchedAll = false;
            break;
          }
          if (inContent) score += 2;
          if (inTitle) score += 1;
        }
        if (!matchedAll) continue;
      }

      const compact = content.replace(/\s+/g, ' ');
      const snippet = compact.length > 140 ? `${compact.slice(0, 137)}...` : compact;
      hits.push({
        sessionId: session.id,
        sessionTitle: session.title || session.id,
        messageId: msg.id || `${session.id}-${idx}`,
        role: msg.role,
        snippet,
        score,
      });
    }
  }

  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit));
}

export function formatHistorySnippetForPrompt(hit: HistoryRecallHit): string {
  return `[History: "${hit.sessionTitle}"] ${hit.snippet}`;
}

export function applyHistoryRecallHit(
  prompt: string,
  match: HistoryRecallQueryMatch,
  hit: HistoryRecallHit,
): string {
  const before = prompt.slice(0, match.startIndex);
  const after = prompt.slice(match.endIndex);
  const replacement = `${formatHistorySnippetForPrompt(hit)} `;
  return `${before}${replacement}${after}`.trimStart();
}
