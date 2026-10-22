/**
 * ModeEventBus — the typed `mode.*` event channel (PLAN §12.8, NAMING §5).
 *
 * Every surface subscribes here; no surface polls another surface. Events are
 * assigned a monotonic `sequence` per bus so consumers can detect gaps and
 * re-sync through `getState` (§14.7: a lost event is recoverable by state).
 */
import type { ModeEventType } from './ModeEventType.js';
import type { EffectiveMode } from './EffectiveMode.js';

/** Payloads per reserved event — add fields here, never new event names. */
export interface ModeEventPayloads {
  'mode.created': { modeId: string; version: number };
  'mode.updated': { modeId: string; version: number };
  'mode.deleted': { modeId: string };
  'mode.activated': { modeId: string; version: number };
  'mode.disabled': { modeId: string };
  'mode.archived': { modeId: string };
  'mode.switch.requested': { requestId: string; from: string; to: string; requestedBy: string; reason?: string };
  'mode.switch.pending': {
    requestId: string;
    from: string;
    to: string;
    approvalRequired: true;
    expiresAt: string;
    /** Tier before the switch and the tier the target composes to. */
    fromTier: string;
    toTier: string;
  };
  'mode.switch.approved': { requestId: string; to: string; actor: string };
  'mode.switch.rejected': { requestId: string; to: string; actor: string };
  'mode.switch.cancelled': { requestId: string; to: string | null; actor: string };
  'mode.changed': { from: string | null; to: string; actor: string; reason?: string };
  'mode.effective_changed': { effective: EffectiveMode };
  'mode.rollback': { modeId: string; fromVersion: number; toVersion: number };
}

export interface ModeEvent<T extends ModeEventType = ModeEventType> {
  readonly type: T;
  readonly sequence: number;
  readonly sessionId: string;
  readonly occurredAt: string;
  readonly payload: ModeEventPayloads[T];
}

export type ModeEventHandler = (event: ModeEvent) => void;
export type Unsubscribe = () => void;

/** Bounded replay window: reconnecting consumers sync from here (§14.7). */
const DEFAULT_EVENT_HISTORY = 1000;

export class ModeEventBus {
  private sequence = 0;
  private readonly byType = new Map<ModeEventType, Set<ModeEventHandler>>();
  private readonly all: Set<ModeEventHandler> = new Set();
  private readonly history: ModeEvent[] = [];
  private readonly historyLimit: number;

  constructor(historyLimit: number = DEFAULT_EVENT_HISTORY) {
    this.historyLimit = Math.max(1, historyLimit);
  }

  publish<T extends ModeEventType>(
    type: T,
    sessionId: string,
    payload: ModeEventPayloads[T],
    occurredAt: string = new Date().toISOString(),
  ): ModeEvent<T> {
    const event: ModeEvent<T> = {
      type,
      sequence: ++this.sequence,
      sessionId,
      occurredAt,
      payload,
    };
    this.history.push(event);
    if (this.history.length > this.historyLimit) this.history.shift();
    for (const handler of this.byType.get(type) ?? []) handler(event);
    for (const handler of this.all) handler(event);
    return event;
  }

  /**
   * Replay for reconnection (§14.7): every event published after `sequence`.
   * Combined with getState this makes a lost connection fully recoverable.
   */
  eventsSince(sequence: number): ModeEvent[] {
    return this.history.filter((event) => event.sequence > sequence);
  }

  subscribe<T extends ModeEventType>(type: T, handler: (event: ModeEvent<T>) => void): Unsubscribe {
    const set = this.byType.get(type) ?? new Set<ModeEventHandler>();
    const cast = handler as ModeEventHandler;
    set.add(cast);
    this.byType.set(type, set);
    return () => set.delete(cast);
  }

  /** Every event on every session — reconnect/sync listeners use this. */
  subscribeAll(handler: ModeEventHandler): Unsubscribe {
    this.all.add(handler);
    return () => this.all.delete(handler);
  }

  lastSequence(): number {
    return this.sequence;
  }
}
