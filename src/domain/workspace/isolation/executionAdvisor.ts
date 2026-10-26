import type { IsolatedWorkspace } from './isolationTypes.js';

export type ExecutionTierSuggestion = {
  tier: 'host' | 'container' | 'microvm';
  reasons: string[];
};

export type ExecutionAvailability = {
  dockerAvailable: boolean;
  firecrackerAvailable: boolean;
};

/**
 * Execution advisor. Suggests where commands should run for a given isolated
 * workspace. Advisory only: it never blocks, duplicates, or overrides the
 * tier decision owned by SandboxExecutionService, it only reads availability.
 */
export interface IExecutionAdvisor {
  suggestTier(workspace: IsolatedWorkspace): ExecutionTierSuggestion;
}

/**
 * Static advisor. Pure deterministic rules over injected availability, so
 * tools and tests can reason about tiers without a sandbox runtime.
 */
export class StaticExecutionAdvisor implements IExecutionAdvisor {
  private readonly availability: ExecutionAvailability;

  constructor(availability: ExecutionAvailability = { dockerAvailable: false, firecrackerAvailable: false }) {
    this.availability = availability;
  }

  public suggestTier(workspace: IsolatedWorkspace): ExecutionTierSuggestion {
    if (this.availability.firecrackerAvailable && workspace.kind === 'copy') {
      return {
        tier: 'microvm',
        reasons: ['Copy workspaces carry no git boundary; prefer maximum isolation when a MicroVM is available.'],
      };
    }
    if (this.availability.dockerAvailable) {
      return {
        tier: 'container',
        reasons: ['Container validation keeps host dependencies out of the rehearsal.'],
      };
    }
    return {
      tier: 'host',
      reasons: ['No container runtime is available; run on the host inside the isolated directory only.'],
    };
  }
}

/**
 * Adapter over the live sandbox service. The service stays authoritative for
 * tier policy; this advisor only forwards its availability probes.
 */
export class SandboxServiceExecutionAdvisor implements IExecutionAdvisor {
  private readonly probe: {
    isDockerAvailable: () => boolean;
    isFirecrackerAvailable: () => boolean;
  };

  constructor(probe: {
    isDockerAvailable: () => boolean;
    isFirecrackerAvailable: () => boolean;
  }) {
    this.probe = probe;
  }

  public suggestTier(workspace: IsolatedWorkspace): ExecutionTierSuggestion {
    return new StaticExecutionAdvisor({
      dockerAvailable: this.safeProbe(() => this.probe.isDockerAvailable()),
      firecrackerAvailable: this.safeProbe(() => this.probe.isFirecrackerAvailable()),
    }).suggestTier(workspace);
  }

  private safeProbe(probe: () => boolean): boolean {
    try {
      return probe() === true;
    } catch {
      return false;
    }
  }
}
