export type PolicyOutcomeKind = 'allow' | 'soft_deny' | 'hard_deny' | 'defer';

export type GovernanceMetricsSnapshot = {
  generatedAt: string;
  policy: {
    total: number;
    allow: number;
    softDeny: number;
    hardDeny: number;
    defer: number;
    fastReject: number;
    suspensions: number;
    allowRate: number | null;
    hardDenyRate: number | null;
  };
  patch: {
    total: number;
    success: number;
    firstTry: number;
    successRate: number | null;
    firstTryRate: number | null;
    byStrategy: Record<string, { attempts: number; success: number }>;
  };
  condenser: {
    calls: number;
    charsBefore: number;
    charsAfter: number;
    savedRatio: number | null;
  };
  isolation: {
    provisions: number;
    byBackend: Record<string, number>;
    fallbacks: number;
    totalProvisionMs: number;
    avgProvisionMs: number | null;
  };
  execution: {
    suggestions: number;
    byTier: Record<string, number>;
  };
  configWrites: {
    total: number;
    byChannel: Record<string, number>;
    byOrigin: Record<string, number>;
  };
  feedback: {
    correct: number;
    incorrect: number;
    falsePositiveRate: number | null;
  };
};

function rate(part: number, total: number): number | null {
  if (total <= 0) {
    return null;
  }
  return Number((part / total).toFixed(4));
}

/**
 * Bounded in-memory governance ledger. Counts only, never stores payloads,
 * so it cannot leak memory or secrets. Feeds the tuning bundle with evidence:
 * allow/deny rates, patch first-try rate, condenser savings, backend mix.
 * Operator feedback closes the loop for false-positive measurement.
 */
export class GovernanceMetricsLedger {
  private allow = 0;
  private softDeny = 0;
  private hardDeny = 0;
  private defer = 0;
  private fastReject = 0;
  private suspensions = 0;
  private patchTotal = 0;
  private patchSuccess = 0;
  private patchFirstTry = 0;
  private readonly patchByStrategy = new Map<string, { attempts: number; success: number }>();
  private condenserCalls = 0;
  private condenserBefore = 0;
  private condenserAfter = 0;
  private provisions = 0;
  private readonly provisionsByBackend = new Map<string, number>();
  private fallbacks = 0;
  private provisionMs = 0;
  private suggestions = 0;
  private readonly suggestionsByTier = new Map<string, number>();
  private configWriteTotal = 0;
  private readonly configWritesByChannel = new Map<string, number>();
  private readonly configWritesByOrigin = new Map<string, number>();
  private feedbackCorrect = 0;
  private feedbackIncorrect = 0;

  public recordPolicyDecision(outcome: PolicyOutcomeKind, suspended: boolean): void {
    if (outcome === 'allow') {
      this.allow += 1;
    } else if (outcome === 'soft_deny') {
      this.softDeny += 1;
    } else if (outcome === 'hard_deny') {
      this.hardDeny += 1;
    } else {
      this.defer += 1;
    }
    if (suspended) {
      this.suspensions += 1;
    }
  }

  public recordFastReject(): void {
    this.fastReject += 1;
  }

  public recordPatchOutcome(input: { strategy: string; success: boolean; attemptsUsed: number }): void {
    this.patchTotal += 1;
    if (input.success) {
      this.patchSuccess += 1;
    }
    if (input.success && input.attemptsUsed <= 1) {
      this.patchFirstTry += 1;
    }
    const entry = this.patchByStrategy.get(input.strategy) || { attempts: 0, success: 0 };
    entry.attempts += 1;
    if (input.success) {
      entry.success += 1;
    }
    this.patchByStrategy.set(input.strategy, entry);
  }

  public recordCondenser(input: { charsBefore: number; charsAfter: number }): void {
    this.condenserCalls += 1;
    this.condenserBefore += Math.max(0, Math.floor(input.charsBefore));
    this.condenserAfter += Math.max(0, Math.floor(input.charsAfter));
  }

  public recordIsolation(input: { backend: string; fallbackFrom: string | null; durationMs: number }): void {
    this.provisions += 1;
    this.provisionsByBackend.set(input.backend, (this.provisionsByBackend.get(input.backend) || 0) + 1);
    if (input.fallbackFrom) {
      this.fallbacks += 1;
    }
    this.provisionMs += Math.max(0, input.durationMs);
  }

