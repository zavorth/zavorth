/**
 * The registry of provider plugin executors.
 *
 * This is where the "mind" of the sandbox lives: the runtimes that can run a
 * provider plugin, in priority order. The registry is the only thing that
 * knows which runtimes exist; the protocol, the session and the provider
 * domain do not.
 *
 * A new runtime — a microvm, a private cluster, an enterprise sandbox — is a
 * new executor registered here. Nothing else changes.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type { ProviderSandboxExecutor } from './ProviderSandboxExecutorPort.js';
import { logger } from '../../../../logger.js';

const ISOLATION_STRENGTH: Record<ExecutionIsolationRequirement, number> = {
  none: 0,
  container: 1,
  microvm: 2,
};

export type ProviderSandboxExecutorSelection = {
  /** The executor that will run the plugin. */
  executor: ProviderSandboxExecutor;
  /** Whether the chosen executor satisfies the declared requirement. */
  satisfiesRequirement: boolean;
  /** The requirement the plugin declared. */
  requirement: ExecutionIsolationRequirement;
  /** Why this executor was chosen, in the operator-facing language. */
  reason: string;
};

/**
 * Picks the executor that satisfies a requirement.
 *
 * The strongest available executor wins. When no runtime satisfies the
 * requirement, the platform degrades to the weakest one it has — the child
 * process — and says so: the requirement is then declared, not enforced, and
 * the receipt records it.
 */
export class ProviderSandboxExecutorRegistry {
  private readonly executors: ProviderSandboxExecutor[];

  constructor(executors: ProviderSandboxExecutor[] = []) {
    this.executors = [...executors];
    if (this.executors.length === 0) {
      // A registry with no runtime answers "no runtime available" to every
      // request: that is almost always a wiring mistake, so it is said loudly.
      logger.warn('[ProviderSandbox] The executor registry is empty: no provider plugin can run.');
    }
  }

  /** The registered executors, in priority order. */
  public list(): ProviderSandboxExecutor[] {
    return [...this.executors];
  }

  public async select(requirement: ExecutionIsolationRequirement): Promise<ProviderSandboxExecutorSelection | null> {
    const available: ProviderSandboxExecutor[] = [];
    for (const executor of this.executors) {
      if (await executor.isAvailable()) {
        available.push(executor);
      }
    }
    if (available.length === 0) {
      return null;
    }

    const satisfying = available.find((executor) =>
      ISOLATION_STRENGTH[executor.isolation] >= ISOLATION_STRENGTH[requirement]);
    if (satisfying) {
      return {
        executor: satisfying,
        satisfiesRequirement: true,
        requirement,
        reason: `The "${satisfying.id}" runtime satisfies the declared ${requirement} isolation.`,
      };
    }

    const fallback = available[available.length - 1];
    return {
      executor: fallback,
      satisfiesRequirement: false,
      requirement,
      reason: `No available runtime satisfies the declared ${requirement} isolation; `
        + `the plugin runs in the "${fallback.id}" runtime and the requirement is declared, not enforced.`,
    };
  }
}
