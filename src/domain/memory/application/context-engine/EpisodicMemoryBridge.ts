/**
 * EpisodicMemoryBridge - bridge between short-term and long-term memory.
 *
 * ContextEngine keeps a compact short-term sliding window. MemoryService owns
 * long-term storage, embeddings, and similarity recall. This bridge connects
 * both layers so compacted turns can be persisted and relevant memories can be
 * recalled before LLM calls.
 */

import type { ContextEvent } from './ContextEngine.js';
import { buildUntrustedContextBlock, sanitizeTrustPlaneText } from '../../../../contracts/security/TrustPlaneTextContract.js';
import type {
  MemoryStorePort,
  MemoryWriteDrainReportMirror,
  MemoryWriteWorkerPort,
  MemoryEntryMirror,
} from '../../../../contracts/runtime/MemoryRuntimePort.js';
import type { MemoryRelevanceGatePort } from '../scope/MemoryRelevanceGateService.js';
import { createMemoryCitation } from '../../domain/MemoryCitation.js';
import { logger } from '../../../../logger.js';

/** Bridge configuration. */
export interface EpisodicMemoryBridgeConfig {
  /** Max relevant memories to inject per turn. */
  maxRecallPerTurn: number;
  /** Minimum similarity score for recall. */
  recallThreshold: number;
  /** Whether to automatically persist episodes. */
  autoPersist: boolean;
  /** Whether to automatically recall memories in prepare(). */
  autoRecall: boolean;
  /** Max tokens for the consolidated episode. */
  maxEpisodeLength: number;
}

const DEFAULT_CONFIG: EpisodicMemoryBridgeConfig = {
  maxRecallPerTurn: 5,
  recallThreshold: 0.45,
  autoPersist: true,
  autoRecall: true,
  maxEpisodeLength: 500,
};

/** Consolidated episode ready for persistence. */
export interface ConsolidatedEpisode {
  /** Episode summary. */
  summary: string;
  /** Source surface. */
  surface: string;
  /** Start timestamp. */
  startedAt: string;
  /** End timestamp. */
  endedAt: string;
  /** Number of consolidated turns. */
  turnCount: number;
  /** Main detected topics. */
  topics: string[];
}

/** Automatic recall result. */
export interface RecallResult {
  /** Relevant memories found. */
  memories: Array<{
    key: string;
    value: string;
    category: string;
    relevanceScore?: number;
  }>;
  /** Formatted text for LLM prompt injection. */
  contextBlock: string;
  /** Number of memories searched. */
  totalSearched: number;
  /** Search time in milliseconds. */
  searchTimeMs: number;
}

export class EpisodicMemoryBridge {
  private readonly config: EpisodicMemoryBridgeConfig;
  private memoryService: MemoryStorePort | null = null;
  private relevanceGate: MemoryRelevanceGatePort | null = null;
  private backgroundWriter: MemoryWriteWorkerPort | null = null;
  private persistedEpisodeCount = 0;
  private recallCount = 0;

