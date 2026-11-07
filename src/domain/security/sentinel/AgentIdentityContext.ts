/**
 * Agent execution identity.
 *
 * The egress gate has to know **who** is reaching the network, not merely that
 * something is. That identity is established where the work is entered - the
 * persona task runner, a channel turn, a tool call - and travels with the async
 * execution, because a request issued deep inside a call stack still belongs to
 * the persona that started it.
 *
 * AsyncLocalStorage rather than a module variable: two personas running
 * concurrently in one process must not read each other's identity.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

export interface AgentIdentity {
  readonly personaId: string;
  readonly sessionId?: string | null;
  readonly subagentId?: string | null;
  /** The domains this persona declared it may reach. */
  readonly allowedDomains?: readonly string[] | null;
}

const identityStorage = new AsyncLocalStorage<AgentIdentity>();

/** Runs `fn` with `identity` bound to every await inside it. */
export function runWithAgentIdentity<T>(identity: AgentIdentity, fn: () => T): T {
  return identityStorage.run(identity, fn);
}

/** The identity of the work currently executing, or null when there is none. */
export function getAgentIdentity(): AgentIdentity | null {
  return identityStorage.getStore() ?? null;
}
