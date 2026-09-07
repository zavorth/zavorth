/**
 * Sessions tree hub (OpenClaw session-tree pattern).
 *
 * Groups runtime runs into a collapsible tree keyed by owner (channel) with
 * stable per-session colors from the --b-session-color-* palette, live status
 * chips, and relative timestamps. Pure data shaping lives here; the host
 * owns how the tree is painted.
 */

export type SessionRunStatus = 'running' | 'waiting' | 'done' | 'error' | 'unknown';

export type SessionTreeNode = {
  id: string;
  kind: 'session';
  title: string;
  owner: string;
  colorToken: string;
  status: SessionRunStatus;
  runCount: number;
  updatedAt: string | null;
  children: Array<{
    id: string;
    kind: 'run';
    title: string;
    status: SessionRunStatus;
    events: number;
    artifacts: number;
    updatedAt: string | null;
    traceId: string;
    runId: string;
  }>;
};

const SESSION_COLORS = [
  '--b-session-color-red',
  '--b-session-color-blue',
  '--b-session-color-green',
  '--b-session-color-yellow',
  '--b-session-color-purple',
  '--b-session-color-orange',
  '--b-session-color-pink',
  '--b-session-color-cyan',
] as const;

export function sessionColorToken(index: number): string {
  return SESSION_COLORS[Math.abs(index) % SESSION_COLORS.length];
}

function readString(value: unknown, fallback = ''): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || fallback;
}

export function sessionOwnerLabel(run: Record<string, unknown>): string {
  return (
    readString(run.channel)
    || readString(run.owner)
    || readString((run as { correlation?: { channel?: unknown } }).correlation?.channel)
    || 'Web'
  );
}

export function sessionStatusFrom(value: unknown): SessionRunStatus {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'running' || text === 'active' || text === 'live') return 'running';
  if (text === 'waiting' || text === 'pending' || text === 'approval') return 'waiting';
  if (text === 'done' || text === 'completed' || text === 'success') return 'done';
  if (text === 'error' || text === 'failed' || text === 'cancelled') return 'error';
  return 'unknown';
}

type SortableRun = {
  id: string;
  sessionId: string;
  title: string;
  status: unknown;
  events: unknown[];
  artifacts: unknown[];
  updatedAt: unknown;
  createdAt: unknown;
  traceId: string;
  channel?: unknown;
  owner?: unknown;
  correlation?: { channel?: unknown };
};

function toSortableRun(run: Record<string, unknown>): SortableRun | null {
  const id = readString(run.id);
  if (!id) return null;
  return {
    id,
    sessionId: readString(run.sessionId, 'runtime local'),
    title: readString(run.title, id),
    status: run.status,
    events: Array.isArray(run.events) ? run.events : [],
    artifacts: Array.isArray(run.artifacts) ? run.artifacts : [],
    updatedAt: run.updatedAt ?? null,
    createdAt: run.createdAt ?? null,
    traceId: readString(run.traceId),
    channel: run.channel,
    owner: run.owner,
    correlation: (run as { correlation?: { channel?: unknown } }).correlation,
  };
}

function latestTimestamp(run: SortableRun): number {
  for (const candidate of [run.updatedAt, run.createdAt]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
    if (typeof candidate === 'string') {
      const parsed = Date.parse(candidate);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

/**
 * Builds owner-keyed session nodes ordered by most recent activity. Runs with
 * no explicit sessionId land in the "runtime local" bucket so every run is
 * represented exactly once.
 */
export function buildSessionsTree(runs: Array<Record<string, unknown>>): SessionTreeNode[] {
  const sortable = runs
    .map(toSortableRun)
    .filter((run): run is SortableRun => run !== null);
  sortable.sort((a, b) => latestTimestamp(b) - latestTimestamp(a));

  const nodes = new Map<string, SessionTreeNode>();
  let colorIndex = 0;

  for (const run of sortable) {
    const owner = sessionOwnerLabel(run);
    let node = nodes.get(run.sessionId);
    if (!node) {
      node = {
        id: run.sessionId,
        kind: 'session',
        title: run.sessionId,
        owner,
        colorToken: sessionColorToken(colorIndex),
        status: 'unknown',
        runCount: 0,
        updatedAt: null,
        children: [],
      };
      colorIndex += 1;
      nodes.set(run.sessionId, node);
    }

    node.runCount += 1;
    const runStatus = sessionStatusFrom(run.status);
    if (runStatus === 'running') node.status = 'running';
    else if (runStatus === 'waiting' && node.status !== 'running') node.status = 'waiting';
    else if (node.status === 'unknown' && runStatus !== 'unknown') node.status = runStatus;

    if (node.updatedAt === null) node.updatedAt = latestTimestamp(run) ? new Date(latestTimestamp(run)).toISOString() : null;

    node.children.push({
      id: run.id,
      kind: 'run',
      title: run.title,
      status: runStatus,
      events: run.events.length,
      artifacts: run.artifacts.length,
      updatedAt: latestTimestamp(run) ? new Date(latestTimestamp(run)).toISOString() : null,
      traceId: run.traceId,
      runId: run.id,
    });
  }

  return Array.from(nodes.values()).sort((a, b) => {
    const aTime = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const bTime = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return bTime - aTime;
  });
}

export function formatSessionTimestamp(value: string | null): string {
  if (!value) return '—';
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return '—';
  const delta = Date.now() - parsed;
  if (delta < 60_000) return 'just now';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
