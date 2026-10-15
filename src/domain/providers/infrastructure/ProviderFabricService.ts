import type {
  ProviderFabricDescriptor,
  ProviderFabricPolicy,
  ProviderFabricDecideOptions,
  ProviderCandidateEvaluation,
  ProviderFabricDecision,
  ProviderCertificationResult,
  ProviderHealthState,
} from '../../../contracts/provider/ProviderFabricContract.js';

const VALID_HEALTH_STATES: ReadonlySet<string> = new Set(['healthy', 'degraded', 'open', 'closed']);
const VALID_PRIVACY_LEVELS: ReadonlySet<string> = new Set(['local', 'vpc', 'public-cloud']);

const PRIVACY_RANK: Record<string, number> = {
  local: 0,
  vpc: 1,
  'public-cloud': 2,
};

export class ProviderFabricService {
  public discover(descriptors: ProviderFabricDescriptor[]): ProviderFabricDescriptor[] {
    for (const descriptor of descriptors) {
      this.validateDescriptor(descriptor, false);
    }
    return descriptors;
  }

  public certify(descriptor: ProviderFabricDescriptor): ProviderCertificationResult {
    try {
      this.validateDescriptor(descriptor, true);
      return {
        certified: true,
        checks: [
          { id: 'descriptor', status: 'pass', detail: 'Descriptor passed schema and invariant verification' },
          { id: 'credentials', status: 'pass', detail: 'All credential references are safe' },
        ],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        certified: false,
        checks: [
          { id: 'descriptor', status: 'fail', detail: message },
        ],
      };
    }
  }

  public decide(options: ProviderFabricDecideOptions): ProviderFabricDecision {
    this.validateDecideOptions(options);

    const normalizedHealth = this.normalizeHealthMap(options.health);
    const policy = options.policy ?? {};
    const inputTokens = options.estimatedInputTokens ?? 0;
    const outputTokens = options.estimatedOutputTokens ?? 0;

    const candidates: ProviderCandidateEvaluation[] = [];

    for (const descriptor of options.descriptors) {
      this.validateDescriptor(descriptor, false);

      const blockers: string[] = [];
      const reasons: string[] = [];

      const healthState = normalizedHealth.get(descriptor.id.trim().toLowerCase());
      if (healthState === 'open') {
        blockers.push('circuit-open');
      }

      if (!descriptor.enabled) {
        blockers.push('disabled');
      }

      if (policy.requiredCapabilities && policy.requiredCapabilities.length > 0) {
        for (const reqCap of policy.requiredCapabilities) {
          if (!descriptor.capabilities.includes(reqCap)) {
            blockers.push('capability-missing');
            break;
          }
        }
      }

      if (policy.allowedRegions && policy.allowedRegions.length > 0) {
        const matchesRegion = descriptor.regions.some((r) => policy.allowedRegions!.includes(r));
        if (!matchesRegion) {
          blockers.push('region-not-allowed');
        }
      }

      if (policy.maximumPrivacy) {
        const maxRank = PRIVACY_RANK[policy.maximumPrivacy] ?? 2;
        const providerRank = PRIVACY_RANK[descriptor.privacy] ?? 3;
        if (providerRank > maxRank) {
          blockers.push('privacy-policy');
        }
      }

      let estimatedCost: number | null = null;
      if (descriptor.estimatedInputCostPerMillion === null) {
        reasons.push('cost-unknown');
      } else {
        const inputCost = (inputTokens / 1_000_000) * descriptor.estimatedInputCostPerMillion;
        const outputCostPerMillion = descriptor.estimatedOutputCostPerMillion ?? descriptor.estimatedInputCostPerMillion;
        const outputCost = (outputTokens / 1_000_000) * outputCostPerMillion;
        estimatedCost = inputCost + outputCost;

        if (policy.maximumEstimatedCost !== undefined && estimatedCost > policy.maximumEstimatedCost) {
          blockers.push('cost-budget');
        }
      }

      const eligible = blockers.length === 0;
      const score = eligible ? Math.max(0, 10_000 - descriptor.expectedLatencyMs) : 0;

      candidates.push({
        providerId: descriptor.id,
        eligible,
        score,
        blockers,
        reasons,
      });
    }

    const eligibleCandidates = candidates
      .filter((c) => c.eligible)
      .sort((a, b) => b.score - a.score);

    const selectedCandidate = eligibleCandidates[0] ?? null;
    const selectedProviderId = selectedCandidate?.providerId ?? null;
    const fallbackProviderIds = eligibleCandidates.slice(1).map((c) => c.providerId);

    const explain: string[] = [];
    if (selectedProviderId) {
      explain.push(`Selected ${selectedProviderId} as the primary provider with highest score.`);
    } else {
      explain.push('No eligible providers found that satisfy all routing policy constraints.');
    }

    let totalBudgetCost: number | null = null;
    if (selectedProviderId) {
      const selectedDescriptor = options.descriptors.find((d) => d.id === selectedProviderId);
      if (selectedDescriptor && selectedDescriptor.estimatedInputCostPerMillion !== null) {
        const inputCost = (inputTokens / 1_000_000) * selectedDescriptor.estimatedInputCostPerMillion;
        const outputCostPerMillion = selectedDescriptor.estimatedOutputCostPerMillion ?? selectedDescriptor.estimatedInputCostPerMillion;
        const outputCost = (outputTokens / 1_000_000) * outputCostPerMillion;
        totalBudgetCost = inputCost + outputCost;
      }
    }

    return {
      selectedProviderId,
      fallbackProviderIds,
      explain,
      candidates,
      budget: {
        estimatedCost: totalBudgetCost,
      },
    };
  }

