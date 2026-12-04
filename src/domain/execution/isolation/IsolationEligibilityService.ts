import type {
  IsolationPlaneKind,
  IsolationResourceBudget,
  CapabilityIsolationGate,
  IsolationTrustLevel,
  IsolationEligibilityInput,
  IsolationEligibilityResult,
} from './IsolationEligibility.js';
import {
  DEFAULT_CAPABILITY_ISOLATION_GATES,
  DEFAULT_ISOLATION_RESOURCE_BUDGETS,
  ISOLATION_KIND_ORDER,
  isolationKindRank,
  meetsIsolationKind,
  isolationEligibilityInputSchema,
  isolationEligibilityResultSchema,
} from './IsolationEligibility.js';

// Re-export types for consumers
export type { IsolationEligibilityInput, IsolationEligibilityResult } from './IsolationEligibility.js';

export interface IsolationEligibilityServiceOptions {
  /** Custom capability isolation gates. */
  capabilityGates?: CapabilityIsolationGate[];
  /** Custom resource budgets per isolation kind. */
  resourceBudgets?: Partial<Record<IsolationPlaneKind, IsolationResourceBudget>>;
  /** Whether to allow degradation by default. */
  allowDegradationByDefault?: boolean;
  /** Default degradation target. */
  defaultDegradationTarget?: IsolationPlaneKind;
}

/**
 * IsolationEligibilityService evaluates whether a run/task is eligible
 * for a specific isolation kind based on:
 * - Resource budgets (CPU, memory, disk, handles)
 * - Capability gates (what capabilities require what isolation)
 * - Trust levels (trusted/review/blocked)
 * - Capability matching
 */
export class IsolationEligibilityService {
  private readonly capabilityGates: CapabilityIsolationGate[];
  private readonly resourceBudgets: Record<IsolationPlaneKind, IsolationResourceBudget>;
  private readonly allowDegradationByDefault: boolean;
  private readonly defaultDegradationTarget: IsolationPlaneKind;

  constructor(options: IsolationEligibilityServiceOptions = {}) {
    this.capabilityGates = options.capabilityGates ?? DEFAULT_CAPABILITY_ISOLATION_GATES;
    this.resourceBudgets = this.mergeResourceBudgets(options.resourceBudgets);
    this.allowDegradationByDefault = options.allowDegradationByDefault ?? true;
    this.defaultDegradationTarget = options.defaultDegradationTarget ?? 'process-direct';
  }

  private mergeResourceBudgets(
    custom?: Partial<Record<IsolationPlaneKind, IsolationResourceBudget>>,
  ): Record<IsolationPlaneKind, IsolationResourceBudget> {
    const result = { ...DEFAULT_ISOLATION_RESOURCE_BUDGETS };
    if (custom) {
      for (const [kind, budget] of Object.entries(custom)) {
        result[kind as IsolationPlaneKind] = {
          ...result[kind as IsolationPlaneKind],
          ...budget,
        };
      }
    }
    return result;
  }

  /**
   * Evaluates isolation eligibility for the given input.
   */
  public evaluate(input: IsolationEligibilityInput): IsolationEligibilityResult {
    const parsed = isolationEligibilityInputSchema.parse(input);
    const requestedKind = parsed.requestedKind ?? this.inferKindFromInput(parsed);
    const effectiveKind = requestedKind;
    const allowDegradation = parsed.mutable === true ? false : this.allowDegradationByDefault;

    const reasons: string[] = [];
    const blockers: string[] = [];
    const resourceCompliance: Record<string, boolean> = {};

    // 1. Check capability gate compliance
    const capabilityGateCompliance = this.checkCapabilityGate(parsed, requestedKind, reasons, blockers);

    // 2. Check trust compliance
    const trustCompliance = this.checkTrustCompliance(parsed, reasons, blockers);

    // 3. Check resource budget compliance
    const resourceComplianceResult = this.checkResourceBudget(parsed, requestedKind, reasons, blockers, resourceCompliance);

    // 4. Check if requested kind is available (would be checked via probes at runtime)
    // This is a static check; runtime probes provide dynamic availability

    const eligible = blockers.length === 0;

    // Determine effective kind (may degrade if not eligible and degradation allowed)
    let finalEffectiveKind: IsolationPlaneKind | null = eligible ? effectiveKind : null;
    let degradationTarget: IsolationPlaneKind | null = null;

    if (!eligible && allowDegradation) {
      const degradationResult = this.findDegradationTarget(requestedKind, parsed, reasons, blockers);
      if (degradationResult) {
        finalEffectiveKind = degradationResult.kind;
        degradationTarget = degradationResult.kind;
        reasons.push(`Degraded to '${degradationResult.kind}' per policy: ${degradationResult.reason}`);
      }
    }

    const result: IsolationEligibilityResult = {
      eligible,
      evaluatedKind: requestedKind,
      effectiveKind: finalEffectiveKind,
      reasons,
      blockers,
      resourceCompliance: Object.keys(resourceCompliance).length > 0 ? resourceCompliance : undefined,
      capabilityGateCompliance,
      trustCompliance,
      allowDegradation,
      degradationTarget,
    };

    return isolationEligibilityResultSchema.parse(result);
  }

