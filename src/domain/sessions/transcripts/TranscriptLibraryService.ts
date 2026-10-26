import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  senderName?: string;
  content: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface TranscriptRecord {
  sessionId: string;
  title: string;
  platform: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  participants: string[];
  messages: TranscriptMessage[];
  tags?: string[];
}

export interface TranscriptSummary {
  sessionId: string;
  title: string;
  platform: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  participants: string[];
  tags?: string[];
}

export interface TranscriptSearchResult {
  sessionId: string;
  title: string;
  platform: string;
  matchedSnippets: string[];
  score: number;
}

export interface TranscriptLibraryOptions {
  storageDir?: string;
  now?: () => Date;
}

export class TranscriptLibraryService {
  private readonly storagePath: string;
  private readonly now: () => Date;
  private readonly library: Map<string, TranscriptRecord> = new Map();

  constructor(options: TranscriptLibraryOptions = {}) {
    const dir = options.storageDir || path.resolve(process.cwd(), '.zavorth', 'transcripts');
    this.storagePath = path.join(dir, 'index.json');
    this.now = options.now || (() => new Date());
    this.load();
  }

  public indexSession(record: TranscriptRecord): void {
    this.library.set(record.sessionId, { ...record });
    this.save();
  }

  public appendTurn(
    sessionId: string,
    userTurn: { senderName?: string; content: string },
    assistantTurn: { content: string },
    options: { platform?: string; title?: string } = {},
  ): TranscriptRecord {
    const existing = this.library.get(sessionId);
    const timestamp = this.now().toISOString();

    const userMsg: TranscriptMessage = {
      id: `msg-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
      role: 'user',
      senderName: userTurn.senderName || 'User',
      content: userTurn.content,
      timestamp,
    };

    const assistantMsg: TranscriptMessage = {
      id: `msg-${Date.now() + 1}-${crypto.randomUUID().slice(0, 6)}`,
      role: 'assistant',
      senderName: 'Zavorth',
      content: assistantTurn.content,
      timestamp,
    };

    const participants = new Set(existing ? existing.participants : []);
    if (userTurn.senderName) {
      participants.add(userTurn.senderName);
    }
    participants.add('Zavorth');

    const updated: TranscriptRecord = {
      sessionId,
      title: options.title || existing?.title || `Session ${sessionId.slice(0, 8)}`,
      platform: options.platform || existing?.platform || 'web',
      createdAt: existing ? existing.createdAt : timestamp,
      updatedAt: timestamp,
      messages: existing ? [...existing.messages, userMsg, assistantMsg] : [userMsg, assistantMsg],
      messageCount: existing ? existing.messageCount + 2 : 2,
      participants: Array.from(participants),
      tags: existing?.tags || [],
    };

    this.library.set(sessionId, updated);
    this.save();
    return updated;
  }

  public getSession(sessionId: string): TranscriptRecord | null {
    const record = this.library.get(sessionId);
    return record ? { ...record } : null;
  }

  public listSessions(limit = 50): TranscriptSummary[] {
    const summaries: TranscriptSummary[] = [];
    for (const record of this.library.values()) {
      summaries.push({
        sessionId: record.sessionId,
        title: record.title,
        platform: record.platform,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        messageCount: record.messageCount,
        participants: record.participants,
        tags: record.tags,
      });
    }

    return summaries
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, limit);
  }

  public search(
    query: string,
    options: { platform?: string; participant?: string; limit?: number } = {},
  ): TranscriptSearchResult[] {
    const q = query.toLowerCase().trim();
    if (!q) {
      return [];
    }

    const results: TranscriptSearchResult[] = [];

    for (const record of this.library.values()) {
      if (options.platform && record.platform !== options.platform) {
        continue;
      }
      if (options.participant && !record.participants.some((p) => p.toLowerCase().includes(options.participant!.toLowerCase()))) {
        continue;
      }

      const snippets: string[] = [];
      let score = 0;

      if (record.title.toLowerCase().includes(q)) {
        score += 10;
        snippets.push(`Title match: "${record.title}"`);
      }

      for (const msg of record.messages) {
        if (msg.content.toLowerCase().includes(q)) {
          score += 1;
          const snippet = msg.content.length > 120 ? `${msg.content.slice(0, 117)}...` : msg.content;
          snippets.push(`[${msg.senderName || msg.role}]: ${snippet}`);
        }
      }

      if (score > 0) {
        results.push({
          sessionId: record.sessionId,
          title: record.title,
          platform: record.platform,
          matchedSnippets: snippets.slice(0, 3),
          score,
        });
      }
    }

    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, options.limit || 20);
  }

  public exportTranscript(sessionId: string, format: 'markdown' | 'json' | 'text'): string {
    const record = this.library.get(sessionId);
    if (!record) {
      throw new Error(`Transcript for session '${sessionId}' not found.`);
    }

    switch (format) {
      case 'json':
        return JSON.stringify(record, null, 2);

      case 'text':
        return record.messages
          .map((m) => `[${m.timestamp}] ${m.senderName || m.role}: ${m.content}`)
          .join('\n\n');

      case 'markdown':
      default: {
        const header = `# Transcript: ${record.title}\n\n- **Session ID**: \`${record.sessionId}\`\n- **Platform**: ${record.platform}\n- **Created**: ${record.createdAt}\n- **Participants**: ${record.participants.join(', ')}\n\n---\n\n`;
        const body = record.messages
          .map((m) => `### **${m.senderName || m.role}** *(${m.timestamp})*\n\n${m.content}\n`)
          .join('\n');
        return `${header}${body}`;
      }
    }
  }

  private load(): void {
    if (!fs.existsSync(this.storagePath)) {
      return;
    }

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const records = JSON.parse(raw) as TranscriptRecord[];
      if (Array.isArray(records)) {
        for (const r of records) {
          if (r && r.sessionId) {
            this.library.set(r.sessionId, r);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[TranscriptLibraryService] Failed to load transcripts: ${msg}`);
    }
  }

  private save(): void {
    try {
      const targetDir = path.dirname(this.storagePath);
      fs.mkdirSync(targetDir, { recursive: true });
      const records = Array.from(this.library.values());
      fs.writeFileSync(this.storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[TranscriptLibraryService] Failed to persist transcripts: ${msg}`);
    }
  }
}
