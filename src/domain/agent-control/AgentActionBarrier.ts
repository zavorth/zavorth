/**
 * AgentActionBarrier — process-level mutual exclusion for Take the Wheel v2.
 *
 * Port of the OpenBot action-barrier pattern, elevated with:
 * - Dynamic scope-aware admission: when the human holds the wheel with a
 *   narrow scope, matching agent actions are refused while unrelated tools
 *   keep flowing (the agent is never frozen wholesale by a scoped takeover).
 * - Hierarchical AbortControllers (root + per in-flight action): takeWheel
 *   preempts matching in-flight actions synchronously (well under 10 ms)
 *   instead of waiting for passive drain.
 * - Shadow-mode audit: while the agent shadows a human session, admitted
 *   human commands are recorded through the audit sink so interventions
 *   become learning data for the semantic graph.
 */

import type { ActionScopeTarget, TurnControlStore, TurnScope } from './types.js';
import { scopeMatchesAny } from './types.js';

/** Handle returned by a successful admission. */
export interface ActionAdmission {
  /** Aborted synchronously when the human preempts this action. */
  readonly signal: AbortSignal;
  readonly toolName: string;
  readonly surface: string;
  release(): void;
}

/** Audit record for a human command admitted in shadow mode. */
export interface ShadowActionAuditEntry {
  sessionId: string;
  toolName: string;
  surface: string;
  at: string;
}

/** Hooks injected by the orchestrator. */
export interface AgentActionBarrierHooks {
  onShadowAction?: (entry: ShadowActionAuditEntry) => void;
}

interface InFlightEntry {
  sessionId: string;
  toolName: string;
  surface: string;
  controller: AbortController;
}

/** Default abort reason applied by preemption. */
export const PREEMPTED_BY_HUMAN = 'preempted_by_human';

export class AgentActionBarrier {
  private readonly inFlight = new Map<number, InFlightEntry>();
  private nextAdmissionId = 1;
  private readonly drainWaiters: Array<{
    sessionId: string;
    scopes: readonly TurnScope[] | null;
    resolve: () => void;
  }> = [];
  private readonly rootController = new AbortController();
  private interceptionScopes: readonly TurnScope[] | null = null;
  private readonly hooks: AgentActionBarrierHooks;

  constructor(
    private readonly store: Pick<TurnControlStore, 'getOwner'>,
    hooks: AgentActionBarrierHooks = {},
  ) {
    this.hooks = hooks;
  }

  /**
   * Admission for agent actions:
   * - Owner 'agent': admitted.
   * - Owner 'human' | 'shadow' with an interception scope: admitted only when
   *   the action does NOT match the scope (scoped takeover freezes just the
   *   intercepted capability, not the whole agent). Fail-closed without a
   *   descriptor or with scope 'all'.
   */
  async admit(
    sessionId: string = 'default',
    descriptor?: ActionScopeTarget,
  ): Promise<ActionAdmission | null> {
    const owner = await this.store.getOwner(sessionId);
    if (owner !== 'agent') {
      if (this.interceptionScopes === null || descriptor === undefined) {
        return null;
      }
      if (scopeMatchesAny(this.interceptionScopes, descriptor)) {
        return null;
      }
      // Unrelated tool during a scoped takeover: the agent keeps flowing.
    }
    const controller = new AbortController();
    const id = this.nextAdmissionId;
    this.nextAdmissionId += 1;
    const toolName = descriptor?.toolName ?? 'unknown';
    const surface = descriptor?.surface ?? 'unknown';
    this.inFlight.set(id, { sessionId, toolName, surface, controller });
    const entry: InFlightEntry = this.inFlight.get(id) as InFlightEntry;
    let released = false;
    return {
      signal: controller.signal,
      toolName,
      surface,
      release: () => {
        if (released) return;
        released = true;
        this.inFlight.delete(id);
        this.releaseSlot(entry);
      },
    };
  }

