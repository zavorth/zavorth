export interface LifecycleActivityEvent {
  readonly event: string;
  readonly payload: unknown;
  readonly occurredAt: string;
}

export interface LifecycleActivityGrant {
  readonly grantId: string;
  readonly namespace: string;
  readonly scope: string;
  readonly grantedAt: string;
  readonly expiresAt: string | null;
}

export interface LifecycleActivityData {
  readonly events: readonly LifecycleActivityEvent[];
  readonly activeGrants: readonly LifecycleActivityGrant[];
  readonly journalPath: string;
}
