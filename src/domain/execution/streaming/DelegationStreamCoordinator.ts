import { logger } from '../../../logger.js';
import type {
  DelegationCompletedEvent,
  DelegationFailedEvent,
  DelegationHeartbeatEvent,
  DelegationStartedEvent,
  DelegationStreamEvent,
  DelegationTickEvent,
} from './DelegationStreamEvent.js';

export interface DelegationStreamSink {
  (event: DelegationStreamEvent): void | Promise<void>;
}

export interface DelegationStreamCoordinatorRuntime {
  /** The ONLY output port: every normalized event travels through it. */
  readonly sink: DelegationStreamSink;
  readonly now?: () => Date;
  /** Minimum spacing between delegation.tick events (default 500ms). */
  readonly tickThrottleMs?: number;
  /** Heartbeat cadence for active streams (default 10_000ms; 0 disables). */
  readonly heartbeatMs?: number;
}

interface DelegationStreamState {
  readonly executionId: string;
  readonly agentId: string;
  readonly capabilityId: string;
  readonly transportKind: string | null;
  readonly isolationKind: string | null;
  readonly sessionId: string | null;
  readonly channel: string | null;
  readonly surfaceChatId: string | null;
  readonly startedAtMs: number;
  outputBytes: number;
  lastActivityAtMs: number;
  lastTickAtMs: number;
  tail: string;
  heartbeatTimer: ReturnType<typeof setInterval> | null;
}

const TAIL_MAX_CHARS = 240;

/**
 * DelegationStreamCoordinator (Phase P7.d) — the streaming motor. It turns
 * raw physical activity (output chunks recorded by the isolation adapters,
 * per PhysicalActivityProbe) and delegation lifecycle transitions into the
 * canonical normalized event family:
 *
 *   delegation.started / delegation.tick (throttled) / delegation.heartbeat
 *   / delegation.completed / delegation.failed
 *
 * The coordinator owns ONLY pacing and normalization; rendering is every
 * surface's own job. Streaming failures are fail-soft (a sink error is
 * logged, never propagated — telemetry must never kill a delegation).
 * Streams are keyed by agentId: the isolation plane serializes delegations
 * per agent, so at most one live stream per agent exists.
 */
export class DelegationStreamCoordinator {
  private readonly sink: DelegationStreamSink;
  private readonly now: () => Date;
  private readonly tickThrottleMs: number;
  private readonly heartbeatMs: number;
  private readonly streams = new Map<string, DelegationStreamState>();

  public constructor(runtime: DelegationStreamCoordinatorRuntime) {
    this.sink = runtime.sink;
    this.now = runtime.now ?? (() => new Date());
    this.tickThrottleMs = Math.max(0, runtime.tickThrottleMs ?? 500);
    this.heartbeatMs = Math.max(0, runtime.heartbeatMs ?? 10_000);
  }

  /** Opens a stream for a starting delegation (replaces any previous one). */
  public startDelegation(input: {
    readonly executionId: string;
    readonly agentId: string;
    readonly capabilityId: string;
    readonly transportKind?: string | null;
    readonly isolationKind?: string | null;
    /** The chat/session surface that owns the delegation (when attributed). */
    readonly sessionId?: string | null;
    /** Messaging channel attribution (when channel-originated). */
    readonly channel?: string | null;
    readonly surfaceChatId?: string | null;
  }): void {
    const executionId = String(input.executionId || '').trim();
    const agentId = String(input.agentId || '').trim();
    const capabilityId = String(input.capabilityId || '').trim();
    if (!executionId || !agentId || !capabilityId) {
      throw new Error('delegation stream start requires executionId, agentId and capabilityId; fail-closed');
    }
    this.clearStream(agentId);

    const startedAtMs = this.now().getTime();
    const state: DelegationStreamState = {
      executionId,
      agentId,
      capabilityId,
      transportKind: input.transportKind ?? null,
      isolationKind: input.isolationKind ?? null,
      sessionId: input.sessionId ?? null,
      channel: input.channel ?? null,
      surfaceChatId: input.surfaceChatId ?? null,
      startedAtMs,
      outputBytes: 0,
      lastActivityAtMs: startedAtMs,
      lastTickAtMs: 0,
      tail: '',
      heartbeatTimer: null,
    };
    this.streams.set(agentId, state);
    this.armHeartbeat(state);

    const event: DelegationStartedEvent = {
      kind: 'delegation.started',
      executionId,
      agentId,
      capabilityId,
      at: new Date(startedAtMs).toISOString(),
      transportKind: state.transportKind,
      isolationKind: state.isolationKind,
      sessionId: state.sessionId,
      channel: state.channel,
      surfaceChatId: state.surfaceChatId,
    };
    this.emit(event);
  }

