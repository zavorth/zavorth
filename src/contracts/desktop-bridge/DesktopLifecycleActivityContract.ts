export interface LifecycleActivityEvent {
  readonly event: string;
  readonly payload: unknown;
  readonly occurredAt: string;
}

export interface LifecycleActivityGrantSummary {
  readonly grantId: string;
  readonly namespace: string;
  readonly scope: string;
  readonly grantedAt: string;
  readonly expiresAt: string | null;
}

export interface LifecycleActivitySnapshot {
  readonly events: readonly LifecycleActivityEvent[];
  readonly activeGrants: readonly LifecycleActivityGrantSummary[];
  readonly journalPath: string;
}
