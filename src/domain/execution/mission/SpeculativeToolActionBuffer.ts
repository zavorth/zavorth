import crypto from 'node:crypto';
import { ToolExecutionSemantics, type ToolExecutionSemanticsDecision } from '../infrastructure/agent/ToolExecutionSemantics.js';
import type { UniversalToolExposure } from '../infrastructure/agent/UniversalAgentRuntimeTypes.js';

export interface SpeculativeToolCall {
  readonly callId: string;
  readonly toolId: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly tool?: Pick<UniversalToolExposure, 'id' | 'risk' | 'requiresApproval' | 'description'> | null;
}

export interface SpeculativeExecutionResult {
  readonly callId: string;
  readonly status: 'executed' | 'pending' | 'rejected';
  readonly outcome: unknown;
  readonly committedFromCache: boolean;
  readonly decision: ToolExecutionSemanticsDecision;
}

type PendingEntry = {
  call: SpeculativeToolCall;
  decision: ToolExecutionSemanticsDecision;
};

function stableKey(call: SpeculativeToolCall): string {
  const canonical = JSON.stringify({ toolId: call.toolId, args: call.args }, Object.keys(call.args).sort());
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export class SpeculativeToolActionBuffer {
  private readonly semantics = new ToolExecutionSemantics();
  private readonly cache = new Map<string, unknown>();
  private readonly pending: PendingEntry[] = [];

  public constructor(
    private readonly executeSafe: (call: SpeculativeToolCall) => Promise<unknown>,
  ) {}

  public async offer(call: SpeculativeToolCall): Promise<SpeculativeExecutionResult> {
    const decision = this.semantics.resolve({
      tool: call.tool ?? null,
      toolId: call.toolId,
      metadata: call.args,
    });

    if (decision.risk !== 'safe' || decision.externalSideEffect) {
      this.pending.push({ call, decision });
      return {
        callId: call.callId,
        status: 'pending',
        outcome: null,
        committedFromCache: false,
        decision,
      };
    }

    const cacheKey = stableKey(call);
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) {
      return {
        callId: call.callId,
        status: 'executed',
        outcome: cached,
        committedFromCache: true,
        decision,
      };
    }

    const outcome = await this.executeSafe(call);
    this.cache.set(cacheKey, outcome);
    return {
      callId: call.callId,
      status: 'executed',
      outcome,
      committedFromCache: false,
      decision,
    };
  }

  public async commitPendingTrajectory(
    executePending: (call: SpeculativeToolCall) => Promise<unknown>,
  ): Promise<SpeculativeExecutionResult[]> {
    const pending = this.pending.splice(0);
    const results: SpeculativeExecutionResult[] = [];
    for (const entry of pending) {
      const outcome = await executePending(entry.call);
      results.push({
        callId: entry.call.callId,
        status: 'executed',
        outcome,
        committedFromCache: false,
        decision: entry.decision,
      });
    }
    return results;
  }

  public discardBranch(): void {
    this.pending.length = 0;
    this.cache.clear();
  }

  public getCacheSize(): number {
    return this.cache.size;
  }

  public getPendingCount(): number {
    return this.pending.length;
  }
}
