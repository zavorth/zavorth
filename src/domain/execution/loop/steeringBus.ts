import type { ChatMessage } from '../../providers/infrastructure/adapters/LLMAdapterContract.js';
import { InterjectionQueue } from '../infrastructure/agent/InterjectionQueue.js';

export type SteeringNote = {
  id: string;
  text: string;
  source: string;
  timestamp: string;
};

/**
 * Per-run steering bus. Unifies the two existing steering primitives: live
 * operator interjections flow through the established interjection queue so
 * the native tool loop keeps rendering <operator_steering_note>, while abort
 * carries a real AbortSignal that executors use to kill in-flight work.
 */
export class RunSteeringBus {
  private readonly runId: string;
  private readonly controller: AbortController;
  private abortReason: string | null = null;

  constructor(runId: string) {
    this.runId = runId || `run_${Date.now()}`;
    this.controller = new AbortController();
  }

  public getRunId(): string {
    return this.runId;
  }

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  public isAborted(): boolean {
    return this.controller.signal.aborted;
  }

  public getAbortReason(): string | null {
    return this.abortReason;
  }

  public interject(text: string, source = 'operator-cli'): SteeringNote {
    return InterjectionQueue.enqueue(text, source);
  }

  public hasPendingNotes(): boolean {
    return InterjectionQueue.hasPending();
  }

  public drainNotes(): ChatMessage | null {
    const pending = InterjectionQueue.dequeueAll();
    return InterjectionQueue.formatAsMessage(pending);
  }

  public discardPendingNotes(reason = 'run_concluded'): import('../infrastructure/agent/InterjectionQueue.js').SkippedInterjectionRecord[] {
    const pending = InterjectionQueue.dequeueAll();
    return pending.map((item) => InterjectionQueue.recordSkipped(item, reason));
  }

  public abort(reason = 'operator-requested'): void {
    if (this.controller.signal.aborted) {
      return;
    }
    this.abortReason = reason;
    this.controller.abort();
  }

  public throwIfAborted(): void {
    if (this.controller.signal.aborted) {
      throw new Error(`Run ${this.runId} was aborted: ${this.abortReason || 'operator-requested'}.`);
    }
  }
}
