/**
 * Mnemos Dream Cycle Background Consolidation Service.
 *
 * Implements Stage 3 (Frente 4):
 * 1. Background Inactivity (Idle) and Session-End Triggers.
 * 2. Semantic Synthesis in Knowledge Graph via LlmSemanticFactExtractor & MemoryGraphConsolidator.
 * 3. Weights calibration & Temporal Decay via MemoryRecallScorer.
 *
 * Strictly typed (Zero any), English-First, and Linear-grade architectural resilience.
 */

import crypto from 'node:crypto';
import { KnowledgeGraphStore } from '../../infrastructure/graph/KnowledgeGraphStore.js';
import type { ExtractedFact, ConsolidationResult } from '../../infrastructure/graph/types.js';
import {
  MemoryGraphConsolidator,
  LlmSemanticFactExtractor,
  RuleBasedSemanticFactExtractor,
  type ISemanticFactExtractor,
  type LlmFactExtractorEngine,
} from '../../infrastructure/graph/MemoryGraphConsolidator.js';
import { MemoryRecallScorer } from '../scoring/MemoryRecallScorer.js';
import { createDefaultChatStreamReader } from '../../infrastructure/adapters/ChatStreamSessionReaderAdapter.js';
import type {
  ChatStreamEventLike,
  IChatStreamSessionReader,
} from '../../domain/ports/IChatStreamSessionReader.js';
import { SessionPersistenceService } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { logger } from '../../../../logger.js';

export type DreamConsolidationTrigger = 'idle' | 'session_end' | 'manual';
export type DreamConsolidationStatus = 'completed' | 'skipped' | 'failed';

export interface DreamConsolidationReceipt {
  readonly id: string;
  readonly sessionId: string;
  readonly trigger: DreamConsolidationTrigger;
  readonly factsExtracted: number;
  readonly nodesAdded: number;
  readonly nodesUpdated: number;
  readonly edgesAdded: number;
  readonly edgesUpdated: number;
  readonly temporalDecayApplied: boolean;
  readonly startedAt: string;
  readonly completedAt: string;
  readonly durationMs: number;
  readonly status: DreamConsolidationStatus;
  readonly error?: string;
  readonly facts?: readonly ExtractedFact[];
}

export interface DreamConsolidationSessionState {
  readonly sessionId: string;
  lastActivityAt: number;
  status: 'active' | 'idle' | 'consolidating' | 'consolidated' | 'failed';
  turnCount: number;
  eventsCount: number;
  unprocessedEvents: boolean;
  bufferedText: string[];
  lastConsolidatedAt?: number;
}

export interface DreamConsolidationOptions {
  /** Inactivity window in ms before auto-trigger (default 5 minutes = 300_000 ms). */
  readonly idleTimeoutMs?: number;
  /** Background polling sweep interval in ms (default 30_000 ms). */
  readonly sweepIntervalMs?: number;
  /** Decay half-life in days for MemoryRecallScorer (default 90). */
  readonly halfLifeDays?: number;
  /** Custom LLM prompt completion engine for semantic fact extraction. */
  readonly llmEngine?: LlmFactExtractorEngine;
  /** Custom extractor override. */
  readonly extractor?: ISemanticFactExtractor;
  /** Custom KnowledgeGraphStore instance. */
  readonly store?: KnowledgeGraphStore;
  /** Custom storage directory if store is not supplied. */
  readonly storageDir?: string;
  /** Custom clock for deterministic execution and testing. */
  readonly clock?: () => Date;
  /** Auto-attach to the chat stream reader on construction. */
  readonly autoAttachChatStream?: boolean;
  /** Chat stream reader override; defaults to the shared stream singleton. */
  readonly chatStream?: IChatStreamSessionReader;
}

export class MnemosDreamConsolidationService {
  private static instance: MnemosDreamConsolidationService | null = null;

  public static readonly DEFAULT_IDLE_TIMEOUT_MS = 300_000; // 5 minutes
  public static readonly DEFAULT_SWEEP_INTERVAL_MS = 30_000; // 30 seconds
  private static readonly MAX_RECEIPTS = 100;

  private readonly idleTimeoutMs: number;
  private readonly sweepIntervalMs: number;
  private readonly halfLifeDays: number;
  private readonly clock: () => Date;
  private readonly store: KnowledgeGraphStore;
  private readonly consolidator: MemoryGraphConsolidator;
  private readonly extractor: ISemanticFactExtractor;
  private readonly sessions = new Map<string, DreamConsolidationSessionState>();
  private readonly consolidatingSessions = new Set<string>();
  private readonly receipts: DreamConsolidationReceipt[] = [];

