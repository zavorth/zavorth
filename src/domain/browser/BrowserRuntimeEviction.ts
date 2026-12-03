import type { BrowserRuntimeConfig } from './BrowserRuntimeContract.js';

export interface BrowserSessionSnapshot {
  readonly sessionId: string;
  readonly launchedAt: number;
  readonly lastUsedAt: number;
  readonly launching: boolean;
  readonly humanControlled: boolean;
  /** Pinned sessions (for example an active meeting) are never evicted. */
  readonly pinned?: boolean;
}

export type BrowserEvictionReason = 'capacity' | 'idle' | 'memory-pressure';

export interface BrowserEvictionContext {
  readonly now: number;
  readonly freeMemoryMb?: number;
  /** Slots the caller is about to occupy, so capacity evicts before launch. */
  readonly reserveSlots?: number;
}

export interface BrowserEvictionDecision {
  readonly reason: BrowserEvictionReason;
  readonly sessionIds: readonly string[];
}

/**
 * Chooses which browser sessions to close. The decision is pure so it can be
 * tested without Playwright and reused by any runtime owner.
 *
 * Protected sessions are launching, human-controlled, listed in
 * `spareSessionIds`, or used within `recentGraceMs`. Memory pressure closes at
 * most one session per decision; capacity and idle close as many as required.
 */
export function decideBrowserEvictions(
  sessions: readonly BrowserSessionSnapshot[],
  config: BrowserRuntimeConfig,
  context: BrowserEvictionContext,
): BrowserEvictionDecision[] {
  const spared = new Set(config.spareSessionIds);
  const eligible = sessions
    .filter((session) => !session.launching
      && !session.humanControlled
      && !session.pinned
      && !spared.has(session.sessionId)
      && context.now - session.lastUsedAt >= config.recentGraceMs)
    .sort((left, right) => left.lastUsedAt - right.lastUsedAt || left.launchedAt - right.launchedAt);

  const decisions: BrowserEvictionDecision[] = [];
  const selected = new Set<string>();

  const pressure = config.memoryPressureMb ?? 0;
  if (
    pressure > 0
    && context.freeMemoryMb !== undefined
    && context.freeMemoryMb < pressure
  ) {
    const victim = eligible.find((session) => !selected.has(session.sessionId));
    if (victim) {
      selected.add(victim.sessionId);
      decisions.push({ reason: 'memory-pressure', sessionIds: [victim.sessionId] });
    }
  }

  const idle = eligible.filter(
    (session) => !selected.has(session.sessionId) && context.now - session.lastUsedAt >= config.idleTimeoutMs,
  );
  if (idle.length > 0) {
    for (const session of idle) selected.add(session.sessionId);
    decisions.push({ reason: 'idle', sessionIds: idle.map((session) => session.sessionId) });
  }

  const capacityLimit = Math.max(0, config.maxLiveBrowsers - (context.reserveSlots ?? 0));
  let live = sessions.length - selected.size;
  if (live > capacityLimit) {
    const overflow: string[] = [];
    for (const session of eligible) {
      if (live <= capacityLimit) break;
      if (selected.has(session.sessionId)) continue;
      selected.add(session.sessionId);
      overflow.push(session.sessionId);
      live -= 1;
    }
    if (overflow.length > 0) {
      decisions.push({ reason: 'capacity', sessionIds: overflow });
    }
  }

  return decisions;
}
