import { logger } from '../../../logger.js';
import type { DelegationStreamEvent } from '../../../domain/execution/streaming/DelegationStreamEvent.js';

export interface DelegationMessageRouting {
  readonly channel: string;
  readonly chatId: string;
}

/** What the messaging layer must do with one aggregated digest. */
export interface DelegationMessageDigest {
  readonly channel: string;
  readonly chatId: string;
  readonly executionId: string;
  readonly agentId: string;
  readonly capabilityId: string;
  /** 'edit' updates the last message in place; 'react' reacts to it instead. */
  readonly strategy: 'edit' | 'react';
  readonly text: string;
  readonly isFirstDigest: boolean;
  /** Stable key so transports can find the message to edit/react on. */
  readonly messageKey: string;
}

export interface DelegationMessageDispatch {
  (digest: DelegationMessageDigest): void | Promise<void>;
}

export interface MessagingDelegationDebouncerRuntime {
  /** Aggregation window per chat (default 4000ms, clamped to 3000..5000). */
  readonly windowMs?: number;
  readonly dispatch: DelegationMessageDispatch;
  readonly now?: () => Date;
}

interface DebounceState {
  readonly channel: string;
  readonly chatId: string;
  readonly executionId: string;
  readonly agentId: string;
  readonly capabilityId: string;
  readonly messageKey: string;
  buffered: DelegationStreamEvent[];
  lastText: string | null;
  digestCount: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const DIGEST_MAX_CHARS = 600;

/**
 * MessagingDelegationDebouncer (Phase P7.d) — the rate-limit shield for
 * messaging channels (WhatsApp, Telegram, Discord...). Rapid delegation
 * ticks are aggregated in a configurable window (3–5s) and delivered as ONE
 * digest with an 'edit' (message in place) or 'react' strategy, so an
 * active delegation updates a single message instead of flooding the chat.
 *
 * Terminal transitions (completed/failed) flush IMMEDIATELY — the outcome
 * never waits for the window. Identical consecutive digests are dropped:
 * no channel API call without real change. All timing is injectable-clock
 * friendly (Jest fake timers).
 */
export class MessagingDelegationDebouncer {
  private readonly windowMs: number;
  private readonly dispatch: DelegationMessageDispatch;
  private readonly now: () => Date;
  private readonly states = new Map<string, DebounceState>();

  public constructor(runtime: MessagingDelegationDebouncerRuntime) {
    this.windowMs = Math.min(5_000, Math.max(3_000, runtime.windowMs ?? 4_000));
    this.dispatch = runtime.dispatch;
    this.now = runtime.now ?? (() => new Date());
  }

  /** Offers one normalized event; routing attributes it to a channel chat. */
  public offer(event: DelegationStreamEvent, routing: DelegationMessageRouting): void {
    const channel = String(routing.channel || '').trim();
    const chatId = String(routing.chatId || '').trim();
    if (!channel || !chatId) {
      return; // no attribution: not a messaging concern, never fabricate
    }
    const key = `${channel}:${chatId}:${event.agentId}`;
    const isTerminal = event.kind === 'delegation.completed' || event.kind === 'delegation.failed';

    let state = this.states.get(key);
    if (!state) {
      if (event.kind === 'delegation.started') {
        state = {
          channel,
          chatId,
          executionId: event.executionId,
          agentId: event.agentId,
          capabilityId: event.capabilityId,
          messageKey: `delegation:${event.executionId}`,
          buffered: [],
          lastText: null,
          digestCount: 0,
          timer: null,
        };
        this.states.set(key, state);
      } else {
        return; // activity for an untracked delegation: ignore, never fabricate
      }
    }

    state.buffered.push(event);
    if (isTerminal) {
      this.flush(key); // outcomes are immediate
      return;
    }
    if (state.timer === null) {
      state.timer = setTimeout(() => this.flush(key), this.windowMs);
    }
  }

  /** Flushes one key immediately (tests, shutdown, explicit sync points). */
  public flush(key: string): void {
    const state = this.states.get(key);
    if (!state) {
      return;
    }
    if (state.timer !== null) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    const buffered = state.buffered;
    state.buffered = [];
    if (buffered.length === 0) {
      return;
    }
    const terminal = buffered.find((event) => event.kind === 'delegation.completed' || event.kind === 'delegation.failed');
    const text = this.digestText(buffered, terminal ?? null);
    if (!text || text === state.lastText) {
      // nothing changed: no channel API call, no rate-limit burn
      if (!terminal) {
        return;
      }
    }
    state.lastText = text ?? state.lastText;
    state.digestCount += 1;
    const digest: DelegationMessageDigest = {
      channel: state.channel,
      chatId: state.chatId,
      executionId: state.executionId,
      agentId: state.agentId,
      capabilityId: state.capabilityId,
      strategy: 'edit',
      text: text ?? state.lastText ?? '',
      isFirstDigest: state.digestCount === 1,
      messageKey: state.messageKey,
    };
    try {
      const result = this.dispatch(digest);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch((error: unknown) => {
          logger.warn(
            '[MessagingDelegationDebouncer] dispatch rejected a digest; channel continues',
            error instanceof Error ? error.message : String(error),
          );
        });
      }
    } catch (error: unknown) {
      logger.warn(
        '[MessagingDelegationDebouncer] dispatch threw; channel continues',
        error instanceof Error ? error.message : String(error),
      );
    }
    if (terminal) {
      this.states.delete(key);
    }
  }

  /** Flushes every pending window (process shutdown). */
  public flushAll(): void {
    for (const key of [...this.states.keys()]) {
      this.flush(key);
    }
  }

  /** The active debounce keys (observability/tests seam). */
  public pendingKeys(): readonly string[] {
    return [...this.states.keys()];
  }

  private digestText(events: readonly DelegationStreamEvent[], terminal: DelegationStreamEvent | null): string | null {
    const last = events[events.length - 1];
    const lastTick = [...events].reverse().find((event) => event.kind === 'delegation.tick') ?? null;
    if (terminal) {
      if (terminal.kind === 'delegation.completed') {
        const seconds = Math.round((terminal.durationMs / 1000) * 10) / 10;
        return `✓ ${terminal.capabilityId} finished in ${seconds}s (${terminal.outputBytes}B)`;
      }
      if (terminal.kind === 'delegation.failed') {
        return `✗ ${terminal.capabilityId} failed: ${terminal.reason}`;
      }
    }
    if (lastTick) {
      const seconds = Math.round((lastTick.durationMs / 1000) * 10) / 10;
      const rate = lastTick.durationMs > 0
        ? `${Math.round((lastTick.outputBytes / lastTick.durationMs) * 1000)}B/s`
        : `${lastTick.outputBytes}B`;
      const tail = lastTick.tail ? ` — ${lastTick.tail}` : '';
      return `▶ ${lastTick.capabilityId} · ${seconds}s · ${rate}${tail}`;
    }
    if (last && last.kind === 'delegation.started') {
      return `▶ ${last.capabilityId} started via ${last.agentId}`;
    }
    return null;
  }
}