  /**
   * Records physical output activity for an agent's live stream. Bytes and
   * recency are always recorded; the tick event is THROTTLED so surfaces
   * receive smooth progress, not per-chunk spam.
   */
  public recordActivity(agentId: string, chunkBytes: number, tail?: string): void {
    const state = this.streams.get(String(agentId || '').trim());
    if (!state) {
      return; // activity for an unknown stream: ignore, never fabricate
    }
    const nowMs = this.now().getTime();
    const bytes = Math.max(0, Math.floor(chunkBytes));
    state.outputBytes += bytes;
    state.lastActivityAtMs = nowMs;
    const candidateTail = String(tail ?? '').trim();
    if (candidateTail) {
      state.tail = candidateTail.length > TAIL_MAX_CHARS
        ? candidateTail.slice(0, TAIL_MAX_CHARS)
        : candidateTail;
    }
    if (this.tickThrottleMs > 0 && nowMs - state.lastTickAtMs < this.tickThrottleMs) {
      return;
    }
    state.lastTickAtMs = nowMs;
    const event: DelegationTickEvent = {
      kind: 'delegation.tick',
      executionId: state.executionId,
      agentId: state.agentId,
      capabilityId: state.capabilityId,
      at: new Date(nowMs).toISOString(),
      transportKind: state.transportKind,
      isolationKind: state.isolationKind,
      sessionId: state.sessionId,
      channel: state.channel,
      surfaceChatId: state.surfaceChatId,
      outputBytes: state.outputBytes,
      durationMs: Math.max(0, nowMs - state.startedAtMs),
      chunkBytes: bytes,
      lastOutputAt: new Date(state.lastActivityAtMs).toISOString(),
      tail: state.tail,
    };
    this.emit(event);
  }

  /** Closes a stream with a completed outcome (idempotent for unknown ids). */
  public completeDelegation(
    agentId: string,
    detail: { readonly exitCode?: number | null } = {},
  ): boolean {
    const state = this.streams.get(String(agentId || '').trim());
    if (!state) {
      return false;
    }
    const nowMs = this.now().getTime();
    const event: DelegationCompletedEvent = {
      kind: 'delegation.completed',
      executionId: state.executionId,
      agentId: state.agentId,
      capabilityId: state.capabilityId,
      at: new Date(nowMs).toISOString(),
      transportKind: state.transportKind,
      isolationKind: state.isolationKind,
      sessionId: state.sessionId,
      channel: state.channel,
      surfaceChatId: state.surfaceChatId,
      outputBytes: state.outputBytes,
      durationMs: Math.max(0, nowMs - state.startedAtMs),
      exitCode: detail.exitCode ?? null,
    };
    this.clearStream(state.agentId);
    this.emit(event);
    return true;
  }

  /** Closes a stream with a failure outcome (idempotent for unknown ids). */
  public failDelegation(agentId: string, reason: string): boolean {
    const state = this.streams.get(String(agentId || '').trim());
    if (!state) {
      return false;
    }
    const nowMs = this.now().getTime();
    const event: DelegationFailedEvent = {
      kind: 'delegation.failed',
      executionId: state.executionId,
      agentId: state.agentId,
      capabilityId: state.capabilityId,
      at: new Date(nowMs).toISOString(),
      transportKind: state.transportKind,
      isolationKind: state.isolationKind,
      sessionId: state.sessionId,
      channel: state.channel,
      surfaceChatId: state.surfaceChatId,
      outputBytes: state.outputBytes,
      durationMs: Math.max(0, nowMs - state.startedAtMs),
      reason: String(reason || '').trim() || 'delegation failed',
    };
    this.clearStream(state.agentId);
    this.emit(event);
    return true;
  }

  /** The live stream summary for an agent, if any (observability seam). */
  public streamOf(agentId: string): { readonly executionId: string; readonly outputBytes: number } | null {
    const state = this.streams.get(String(agentId || '').trim());
    return state ? { executionId: state.executionId, outputBytes: state.outputBytes } : null;
  }

  /** Clears every live stream and timer (process shutdown / tests). */
  public dispose(): void {
    for (const agentId of [...this.streams.keys()]) {
      this.clearStream(agentId);
    }
  }

  private armHeartbeat(state: DelegationStreamState): void {
    if (this.heartbeatMs <= 0) {
      return;
    }
    state.heartbeatTimer = setInterval(() => {
      const live = this.streams.get(state.agentId);
      if (!live) {
        return;
      }
      const nowMs = this.now().getTime();
      const event: DelegationHeartbeatEvent = {
        kind: 'delegation.heartbeat',
        executionId: live.executionId,
        agentId: live.agentId,
        capabilityId: live.capabilityId,
        at: new Date(nowMs).toISOString(),
        transportKind: live.transportKind,
        isolationKind: live.isolationKind,
        sessionId: live.sessionId,
        channel: live.channel,
        surfaceChatId: live.surfaceChatId,
        outputBytes: live.outputBytes,
        durationMs: Math.max(0, nowMs - live.startedAtMs),
        silentMs: Math.max(0, nowMs - live.lastActivityAtMs),
      };
      this.emit(event);
    }, this.heartbeatMs);
  }

  private clearStream(agentId: string): void {
    const state = this.streams.get(agentId);
    if (!state) {
      return;
    }
    if (state.heartbeatTimer !== null) {
      clearInterval(state.heartbeatTimer);
    }
    this.streams.delete(agentId);
  }

  /** Fail-soft emission: telemetry never kills a delegation. */
  private emit(event: DelegationStreamEvent): void {
    try {
      const result = this.sink(event);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch((error: unknown) => {
          logger.warn(
            '[DelegationStreamCoordinator] stream sink rejected an event; streaming continues',
            error instanceof Error ? error.message : String(error),
          );
        });
      }
    } catch (error: unknown) {
      logger.warn(
        '[DelegationStreamCoordinator] stream sink threw; streaming continues',
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