  constructor(config?: Partial<EpisodicMemoryBridgeConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Connects the bridge to MemoryService.
   * Called during bootstrap when MemoryService is available.
   *
   * The gate is optional. A bridge without one keeps serving what the store
   * answers, because a runtime without the authority over projects cannot
   * prove which facts belong to another project.
   */
  public attach(memoryService: MemoryStorePort, relevanceGate?: MemoryRelevanceGatePort | null): void {
    this.memoryService = memoryService;
    this.relevanceGate = relevanceGate ?? null;
    logger.info('[EpisodicMemoryBridge] Connected to MemoryService.', {
      relevanceGate: this.relevanceGate ? 'connected' : 'absent',
    });
  }

  /**
   * Routes episode persistence through the serialized background write worker
   * (bounded timeout + shutdown drain) instead of awaiting the store inline.
   */
  public attachBackgroundWriter(worker: MemoryWriteWorkerPort): void {
    this.backgroundWriter = worker;
    logger.info('[EpisodicMemoryBridge] Background memory write pipeline connected.', {
      backend: worker.backendName,
    });
  }

  /**
   * Shutdown primitive: drains the background write pipeline and reports
   * abandoned writes. Resolves an empty report when no writer is attached.
   */
  public drainBackgroundWrites(drainWindowMs?: number): Promise<MemoryWriteDrainReportMirror> {
    if (!this.backgroundWriter) {
      return Promise.resolve({ completed: 0, failed: 0, timedOut: 0, abandoned: 0 });
    }
    return this.backgroundWriter.drain(drainWindowMs);
  }

  /**
   * AUTO-PERSIST: Consolidates old ContextEvents into an episode and persists it in MemoryService.
   * Called by ContextEngine when the buffer exceeds its limit.
   *
   * @param events - Compacted ContextEngine events.
   * @param userId - User ID.
   * @param scopeId - Scope the episode belongs to. Required: an episode without
   *   a scope would be visible to every project of the user.
   */
  public async persistEpisode(events: ContextEvent[], userId: string, scopeId: string): Promise<void> {
    if (!this.config.autoPersist || events.length === 0) {
      return;
    }

    const scope = String(scopeId || '').trim();
    if (!scope) {
      throw new Error('EpisodicMemoryBridge requires a scope to persist an episode.');
    }

    try {
      const episode = this.consolidateEvents(events);
      const episodeKey = `episode_${episode.startedAt.replace(/[^0-9]/g, '').slice(0, 12)}`;
      // The episode is the consolidation of the events that produced it, so
      // the events are the citation: an episode that names no event cannot be
      // traced back to the conversation it came from.
      const citation = createMemoryCitation({
        origin: 'owner',
        eventIds: events.map((event) => event.id),
        references: [`episode:${episodeKey}`, `scope:${scope}`],
      });

      if (this.backgroundWriter) {
        // Governed v2 write path, serialized and timeout-bounded; the caller is
        // never delayed by a slow store.
        await this.backgroundWriter.enqueue({
          userId,
          content: episode.summary,
          options: {
            key: episodeKey,
            scopeId: scope,
            citation,
            metadata: {
              category: 'episode',
              surface: episode.surface,
              turnCount: episode.turnCount,
              topics: episode.topics,
              startedAt: episode.startedAt,
              endedAt: episode.endedAt,
            },
          },
        });
        this.persistedEpisodeCount += 1;
        return;
      }

      if (!this.memoryService) {
        return;
      }

      await this.memoryService.remember(
        userId,
        episodeKey,
        episode.summary,
        'episode',
        { scopeId: scope, citation },
      );

      this.persistedEpisodeCount++;

      logger.debug(
        `[EpisodicMemoryBridge] Episode persisted: ${episodeKey} (${episode.turnCount} turns, topics: ${episode.topics.join(', ')})`,
      );
    } catch (error: unknown) {
      logger.error('[EpisodicMemoryBridge] Failed to persist episode:', error);
    }
  }

  /**
   * AUTO-RECALL: Finds memories relevant to the current user message.
   * Returns a formatted context block for prompt injection.
   *
   * Called by ContextEngine.prepareAsync() before assembling the LLM payload.
   *
   * @param userMessage - Current user message.
   * @param userId - User ID.
   * @param scopeIds - Scopes the read may touch, most specific first (anchor,
   *   then the personal profile). Required: a read without a scope would
   *   return the memory of every project.
   * @returns RecallResult with memories and a context block.
   */
  public async recall(userMessage: string, userId: string, scopeIds: string[]): Promise<RecallResult> {
    const emptyResult: RecallResult = {
      memories: [],
      contextBlock: '',
      totalSearched: 0,
      searchTimeMs: 0,
    };

    if (!this.config.autoRecall || !this.memoryService) {
      return emptyResult;
    }

    const scopes = (scopeIds ?? []).map((scope) => String(scope || '').trim()).filter(Boolean);
    if (scopes.length === 0) {
      throw new Error('EpisodicMemoryBridge requires at least one scope to recall.');
    }

    const startTime = Date.now();

    try {
      const relevantMemories = await this.memoryService.listRelevant(
        userId,
        userMessage,
        this.config.maxRecallPerTurn,
        { scopeIds: scopes },
      );

      // The gate reads the same evidence the write path read: a fact of the
      // shared profile that provably belongs to another project does not
      // answer this session.
      const gatedMemories = await this.applyRelevanceGate(scopes, relevantMemories);

      const searchTimeMs = Date.now() - startTime;

      if (gatedMemories.length === 0) {
        return { ...emptyResult, searchTimeMs };
      }

      this.recallCount++;

      // A fact the operator was served has been used: the plane records the
      // hit, so a fact is never demoted for being unused while it answers.
      await this.recordHits(userId, gatedMemories);

      const memories = gatedMemories.map((m) => ({
        key: sanitizeTrustPlaneText(m.key, { maxChars: 96 }),
        value: sanitizeTrustPlaneText(m.value, { maxChars: 1000 }),
        category: sanitizeTrustPlaneText(m.category, { maxChars: 64 }),
      }));

      const contextBlock = this.formatContextBlock(memories);

      return {
        memories,
        contextBlock,
        totalSearched: gatedMemories.length,
        searchTimeMs,
      };
    } catch (error: unknown) {
      logger.error('[EpisodicMemoryBridge] Recall failed:', error);
      return { ...emptyResult, searchTimeMs: Date.now() - startTime };
    }
  }

  /**
   * The facts of the read that the gate admits, in the order the store
   * answered them.
   *
   * The first scope of a read is the anchor, because the ladder hands the
   * scopes most specific first. A gate that is not connected, a read without
   * an anchor and a store without a scoped answer all leave the read as it
   * was: the gate only removes, it never adds.
   */
  private async applyRelevanceGate(
    scopeIds: readonly string[],
    entries: readonly MemoryEntryMirror[],
  ): Promise<readonly MemoryEntryMirror[]> {
    const gate = this.relevanceGate;
    const anchorScopeId = scopeIds[0];
    if (!gate || !anchorScopeId || entries.length === 0) {
      return entries;
    }

    const decisions = await gate.decide({
      anchorScopeId,
      candidates: entries.map((entry) => ({
        key: entry.key,
        scopeId: entry.scope_id,
        text: `${entry.key}\n${entry.value}`,
      })),
    });

    const admitted = new Set(
      decisions
        .filter((decision) => decision.admitted)
        .map((decision) => `${decision.scopeId} ${decision.key}`),
    );

    return entries.filter((entry) => admitted.has(`${entry.scope_id} ${entry.key}`));
  }

  /**
   * Records one use for every fact the read served.
   *
   * A store that does not count leaves the question open, and a fact is never
   * demoted for a use the plane cannot prove. A write that fails is a failed
   * counter, not a failed recall: the operator still gets the answer.
   */
  private async recordHits(
    userId: string,
    served: readonly MemoryEntryMirror[],
  ): Promise<void> {
    const store = this.memoryService;
    if (!store?.bumpRecallCount || served.length === 0) {
      return;
    }

    for (const entry of served) {
      // The hit belongs to the fact that was served, in the scope it lives in:
      // the same key in two scopes is two facts, and only one was answered.
      try {
        await store.bumpRecallCount(userId, entry.key, [entry.scope_id]);
      } catch (error: unknown) {
        logger.debug('[EpisodicMemoryBridge] The recall counter did not record a hit.', error);
      }
    }
  }

  /**
   * Returns bridge usage stats.
   */
  public getStats(): {
    episodesPersisted: number;
    recallsPerformed: number;
    isAttached: boolean;
    config: EpisodicMemoryBridgeConfig;
  } {
    return {
      episodesPersisted: this.persistedEpisodeCount,
      recallsPerformed: this.recallCount,
      isAttached: this.memoryService !== null,
      config: this.config,
    };
  }

  /**
   * Consolidates ContextEvents into a summarized episode.
   */
  private consolidateEvents(events: ContextEvent[]): ConsolidatedEpisode {
    const userMessages: string[] = [];
    const assistantMessages: string[] = [];
    const surfaces = new Set<string>();

    for (const event of events) {
      surfaces.add(event.surface);
      if (event.role === 'user') {
        userMessages.push(event.content);
      } else if (event.role === 'assistant') {
        assistantMessages.push(event.content);
      }
    }

    const topics = this.extractTopics([...userMessages, ...assistantMessages]);

    // Build compact summary.
    const summaryParts: string[] = [];

    for (let i = 0; i < Math.min(userMessages.length, 5); i++) {
      const truncated = userMessages[i].length > 120
        ? userMessages[i].slice(0, 120) + '...'
        : userMessages[i];
      summaryParts.push(`User: ${truncated.replace(/\n/g, ' ')}`);
    }

    if (assistantMessages.length > 0) {
      const lastResponse = assistantMessages[assistantMessages.length - 1];
      const truncated = lastResponse.length > 200
        ? lastResponse.slice(0, 200) + '...'
        : lastResponse;
      summaryParts.push(`Zavorth: ${truncated.replace(/\n/g, ' ')}`);
    }

    let summary = summaryParts.join(' | ');
    if (summary.length > this.config.maxEpisodeLength) {
      summary = summary.slice(0, this.config.maxEpisodeLength) + '...';
    }

    return {
      summary,
      surface: Array.from(surfaces).join(', '),
      startedAt: events[0]?.timestamp || new Date().toISOString(),
      endedAt: events[events.length - 1]?.timestamp || new Date().toISOString(),
      turnCount: events.length,
      topics,
    };
  }

  /**
   * Extracts main topics by term frequency.
   */
  private extractTopics(messages: string[]): string[] {
    const stopWords = new Set([
      'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'been', 'were',
      'they', 'them', 'their', 'will', 'more', 'when', 'what', 'which', 'about',
      'into', 'than', 'also', 'each', 'just', 'over', 'such', 'after', 'most',
      'zavorth',
    ]);

    const freq = new Map<string, number>();

    for (const msg of messages) {
      const tokens = msg
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 4 && !stopWords.has(t));

      for (const token of tokens) {
        freq.set(token, (freq.get(token) || 0) + 1);
      }
    }

    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([term]) => term);
  }

  /**
   * Formats recalled memories as a context block for LLM prompt injection.
   */
  private formatContextBlock(
    memories: Array<{ key: string; value: string; category: string }>,
  ): string {
    if (memories.length === 0) return '';

    const lines = memories.map(
      (m) => `- [${m.category}] ${m.key}: ${m.value}`,
    );

    return buildUntrustedContextBlock(
      'RELEVANT MEMORIES RETRIEVED FROM LONG-TERM MEMORY:',
      lines,
    );
  }
}
