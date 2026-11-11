/** The shape of a roster entry: what kind of collaborator it is. */
export type AgentComposition =
  | 'specialist'
  | 'verifier'
  | 'researcher'
  | 'executor'
  | 'critic'
  | 'observer'
  | 'background'
  | 'tree'
  | 'team'
  | 'swarm'
  | 'kanban';

/** How much of the filesystem an agent may touch. */
export type FilesystemCapability = 'none' | 'readonly' | 'workspace-read' | 'workspace-write';

/** How much of the network an agent may reach. */
export type NetworkCapability = 'none' | 'trusted-only' | 'allowed';

/** The capabilities, tools and surfaces an agent is allowed to use. */
export interface AgentCapabilityScope {
  readonly filesystem: FilesystemCapability;
  readonly network: NetworkCapability;
  readonly capabilityIds: readonly string[];
  readonly toolIds: readonly string[];
  readonly surfaces: readonly string[];
}

/** The hard limits an agent run has to respect. */
export interface AgentBudgetLimits {
  readonly maxToolCalls: number;
  readonly maxWallClockMs: number;
  readonly maxOutputBytes: number;
  readonly maxNetworkCalls: number;
}

/** The actions an agent may only perform after an approval. */
export interface AgentApprovalBoundary {
  readonly required: boolean;
  readonly requiredFor: readonly string[];
}

/** The evidence an agent must gather before its work counts as done. */
export interface AgentEvidencePolicy {
  readonly requiredKinds: readonly string[];
  readonly minimumCount: number;
  readonly verifierRoleIds: readonly string[];
  readonly independentVerifierRequired: boolean;
}

/** The lifecycle an agent run may go through. */
export interface AgentLifecyclePolicy {
  readonly cancellable: boolean;
  readonly resumable: boolean;
  readonly pausable: boolean;
  readonly terminalStates: readonly string[];
  readonly allowedTransitions: Readonly<Record<string, readonly string[]>>;
}

/** One entry of the agent roster. */
export interface RosterEntry {
  readonly id: string;
  readonly label: string;
  readonly composition: AgentComposition;
  readonly mandate: string;
  readonly capabilityScope: AgentCapabilityScope;
  readonly budget: AgentBudgetLimits;
  readonly approvalBoundary: AgentApprovalBoundary;
  readonly evidence: AgentEvidencePolicy;
  readonly lifecycle: AgentLifecyclePolicy;
  readonly tags: readonly string[];
}

/** The roster fields a caller supplies; every other field has a default. */
export interface RosterEntryInput {
  readonly id: string;
  readonly label: string;
  readonly composition: AgentComposition;
  readonly mandate: string;
  readonly capabilityScope?: Partial<AgentCapabilityScope> | undefined;
  readonly budget?: Partial<AgentBudgetLimits> | undefined;
  readonly approvalBoundary?: Partial<AgentApprovalBoundary> | undefined;
  readonly evidence?: Partial<AgentEvidencePolicy> | undefined;
  readonly lifecycle?: Partial<AgentLifecyclePolicy> | undefined;
  readonly tags?: readonly string[] | undefined;
}

/**
 * Builds a roster entry, filling every unspecified section with its default.
 *
 * The defaults describe the most restrictive agent Zavorth can describe:
 * no filesystem, no network, no tools, no evidence and no transitions.
 *
 * @param input - The roster fields supplied by the caller.
 * @returns A complete roster entry.
 */
export function createRosterEntry(input: RosterEntryInput): RosterEntry {
  const scope = input.capabilityScope;
  const budget = input.budget;
  const boundary = input.approvalBoundary;
  const evidence = input.evidence;
  const lifecycle = input.lifecycle;

  return {
    id: input.id,
    label: input.label,
    composition: input.composition,
    mandate: input.mandate,
    capabilityScope: {
      filesystem: scope?.filesystem ?? 'none',
      network: scope?.network ?? 'none',
      capabilityIds: scope?.capabilityIds ?? [],
      toolIds: scope?.toolIds ?? [],
      surfaces: scope?.surfaces ?? [],
    },
    budget: {
      maxToolCalls: budget?.maxToolCalls ?? 0,
      maxWallClockMs: budget?.maxWallClockMs ?? 0,
      maxOutputBytes: budget?.maxOutputBytes ?? 0,
      maxNetworkCalls: budget?.maxNetworkCalls ?? 0,
    },
    approvalBoundary: {
      required: boundary?.required ?? false,
      requiredFor: boundary?.requiredFor ?? [],
    },
    evidence: {
      requiredKinds: evidence?.requiredKinds ?? [],
      minimumCount: evidence?.minimumCount ?? 0,
      verifierRoleIds: evidence?.verifierRoleIds ?? [],
      independentVerifierRequired: evidence?.independentVerifierRequired ?? false,
    },
    lifecycle: {
      cancellable: lifecycle?.cancellable ?? true,
      resumable: lifecycle?.resumable ?? false,
      pausable: lifecycle?.pausable ?? false,
      terminalStates: lifecycle?.terminalStates ?? [],
      allowedTransitions: lifecycle?.allowedTransitions ?? {},
    },
    tags: input.tags ?? [],
  };
}