  /**
   * Infers the isolation kind from input when not explicitly requested.
   * Uses capability gates, trust level, and mutability to determine minimum required kind.
   */
  private inferKindFromInput(input: IsolationEligibilityInput): IsolationPlaneKind {
    let minRank = 0; // process-direct

    // Check capability gates
    if (input.capabilityId) {
      for (const gate of this.capabilityGates) {
        if (gate.capabilityId === input.capabilityId) {
          const gateRank = isolationKindRank(gate.minIsolationKind);
          if (gateRank > minRank) minRank = gateRank;
        }
      }
    }

    // Mutable executions require at least process-jailed
    if (input.mutable) {
      const mutableRank = isolationKindRank('process-jailed');
      if (mutableRank > minRank) minRank = mutableRank;
    }

    // Untrusted sources require at least container-docker
    if (input.trustLevel === 'review') {
      const reviewRank = isolationKindRank('container-docker');
      if (reviewRank > minRank) minRank = reviewRank;
    }
    if (input.trustLevel === 'blocked') {
      const blockedRank = isolationKindRank('microvm');
      if (blockedRank > minRank) minRank = blockedRank;
    }

    return ISOLATION_KIND_ORDER[minRank] ?? 'process-direct';
  }

  private checkCapabilityGate(
    input: IsolationEligibilityInput,
    requestedKind: IsolationPlaneKind,
    reasons: string[],
    blockers: string[],
  ): boolean {
    if (!input.capabilityId) {
      reasons.push('No capability ID provided; capability gate check skipped');
      return true;
    }

    for (const gate of this.capabilityGates) {
      if (gate.capabilityId === input.capabilityId) {
        const meets = meetsIsolationKind(requestedKind, gate.minIsolationKind);
        if (meets) {
          reasons.push(`Capability '${input.capabilityId}' gate satisfied: ${requestedKind} >= ${gate.minIsolationKind}`);
        } else {
          blockers.push(`Capability '${input.capabilityId}' requires at least ${gate.minIsolationKind}, but ${requestedKind} requested. ${gate.reason}`);
        }
        return meets;
      }
    }
    reasons.push(`No capability gate defined for '${input.capabilityId}'; check passed`);
    return true;
  }

  private checkTrustCompliance(
    input: IsolationEligibilityInput,
    reasons: string[],
    blockers: string[],
  ): boolean {
    const trustLevel = input.trustLevel ?? 'trusted';

    if (trustLevel === 'blocked') {
      blockers.push('Trust level is blocked; isolation eligibility denied');
      return false;
    }

    if (trustLevel === 'review') {
      reasons.push('Trust level is review; requires at least container-docker for mutable operations');
      // The actual kind check happens in inferKindFromInput
    }

    reasons.push(`Trust level '${trustLevel}' compliance checked`);
    return true;
  }

  private checkResourceBudget(
    input: IsolationEligibilityInput,
    requestedKind: IsolationPlaneKind,
    reasons: string[],
    blockers: string[],
    resourceCompliance: Record<string, boolean>,
  ): boolean {
    if (!input.resourceBudget) {
      reasons.push('No resource budget provided; resource compliance check skipped');
      return true;
    }

    const budget = this.resourceBudgets[requestedKind];
    let allCompliant = true;

    for (const [key, limit] of Object.entries(budget)) {
      const requested = input.resourceBudget[key as keyof IsolationResourceBudget];
      if (requested !== undefined && limit !== undefined) {
        const compliant = requested <= limit;
        resourceCompliance[key] = compliant;
        if (compliant) {
          reasons.push(`Resource ${key}: ${requested} <= ${limit} (limit)`);
        } else {
          blockers.push(`Resource ${key}: ${requested} exceeds limit ${limit}`);
          allCompliant = false;
        }
      }
    }

    return allCompliant;
  }

  private findDegradationTarget(
    requestedKind: IsolationPlaneKind,
    input: IsolationEligibilityInput,
    reasons: string[],
    blockers: string[],
  ): { kind: IsolationPlaneKind; reason: string } | null {
    const requestedRank = isolationKindRank(requestedKind);

    // Try each lower kind in order
    for (let rank = requestedRank - 1; rank >= 0; rank--) {
      const candidateKind = ISOLATION_KIND_ORDER[rank];
      const testInput = { ...input, requestedKind: candidateKind };
      const testResult = this.evaluate(testInput);

      if (testResult.eligible) {
        return {
          kind: candidateKind,
          reason: `Found eligible lower isolation kind: ${candidateKind}`,
        };
      }
    }

    // If default degradation target is explicitly set and different, try it
    if (this.defaultDegradationTarget !== requestedKind) {
      const testInput = { ...input, requestedKind: this.defaultDegradationTarget };
      const testResult = this.evaluate(testInput);
      if (testResult.eligible) {
        return {
          kind: this.defaultDegradationTarget,
          reason: `Degraded to default target: ${this.defaultDegradationTarget}`,
        };
      }
    }

    return null;
  }

  /**
   * Gets the capability isolation gates.
   */
  public getCapabilityGates(): CapabilityIsolationGate[] {
    return [...this.capabilityGates];
  }

  /**
   * Gets the resource budgets for all isolation kinds.
   */
  public getResourceBudgets(): Record<IsolationPlaneKind, IsolationResourceBudget> {
    return { ...this.resourceBudgets };
  }
}

// Re-export the order for consumers
export { ISOLATION_KIND_ORDER } from './IsolationEligibility.js';