import { randomUUID } from 'node:crypto';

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
   * Branches the session by keeping its first `retainedTurns` turns.
   *
   * The store must delegate to the process-wide fork owner. The engine never
   * becomes a second history owner by copying messages itself.
   */
  forkByPrefix(
    sourceSessionId: string,
    retainedTurns: number,
    options?: {
      newSessionId?: string;
      title?: string;
      surface?: string;
      metadata?: Record<string, unknown>;
    },
  ): Promise<ZavorthForkSessionResult>;
}

/**
 * Universal conversation forking engine for Zavorth.
 * Operates agnostically across Web, Desktop, CLI, Telegram, Slack, Discord, and REST/SSE gateways.
 */
export class ZavorthSessionForkEngine {
  private readonly store: ZavorthSessionStoreAdapter;

  constructor(store: ZavorthSessionStoreAdapter) {
    this.store = store;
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
    }

    const newSessionId = input.customSessionId || `ses_fork_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const branchTitle = input.branchTitle?.trim() || `${source.title || 'Session'} (Fork #${sliceIndex})`;

    // The store delegates to the process-wide owner, which decides where the
    // branch is cut and records its lineage.
    return this.store.forkByPrefix(input.sourceSessionId, sliceIndex, {
      newSessionId,
      title: branchTitle,
      ...(input.surface ? { surface: input.surface } : {}),
      metadata: {
        ...(source.metadata ?? {}),
        ...(input.metadata ?? {}),
        isFork: true,
      },
    });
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
