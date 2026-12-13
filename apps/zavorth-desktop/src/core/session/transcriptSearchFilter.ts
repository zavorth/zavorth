export type TranscriptContentFilter = 'all' | 'code' | 'widgets' | 'sources';

export interface SearchableTranscriptMessage {
  readonly id: string;
  readonly content: string;
  readonly widgetIds?: readonly string[] | undefined;
}

const FENCED_CODE_MARKER = '```';
const WIDGET_FENCE_PATTERN = /```(?:prism|zv-[a-z0-9-]+|mermaid|svg)\b/i;
const SOURCE_MARKER_PATTERN = /::citation\{|https?:\/\//i;

/** Returns whether a transcript message matches the selected structural content filter. */
export function matchesTranscriptFilter(
  message: SearchableTranscriptMessage,
  filter: TranscriptContentFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'code') {
    return message.content.includes(FENCED_CODE_MARKER);
  }
  if (filter === 'widgets') {
    return (
      (message.widgetIds !== undefined && message.widgetIds.length > 0) ||
      WIDGET_FENCE_PATTERN.test(message.content)
    );
  }
  return SOURCE_MARKER_PATTERN.test(message.content);
}

/**
 * Filters transcript messages by free-text query and/or structural content type.
 * Returns matching turn IDs in chronological order.
 */
export function filterTranscriptMessages(
  messages: readonly SearchableTranscriptMessage[],
  query: string,
  filter: TranscriptContentFilter,
): string[] {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery && filter === 'all') return [];

  return messages
    .filter((message) => {
      if (!matchesTranscriptFilter(message, filter)) return false;
      if (!normalizedQuery) return true;
      return message.content.toLowerCase().includes(normalizedQuery);
    })
    .map((message) => message.id);
}
