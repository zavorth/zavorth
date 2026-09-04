/**
 * Zavorth control shell — runtime adapters.
 *
 * Bridges Zavorth-native shell sources (runtime snapshot approvals,
 * dock sectors) into the framework-agnostic ports consumed by inbox
 * and future panels. No OpenClaw imports. Untrusted snapshot payloads
 * are defensively mapped; nothing throws on malformed data.
 */

import type { DashboardSectorId } from '../dashboard-surface-registry.js';
import type {
  ApprovalsPort,
  AuthPort,
  CronPort,
  InboxApprovalItem,
  InboxApprovalKind,
  NavigationPort,
  UpdatesPort,
  ZavorthAppContext,
} from './app-context.js';

export type PendingApprovalsReader = () => readonly unknown[];

export interface ApprovalDecider {
  decide(input: { id: string; kind: string; decision: 'approve'; scope: string }): Promise<unknown>;
}

const KNOWN_SECTORS: ReadonlySet<string> = new Set<string>([
  'terminal',
  'overview',
  'nodes',
  'dreams',
  'canvas',
  'skills',
  'agents',
  'usage',
  'config',
  'channels',
  'sales-os',
  'instances',
  'sessions',
  'docs',
  'cron',
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapApprovalKind(raw: unknown): InboxApprovalKind {
  const kind = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (kind === 'risk') return 'risk';
  if (kind === 'runtime-error' || kind === 'error' || kind === 'failure') return 'runtime-error';
  if (kind === 'update') return 'update';
  return 'approval';
}

function mapSector(raw: unknown): DashboardSectorId | null {
  const sector = asNonEmptyString(raw);
  if (sector && KNOWN_SECTORS.has(sector)) return sector as DashboardSectorId;
  return null;
}

export function mapRawApproval(raw: unknown, fallbackIndex: number, now: number): InboxApprovalItem | null {
  const record = asRecord(raw);
  if (!record) return null;
  const id =
    asNonEmptyString(record['id']) ??
    asNonEmptyString(record['approvalId']) ??
    asNonEmptyString(record['permissionId']) ??
    asNonEmptyString(record['taskId']) ??
    `approval-${fallbackIndex}`;
  const title =
    asNonEmptyString(record['title']) ??
    asNonEmptyString(record['tool']) ??
    asNonEmptyString(record['kind']) ??
    'Approval';
  const detail = asNonEmptyString(record['detail']) ?? asNonEmptyString(record['scope']) ?? '';
  const createdRaw = record['createdAt'];
  const createdAt = typeof createdRaw === 'number' && Number.isFinite(createdRaw) ? createdRaw : now;
  return {
    id,
    kind: mapApprovalKind(record['kind']),
    title,
    detail,
    sector: mapSector(record['sector']),
    createdAt,
    blocking: record['blocking'] === false ? false : true,
  };
}

export function readRawKind(raw: unknown): string {
  const record = asRecord(raw);
  const kind = record ? asNonEmptyString(record['kind']) : null;
  return kind ?? 'permission';
}

export function createRuntimeApprovalsAdapter(
  reader: PendingApprovalsReader,
  decider: ApprovalDecider,
  now: () => number = Date.now,
): ApprovalsPort {
  const kindsById = new Map<string, string>();
  return {
    listPending: async (): Promise<readonly InboxApprovalItem[]> => {
      let snapshot: readonly unknown[] = [];
      try {
        snapshot = reader();
      } catch {
        return [];
      }
      const timestamp = now();
      const items: InboxApprovalItem[] = [];
      snapshot.forEach((raw, index) => {
        const mapped = mapRawApproval(raw, index, timestamp);
        if (mapped) {
          items.push(mapped);
          kindsById.set(mapped.id, readRawKind(raw));
        }
      });
      return items;
    },
    approve: async (id: string): Promise<boolean> => {
      try {
        await decider.decide({ id, kind: kindsById.get(id) ?? 'permission', decision: 'approve', scope: 'once' });
        kindsById.delete(id);
        return true;
      } catch {
        return false;
      }
    },
    dismiss: async (id: string): Promise<boolean> => {
      kindsById.delete(id);
      return true;
    },
  };
}

export function createSectorNavigationAdapter(root: ParentNode = document): NavigationPort {
  return {
    navigateToSector: (sector: DashboardSectorId): void => {
      try {
        const node = root.querySelector(`.dock-node[data-sector="${sector}"]`);
        if (node instanceof HTMLElement) node.click();
      } catch {
        return;
      }
    },
  };
}

export function createEmptyCronAdapter(): CronPort {
  return {
    listAttention: async () => [],
  };
}

export function createEmptyAuthAdapter(): AuthPort {
  return {
    listAttention: async () => [],
  };
}

export function createEmptyUpdatesAdapter(): UpdatesPort {
  return {
    listAttention: async () => [],
  };
}

export interface ShellContextDeps {
  readonly reader: PendingApprovalsReader;
  readonly decider: ApprovalDecider;
  readonly navigation?: NavigationPort;
  readonly cron?: CronPort;
  readonly auth?: AuthPort;
  readonly updates?: UpdatesPort;
  readonly now?: () => number;
}

export function createShellAppContext(deps: ShellContextDeps): ZavorthAppContext {
  return {
    approvals: createRuntimeApprovalsAdapter(deps.reader, deps.decider, deps.now),
    cron: deps.cron ?? createEmptyCronAdapter(),
    auth: deps.auth ?? createEmptyAuthAdapter(),
    updates: deps.updates ?? createEmptyUpdatesAdapter(),
    navigation: deps.navigation ?? createSectorNavigationAdapter(),
  };
}
