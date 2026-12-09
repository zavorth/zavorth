export type PrismDecisionKind = 'approval' | 'choice' | 'form';

export type PrismDecisionStatus = 'pending' | 'resolved' | 'cancelled';

export interface PrismSuspendedDecision<TResult = unknown> {
  readonly toolCallId: string;
  readonly conversationId: string;
  readonly kind: PrismDecisionKind;
  readonly title: string;
  readonly createdAt: number;
  readonly status: PrismDecisionStatus;
  readonly result?: TResult;
}

interface PendingEntry {
  record: PrismSuspendedDecision;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

type Listener = (decisions: readonly PrismSuspendedDecision[]) => void;

/**
 * Tracks concurrent suspended Human-in-the-Loop (HITL) widget tool calls keyed
 * by toolCallId so multiple conversations can wait for decisions independently.
 */
export class PrismDecisionBridge {
  private readonly pending = new Map<string, PendingEntry>();
  private readonly listeners = new Set<Listener>();

  public suspend<TResult = unknown>(params: {
    readonly toolCallId: string;
    readonly conversationId: string;
    readonly kind: PrismDecisionKind;
    readonly title: string;
  }): Promise<TResult> {
    const existing = this.pending.get(params.toolCallId);
    if (existing) {
      existing.reject(new Error(`Duplicate toolCallId suspended: ${params.toolCallId}`));
      this.pending.delete(params.toolCallId);
    }

    return new Promise<TResult>((resolve, reject) => {
      const record: PrismSuspendedDecision = {
        toolCallId: params.toolCallId,
        conversationId: params.conversationId,
        kind: params.kind,
        title: params.title,
        createdAt: Date.now(),
        status: 'pending',
      };
      this.pending.set(params.toolCallId, {
        record,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.emit();
    });
  }

  public resolveDecision<TResult = unknown>(toolCallId: string, result: TResult): boolean {
    const entry = this.pending.get(toolCallId);
    if (!entry || entry.record.status !== 'pending') {
      return false;
    }
    entry.record = { ...entry.record, status: 'resolved', result };
    this.pending.delete(toolCallId);
    entry.resolve(result);
    this.emit();
    return true;
  }

  public cancelDecision(toolCallId: string, reason = 'Decision cancelled'): boolean {
    const entry = this.pending.get(toolCallId);
    if (!entry || entry.record.status !== 'pending') {
      return false;
    }
    entry.record = { ...entry.record, status: 'cancelled' };
    this.pending.delete(toolCallId);
    entry.reject(new Error(reason));
    this.emit();
    return true;
  }

  public listPending(conversationId?: string): readonly PrismSuspendedDecision[] {
    const all = Array.from(this.pending.values()).map((entry) => entry.record);
    return conversationId
      ? all.filter((item) => item.conversationId === conversationId)
      : all;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.listPending());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.listPending();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const sharedPrismDecisionBridge = new PrismDecisionBridge();
