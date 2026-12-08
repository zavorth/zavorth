export type ProactivePushEventKind = 'turn.completed' | 'approval.required';

export interface ProactivePushEvent {
  readonly kind: ProactivePushEventKind;
  readonly sessionId: string;
  readonly title: string;
  readonly body: string;
  readonly durationMs?: number;
  readonly approvalId?: string;
  readonly createdAt?: number;
}

export interface ProactivePushDeliveryResult {
  readonly adapterId: string;
  readonly delivered: boolean;
  readonly error?: string;
}

/**
 * Pluggable outbound push channel adapter discovered dynamically from the active
 * channel mesh or custom transport plugins. Keeps notification orchestration 100%
 * vendor-agnostic and open to any number of channels.
 */
export interface IProactivePushAdapter {
  readonly id: string;
  readonly isAvailable: () => boolean;
  readonly send: (event: ProactivePushEvent) => Promise<void> | void;
}

export interface ProactivePushPolicyOptions {
  /** Minimum turn duration in ms before a `turn.completed` event triggers a remote push. Default: 30_000ms. */
  readonly minLongTurnDurationMs?: number;
  /** Cooldown window in ms per session+kind to prevent notification storms. Default: 10_000ms. */
  readonly deduplicationWindowMs?: number;
  /** Returns true when the operator is actively focused on Desktop (suppresses redundant remote push). */
  readonly isOperatorFocused?: () => boolean;
  readonly now?: () => number;
}

export interface ProactivePushDispatchReport {
  readonly skipped: boolean;
  readonly reason?: 'operator-focused' | 'below-duration-threshold' | 'deduplicated' | 'no-adapters';
  readonly deliveries: readonly ProactivePushDeliveryResult[];
}

export class ProactivePushNotificationService {
  private readonly adapters = new Map<string, IProactivePushAdapter>();
  private readonly lastDispatchedAt = new Map<string, number>();
  private readonly minLongTurnDurationMs: number;
  private readonly deduplicationWindowMs: number;
  private readonly isOperatorFocused: () => boolean;
  private readonly now: () => number;

  public constructor(options: ProactivePushPolicyOptions = {}) {
    this.minLongTurnDurationMs = options.minLongTurnDurationMs ?? 30_000;
    this.deduplicationWindowMs = options.deduplicationWindowMs ?? 10_000;
    this.isOperatorFocused = options.isOperatorFocused ?? (() => false);
    this.now = options.now ?? (() => Date.now());
  }

  public registerAdapter(adapter: IProactivePushAdapter): () => void {
    this.adapters.set(adapter.id, adapter);
    return () => {
      this.adapters.delete(adapter.id);
    };
  }

  public listAdapterIds(): readonly string[] {
    return Array.from(this.adapters.keys());
  }

  public async emit(event: ProactivePushEvent): Promise<ProactivePushDispatchReport> {
    if (this.isOperatorFocused()) {
      return { skipped: true, reason: 'operator-focused', deliveries: [] };
    }

    if (
      event.kind === 'turn.completed' &&
      typeof event.durationMs === 'number' &&
      event.durationMs < this.minLongTurnDurationMs
    ) {
      return { skipped: true, reason: 'below-duration-threshold', deliveries: [] };
    }

    const dedupeKey = `${event.kind}:${event.sessionId}:${event.approvalId ?? ''}`;
    const timestamp = event.createdAt ?? this.now();
    const previous = this.lastDispatchedAt.get(dedupeKey);
    if (previous !== undefined && timestamp - previous < this.deduplicationWindowMs) {
      return { skipped: true, reason: 'deduplicated', deliveries: [] };
    }

    const activeAdapters = Array.from(this.adapters.values()).filter((adapter) => {
      try {
        return adapter.isAvailable();
      } catch {
        return false;
      }
    });

    if (activeAdapters.length === 0) {
      return { skipped: true, reason: 'no-adapters', deliveries: [] };
    }

    this.lastDispatchedAt.set(dedupeKey, timestamp);
    const enrichedEvent: ProactivePushEvent = { ...event, createdAt: timestamp };

    const deliveries = await Promise.all(
      activeAdapters.map(async (adapter): Promise<ProactivePushDeliveryResult> => {
        try {
          await adapter.send(enrichedEvent);
          return { adapterId: adapter.id, delivered: true };
        } catch (err: unknown) {
          return {
            adapterId: adapter.id,
            delivered: false,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }),
    );

    return { skipped: false, deliveries };
  }

  public async notifyTurnCompleted(input: {
    readonly sessionId: string;
    readonly title: string;
    readonly summary: string;
    readonly durationMs: number;
  }): Promise<ProactivePushDispatchReport> {
    return this.emit({
      kind: 'turn.completed',
      sessionId: input.sessionId,
      title: input.title,
      body: input.summary,
      durationMs: input.durationMs,
    });
  }

  public async notifyApprovalRequired(input: {
    readonly sessionId: string;
    readonly approvalId: string;
    readonly title: string;
    readonly summary: string;
  }): Promise<ProactivePushDispatchReport> {
    return this.emit({
      kind: 'approval.required',
      sessionId: input.sessionId,
      approvalId: input.approvalId,
      title: input.title,
      body: input.summary,
    });
  }
}

let sharedService: ProactivePushNotificationService | null = null;

export function getSharedProactivePushService(): ProactivePushNotificationService {
  if (!sharedService) {
    sharedService = new ProactivePushNotificationService();
  }
  return sharedService;
}