  private sweepTimer: NodeJS.Timeout | null = null;
  private readonly chatStream: IChatStreamSessionReader;
  private chatStreamUnsub: (() => void) | null = null;
  private sessionPersistenceUnsub: (() => void) | null = null;

  public static getInstance(options: DreamConsolidationOptions = {}): MnemosDreamConsolidationService {
    if (!MnemosDreamConsolidationService.instance) {
      MnemosDreamConsolidationService.instance = new MnemosDreamConsolidationService(options);
    }
    return MnemosDreamConsolidationService.instance;
  }

  public constructor(options: DreamConsolidationOptions = {}) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? MnemosDreamConsolidationService.DEFAULT_IDLE_TIMEOUT_MS;
    this.sweepIntervalMs = options.sweepIntervalMs ?? MnemosDreamConsolidationService.DEFAULT_SWEEP_INTERVAL_MS;
    this.halfLifeDays = options.halfLifeDays ?? MemoryRecallScorer.DEFAULT_HALF_LIFE_DAYS;
    this.clock = options.clock ?? (() => new Date());
    this.chatStream = options.chatStream ?? createDefaultChatStreamReader();

    this.store = options.store ?? new KnowledgeGraphStore(options.storageDir);

    if (options.extractor) {
      this.extractor = options.extractor;
      this.consolidator = new MemoryGraphConsolidator(this.store, { extractor: this.extractor });
    } else if (options.llmEngine) {
      this.extractor = new LlmSemanticFactExtractor(
        options.llmEngine,
        new RuleBasedSemanticFactExtractor(),
      );
      this.consolidator = new MemoryGraphConsolidator(this.store, { extractor: this.extractor });
    } else {
      this.extractor = new RuleBasedSemanticFactExtractor();
      this.consolidator = new MemoryGraphConsolidator(this.store, { extractor: this.extractor });
    }

