/**
 * ACP Client Bridge — Universal Client Adapter for Desktop App, Dashboard, and Web Interfaces.
 * Unifies session management, live streaming, tool approval, and model catalogs.
 */

import {
  SessionPersistenceService,
  type SessionCostStatus,
  type SessionRecord,
} from '../../shared/infrastructure/storage/SessionPersistenceService.js';
import { DynamicModelCatalogService } from '../../domain/providers/catalog/DynamicModelCatalogService.js';
import { DynamicCostEstimator } from '../../domain/governance/pricing/DynamicCostEstimator.js';
import { ProviderFactory } from '../../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { resolveSessionForkService } from '../../domain/execution/infrastructure/sessions/SessionForkRuntime.js';
import { logger } from '../../logger.js';

export interface AcpClientStreamEvent {
  type: 'thought' | 'chunk' | 'tool_call' | 'tool_result' | 'done' | 'error';
  content?: string;
  toolName?: string;
  durationMs?: number;
  error?: string;
}

export interface AcpClientPromptResult {
  sessionId: string;
  response: string;
  /** Known cumulative spend in USD. Unpriced turns are excluded. */
  cost: number;
  /** Cost of the current turn, or null when its price is unknown. */
  turnCost: number | null;
  costStatus: SessionCostStatus;
  unpricedTurns: number;
  tokens: {
    input: number;
    output: number;
    reasoning: number;
    cache_read: number;
    cache_write: number;
  };
}

export interface IAcpClientTransport {
  send(method: string, params: Record<string, unknown>): Promise<unknown>;
  onEvent(handler: (event: AcpClientStreamEvent) => void): () => void;
}

export class AcpClientBridge {
  private activeSessionId: string | null = null;
  private eventHandlers: Set<(event: AcpClientStreamEvent) => void> = new Set();

  constructor() {}

  /**
   * Lists all available sessions from the unified persistent store.
   */
  async listSessions(limit = 50): Promise<SessionRecord[]> {
    return SessionPersistenceService.listSessions(limit);
  }

  /**
   * Retrieves or creates an active session.
   */
  async getOrCreateSession(title = 'New Desktop Session', model = 'Claude 3.7 Sonnet'): Promise<SessionRecord> {
    if (this.activeSessionId) {
      const existing = SessionPersistenceService.getSession(this.activeSessionId);
      if (existing) return existing;
    }

    const created = SessionPersistenceService.createSession({ title, model });
    this.activeSessionId = created.id;
    return created;
  }

  /**
   * Switches active session ID.
   */
  setActiveSession(sessionId: string): SessionRecord | null {
    const session = SessionPersistenceService.getSession(sessionId);
    if (session) {
      this.activeSessionId = session.id;
      return session;
    }
    return null;
  }

  /**
   * Returns current active session.
   */
  getActiveSession(): SessionRecord | null {
    if (!this.activeSessionId) return null;
    return SessionPersistenceService.getSession(this.activeSessionId);
  }

  /**
   * Forks the active session into a new branch.
   *
   * The branch is decided by the session journal (the owner of the history
   * and the lineage); the bridge only exposes the resulting session record.
   */
  async forkSession(sessionId: string, newTitle?: string): Promise<SessionRecord | null> {
    const runtime = resolveSessionForkService();

    const outcome = runtime.forkWholeSession(sessionId, {
      ...(newTitle ? { title: newTitle } : {}),
      surface: 'acp',
    });
    if (!outcome.ok) {
      if (outcome.reason === 'not-found') return null;
      throw new Error(outcome.error ?? 'The session fork failed.');
    }

    const forked = SessionPersistenceService.getSession(outcome.newSessionId);
    if (forked) {
      this.activeSessionId = forked.id;
    }
    return forked;
  }

  /**
   * Returns dynamic model catalog grouped by provider.
   */
  getModelCatalog(filter?: string) {
    return DynamicModelCatalogService.listProviders(filter);
  }

  /**
   * Registers a stream listener for real-time thoughts and tool events.
   */
  onStreamEvent(handler: (event: AcpClientStreamEvent) => void): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  protected emitEvent(event: AcpClientStreamEvent): void {
    for (const handler of this.eventHandlers) {
      try {
        handler(event);
      } catch (error) { logger.debug('Safe dispatch', error); }
    }
  }

  /**
   * Dispatches a prompt turn to the agent session and records cost.
   */
  async sendPrompt(
    sessionId: string,
    prompt: string,
    onChunk?: (text: string) => void
  ): Promise<AcpClientPromptResult> {
    const session = SessionPersistenceService.getSession(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    this.emitEvent({ type: 'thought', content: 'Analyzing request and inspecting project context...' });

    let responseText: string;
    let inputTokens = 0;
    let outputTokens = 0;
    let reasoningTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;

    try {
      const provider = ProviderFactory.create(session.model);
      const result = await provider.chat([
        { role: 'user', content: prompt },
      ]);

      responseText = result.content || '';
      inputTokens = result.tokens?.input ?? Math.max(10, prompt.length);
      outputTokens = result.tokens?.output ?? Math.max(20, responseText.length);
      reasoningTokens = result.tokens && 'reasoning' in result.tokens && typeof result.tokens.reasoning === 'number'
        ? result.tokens.reasoning
        : 0;
      cacheReadTokens = result.tokens?.cacheRead ?? 0;
      cacheWriteTokens = result.tokens?.cacheWrite ?? 0;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.emitEvent({ type: 'error', error: message });
      throw new Error(`Provider invocation failed: ${message}`);
    }

    if (onChunk) {
      onChunk(responseText);
    }
    this.emitEvent({ type: 'chunk', content: responseText });

    const turnCost = DynamicCostEstimator.estimateCost(session.model, {
      inputTokens,
      outputTokens,
      reasoningTokens,
      cacheReadTokens,
      cacheWriteTokens,
    });

    const knownCost = session.cost + (turnCost ?? 0);
    const unpricedTurns = (session.unpricedTurns ?? 0) + (turnCost === null ? 1 : 0);
    const costStatus: SessionCostStatus = session.costStatus === 'unknown'
      ? 'unknown'
      : session.costStatus === 'partial' || unpricedTurns > 0
        ? 'partial'
        : 'complete';
    const updatedTokens = {
      input: session.tokens.input + inputTokens,
      output: session.tokens.output + outputTokens,
      reasoning: session.tokens.reasoning + reasoningTokens,
      cache_read: session.tokens.cache_read + cacheReadTokens,
      cache_write: session.tokens.cache_write + cacheWriteTokens,
    };

    SessionPersistenceService.updateSession(sessionId, {
      cost: knownCost,
      costStatus,
      unpricedTurns,
      tokens: updatedTokens,
      messagesCount: session.messagesCount + 2,
    });

    this.emitEvent({ type: 'done' });

    return {
      sessionId,
      response: responseText,
      cost: knownCost,
      turnCost,
      costStatus,
      unpricedTurns,
      tokens: updatedTokens,
    };
  }
}
