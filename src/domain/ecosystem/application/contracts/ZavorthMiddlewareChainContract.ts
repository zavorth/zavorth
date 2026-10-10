/**
 * MiddlewareGovernance — contract for the plugin governance chain.
 *
 * Every consequential action the agent attempts (context assembly, pre-tool-call,
 * post-inference, render) passes through a chain of MiddlewareHandlers. Each
 * handler can inspect, modify, deny, or time out the event. Events are deeply
 * frozen; to change data a handler must pass a new payload copy to `next`.
 *
 * The deadline is absolute: `remainingMs` is recalculated before each hop so a
 * slow handler cannot starve the rest of the chain.
 */

export type MiddlewareStage =
  | 'context_assembly'
  | 'pre_tool_call'
  | 'post_inference'
  | 'render';

export type MiddlewareTier = 'security' | 'admin' | 'plugin' | 'core';

export interface MiddlewareBudget {
  /** Total milliseconds allocated for the entire chain entry. */
  readonly totalMs: number;
  /** Absolute wall-clock timestamp (Date.now() + totalMs) when the entry expires. */
  readonly deadlineMs: number;
  /** Timestamp captured the moment the entry was created. */
  readonly startedAtMs: number;
}

export interface MiddlewareContext {
  readonly sessionId: string;
  readonly userId: string;
  /** Tier of the currently executing handler. Security handlers always run first. */
  readonly tier: MiddlewareTier;
  readonly budget: MiddlewareBudget;
}

export interface MiddlewareEvent<T = unknown> {
  readonly stage: MiddlewareStage;
  /** Deeply frozen payload — no handler may mutate it in place. */
  readonly payload: Readonly<T>;
}

export type MiddlewareNext<T = unknown> = (
  event: MiddlewareEvent<T>,
) => Promise<MiddlewareResult>;

export type MiddlewareResult =
  | { readonly kind: 'continue'; readonly value?: unknown }
  | { readonly kind: 'deny'; readonly reason: string }
  | { readonly kind: 'timeout'; readonly reason: string }
  | { readonly kind: 'error'; readonly reason: string };

export type MiddlewareHandler<T = unknown> = (
  event: MiddlewareEvent<T>,
  ctx: MiddlewareContext,
  next: MiddlewareNext<T>,
) => Promise<MiddlewareResult>;

export interface MiddlewareChainPort {
  register<T = unknown>(input: {
    handlerName: string;
    tier: MiddlewareTier;
    handler: MiddlewareHandler<T>;
  }): void;
  execute<T = unknown>(event: MiddlewareEvent<T>, ctx: MiddlewareContext): Promise<MiddlewareResult>;
}

/**
 * Creates a budget envelope for a new chain entry.
 * `deadlineMs` is absolute so `remainingMs` can be recalculated in any hop.
 */
export function createMiddlewareBudget(totalMs: number): MiddlewareBudget {
  const startedAtMs = Date.now();
  return {
    totalMs,
    deadlineMs: startedAtMs + totalMs,
    startedAtMs,
  };
}

/** Milliseconds still available for the remaining handlers. Never negative. */
export function remainingBudgetMs(budget: MiddlewareBudget): number {
  return Math.max(0, budget.deadlineMs - Date.now());
}

/**
 * Focused freeze for middleware payloads. Deep-freezes plain objects and
 * arrays recursively while leaving platform/foreign values (Promises,
 * Buffers, null) untouched. Callers must pass a fresh copy to `next` to
 * propagate modifications — the original payload is immutable.
 */
export function freezeMiddlewareEvent<T>(payload: T): Readonly<T> {
  if (payload === null || payload === undefined) return payload;
  if (typeof payload !== 'object') return payload;
  if (Array.isArray(payload)) {
    Object.freeze(payload);
    for (const item of payload) freezeMiddlewareEvent(item);
    return payload as Readonly<T>;
  }
  Object.freeze(payload);
  const record = payload as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    freezeMiddlewareEvent(record[key]);
  }
  return payload as Readonly<T>;
}