    if (options.autoAttachChatStream) {
      this.attachChatStream();
    }
  }

  /**
   * Records session user or assistant activity to track freshness and idle decay.
   */
  public recordActivity(sessionId: string, details?: { text?: string; turn?: boolean }): void {
    const normSession = String(sessionId || 'default_session').trim();
    const now = this.clock().getTime();

    let state = this.sessions.get(normSession);
    if (!state) {
      state = {
        sessionId: normSession,
        lastActivityAt: now,
        status: 'active',
        turnCount: 0,
        eventsCount: 0,
        unprocessedEvents: true,
        bufferedText: [],
      };
      this.sessions.set(normSession, state);
    }

    state.lastActivityAt = now;
    state.status = 'active';
    state.eventsCount += 1;
    state.unprocessedEvents = true;

    if (details?.turn) {
      state.turnCount += 1;
    }

    if (details?.text) {
      const trimmed = details.text.trim();
      if (trimmed) {
        state.bufferedText.push(trimmed);
        if (state.bufferedText.length > 50) {
          state.bufferedText.shift();
        }
      }
    }
  }

  /**
   * End-of-session trigger: fires upon session conclusion or termination.
   */
  public async onSessionEnd(
    sessionId: string,
    options?: { transcript?: string; events?: readonly ChatStreamEventLike[] },
  ): Promise<DreamConsolidationReceipt> {
    const normSession = String(sessionId || 'default_session').trim();
    logger.info(`[MnemosDreamConsolidation] Session-end consolidation triggered for ${normSession}`);
    return this.consolidateSession(normSession, 'session_end', options);
  }

  /**
   * Gatilho de Ociosidade: Evaluates all sessions and triggers background consolidation
   * for those exceeding the idle timeout window.
   */
  public async checkIdleAndConsolidate(customNowMs?: number): Promise<DreamConsolidationReceipt[]> {
    const now = customNowMs ?? this.clock().getTime();
    const receipts: DreamConsolidationReceipt[] = [];

    for (const [sessionId, state] of this.sessions.entries()) {
      if (this.consolidatingSessions.has(sessionId)) {
        continue;
      }

      const idleDuration = now - state.lastActivityAt;
      if (idleDuration >= this.idleTimeoutMs && state.unprocessedEvents) {
        logger.info(
          `[MnemosDreamConsolidation] Inactivity trigger fired for session ${sessionId} (idle: ${Math.round(idleDuration / 1000)}s >= ${Math.round(this.idleTimeoutMs / 1000)}s)`,
        );
        state.status = 'idle';
        const receipt = await this.consolidateSession(sessionId, 'idle');
        receipts.push(receipt);
      }
    }

    return receipts;
  }

  /**
   * Starts the background recurring idle monitoring scheduler.
   */
  public startIdleMonitor(intervalMs?: number): void {
    this.stopIdleMonitor();
    const interval = intervalMs ?? this.sweepIntervalMs;

    this.sweepTimer = setInterval(() => {
      void this.checkIdleAndConsolidate().catch((err: unknown) => {
        logger.warn('[MnemosDreamConsolidation] Background idle sweep encountered an error:', err);
      });
    }, interval);

    // Permit node process exit without hanging on the interval timer
    if (this.sweepTimer.unref) {
      this.sweepTimer.unref();
    }

    logger.info(`[MnemosDreamConsolidation] Idle monitor active (interval: ${interval}ms, idleThreshold: ${this.idleTimeoutMs}ms).`);
  }

  /**
   * Stops the background recurring idle scheduler.
   */
  public stopIdleMonitor(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  /**
   * Attaches listener to ChatStreamSessionService events to automatically track activity
   * and synthesize when sessions complete.
   */
  public attachChatStream(reader: IChatStreamSessionReader = this.chatStream): () => void {
    if (this.chatStreamUnsub) {
      this.chatStreamUnsub();
    }

    const universalSessionKey = 'universal_stream_listener';
    // Subscribes to the stream service
    const unsub = reader.subscribe(universalSessionKey, (event) => {
      if (event.sessionId) {
        if (event.type === 'message' && event.payload.message?.text) {
          this.recordActivity(event.sessionId, {
            text: event.payload.message.text,
            turn: event.payload.message.role === 'user',
          });
        } else if (event.type === 'token') {
          this.recordActivity(event.sessionId);
        } else if (event.type === 'done') {
          this.recordActivity(event.sessionId);
        }
      }
    });

    this.chatStreamUnsub = unsub;
    return unsub;
  }

  /**
   * Attaches listener to SessionPersistenceService lifecycle events.
   */
  public attachSessionPersistence(
    persistence: typeof SessionPersistenceService = SessionPersistenceService,
  ): () => void {
    if (this.sessionPersistenceUnsub) {
      this.sessionPersistenceUnsub();
    }

    const unsub = persistence.onLifecycle((event, session) => {
      if (event === 'closed' || event === 'archived') {
        void this.onSessionEnd(session.id);
      } else if (event === 'updated' || event === 'created') {
        this.recordActivity(session.id);
      }
    });

    this.sessionPersistenceUnsub = unsub;
    return unsub;
  }

  /**
   * Core Consolidation Pipeline:
   * Extracts facts from session history, decays weights, and commits to KnowledgeGraphStore.
   */
  public async consolidateSession(
    sessionId: string,
    trigger: DreamConsolidationTrigger = 'manual',
    options?: { transcript?: string; events?: readonly ChatStreamEventLike[] },
  ): Promise<DreamConsolidationReceipt> {
    const normSession = String(sessionId || 'default_session').trim();

    if (this.consolidatingSessions.has(normSession)) {
      logger.warn(`[MnemosDreamConsolidation] Session ${normSession} already consolidating; skipping concurrent request.`);
      return this.createSkippedReceipt(normSession, trigger, 'Concurrent consolidation in progress');
    }

    this.consolidatingSessions.add(normSession);
    const startTime = this.clock();
    const startedAtIso = startTime.toISOString();

    let state = this.sessions.get(normSession);
    if (!state) {
      state = {
        sessionId: normSession,
        lastActivityAt: startTime.getTime(),
        status: 'consolidating',
        turnCount: 0,
        eventsCount: 0,
        unprocessedEvents: true,
        bufferedText: [],
      };
      this.sessions.set(normSession, state);
    } else {
      state.status = 'consolidating';
    }

    try {
      // 1. Gather transcript from options, events, or storage
      const transcript = this.resolveTranscript(normSession, options, state);

      if (!transcript.trim()) {
        state.status = 'consolidated';
        state.unprocessedEvents = false;
        state.lastConsolidatedAt = startTime.getTime();
        return this.createSkippedReceipt(normSession, trigger, 'No speech or activity found in session transcript');
      }

      // 2. Extract facts via the configured extractor
      const extractedFacts = await this.extractor.extractFacts(transcript);

      if (extractedFacts.length === 0) {
        state.status = 'consolidated';
        state.unprocessedEvents = false;
        state.lastConsolidatedAt = startTime.getTime();
        return this.createSkippedReceipt(normSession, trigger, 'No actionable semantic facts extracted from transcript');
      }

      // 3. Calibrate weights & apply temporal decay via MemoryRecallScorer
      const nowMs = startTime.getTime();
      const decayMultiplier = MemoryRecallScorer.calculateTemporalDecay(
        state.lastConsolidatedAt ?? state.lastActivityAt,
        this.halfLifeDays,
        nowMs,
      );

      // 4. Ingest batch of facts into the KnowledgeGraphStore
      const decayedFacts: ExtractedFact[] = extractedFacts.map((fact) => ({
        ...fact,
        weight: Math.round(((fact.weight ?? 1.0) * decayMultiplier) * 1000) / 1000,
      }));

      const consolidationResult: ConsolidationResult = this.consolidator.consolidateBatch(decayedFacts);

      // 5. Update session state
      state.status = 'consolidated';
      state.unprocessedEvents = false;
      state.lastConsolidatedAt = nowMs;
      state.bufferedText = [];

      const endTime = this.clock();
      const receipt: DreamConsolidationReceipt = {
        id: `dream-rcpt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        sessionId: normSession,
        trigger,
        factsExtracted: decayedFacts.length,
        nodesAdded: consolidationResult.nodesAdded,
        nodesUpdated: consolidationResult.nodesUpdated,
        edgesAdded: consolidationResult.edgesAdded,
        edgesUpdated: consolidationResult.edgesUpdated,
        temporalDecayApplied: true,
        startedAt: startedAtIso,
        completedAt: endTime.toISOString(),
        durationMs: endTime.getTime() - startTime.getTime(),
        status: 'completed',
        facts: decayedFacts,
      };

      this.recordReceipt(receipt);
      logger.info(
        `[MnemosDreamConsolidation] Consolidated session ${normSession}: +${consolidationResult.nodesAdded} nodes, +${consolidationResult.edgesAdded} edges (${decayedFacts.length} facts processed).`,
      );

      return receipt;
    } catch (err: unknown) {
      state.status = 'failed';
      const endTime = this.clock();
      const errorMessage = err instanceof Error ? err.message : String(err);
      logger.error(`[MnemosDreamConsolidation] Consolidation failed for session ${normSession}:`, err);

      const receipt: DreamConsolidationReceipt = {
        id: `dream-rcpt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        sessionId: normSession,
        trigger,
        factsExtracted: 0,
        nodesAdded: 0,
        nodesUpdated: 0,
        edgesAdded: 0,
        edgesUpdated: 0,
        temporalDecayApplied: false,
        startedAt: startedAtIso,
        completedAt: endTime.toISOString(),
        durationMs: endTime.getTime() - startTime.getTime(),
        status: 'failed',
        error: errorMessage,
      };

      this.recordReceipt(receipt);
      return receipt;
    } finally {
      this.consolidatingSessions.delete(normSession);
    }
  }

  /**
   * Applies the MemoryRecallScorer temporal decay formula across all existing edges and nodes
   * in the KnowledgeGraphStore without removing them.
   *
   * Actor scope: when `options.actorId` is provided by the execution context,
   * decay is restricted to the caller's partition (same visibility rule as
   * `queryNodes` — nodes owned by other actors are left untouched unless their
   * scope is global; nodes without actorId always decay). Edges carry no
   * actor ownership and always decay. Without an actorId the behavior is
   * unchanged: every node and edge decays.
   */
  public applyGraphTemporalDecay(
    customNowMs?: number,
    options?: { actorId?: string },
  ): { nodesDecayed: number; edgesDecayed: number } {
    const nowMs = customNowMs ?? this.clock().getTime();
    const actorId = options?.actorId;
    const nodes = this.store.getAllNodes().filter((node) => this.store.isNodeVisibleToActor(node, actorId));
    const edges = this.store.getAllEdges();

    let nodesDecayed = 0;
    let edgesDecayed = 0;

    for (const node of nodes) {
      const lastModified = node.updatedAt || node.createdAt;
      const decay = MemoryRecallScorer.calculateTemporalDecay(lastModified, this.halfLifeDays, nowMs);
      if (decay < 0.999) {
        node.weight = Math.round(node.weight * decay * 10000) / 10000;
        nodesDecayed += 1;
      }
    }

    for (const edge of edges) {
      const lastReinforced = edge.lastReinforcedAt || edge.updatedAt || edge.createdAt;
      const halfLife = edge.decayHalfLifeDays ?? this.halfLifeDays;
      const decay = MemoryRecallScorer.calculateTemporalDecay(lastReinforced, halfLife, nowMs);
      if (decay < 0.999) {
        edge.weight = Math.round(edge.weight * decay * 10000) / 10000;
        edgesDecayed += 1;
      }
    }

    return { nodesDecayed, edgesDecayed };
  }

  /**
   * Returns all recorded consolidation receipts.
   */
  public getReceipts(): readonly DreamConsolidationReceipt[] {
    return [...this.receipts];
  }

  /**
   * Returns state of a monitored session.
   */
  public getSessionState(sessionId: string): DreamConsolidationSessionState | undefined {
    return this.sessions.get(String(sessionId || '').trim());
  }

  /**
   * Returns access to the underlying KnowledgeGraphStore.
   */
  public getStore(): KnowledgeGraphStore {
    return this.store;
  }

  /**
   * Releases listeners and clears timers.
   */
  public dispose(): void {
    this.stopIdleMonitor();
    if (this.chatStreamUnsub) {
      this.chatStreamUnsub();
      this.chatStreamUnsub = null;
    }
    if (this.sessionPersistenceUnsub) {
      this.sessionPersistenceUnsub();
      this.sessionPersistenceUnsub = null;
    }
    this.sessions.clear();
    this.consolidatingSessions.clear();
  }

  // Private helpers

  private resolveTranscript(
    sessionId: string,
    options?: { transcript?: string; events?: readonly ChatStreamEventLike[] },
    state?: DreamConsolidationSessionState,
  ): string {
    if (options?.transcript && options.transcript.trim()) {
      return options.transcript.trim();
    }

    const lines: string[] = [];

    // Check buffered text
    if (state && state.bufferedText.length > 0) {
      lines.push(...state.bufferedText);
    }

    // Check provided events or stream history
    const streamEvents = options?.events ?? this.chatStream.getHistory(sessionId);
    for (const event of streamEvents) {
      if (event.type === 'message' && event.payload.message?.text) {
        lines.push(`${event.payload.message.role}: ${event.payload.message.text}`);
      } else if (event.type === 'tool_call' && event.payload.toolCall?.name) {
        lines.push(`tool ${event.payload.toolCall.name} [status: ${event.payload.toolCall.status}]`);
      }
    }

    // Check session persistence if available
    try {
      const persisted = SessionPersistenceService.getSession(sessionId);
      if (persisted?.messages && Array.isArray(persisted.messages)) {
        for (const msg of persisted.messages) {
          if (msg.content) {
            lines.push(`${msg.role}: ${msg.content}`);
          }
        }
      }
    } catch (error) { logger.debug('Graceful degradation when storage directory is not initialized', error); }

    return lines.join('\n');
  }

  private createSkippedReceipt(
    sessionId: string,
    trigger: DreamConsolidationTrigger,
    reason: string,
  ): DreamConsolidationReceipt {
    const nowIso = this.clock().toISOString();
    const receipt: DreamConsolidationReceipt = {
      id: `dream-rcpt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      sessionId,
      trigger,
      factsExtracted: 0,
      nodesAdded: 0,
      nodesUpdated: 0,
      edgesAdded: 0,
      edgesUpdated: 0,
      temporalDecayApplied: false,
      startedAt: nowIso,
      completedAt: nowIso,
      durationMs: 0,
      status: 'skipped',
      error: reason,
    };
    this.recordReceipt(receipt);
    return receipt;
  }

  private recordReceipt(receipt: DreamConsolidationReceipt): void {
    this.receipts.unshift(receipt);
    if (this.receipts.length > MnemosDreamConsolidationService.MAX_RECEIPTS) {
      this.receipts.pop();
    }
  }
}

export const mnemosDreamConsolidationService = MnemosDreamConsolidationService.getInstance();
