/**
 * Trust Policy Evaluator Interface (Strategy Pattern)
 *
 * Implements the Open/Closed Principle (/arquiteto): New trust policy kinds
 * can be added by implementing this interface without altering core logic.
 */

import type {
  CapabilityFabricSourceKind,
} from '../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type {
  CapabilityIntakeCandidate,
  TrustDecision,
  TrustPolicy,
  TrustPolicyKind,
} from '../../../contracts/capability/CapabilityIntakePort.js';

export interface TrustPolicyEvaluator {
  readonly kind: TrustPolicyKind;
  evaluate(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision>;
}
