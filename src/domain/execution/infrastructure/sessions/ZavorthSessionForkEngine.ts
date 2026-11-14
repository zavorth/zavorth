import * as crypto from 'node:crypto';

export interface ZavorthSessionTranscriptMessage {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool' | 'orchestrator';
  text: string;
  timestamp?: number;
  metadata?: Record<string, unknown>;
}

export interface ZavorthSessionLineage {
  parentSessionId: string;
  forkPointMessageId: string | null;
  forkPointTurnIndex: number;
  branchTitle: string;
  forkedAt: number;
  originatingSurface: string;
}

export interface ZavorthSessionRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ZavorthSessionTranscriptMessage[];
  lineage?: ZavorthSessionLineage | null;
  metadata?: Record<string, unknown>;
}

export interface ZavorthForkSessionInput {
  sourceSessionId: string;
  turnIndex?: number;
  messageId?: string;
  branchTitle?: string;
  surface?: string;
  customSessionId?: string;
  metadata?: Record<string, unknown>;
}

export interface ZavorthForkSessionResult {
  ok: boolean;
  forkedSessionId: string | null;
  sourceSessionId: string;
  messagesCopied: number;
  lineage: ZavorthSessionLineage | null;
  error?: string | null;
}

export interface ZavorthSessionStoreAdapter {
  getSession(sessionId: string): Promise<ZavorthSessionRecord | null>;
  saveSession(session: ZavorthSessionRecord): Promise<void>;
  listBranches?(parentSessionId: string): Promise<ZavorthSessionRecord[]>;
  /**
   * Optional capability: branch the session by keeping its first
   * `retainedTurns` turns. A store that owns the history (the event journal)
   * implements it, so the fork decision lives with the history instead of
   * being copied around by the engine.
   */
  forkByPrefix?(
    sourceSessionId: string,
    retainedTurns: number,
    options?: { newSessionId?: string; title?: string; surface?: string },
  ): Promise<ZavorthForkSessionResult>;
}

/**
 * In-memory fallback adapter for sessions when external database is not attached.
 */
export class ZavorthInMemorySessionStore implements ZavorthSessionStoreAdapter {
  private readonly sessions = new Map<string, ZavorthSessionRecord>();

  async getSession(sessionId: string): Promise<ZavorthSessionRecord | null> {
    const found = this.sessions.get(sessionId);
    if (!found) {
      return null;
    }
    return JSON.parse(JSON.stringify(found)) as ZavorthSessionRecord;
  }

  async saveSession(session: ZavorthSessionRecord): Promise<void> {
    this.sessions.set(session.id, JSON.parse(JSON.stringify(session)) as ZavorthSessionRecord);
  }

  async listBranches(parentSessionId: string): Promise<ZavorthSessionRecord[]> {
    const results: ZavorthSessionRecord[] = [];
    const values = Array.from(this.sessions.values());
    for (const item of values) {
      if (item.lineage?.parentSessionId === parentSessionId) {
        results.push(JSON.parse(JSON.stringify(item)) as ZavorthSessionRecord);
      }
    }
    return results;
  }
}

/**
 * Universal conversation forking engine for Zavorth.
 * Operates agnostically across Web, Desktop, CLI, Telegram, Slack, Discord, and REST/SSE gateways.
 */
export class ZavorthSessionForkEngine {
  private readonly store: ZavorthSessionStoreAdapter;

  constructor(store?: ZavorthSessionStoreAdapter) {
    this.store = store ?? new ZavorthInMemorySessionStore();
  }

  /**
   * Forks a conversation from a specific message ID or turn index.
   * Preserves full history up to that point and attaches lineage metadata.
   */
  async forkSession(input: ZavorthForkSessionInput): Promise<ZavorthForkSessionResult> {
    const source = await this.store.getSession(input.sourceSessionId);
    if (!source) {
      return {
        ok: false,
        forkedSessionId: null,
        sourceSessionId: input.sourceSessionId,
        messagesCopied: 0,
        lineage: null,
        error: `Source session not found: ${input.sourceSessionId}`,
      };
    }

    const messages = Array.isArray(source.messages) ? source.messages : [];
    let sliceIndex = messages.length;
    let targetMessageId: string | null = null;

    if (input.messageId) {
      const foundIdx = messages.findIndex((msg) => msg.id === input.messageId);
      if (foundIdx === -1) {
        return {
          ok: false,
          forkedSessionId: null,
          sourceSessionId: input.sourceSessionId,
          messagesCopied: 0,
          lineage: null,
          error: `Message ID ${input.messageId} not found in session ${input.sourceSessionId}`,
        };
      }
      sliceIndex = foundIdx + 1;
      targetMessageId = input.messageId;
    } else if (typeof input.turnIndex === 'number') {
      if (input.turnIndex < 0 || input.turnIndex >= messages.length) {
        return {
          ok: false,
          forkedSessionId: null,
          sourceSessionId: input.sourceSessionId,
          messagesCopied: 0,
          lineage: null,
          error: `Turn index ${input.turnIndex} out of bounds (0-${messages.length - 1})`,
        };
      }
      sliceIndex = input.turnIndex + 1;
      targetMessageId = messages[input.turnIndex]?.id ?? null;
    } else if (messages.length > 0) {
      targetMessageId = messages[messages.length - 1]?.id ?? null;
    }

    const copiedMessages: ZavorthSessionTranscriptMessage[] = messages
      .slice(0, sliceIndex)
      .map((msg) => ({
        ...msg,
        id: crypto.randomUUID(),
        metadata: {
          ...(msg.metadata ?? {}),
          forkSourceMessageId: msg.id,
        },
      }));

    const newSessionId = input.customSessionId || `session_fork_${crypto.randomUUID().slice(0, 12)}`;
    const branchTitle = input.branchTitle?.trim() || `${source.title || 'Session'} (Fork #${sliceIndex})`;

    // The store that owns the history decides where the branch is cut.
    if (this.store.forkByPrefix) {
      return this.store.forkByPrefix(input.sourceSessionId, sliceIndex, {
        newSessionId,
        title: branchTitle,
        surface: input.surface,
      });
    }

    const lineage: ZavorthSessionLineage = {
      parentSessionId: source.id,
      forkPointMessageId: targetMessageId,
      forkPointTurnIndex: sliceIndex - 1,
      branchTitle,
      forkedAt: Date.now(),
      originatingSurface: input.surface || 'generic',
    };

    const newRecord: ZavorthSessionRecord = {
      id: newSessionId,
      title: branchTitle,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: copiedMessages,
      lineage,
      metadata: {
        ...(source.metadata ?? {}),
        ...(input.metadata ?? {}),
        isFork: true,
      },
    };

    await this.store.saveSession(newRecord);

    return {
      ok: true,
      forkedSessionId: newSessionId,
      sourceSessionId: source.id,
      messagesCopied: copiedMessages.length,
      lineage,
      error: null,
    };
  }

  /**
   * Retrieves all branches for a given parent session.
   */
  async listBranches(parentSessionId: string): Promise<ZavorthSessionRecord[]> {
    if (this.store.listBranches) {
      return this.store.listBranches(parentSessionId);
    }
    return [];
  }
}
