/**
 * Runtime ports for the `ptc.run` command.
 *
 * The command catalog cannot import the tool runtime (composition owns it),
 * so the booted runtime binds the governed executor here and the
 * composition root binds the audit event log. Both bindings are partial and
 * idempotent; resolving without an executor fails loudly.
 */

import type { PtcToolExecutor } from './PtcInterpreter.js';
import type { SessionEventJournal } from '../sessions/SessionEventJournal.js';

export interface PtcExecutionContext {
  readonly sessionId?: string | null;
  readonly actorId?: string | null;
  readonly workspace?: string | null;
  readonly sourceTrust?: 'trusted-user' | 'untrusted-content';
  readonly executionMode?: string | null;
  readonly personaAllowedTools?: readonly string[];
}

export type GovernedPtcToolExecutor = (
  toolName: string,
  args: Record<string, unknown>,
  context?: PtcExecutionContext,
) => Promise<string>;

export interface PtcRuntimePorts {
  readonly executor: GovernedPtcToolExecutor;
  readonly eventLog?: SessionEventJournal;
}

/**
 * Intersects caller-requested `allowedTools` with any persona/policy allowlist.
 * A model-provided allowlist can only narrow permissions, never widen them.
 */
export function resolveEffectivePtcAllowedTools(
  requestedAllowedTools?: readonly string[],
  policyAllowedTools?: readonly string[],
): readonly string[] | undefined {
  const hasPolicy = Array.isArray(policyAllowedTools) && policyAllowedTools.length > 0;
  const hasRequested = Array.isArray(requestedAllowedTools) && requestedAllowedTools.length > 0;
  if (hasPolicy && hasRequested) {
    const policySet = new Set(policyAllowedTools.map((t) => t.trim().toLowerCase()));
    return requestedAllowedTools.filter((t) => policySet.has(t.trim().toLowerCase()));
  }
  if (hasPolicy) {
    return [...policyAllowedTools];
  }
  if (hasRequested) {
    return [...requestedAllowedTools];
  }
  return undefined;
}

let boundPorts: Partial<PtcRuntimePorts> = {};

export function bindPtcRuntimePorts(partial: Partial<PtcRuntimePorts>): void {
  boundPorts = { ...boundPorts, ...partial };
}

export function resolvePtcRuntimePorts(): PtcRuntimePorts {
  if (!boundPorts.executor) {
    throw new Error('PTC runtime ports are not bound; ptc.run requires a booted tool runtime.');
  }
  return boundPorts as PtcRuntimePorts;
}

export type { PtcToolExecutor };
