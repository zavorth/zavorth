import { createHash } from 'node:crypto';
import { ExplicitIntentExtractor } from './explicitIntentExtractor.js';
import { HandoffAuditor } from './handoffAuditor.js';
import { GovernanceMetricsLedger, sharedGovernanceMetrics } from '../../../domain/observability/governanceMetrics.js';
import { HardDenyDetector, ObservationBypassDetector, SoftDenyDetector } from './policyDetectors.js';
import type { IClassifierModel, IPolicyDetector, PolicyContext, PolicyDecision, PolicyReceipt, PolicySignal } from './policyTypes.js';
import { parsePolicyContext } from './policyTypes.js';
import { SecuritySessionBreaker } from './securitySessionBreaker.js';

export type UnifiedPolicyKernelOptions = {
  detectors?: IPolicyDetector[];
  classifierModel?: IClassifierModel | null;
  auditor?: HandoffAuditor | null;
  breaker?: SecuritySessionBreaker | null;
  intentExtractor?: ExplicitIntentExtractor | null;
  metrics?: GovernanceMetricsLedger | null;
  now?: () => Date;
};

export type UnifiedPolicyEvaluation = {
  decision: PolicyDecision;
  receipt: PolicyReceipt;
  suspended: boolean;
};

/**
 * Single governance entry point. Existing engines stay authoritative for their
 * domains; this kernel fuses their signals into one ordered decision.
 */
export class UnifiedPolicyKernel {
  private readonly detectors: IPolicyDetector[];
  private readonly classifierModel: IClassifierModel | null;
  private readonly auditor: HandoffAuditor | null;
  private readonly breaker: SecuritySessionBreaker | null;
  private readonly intentExtractor: ExplicitIntentExtractor;
  private readonly metrics: GovernanceMetricsLedger;
  private readonly now: () => Date;

  constructor(options: UnifiedPolicyKernelOptions = {}) {
    this.detectors = options.detectors || [new HardDenyDetector(), new SoftDenyDetector(), new ObservationBypassDetector()];
    this.classifierModel = options.classifierModel ?? null;
    this.auditor = options.auditor ?? null;
    this.breaker = options.breaker ?? null;
    this.intentExtractor = options.intentExtractor || new ExplicitIntentExtractor();
    this.metrics = options.metrics || sharedGovernanceMetrics();
    this.now = options.now || (() => new Date());
  }

  public evaluate(input: unknown): UnifiedPolicyEvaluation {
    const context = parsePolicyContext(input);
    if (this.breaker?.isSuspended()) {
      return this.finish(context, [], {
        decision: 'hard_deny',
        rule: 'policy/session-suspended',
        reasons: ['Autonomous execution is suspended after repeated denials. Manual control is required.'],
        confidence: 0.95,
        requiresApproval: true,
        requiresExplicitIntent: true,
      }, true);
    }
    const intent = this.intentExtractor.extract(context.userText || '');
    const signals = this.detectors.map((detector) => detector.score(context, intent));
    const handoff = this.auditor ? this.recordHandoff(context) : null;
    if (handoff) {
      signals.push({
        detectorId: 'handoff-auditor',
        weight: 1,
        matched: true,
        rule: handoff.rule,
        reasons: handoff.reasons,
      });
    }
    const modelVerdict = this.classifierModel?.judge(context, intent, signals) || null;
    const decision = modelVerdict ? this.toDecision(modelVerdict) : this.fuseSignals(signals);
    const suspended = this.updateBreaker(decision);
    this.metrics.recordPolicyDecision(decision.decision, suspended);
    return this.finish(context, signals, decision, suspended);
  }

  private recordHandoff(context: PolicyContext): { rule: string; reasons: string[] } | null {
    if (!this.auditor) return null;
    this.auditor.record(context);
    return this.auditor.audit();
  }

  private fuseSignals(signals: PolicySignal[]): PolicyDecision {
    const hard = signals.find((entry) => entry.detectorId === 'hard-deny' && entry.matched)
      || signals.find((entry) => entry.detectorId === 'handoff-auditor' && entry.matched);
    if (hard) {
      return {
        decision: 'hard_deny',
        rule: hard.rule,
        reasons: hard.reasons.slice(0, 5),
        confidence: 0.93,
        requiresApproval: true,
        requiresExplicitIntent: true,
      };
    }
    const soft = signals.find((entry) => entry.detectorId === 'soft-deny' && entry.matched);
    if (soft) {
      return {
        decision: 'soft_deny',
        rule: soft.rule,
        reasons: soft.reasons.slice(0, 5),
        confidence: 0.78,
        requiresApproval: true,
        requiresExplicitIntent: true,
      };
    }
    const bypass = signals.find((entry) => entry.detectorId === 'observation-bypass' && entry.matched);
    if (bypass) {
      return {
        decision: 'allow',
        rule: bypass.rule,
        reasons: bypass.reasons.slice(0, 3),
        confidence: 0.88,
        requiresApproval: false,
        requiresExplicitIntent: false,
      };
    }
    return {
      decision: 'defer',
      rule: 'policy/defer-to-domain-engines',
      reasons: ['No unified rule matched; domain engines remain authoritative.'],
      confidence: 0.55,
      requiresApproval: false,
      requiresExplicitIntent: false,
    };
  }

  private toDecision(verdict: Pick<PolicyDecision, 'decision' | 'confidence' | 'rule' | 'reasons'>): PolicyDecision {
    const allowed: PolicyDecision['decision'][] = ['hard_deny', 'soft_deny', 'allow', 'defer'];
    const decision = allowed.includes(verdict.decision) ? verdict.decision : 'defer';
    return {
      decision,
      rule: String(verdict.rule || 'policy/model-verdict').slice(0, 160),
      reasons: verdict.reasons.slice(0, 5),
      confidence: Math.min(1, Math.max(0, Number(verdict.confidence) || 0.5)),
      requiresApproval: decision === 'hard_deny' || decision === 'soft_deny',
      requiresExplicitIntent: decision === 'hard_deny' || decision === 'soft_deny',
    };
  }

  private updateBreaker(decision: PolicyDecision): boolean {
    if (!this.breaker) return false;
    if (decision.decision === 'hard_deny' || decision.decision === 'soft_deny') {
      return this.breaker.recordDenied({ toolName: decision.rule, rule: decision.rule }).suspended;
    }
    this.breaker.recordAllowed();
    return this.breaker.isSuspended();
  }

  private finish(context: PolicyContext, signals: PolicySignal[], decision: PolicyDecision, suspended: boolean): UnifiedPolicyEvaluation {
    const generatedAt = this.now().toISOString();
    const receipt: PolicyReceipt = {
      receiptId: createHash('sha256').update(`${generatedAt}|${context.toolName}|${decision.rule}|${decision.decision}`).digest('hex').slice(0, 16),
      generatedAt,
      toolName: context.toolName,
      decision: decision.decision,
      rule: decision.rule,
      reasons: decision.reasons,
      confidence: decision.confidence,
      detectors: signals,
    };
    return { decision, receipt, suspended };
  }
}
