/**
 * RuntimeEventBusBridge â€” connects Zavorth's agentic execution pipeline to
 * the resilient AgentControlEventBus so real executions feed the native bus
 * with monotonic sequenceIds and trace metadata.
 *
 * Non-blocking contract (fire-and-forget with a safe buffer):
 * - emit() returns synchronously (no await, no LLM inference latency tax).
 * - Events land in a bounded FIFO buffer and drain asynchronously (setImmediate).
 * - Overflow drops the OLDEST buffered events (newest execution telemetry
 *   always wins) and counts them for observability.
 * - Structural ControlEventBusPort keeps the bridge layer-pure: zero domain
 *   imports, zero cross-domain edges. Zero external dependencies.
 */

/** Event accepted by the control event bus (structural projection). */
export interface RuntimeEventBusInput {
  type: string;
  payload?: Record<string, unknown>;
  traceId?: string;
  runId?: string;
  causalParentId?: string;
}

/** Structural port of the AgentControlEventBus dispatch surface. */
export interface ControlEventBusPort {
  dispatch(sessionId: string, input: RuntimeEventBusInput): unknown;
}

export interface RuntimeEventBusBridgeOptions {
  /** Control event bus port receiving the drained events. */
  bus: ControlEventBusPort;
  /** Fallback session when the payload carries none (default 'runtime'). */
  sessionId?: string;
  /** Buffer capacity before oldest-event eviction (default 2048). */
  bufferLimit?: number;
  /** Fallback traceId when the payload carries none (default 'trace-runtime'). */
  defaultTraceId?: string;
}

/** Default buffer capacity for the fire-and-forget queue. */
export const DEFAULT_BRIDGE_BUFFER_LIMIT = 2048;
/** Default session for runtime pipeline events. */
export const DEFAULT_BRIDGE_SESSION = 'runtime';
/** Default trace id for runtime pipeline events. */
export const DEFAULT_BRIDGE_TRACE_ID = 'trace-runtime';

interface QueuedEvent {
  input: RuntimeEventBusInput;
  sessionId: string;
}

export class RuntimeEventBusBridge {
  private readonly queue: QueuedEvent[] = [];
  private readonly bufferLimit: number;
  private readonly fallbackSession: string;
  private readonly fallbackTraceId: string;
  private readonly bus: ControlEventBusPort;
  private droppedTotal = 0;
  private drainedTotal = 0;
  private drainScheduled = false;
  private draining = false;
  private disposed = false;

  constructor(options: RuntimeEventBusBridgeOptions) {
    this.bus = options.bus;
    this.fallbackSession = options.sessionId ?? DEFAULT_BRIDGE_SESSION;
    this.bufferLimit = options.bufferLimit ?? DEFAULT_BRIDGE_BUFFER_LIMIT;
    this.fallbackTraceId = options.defaultTraceId ?? DEFAULT_BRIDGE_TRACE_ID;
    if (!Number.isInteger(this.bufferLimit) || this.bufferLimit < 1) {
      throw new Error(`RuntimeEventBusBridge: bufferLimit must be a positive integer, got ${this.bufferLimit}`);
    }
  }

  /**
   * Fire-and-forget ingestion: returns synchronously after enqueueing. The
   * actual dispatch happens asynchronously, so LLM inference latency is
   * never taxed by telemetry.
   */
  emit(type: string, payload?: Record<string, unknown>): void {
    if (this.disposed) {
      return;
    }
    if (this.queue.length >= this.bufferLimit) {
      this.queue.shift();
      this.droppedTotal += 1;
    }
    this.queue.push({
      input: {
        type,
        ...(payload !== undefined ? { payload } : {}),
        traceId: extractString(payload, 'traceId') ?? this.fallbackTraceId,
        runId: extractString(payload, 'runId'),
        causalParentId: extractString(payload, 'causalParentId'),
      },
      sessionId: extractString(payload, 'sessionId') ?? this.fallbackSession,
    });
    this.scheduleDrain();
  }

  /** Events currently buffered (awaiting async dispatch). */
  pendingCount(): number {
    return this.queue.length;
  }

  /** Events evicted by buffer overflow since construction. */
  droppedCount(): number {
    return this.droppedTotal;
  }

  /** Events successfully dispatched to the bus since construction. */
  drainedCount(): number {
    return this.drainedTotal;
  }

  /** Resolves when the buffer is fully drained (test and shutdown helper). */
  async flush(): Promise<void> {
    while (this.queue.length > 0 || this.draining) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  /** Stops ingestion and drains whatever is already buffered. */
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.flush();
  }

  private scheduleDrain(): void {
    if (this.drainScheduled || this.disposed) {
      return;
    }
    this.drainScheduled = true;
    setImmediate(() => {
      this.drainScheduled = false;
      this.drain();
    });
  }

  private drain(): void {
    if (this.draining) {
      // A previous drain is still looping; it will pick up the new tail.
      this.scheduleDrain();
      return;
    }
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const event = this.queue.shift();
        if (!event) {
          continue;
        }
        this.bus.dispatch(event.sessionId, event.input);
        this.drainedTotal += 1;
      }
    } finally {
      this.draining = false;
      if (this.queue.length > 0) {
        this.scheduleDrain();
      }
    }
  }
}

/** Extracts a string field from a payload without leaking unknown types. */
function extractString(payload: Record<string, unknown> | undefined, key: string): string | undefined {
  const raw = payload?.[key];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}