  /**
   * Admission for human commands: allowed whenever the human (or shadow-mode
   * operator) holds the wheel. In shadow mode the command is recorded through
   * the audit sink (semantic-graph ready).
   */
  async admitHumanCommand(
    sessionId: string = 'default',
    descriptor?: ActionScopeTarget,
  ): Promise<boolean> {
    const owner = await this.store.getOwner(sessionId);
    if (owner !== 'human' && owner !== 'shadow') {
      return false;
    }
    if (owner === 'shadow' && descriptor) {
      this.hooks.onShadowAction?.({
        sessionId,
        toolName: descriptor.toolName,
        surface: descriptor.surface,
        at: new Date().toISOString(),
      });
    }
    return true;
  }

  /**
   * Active preemption: aborts every in-flight action matching the scope
   * synchronously (streams and subprocesses observe the abort immediately)
   * and frees their drain slots. Returns the number of aborted actions.
   */
  preempt(
    scopes: TurnScope | readonly TurnScope[],
    reason: string = PREEMPTED_BY_HUMAN,
    sessionId: string = 'default',
  ): number {
    const scopeList = Array.isArray(scopes) ? [...scopes] : [scopes];
    let aborted = 0;
    for (const [id, entry] of [...this.inFlight.entries()]) {
      if (entry.sessionId !== sessionId) continue;
      if (!scopeMatchesAny(scopeList, entry)) continue;
      this.inFlight.delete(id);
      entry.controller.abort(reason);
      aborted += 1;
    }
    this.notifyDrainWaiters();
    return aborted;
  }

  /** Root-level abort: terminates every in-flight action regardless of scope. */
  abortAll(reason: string = PREEMPTED_BY_HUMAN, sessionId: string = 'default'): number {
    let aborted = 0;
    for (const [id, entry] of [...this.inFlight.entries()]) {
      if (entry.sessionId !== sessionId) continue;
      this.inFlight.delete(id);
      entry.controller.abort(reason);
      aborted += 1;
    }
    this.notifyDrainWaiters();
    return aborted;
  }

  /** Root abort signal — observers can watch for global termination. */
  get rootSignal(): AbortSignal {
    return this.rootController.signal;
  }

  /** Installs the interception scope active during a human takeover. */
  setInterceptionScope(scopes: TurnScope | readonly TurnScope[] | null): void {
    if (scopes === null) {
      this.interceptionScopes = null;
      return;
    }
    this.interceptionScopes = Array.isArray(scopes) ? [...scopes] : [scopes];
  }

  /** Currently in-flight action count (for observability). */
  inFlightCount(sessionId: string = 'default'): number {
    let count = 0;
    for (const entry of this.inFlight.values()) {
      if (entry.sessionId === sessionId) count += 1;
    }
    return count;
  }

  /**
   * Resolves when the handover boundary is clean. Without scopes, waits for
   * ALL in-flight actions (full freeze). With scopes, waits only for
   * in-flight actions matching the interception scope — a scoped takeover
   * must never block on (or freeze) unrelated capabilities the agent keeps
   * running.
   */
  async drain(sessionId: string = 'default', scopes?: readonly TurnScope[]): Promise<void> {
    if (!this.hasBlocking(sessionId, scopes ?? null)) return;
    return new Promise<void>((resolve) => {
      this.drainWaiters.push({ sessionId, scopes: scopes ?? null, resolve });
    });
  }

  private hasBlocking(sessionId: string, scopes: readonly TurnScope[] | null): boolean {
    for (const entry of this.inFlight.values()) {
      if (entry.sessionId !== sessionId) continue;
      if (scopes === null || scopeMatchesAny(scopes, entry)) {
        return true;
      }
    }
    return false;
  }

  private releaseSlot(_entry: InFlightEntry): void {
    this.notifyDrainWaiters();
  }

  /** Wakes every waiter whose blocking condition is now satisfied. */
  private notifyDrainWaiters(): void {
    for (let index = this.drainWaiters.length - 1; index >= 0; index -= 1) {
      const waiter = this.drainWaiters[index];
      if (waiter && !this.hasBlocking(waiter.sessionId, waiter.scopes)) {
        waiter.resolve();
        this.drainWaiters.splice(index, 1);
      }
    }
  }
}
