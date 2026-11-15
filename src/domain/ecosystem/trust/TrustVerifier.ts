/**
 * Deterministic Trust Verifier
 *
 * Facade coordinating policy evaluation using the pluggable TrustPolicyEvaluatorRegistry.
 * Decoupled from concrete evaluation strategies (/arquiteto Strategy Pattern).
 */

import type {
  CapabilityFabricSourceKind,
} from '../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type {
  CapabilityIntakeCandidate,
  TrustDecision,
  TrustPolicy,
} from '../../../contracts/capability/CapabilityIntakePort.js';
import { TrustPolicyEvaluatorRegistry } from './TrustPolicyEvaluatorRegistry.js';

export class TrustVerifier {
  private static defaultRegistry = TrustPolicyEvaluatorRegistry.createDefault();

  public static async verify(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    sourceKind?: CapabilityFabricSourceKind,
    customRegistry?: TrustPolicyEvaluatorRegistry
  ): Promise<TrustDecision> {
    const registry = customRegistry ?? this.defaultRegistry;
    return await registry.evaluate(candidate, policy, sourceKind);
  }
}
