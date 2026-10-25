import type { ChatMessage } from '../../../../adapters/llm/LLMAdapterContract.js';
import {
  compactIntraTurnMessages,
  readSharedGovernanceMetrics,
  type GovernanceMetricsLedgerPort,
} from '../../../../contracts/runtime/MemoryRuntimePort.js';
import { OutputCondenser } from '../../../../domain/domain/memory/context/outputCondenser.js';
import { parseExecutionOutput, type CondensedOutput } from '../../../../domain/domain/memory/context/outputCondenserTypes.js';

export type CorrectionValidationLike = {
  command: string;
  status: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut?: boolean;
};

export type ContextPlaneOptions = {
  condenser?: OutputCondenser | null;
  metrics?: GovernanceMetricsLedgerPort | null;
  maxBudgetTokens?: number;
  preservedRecentTurns?: number;
};

/**
 * Single context entry point. Owns output condensation for model-bound logs
 * and delegates message compaction to the intra-turn compactor with shared
 * budgets. Stored attempts and receipts always keep raw text; only the
 * correction view given to the model is condensed.
 */
export class ContextPlane {
  private readonly condenser: OutputCondenser;
  private readonly metrics: GovernanceMetricsLedgerPort;
  private readonly maxBudgetTokens: number;
  private readonly preservedRecentTurns: number;

  constructor(options: ContextPlaneOptions = {}) {
    this.condenser = options.condenser || new OutputCondenser();
    this.metrics = options.metrics || readSharedGovernanceMetrics();
    this.maxBudgetTokens = options.maxBudgetTokens || 64000;
    this.preservedRecentTurns = options.preservedRecentTurns || 2;
  }

  public condenseExecution(input: unknown): CondensedOutput {
    const condensed = this.condenser.condense(parseExecutionOutput(input));
    this.metrics.recordCondenser({ charsBefore: condensed.charsBefore, charsAfter: condensed.charsAfter });
    return condensed;
  }

  public condenseCorrectionAttempt<T extends { validationResults: CorrectionValidationLike[] }>(attempt: T): T & {
    validationResults: Array<CorrectionValidationLike & { summary: string }>;
  } {
    return {
      ...attempt,
      validationResults: attempt.validationResults.map((result) => {
        const condensed = this.condenseExecution({
          command: result.command,
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          durationMs: result.durationMs,
          timedOut: result.timedOut,
        });
        return { ...result, stdout: condensed.detail || condensed.summary, stderr: '', summary: condensed.summary };
      }),
    };
  }

  public compactMessages(messages: ChatMessage[]): { compactedMessages: ChatMessage[]; clearedToolOutputs: number } {
    const outcome = compactIntraTurnMessages(messages, {
      maxBudgetTokens: this.maxBudgetTokens,
      preservedRecentTurns: this.preservedRecentTurns,
    });
    return { compactedMessages: outcome.compactedMessages, clearedToolOutputs: outcome.metrics.clearedToolOutputs };
  }
}
