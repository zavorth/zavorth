import type { DashboardSectorId } from '../../dashboard-surface-registry.js';
import type { InboxApprovalKind } from '../../shell/app-context.js';

export type InboxTab = 'all' | InboxApprovalKind;

export interface InboxEntry {
  readonly id: string;
  readonly kind: InboxApprovalKind;
  readonly title: string;
  readonly detail: string;
  readonly sector: DashboardSectorId | null;
  readonly createdAt: number;
  readonly blocking: boolean;
  readonly actionLabel: string | null;
}

export interface InboxSnapshot {
  readonly entries: readonly InboxEntry[];
  readonly blockingCount: number;
  readonly totalCount: number;
  readonly fetchedAt: number;
}

export interface InboxDismissalRecord {
  readonly id: string;
  readonly dismissedAt: number;
}

export interface InboxRefreshPolicy {
  readonly visibleMaxAgeMs: number;
  readonly idleIntervalMs: number;
}

export const DEFAULT_INBOX_REFRESH_POLICY: InboxRefreshPolicy = {
  visibleMaxAgeMs: 60_000,
  idleIntervalMs: 600_000,
};
