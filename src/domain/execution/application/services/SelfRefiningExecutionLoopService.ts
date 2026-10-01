import crypto from 'node:crypto';
import type {
  ToolFailureObservation,
  RefiningMutationProposal,
  RefinementCycleResult,
} from '../../../../contracts/evolution/SelfRefiningExecutionLoopContract.js';

export interface SelfRefiningOptions {
  readonly failureThreshold?: number; // default 3 consecutive failures trigger auto-refinement
  readonly clock?: () => Date;
  readonly codeMutator?: (
    previousCode: string,
    observation: ToolFailureObservation,
  ) => Promise<{ refinedCode: string; rationale: string }>;
  readonly testHarnessRunner?: (
    refinedCode: string,
    toolId: string,
  ) => Promise<{ passed: boolean; passedTests: number; totalTests: number }>;
}

export class SelfRefiningExecutionLoopService {
  private readonly failureThreshold: number;
  private readonly clock: () => Date;
  private readonly codeMutator?: SelfRefiningOptions['codeMutator'];
  private readonly testHarnessRunner?: SelfRefiningOptions['testHarnessRunner'];

  private readonly failureHistory = new Map<string, ToolFailureObservation[]>();
  private readonly proposals = new Map<string, RefiningMutationProposal>();
  private readonly activeCodeBase = new Map<string, string>();

  constructor(options: SelfRefiningOptions = {}) {
    this.failureThreshold = Math.max(1, options.failureThreshold ?? 3);
    this.clock = options.clock ?? (() => new Date());
    this.codeMutator = options.codeMutator;
    this.testHarnessRunner = options.testHarnessRunner;
  }

  public registerToolBaselineCode(toolId: string, code: string): void {
    this.activeCodeBase.set(toolId, code);
  }

  public async recordToolFailure(
    observation: ToolFailureObservation,
  ): Promise<RefinementCycleResult | null> {
    const list = this.failureHistory.get(observation.toolId) || [];
    list.push(observation);
    this.failureHistory.set(observation.toolId, list);

    if (list.length >= this.failureThreshold) {
      return this.triggerRefinementCycle(observation.toolId);
    }

    return null;
  }

  public async triggerRefinementCycle(toolId: string): Promise<RefinementCycleResult> {
    const cycleId = `cycle_${crypto.randomBytes(6).toString('hex')}`;
    const failures = this.failureHistory.get(toolId) || [];
    const latestFailure = failures[failures.length - 1];

    const currentCode = this.activeCodeBase.get(toolId) || `function execute(params) { /* baseline for ${toolId} */ }`;

    let refinedCode: string;
    let rationale: string;

    if (this.codeMutator && latestFailure) {
      const mutation = await this.codeMutator(currentCode, latestFailure);
      refinedCode = mutation.refinedCode;
      rationale = mutation.rationale;
    } else {
      // Deterministic self-repair: inject safety boundary, null check, and resilient fallback
      refinedCode = this.generateDeterministicRepair(currentCode, latestFailure);
      rationale = `Automated resilience wrapper: injected guarded boundary for "${latestFailure?.errorMessage || 'unknown error'}"`;
    }

    // Run test validation in ephemeral sandbox
    if (!this.testHarnessRunner) {
      return {
        cycleId,
        toolId,
        resolved: false,
        iterationsRun: 1,
        sandboxVerificationPassed: false,
        error: 'No ephemeral sandbox test runner configured. Mutation cannot be certified without physical verification execution.',
      };
    }

    const testReport = await this.testHarnessRunner(refinedCode, toolId);

    if (!testReport.passed) {
      return {
        cycleId,
        toolId,
        resolved: false,
        iterationsRun: 1,
        sandboxVerificationPassed: false,
        error: `Refined variant failed sandbox test suite (${testReport.passedTests}/${testReport.totalTests} passed).`,
      };
    }

    // 100% tests passed! Build proposal
    const timestamp = this.clock().toISOString();
    const payload = JSON.stringify({
      toolId,
      currentCode,
      refinedCode,
      timestamp,
    });
    const receiptHash = crypto.createHash('sha256').update(payload).digest('hex');
    const proposalId = `prop_evolve_${receiptHash.slice(0, 16)}`;
    const rollbackKey = `rb_evolve_${crypto.randomBytes(8).toString('hex')}`;

    const proposal: RefiningMutationProposal = {
      proposalId,
      toolId,
      mutationType: 'code_fix',
      rationale,
      previousCode: currentCode,
      refinedCode,
      testCasesPassed: testReport.passedTests,
      totalTestCases: testReport.totalTests,
      status: 'pending_operator_approval',
      rollbackKey,
      receiptHash,
      proposedAt: timestamp,
    };

    this.proposals.set(proposalId, proposal);

    return {
      cycleId,
      toolId,
      resolved: true,
      proposal,
      iterationsRun: 1,
      sandboxVerificationPassed: true,
    };
  }

  public applyProposal(proposalId: string): { applied: boolean; activeCode: string } {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) throw new Error(`Proposal "${proposalId}" not found.`);
    if (proposal.status !== 'pending_operator_approval') {
      throw new Error(`Cannot apply proposal in status "${proposal.status}".`);
    }

    proposal.status = 'applied';
    this.activeCodeBase.set(proposal.toolId, proposal.refinedCode);
    // Reset failure counter after successful evolution
    this.failureHistory.delete(proposal.toolId);

    return { applied: true, activeCode: proposal.refinedCode };
  }

  public rejectProposal(proposalId: string): void {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) throw new Error(`Proposal "${proposalId}" not found.`);
    proposal.status = 'rejected';
  }

  public getProposal(proposalId: string): RefiningMutationProposal | null {
    return this.proposals.get(proposalId) ?? null;
  }

  public listProposals(): readonly RefiningMutationProposal[] {
    return Array.from(this.proposals.values());
  }

  private generateDeterministicRepair(currentCode: string, failure?: ToolFailureObservation): string {
    const guardComment = `// [Auto-Refined by Zavorth Evolution Loop at ${this.clock().toISOString()}]`;
    const safeErrorHandling = `
  try {
    ${currentCode}
  } catch (err) {
    if (err && err.code === 'ERR_TIMEOUT') return { fallback: true, error: 'graceful timeout recovery' };
    throw err;
  }
`;
    return `${guardComment}\n${safeErrorHandling.trim()}`;
  }
}