  public recordExecutionTier(tier: string): void {
    this.suggestions += 1;
    this.suggestionsByTier.set(tier, (this.suggestionsByTier.get(tier) || 0) + 1);
  }

  public recordConfigWrite(input: { channel: string; origin: string }): void {
    this.configWriteTotal += 1;
    this.configWritesByChannel.set(input.channel, (this.configWritesByChannel.get(input.channel) || 0) + 1);
    this.configWritesByOrigin.set(input.origin, (this.configWritesByOrigin.get(input.origin) || 0) + 1);
  }

  public recordFeedback(correct: boolean): void {
    if (correct) {
      this.feedbackCorrect += 1;
    } else {
      this.feedbackIncorrect += 1;
    }
  }

  public snapshot(): GovernanceMetricsSnapshot {
    const policyTotal = this.allow + this.softDeny + this.hardDeny + this.defer;
    const feedbackTotal = this.feedbackCorrect + this.feedbackIncorrect;
    return {
      generatedAt: new Date().toISOString(),
      policy: {
        total: policyTotal,
        allow: this.allow,
        softDeny: this.softDeny,
        hardDeny: this.hardDeny,
        defer: this.defer,
        fastReject: this.fastReject,
        suspensions: this.suspensions,
        allowRate: rate(this.allow, policyTotal),
        hardDenyRate: rate(this.hardDeny, policyTotal),
      },
      patch: {
        total: this.patchTotal,
        success: this.patchSuccess,
        firstTry: this.patchFirstTry,
        successRate: rate(this.patchSuccess, this.patchTotal),
        firstTryRate: rate(this.patchFirstTry, this.patchTotal),
        byStrategy: Object.fromEntries(this.patchByStrategy),
      },
      condenser: {
        calls: this.condenserCalls,
        charsBefore: this.condenserBefore,
        charsAfter: this.condenserAfter,
        savedRatio: this.condenserBefore > 0
          ? Number(((this.condenserBefore - this.condenserAfter) / this.condenserBefore).toFixed(4))
          : null,
      },
      isolation: {
        provisions: this.provisions,
        byBackend: Object.fromEntries(this.provisionsByBackend),
        fallbacks: this.fallbacks,
        totalProvisionMs: Math.round(this.provisionMs),
        avgProvisionMs: this.provisions > 0 ? Number((this.provisionMs / this.provisions).toFixed(1)) : null,
      },
      execution: {
        suggestions: this.suggestions,
        byTier: Object.fromEntries(this.suggestionsByTier),
      },
      configWrites: {
        total: this.configWriteTotal,
        byChannel: Object.fromEntries(this.configWritesByChannel),
        byOrigin: Object.fromEntries(this.configWritesByOrigin),
      },
      feedback: {
        correct: this.feedbackCorrect,
        incorrect: this.feedbackIncorrect,
        falsePositiveRate: rate(this.feedbackIncorrect, feedbackTotal),
      },
    };
  }

  public reset(): void {
    this.allow = 0;
    this.softDeny = 0;
    this.hardDeny = 0;
    this.defer = 0;
    this.fastReject = 0;
    this.suspensions = 0;
    this.patchTotal = 0;
    this.patchSuccess = 0;
    this.patchFirstTry = 0;
    this.patchByStrategy.clear();
    this.condenserCalls = 0;
    this.condenserBefore = 0;
    this.condenserAfter = 0;
    this.provisions = 0;
    this.provisionsByBackend.clear();
    this.fallbacks = 0;
    this.provisionMs = 0;
    this.suggestions = 0;
    this.suggestionsByTier.clear();
    this.configWriteTotal = 0;
    this.configWritesByChannel.clear();
    this.configWritesByOrigin.clear();
    this.feedbackCorrect = 0;
    this.feedbackIncorrect = 0;
  }
}

let shared: GovernanceMetricsLedger | null = null;

/**
 * Explicit process-wide ledger. Prefer injection; use the shared instance
 * only at composition roots where threading a ledger adds no value.
 */
export function sharedGovernanceMetrics(): GovernanceMetricsLedger {
  if (!shared) {
    shared = new GovernanceMetricsLedger();
  }
  return shared;
}

export function resetSharedGovernanceMetricsForTests(): void {
  shared = null;
}
