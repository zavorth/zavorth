/**
 * Zavorth control shell — application context contract.
 *
 * Replaces OpenClaw `@lit/context applicationContext` with a plain
 * framework-agnostic context object. Producers (app.ts wiring) inject
 * real adapters; consumers (inbox, panels) depend only on this contract.
 */

import type { DashboardSectorId } from '../dashboard-surface-registry.js';

export type InboxApprovalKind = 'approval' | 'risk' | 'runtime-error' | 'update';

export interface InboxApprovalItem {
  readonly id: string;
  readonly kind: InboxApprovalKind;
  readonly title: string;
  readonly detail: string;
  readonly sector: DashboardSectorId | null;
  readonly createdAt: number;
  readonly blocking: boolean;
}

export interface InboxCronItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly nextRunAt: number | null;
}

export interface InboxAuthItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly expired: boolean;
}

export interface InboxUpdateItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly version: string;
}

export interface ApprovalsPort {
  listPending(): Promise<readonly InboxApprovalItem[]>;
  approve(id: string): Promise<boolean>;
  dismiss(id: string): Promise<boolean>;
}

export interface CronPort {
  listAttention(): Promise<readonly InboxCronItem[]>;
}

export interface AuthPort {
  listAttention(): Promise<readonly InboxAuthItem[]>;
}

export interface UpdatesPort {
  listAttention(): Promise<readonly InboxUpdateItem[]>;
}

export interface NavigationPort {
  navigateToSector(sector: DashboardSectorId): void;
}

export interface ZavorthAppContext {
  readonly approvals: ApprovalsPort;
  readonly cron: CronPort;
  readonly auth: AuthPort;
  readonly updates: UpdatesPort;
  readonly navigation: NavigationPort;
}

export function createEmptyZavorthAppContext(): ZavorthAppContext {
  const emptyApprovals: ApprovalsPort = {
    listPending: async (): Promise<readonly InboxApprovalItem[]> => [],
    approve: async (): Promise<boolean> => false,
    dismiss: async (): Promise<boolean> => false,
  };
  const emptyCron: CronPort = {
    listAttention: async (): Promise<readonly InboxCronItem[]> => [],
  };
  const emptyAuth: AuthPort = {
    listAttention: async (): Promise<readonly InboxAuthItem[]> => [],
  };
  const emptyUpdates: UpdatesPort = {
    listAttention: async (): Promise<readonly InboxUpdateItem[]> => [],
  };
  const noopNavigation: NavigationPort = {
    navigateToSector: (): void => undefined,
  };
  return {
    approvals: emptyApprovals,
    cron: emptyCron,
    auth: emptyAuth,
    updates: emptyUpdates,
    navigation: noopNavigation,
  };
}
