/**
 * Self-Refining Execution Loop & Continuous Evolution Contracts (F18.6).
 *
 * Defines data structures and interfaces for automated recurring failure detection,
 * ephemeral sandbox mutations, test-driven validation, and operator approval proposals.
 */

export interface ToolFailureObservation {
  readonly toolId: string;
  readonly errorType: string;
  readonly errorMessage: string;
  readonly stackSnippet?: string;
  readonly parametersGiven: Readonly<Record<string, unknown>>;
  readonly timestamp: string;
}

export interface RefiningMutationProposal {
  readonly proposalId: string;
  readonly toolId: string;
  readonly mutationType: 'code_fix' | 'schema_adaptation' | 'prompt_refinement';
  readonly rationale: string;
  readonly previousCode: string;
  readonly refinedCode: string;
  readonly testCasesPassed: number;
  readonly totalTestCases: number;
  status: 'pending_operator_approval' | 'applied' | 'rejected';
  readonly rollbackKey: string;
  readonly receiptHash: string;
  readonly proposedAt: string;
}

export interface RefinementCycleResult {
  readonly cycleId: string;
  readonly toolId: string;
  readonly resolved: boolean;
  readonly proposal?: RefiningMutationProposal;
  readonly iterationsRun: number;
  readonly sandboxVerificationPassed: boolean;
  readonly error?: string;
}
