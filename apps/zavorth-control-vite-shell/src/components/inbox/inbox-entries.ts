import type { ZavorthAppContext } from '../../shell/app-context.js';
import type { InboxEntry } from './inbox.types.js';

function toEntry(input: {
  id: string;
  kind: InboxEntry['kind'];
  title: string;
  detail: string;
  sector: InboxEntry['sector'];
  createdAt: number;
  blocking: boolean;
  actionLabel: string | null;
}): InboxEntry {
  return {
    id: input.id,
    kind: input.kind,
    title: input.title,
    detail: input.detail,
    sector: input.sector,
    createdAt: input.createdAt,
    blocking: input.blocking,
    actionLabel: input.actionLabel,
  };
}

export async function buildInboxEntries(context: ZavorthAppContext, now: number = Date.now()): Promise<readonly InboxEntry[]> {
  const [approvals, cron, auth, updates] = await Promise.all([
    context.approvals.listPending().catch(() => [] as const),
    context.cron.listAttention().catch(() => [] as const),
    context.auth.listAttention().catch(() => [] as const),
    context.updates.listAttention().catch(() => [] as const),
  ]);

  const entries: InboxEntry[] = [];
  for (const item of approvals) {
    entries.push(
      toEntry({
        id: `approval:${item.id}`,
        kind: item.kind === 'risk' || item.kind === 'runtime-error' || item.kind === 'update' ? item.kind : 'approval',
        title: item.title,
        detail: item.detail,
        sector: item.sector,
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : now,
        blocking: item.blocking,
        actionLabel: item.sector ? 'open' : null,
      }),
    );
  }
  for (const item of cron) {
    entries.push(
      toEntry({
        id: `cron:${item.id}`,
        kind: 'runtime-error',
        title: item.title,
        detail: item.detail,
        sector: 'cron',
        createdAt: now,
        blocking: false,
        actionLabel: 'open',
      }),
    );
  }
  for (const item of auth) {
    entries.push(
      toEntry({
        id: `auth:${item.id}`,
        kind: item.expired ? 'risk' : 'approval',
        title: item.title,
        detail: item.detail,
        sector: 'config',
        createdAt: now,
        blocking: item.expired,
        actionLabel: 'open',
      }),
    );
  }
  for (const item of updates) {
    entries.push(
      toEntry({
        id: `update:${item.id}`,
        kind: 'update',
        title: item.title,
        detail: item.detail,
        sector: null,
        createdAt: now,
        blocking: false,
        actionLabel: null,
      }),
    );
  }

  return sortInboxEntries(entries);
}

export function sortInboxEntries(entries: readonly InboxEntry[]): readonly InboxEntry[] {
  return [...entries].sort((a, b) => {
    if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return a.id.localeCompare(b.id);
  });
}

export function filterDismissed(
  entries: readonly InboxEntry[],
  isDismissed: (id: string) => boolean,
): readonly InboxEntry[] {
  return entries.filter((entry) => !isDismissed(entry.id));
}
