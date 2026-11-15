import type {
  CapabilityFabricRiskLevel,
  CapabilityFabricSourceKind,
} from '../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type {
  CapabilityIntakeCandidate,
  TrustDecision,
  TrustPolicy,
  TrustPolicyKind,
} from '../../../contracts/capability/CapabilityIntakePort.js';
import { assertNever } from '../../../contracts/capability/CapabilityIntakePort.js';
import { RISK_HIERARCHY } from '../../../contracts/capability/source/SourceTransportContract.js';
import type { TrustPolicyEvaluator } from './TrustPolicyEvaluator.js';
import { StrictPolicyEvaluator } from './evaluators/StrictPolicyEvaluator.js';
import { TrustedPublisherPolicyEvaluator } from './evaluators/TrustedPublisherPolicyEvaluator.js';
import { NamespaceScopedPolicyEvaluator } from './evaluators/NamespaceScopedPolicyEvaluator.js';
import { OfflineOnlyPolicyEvaluator } from './evaluators/OfflineOnlyPolicyEvaluator.js';
import { getI18nService } from '../../../i18n/ZavorthI18nService.js';

export class TrustPolicyEvaluatorRegistry {
  private readonly evaluators = new Map<TrustPolicyKind, TrustPolicyEvaluator>();

  public register(evaluator: TrustPolicyEvaluator): void {
    this.evaluators.set(evaluator.kind, evaluator);
  }

  public get(kind: TrustPolicyKind): TrustPolicyEvaluator | undefined {
    return this.evaluators.get(kind);
  }

  public async evaluate(
    candidate: CapabilityIntakeCandidate,
    policy: TrustPolicy,
    sourceKind?: CapabilityFabricSourceKind
  ): Promise<TrustDecision> {
    const riskCheck = this.checkRiskCeiling(candidate.risk, policy.maxRiskLevel, policy.kind);
    if (riskCheck) return riskCheck;

    const execCheck = this.checkExecutablePermission(
      candidate.executableCodeDetected,
      policy.allowExecutable,
      candidate.risk,
      policy.kind
    );
    if (execCheck) return execCheck;

    const evaluator = this.evaluators.get(policy.kind);
    if (!evaluator) {
      return this.handleUnregisteredPolicy(policy.kind, candidate.risk);
    }

    return await evaluator.evaluate(candidate, policy, sourceKind);
  }

  private checkRiskCeiling(
    candidateRisk: CapabilityFabricRiskLevel,
    maxAllowedRisk: CapabilityFabricRiskLevel,
    policyKind: TrustPolicyKind
  ): TrustDecision | null {
    const candidateRank = RISK_HIERARCHY[candidateRisk] ?? 4;
    const maxRank = RISK_HIERARCHY[maxAllowedRisk] ?? 2;

    if (candidateRank <= maxRank) return null;

    const fallback = `Risk level "${candidateRisk}" exceeds maximum allowed threshold "${maxAllowedRisk}".`;
    return {
      allowed: false,
      code: 'RISK_CEILING_EXCEEDED',
      reason: getI18nService().t('trust.reason.RISK_CEILING_EXCEEDED', {
        fallback,
        vars: { risk: candidateRisk, max: maxAllowedRisk },
      }),
      policyKind,
      riskLevel: candidateRisk,
    };
  }

  private checkExecutablePermission(
    hasExecutableCode: boolean,
    isExecutableAllowed: boolean,
    candidateRisk: CapabilityFabricRiskLevel,
    policyKind: TrustPolicyKind
  ): TrustDecision | null {
    if (!hasExecutableCode || isExecutableAllowed) return null;

    const fallback = 'Executable code detected in candidate, but allowExecutable policy is false.';
    return {
      allowed: false,
      code: 'EXECUTABLE_CODE_FORBIDDEN',
      reason: getI18nService().t('trust.reason.EXECUTABLE_CODE_FORBIDDEN', { fallback }),
      policyKind,
      riskLevel: candidateRisk,
    };
  }

  private handleUnregisteredPolicy(
    kind: TrustPolicyKind,
    risk: CapabilityFabricRiskLevel
  ): TrustDecision {
    return {
      allowed: false,
      code: 'POLICY_EVALUATOR_UNREGISTERED',
      reason: getI18nService().t('trust.reason.POLICY_EVALUATOR_UNREGISTERED', {
        fallback: `No evaluator registered for policy kind "${kind}".`,
        vars: { kind },
      }),
      policyKind: kind,
      riskLevel: risk,
    };
  }

  public static createDefault(): TrustPolicyEvaluatorRegistry {
    const registry = new TrustPolicyEvaluatorRegistry();
    registry.register(new StrictPolicyEvaluator());
    registry.register(new TrustedPublisherPolicyEvaluator());
    registry.register(new NamespaceScopedPolicyEvaluator());
    registry.register(new OfflineOnlyPolicyEvaluator());
    return registry;
  }
}