  private validateDescriptor(descriptor: ProviderFabricDescriptor, forCertify: boolean): void {
    if (!descriptor || typeof descriptor !== 'object') {
      throw new Error('Descriptor must be an object');
    }

    if (typeof descriptor.enabled !== 'boolean') {
      throw new Error('Descriptor enabled must be boolean');
    }

    if (!descriptor.id || typeof descriptor.id !== 'string' || descriptor.id.trim().length === 0) {
      throw new Error('Descriptor requires a non-empty string id');
    }

    if (!Array.isArray(descriptor.capabilities) || descriptor.capabilities.length === 0) {
      throw new Error('Descriptor requires at least one capability');
    }

    for (const cap of descriptor.capabilities) {
      if (typeof cap !== 'string' || cap.trim().length === 0) {
        throw new Error('Descriptor requires at least one capability and all capabilities must be non-empty strings');
      }
    }

    if (!Array.isArray(descriptor.regions) || descriptor.regions.length === 0) {
      throw new Error('Descriptor requires at least one region');
    }

    for (const reg of descriptor.regions) {
      if (typeof reg !== 'string' || reg.trim().length === 0) {
        throw new Error('Descriptor regions must be non-empty strings');
      }
    }

    if (
      typeof descriptor.expectedLatencyMs !== 'number' ||
      Number.isNaN(descriptor.expectedLatencyMs) ||
      descriptor.expectedLatencyMs < 0
    ) {
      throw new Error('Descriptor expectedLatencyMs must be a non-negative finite number');
    }

    if (
      typeof descriptor.maxContextTokens !== 'number' ||
      !Number.isInteger(descriptor.maxContextTokens) ||
      descriptor.maxContextTokens <= 0
    ) {
      throw new Error('Descriptor maxContextTokens must be a positive integer');
    }

    if (
      descriptor.estimatedInputCostPerMillion !== null &&
      (typeof descriptor.estimatedInputCostPerMillion !== 'number' ||
        Number.isNaN(descriptor.estimatedInputCostPerMillion) ||
        descriptor.estimatedInputCostPerMillion < 0)
    ) {
      throw new Error('Descriptor estimatedInputCostPerMillion must be null or non-negative number');
    }

    if (
      descriptor.estimatedOutputCostPerMillion !== null &&
      (typeof descriptor.estimatedOutputCostPerMillion !== 'number' ||
        Number.isNaN(descriptor.estimatedOutputCostPerMillion) ||
        descriptor.estimatedOutputCostPerMillion < 0)
    ) {
      throw new Error('Descriptor estimatedOutputCostPerMillion must be null or non-negative number');
    }

    if (Array.isArray(descriptor.credentialRefs)) {
      for (const ref of descriptor.credentialRefs) {
        if (typeof ref !== 'string' || ref.includes('=') || /^[a-zA-Z0-9_\-.]+:[^=]+=[^=]+$/.test(ref)) {
          throw new Error(`Unsafe credential reference: "${ref}". Must refer to env or secret store by key.`);
        }
      }
    }
  }

  private validateDecideOptions(options: ProviderFabricDecideOptions): void {
    if (!options || typeof options !== 'object') {
      throw new Error('Decide options must be an object');
    }

    if (!Array.isArray(options.descriptors)) {
      throw new Error('Decide options requires descriptors array');
    }

    if (options.estimatedInputTokens !== undefined) {
      if (
        typeof options.estimatedInputTokens !== 'number' ||
        Number.isNaN(options.estimatedInputTokens) ||
        options.estimatedInputTokens < 0
      ) {
        throw new Error('estimatedInputTokens must be a non-negative number');
      }
    }

    if (options.policy) {
      const { policy } = options;
      if (policy.weights) {
        for (const [key, val] of Object.entries(policy.weights)) {
          if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
            throw new Error(`Invalid policy weight for "${key}": must be a finite non-negative number`);
          }
        }
      }

      if (policy.maximumPrivacy !== undefined) {
        if (!VALID_PRIVACY_LEVELS.has(policy.maximumPrivacy)) {
          throw new Error(`Invalid maximumPrivacy "${policy.maximumPrivacy}". Must be local, vpc, or public-cloud.`);
        }
      }

      if (policy.requiredCapabilities !== undefined) {
        if (!Array.isArray(policy.requiredCapabilities)) {
          throw new Error('requiredCapabilities must be an array of non-empty strings');
        }
        for (const cap of policy.requiredCapabilities) {
          if (typeof cap !== 'string' || cap.trim().length === 0) {
            throw new Error('requiredCapabilities must be an array of non-empty strings');
          }
        }
      }
    }
  }

  private normalizeHealthMap(health?: Record<string, ProviderHealthState>): Map<string, ProviderHealthState> {
    const map = new Map<string, ProviderHealthState>();
    if (!health) {
      return map;
    }

    for (const [key, rawState] of Object.entries(health)) {
      const state = String(rawState).trim().toLowerCase() as ProviderHealthState;
      if (!VALID_HEALTH_STATES.has(state)) {
        throw new Error(`Invalid health state "${rawState}" for provider "${key}"`);
      }

      const normalizedKey = key.trim().toLowerCase();
      if (map.has(normalizedKey)) {
        const existing = map.get(normalizedKey);
        if (existing !== state) {
          throw new Error(`Conflicting health states for provider "${key}": "${existing}" vs "${state}"`);
        }
      }
      map.set(normalizedKey, state);
    }

    return map;
  }
}
