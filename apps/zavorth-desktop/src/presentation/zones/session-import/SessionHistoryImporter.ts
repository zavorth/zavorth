import { rendererLogger } from '../../../core/logging/rendererLogger.js';
export type ExternalChatSource = 'chatgpt' | 'claude' | 'codex' | 'unknown';

export interface ImportedTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp?: number;
}

export interface ImportedSessionPreview {
  readonly id: string;
  readonly title: string;
  readonly source: ExternalChatSource;
  readonly turns: readonly ImportedTurn[];
  readonly createdAt: number;
}

function extractChatGptMappingTurns(mapping: Record<string, unknown>): readonly ImportedTurn[] {
  const turns: ImportedTurn[] = [];
  for (const node of Object.values(mapping)) {
    if (!node || typeof node !== 'object') continue;
    const message = (node as { message?: unknown }).message;
    if (!message || typeof message !== 'object') continue;
    const msgRec = message as Record<string, unknown>;
    const author = msgRec.author as { role?: unknown } | undefined;
    const role = author?.role === 'user' || author?.role === 'assistant' ? author.role : null;
    if (!role) continue;

    const contentObj = msgRec.content as { parts?: unknown[] } | undefined;
    const parts = Array.isArray(contentObj?.parts)
      ? contentObj.parts.filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      : [];
    if (parts.length === 0) continue;

    const createTime = typeof msgRec.create_time === 'number' ? msgRec.create_time * 1000 : undefined;
    turns.push({ role, content: parts.join('\n'), timestamp: createTime });
  }
  return turns;
}

function extractClaudeMessages(messages: readonly unknown[]): readonly ImportedTurn[] {
  const turns: ImportedTurn[] = [];
  for (const item of messages) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const sender = typeof rec.sender === 'string' ? rec.sender.toLowerCase() : '';
    const role: 'user' | 'assistant' | null =
      sender === 'human' || sender === 'user'
        ? 'user'
        : sender === 'assistant'
          ? 'assistant'
          : null;
    if (!role) continue;
    const text =
      typeof rec.text === 'string' && rec.text.trim()
        ? rec.text.trim()
        : Array.isArray(rec.content)
          ? rec.content
              .map((block) =>
                block && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string'
                  ? (block as { text: string }).text
                  : '',
              )
              .filter(Boolean)
              .join('\n')
          : '';
    if (!text) continue;
    const ts = typeof rec.created_at === 'string' ? Date.parse(rec.created_at) : undefined;
    turns.push({ role, content: text, timestamp: Number.isFinite(ts) ? ts : undefined });
  }
  return turns;
}

function parseCodexJsonl(raw: string): readonly ImportedSessionPreview[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const turns: ImportedTurn[] = [];
  let title = 'Codex Imported Session';

  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        title = parsed.title.trim();
      }
      const rawRole = typeof parsed.role === 'string' ? parsed.role.toLowerCase() : '';
      const role: 'user' | 'assistant' | null =
        rawRole === 'user' ? 'user' : rawRole === 'assistant' ? 'assistant' : null;
      const content =
        typeof parsed.content === 'string'
          ? parsed.content.trim()
          : typeof parsed.text === 'string'
            ? parsed.text.trim()
            : '';
      if (role && content) {
        turns.push({ role, content });
      }
    } catch (error) { rendererLogger.debug('skip malformed JSONL line', error); }
  }

  if (turns.length === 0) return [];
  return [
    {
      id: `codex-${Date.now().toString(36)}`,
      title,
      source: 'codex',
      turns,
      createdAt: Date.now(),
    },
  ];
}

/**
 * Auto-detects and parses exported conversations from ChatGPT, Claude, or Codex JSONL
 * into normalized Zavorth session previews.
 */
export function parseExternalChatExport(rawText: string): readonly ImportedSessionPreview[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // JSON array or object (ChatGPT / Claude export)
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const sessions: ImportedSessionPreview[] = [];

      items.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const rec = entry as Record<string, unknown>;

        if (rec.mapping && typeof rec.mapping === 'object') {
          const turns = extractChatGptMappingTurns(rec.mapping as Record<string, unknown>);
          if (turns.length > 0) {
            sessions.push({
              id: typeof rec.id === 'string' ? rec.id : `chatgpt-${idx}`,
              title:
                typeof rec.title === 'string' && rec.title.trim()
                  ? rec.title.trim()
                  : `ChatGPT Conversation #${idx + 1}`,
              source: 'chatgpt',
              turns,
              createdAt:
                typeof rec.create_time === 'number' ? rec.create_time * 1000 : Date.now(),
            });
          }
          return;
        }

        if (Array.isArray(rec.chat_messages)) {
          const turns = extractClaudeMessages(rec.chat_messages);
          if (turns.length > 0) {
            sessions.push({
              id: typeof rec.uuid === 'string' ? rec.uuid : `claude-${idx}`,
              title:
                typeof rec.name === 'string' && rec.name.trim()
                  ? rec.name.trim()
                  : `Claude Conversation #${idx + 1}`,
              source: 'claude',
              turns,
              createdAt:
                typeof rec.created_at === 'string' && Number.isFinite(Date.parse(rec.created_at))
                  ? Date.parse(rec.created_at)
                  : Date.now(),
            });
          }
        }
      });

      if (sessions.length > 0) return sessions;
    } catch (error) { rendererLogger.debug('Fallback to JSONL parser below', error); }
  }

  return parseCodexJsonl(trimmed);
}
