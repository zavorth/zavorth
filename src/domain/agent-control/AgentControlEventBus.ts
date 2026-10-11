/**
 * AgentControlEventBus — resilient event-sourced bus for the agent-control
 * subdomain, built exclusively on Node.js primitives (Map, arrays) with
 * mathematical guarantees:
 *
 * - Monotonic sequencing: every dispatched envelope carries a per-session
 *   auto-incrementing sequenceId and a wall-clock timestamp.
 * - Bounded memory: an in-memory RingBuffer keeps the last 500 events per
 *   session (FIFO discard) — replay never fabricates history.
 * - Cursor replay: getEventsAfter(sessionId, sequenceId) transparently
 *   recovers everything a disconnected client missed.
 * - Causal traceability: envelopes propagate traceId, runId and an optional
 *   causalParentId, enabling execution trees for subagent hierarchies.
 */

import type { SqliteEventJournal } from './SqliteEventJournal.js';

export interface AgentControlEventEnvelope {
  /** Monotonic per-session sequence (1-based, gap-free per producer). */
  sequenceId: number;
  /** Wall-clock epoch milliseconds at dispatch. */
  timestamp: number;
  sessionId: string;
  /** Correlation id for the distributed trace. */
  traceId: string;
  /** Owning agent run. */
  runId: string;
  /** Causal parent for subagent execution trees (optional). */
  causalParentId?: string;
  type: string;
  payload?: Record<string, unknown>;
}

/** Dispatch input — identity fields default at the bus. */
export interface AgentControlEventInput {
  type: string;
  payload?: Record<string, unknown>;
  traceId?: string;
  runId?: string;
  causalParentId?: string;
}

export type AgentControlEventListener = (envelope: AgentControlEventEnvelope) => void;

/** Default ring capacity: the last 500 events per session. */
export const DEFAULT_EVENT_RING_CAPACITY = 500;

/**
 * Fixed-capacity FIFO ring: once full, the oldest events are discarded.
 * Zero external dependencies — a plain array with head trimming.
 */
export class AgentEventRingBuffer {
  private readonly items: AgentControlEventEnvelope[] = [];
  private head = 0;

  constructor(readonly capacity: number = DEFAULT_EVENT_RING_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error(`AgentEventRingBuffer: capacity must be a positive integer, got ${capacity}`);
    }
  }

  push(envelope: AgentControlEventEnvelope): void {
    this.items.push(envelope);
    if (this.items.length > this.capacity) {
      // FIFO discard: park the excess at the head and splice in batches to
      // amortize trimming (head is absolute, never cumulative).
      this.head = this.items.length - this.capacity;
      if (this.head >= this.capacity) {
        this.items.splice(0, this.head);
        this.head = 0;
      }
    }
  }

  toArray(): AgentControlEventEnvelope[] {
    return this.items.slice(this.head);
  }

  get size(): number {
    return this.items.length - this.head;
  }
}

export class AgentControlEventBus {
  private readonly sequences = new Map<string, number>();
  private readonly rings = new Map<string, AgentEventRingBuffer>();
  private readonly listeners = new Set<AgentControlEventListener>();
  private readonly ringCapacity: number;
  private journal: SqliteEventJournal | null = null;

  constructor(ringCapacity: number = DEFAULT_EVENT_RING_CAPACITY) {
    this.ringCapacity = ringCapacity;
  }

  /**
   * Dispatches an event: assigns the monotonic sequenceId, stores it in the
   * session ring, and notifies live subscribers. Returns the sealed envelope.
   */
  /**
   * Fase W4: attaches the durable L2 journal. Every dispatched envelope is
   * appended synchronously; after a restart, per-session sequenceIds hydrate
   * from the journal so cursors never rewind.
   */
  attachJournal(journal: SqliteEventJournal): void {
    this.journal = journal;
  }

  dispatch(sessionId: string, input: AgentControlEventInput): AgentControlEventEnvelope {
    let previous = this.sequences.get(sessionId);
    if (previous === undefined && this.journal) {
      // Fase W4: hydrate the sequence from the durable L2 after a restart.
      previous = this.journal.latestSequence(sessionId);
    }
    const nextSequence = (previous ?? 0) + 1;
    this.sequences.set(sessionId, nextSequence);

    const envelope: AgentControlEventEnvelope = {
      sequenceId: nextSequence,
      timestamp: Date.now(),
      sessionId,
      traceId: input.traceId ?? `trace-${sessionId}`,
      runId: input.runId ?? 'unattributed',
      ...(input.causalParentId !== undefined ? { causalParentId: input.causalParentId } : {}),
      type: input.type,
      ...(input.payload !== undefined ? { payload: input.payload } : {}),
    };

    this.ring(sessionId).push(envelope);
    this.journal?.append(sessionId, envelope);
    for (const listener of this.listeners) {
      listener(envelope);
    }
    return envelope;
  }

  /**
   * Cursor replay: every event for the session with sequenceId strictly
   * greater than the cursor, in dispatch order. A disconnected client replays
   * with its last observed cursor; 0 returns the full retained window.
   */
  getEventsAfter(sessionId: string, sequenceId: number): AgentControlEventEnvelope[] {
    return this.ring(sessionId)
      .toArray()
      .filter((envelope) => envelope.sequenceId > sequenceId);
  }

  /** Latest sequenceId for a session (0 when no events were dispatched). */
  latestSequence(sessionId: string): number {
    return this.sequences.get(sessionId) ?? 0;
  }

  /** Live subscription; returns the unsubscribe function. */
  subscribe(listener: AgentControlEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Retained event count for a session (bounded by the ring capacity). */
  size(sessionId: string): number {
    return this.ring(sessionId).size;
  }

  private ring(sessionId: string): AgentEventRingBuffer {
    let ring = this.rings.get(sessionId);
    if (!ring) {
      ring = new AgentEventRingBuffer(this.ringCapacity);
      this.rings.set(sessionId, ring);
    }
    return ring;
  }
}
