/**
 * Tool-calling capability policy (Phase 3 of the runtime unification plan).
 *
 * The single owner of the "how will tool calling work on this route?"
 * decision, keyed by provider + model + protocol:
 *  1. behavioral evidence from `ModelToolCallingCapabilityTracker` (observed,
 *     with confidence and TTL) wins while fresh;
 *  2. catalog evidence (`tool_call` in the dynamic model catalog) is the
 *     static fallback;
 *  3. no evidence stays `unknown` — the runtime never claims or invents tool
 *     capability, and a textual answer is never turned into a tool call
 *     without valid evidence.
 *
 * Parsing/emulation itself stays where it already exists (the provider
 * `EmulatedToolCallingProviderDecorator`, which records the observations);
 * this policy only consumes that evidence. No second emulation mechanism.
 */

import {
  ModelToolCallingCapabilityTracker,
  type ToolCallingTrack,
} from './ModelToolCallingCapabilityTracker.js';
import type { ModelDefinition } from '../providers/catalog/DynamicModelCatalogService.js';
import {
  type CapabilityEvidence,
  type ToolCallingMode,
} from '../../contracts/runtime/model/index.js';

export type ObservedToolCallingEvidence = {
  track: ToolCallingTrack;
  observedAtMs: number;
  expiresAtMs: number;
  /** Dominant-signal ratio from the tracker; 0..1, when provided. */
  confidence?: number | null;
  /** Last emulated dialect signature observed for this identity, if any. */
  dialect?: string | null;
};

export type ToolCallingCapabilityAssessment = {
  mode: ToolCallingMode;
  tools: boolean;
  /** Evidence for provider+model+protocol: the route identity carries provider/model/protocol. */
  evidence: CapabilityEvidence[];
};

export type ToolCallingCapabilityPolicyDeps = {
  observed?: (providerId: string, modelId: string) => ObservedToolCallingEvidence | null;
  now?: () => Date;
};

function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

export class ToolCallingCapabilityPolicy {
  constructor(private readonly deps: ToolCallingCapabilityPolicyDeps = {}) {}

  public assess(input: {
    providerId: string;
    modelId: string;
    protocol: string;
    catalogModel?: ModelDefinition | null;
  }): ToolCallingCapabilityAssessment {
    const observedAt = (this.deps.now ?? (() => new Date()))().toISOString();
    const observed = this.observe(input.providerId, input.modelId);
    if (observed && observed.track !== 'unknown' && observed.expiresAtMs > Date.parse(observedAt)) {
      const confidence = observed.confidence ?? 0.95;
      return {
        mode: observed.track,
        tools: true,
        evidence: [
          {
            capability: 'tools',
            value: true,
            source: 'observed',
            confidence,
            observedAt: toIso(observed.observedAtMs),
            expiresAt: toIso(observed.expiresAtMs),
          },
          {
            capability: 'toolCallingMode',
            value: observed.track,
            source: 'observed',
            confidence,
            observedAt: toIso(observed.observedAtMs),
            expiresAt: toIso(observed.expiresAtMs),
          },
        ],
      };
    }
    if (input.catalogModel?.tool_call === true) {
      return {
        mode: 'native',
        tools: true,
        evidence: [
          { capability: 'tools', value: true, source: 'catalog', confidence: 0.7, observedAt },
          { capability: 'toolCallingMode', value: 'native', source: 'catalog', confidence: 0.7, observedAt },
        ],
      };
    }
    return {
      mode: 'unknown',
      tools: false,
      evidence: [
        { capability: 'tools', value: false, source: 'adapter', confidence: 0.4, observedAt },
        { capability: 'toolCallingMode', value: 'unknown', source: 'adapter', confidence: 0.4, observedAt },
      ],
    };
  }

  private observe(providerId: string, modelId: string): ObservedToolCallingEvidence | null {
    if (this.deps.observed) {
      return this.deps.observed(providerId, modelId);
    }
    try {
      return ModelToolCallingCapabilityTracker.getInstance().getEvidence(providerId, modelId);
    } catch {
      return null;
    }
  }
}
