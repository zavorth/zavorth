import {
  WorkspaceCommandRiskClassifier,
  type RiskLevel,
} from './WorkspaceCommandRiskClassifier.js';

export type PolicyDecision = 'allow' | 'ask' | 'deny';

export interface SimulationPolicyRule {
  readonly id: string;
  readonly description: string;
  readonly toolName?: string;
  readonly riskLevels?: readonly RiskLevel[];
  readonly commandPrefix?: string;
  readonly decision: PolicyDecision;
}

export interface PolicySimulationInput {
  readonly toolName: string;
  readonly command?: string;
  readonly cwd?: string;
  readonly workspaceRoot?: string;
  readonly rules: readonly SimulationPolicyRule[];
}

export interface PolicyRuleTrace {
  readonly ruleId: string;
  readonly matched: boolean;
  readonly decision: PolicyDecision;
  readonly reason: string;
}

export interface PolicySimulationResult {
  readonly decision: PolicyDecision;
  readonly riskLevel: RiskLevel;
  readonly matchedRuleId: string | null;
  readonly trace: readonly PolicyRuleTrace[];
}

export interface HistoricalAuditAction {
  readonly eventId: string;
  readonly toolName: string;
  readonly command?: string;
  readonly cwd?: string;
  readonly workspaceRoot?: string;
  readonly previousDecision: PolicyDecision;
}

export interface BacktestDeltaEntry {
  readonly eventId: string;
  readonly toolName: string;
  readonly previousDecision: PolicyDecision;
  readonly simulatedDecision: PolicyDecision;
  readonly matchedRuleId: string | null;
}

export interface PolicyBacktestReport {
  readonly totalEvents: number;
  readonly unchanged: number;
  readonly newlyBlocked: number;
  readonly newlyAllowed: number;
  readonly newlyEscalated: number;
  readonly deltas: readonly BacktestDeltaEntry[];
}

const DEFAULT_RISK_DECISION: Readonly<Record<RiskLevel, PolicyDecision>> = {
  LOW: 'allow',
  MEDIUM: 'ask',
  HIGH: 'ask',
  CRITICAL: 'deny',
};

/**
 * Evaluates hypothetical actions ("What-If") and backtests candidate policy
 * rule sets against persisted historical audit trails without side effects.
 */
export class PolicySimulationService {
  private readonly classifier: WorkspaceCommandRiskClassifier;

  constructor(classifier?: WorkspaceCommandRiskClassifier) {
    this.classifier = classifier ?? new WorkspaceCommandRiskClassifier();
  }

  public simulateAction(input: PolicySimulationInput): PolicySimulationResult {
    const riskLevel: RiskLevel =
      input.command !== undefined
        ? this.classifier.classify(
            input.command,
            input.cwd ?? process.cwd(),
            input.workspaceRoot ?? input.cwd ?? process.cwd(),
          )
        : 'LOW';

    const trace: PolicyRuleTrace[] = [];
    let winningRule: SimulationPolicyRule | null = null;

    for (const rule of input.rules) {
      const toolMatches = !rule.toolName || rule.toolName === '*' || rule.toolName === input.toolName;
      const riskMatches = !rule.riskLevels || rule.riskLevels.includes(riskLevel);
      const prefixMatches =
        !rule.commandPrefix ||
        (typeof input.command === 'string' &&
          input.command.trim().toLowerCase().startsWith(rule.commandPrefix.trim().toLowerCase()));

      const matched = toolMatches && riskMatches && prefixMatches;
      trace.push({
        ruleId: rule.id,
        matched,
        decision: rule.decision,
        reason: matched ? rule.description : 'Condition did not match action attributes',
      });

      if (matched && winningRule === null) {
        winningRule = rule;
      }
    }

    const decision = winningRule?.decision ?? DEFAULT_RISK_DECISION[riskLevel];
    return {
      decision,
      riskLevel,
      matchedRuleId: winningRule?.id ?? null,
      trace,
    };
  }

  public backtestRuleSet(
    history: readonly HistoricalAuditAction[],
    candidateRules: readonly SimulationPolicyRule[],
  ): PolicyBacktestReport {
    let unchanged = 0;
    let newlyBlocked = 0;
    let newlyAllowed = 0;
    let newlyEscalated = 0;
    const deltas: BacktestDeltaEntry[] = [];

    for (const event of history) {
      const sim = this.simulateAction({
        toolName: event.toolName,
        command: event.command,
        cwd: event.cwd,
        workspaceRoot: event.workspaceRoot,
        rules: candidateRules,
      });

      if (sim.decision === event.previousDecision) {
        unchanged += 1;
        continue;
      }

      if (sim.decision === 'deny') {
        newlyBlocked += 1;
      } else if (sim.decision === 'allow') {
        newlyAllowed += 1;
      } else {
        newlyEscalated += 1;
      }

      deltas.push({
        eventId: event.eventId,
        toolName: event.toolName,
        previousDecision: event.previousDecision,
        simulatedDecision: sim.decision,
        matchedRuleId: sim.matchedRuleId,
      });
    }

    return {
      totalEvents: history.length,
      unchanged,
      newlyBlocked,
      newlyAllowed,
      newlyEscalated,
      deltas,
    };
  }
}
