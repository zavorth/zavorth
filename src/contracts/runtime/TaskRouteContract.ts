export type TaskRouteEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'adaptive'
  | 'enabled';

export type TaskRouteRole = 'default' | 'strong' | 'background';

export type TaskRouteBinding = {
  provider: string;
  model: string;
  effort: TaskRouteEffort | null;
  role?: TaskRouteRole | null;
};

export type TaskRouteSource = 'chat' | 'slash' | 'ui' | 'system' | 'import';

export type TaskRouteTable = {
  version: 1;
  routes: Record<string, TaskRouteBinding>;
  updatedAt: string;
  source: TaskRouteSource | null;
};

export const TASK_ROUTE_EFFORTS: readonly TaskRouteEffort[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'adaptive',
  'enabled',
];

export const TASK_ROUTE_ROLES: readonly TaskRouteRole[] = [
  'default',
  'strong',
  'background',
];

export const TASK_ROUTE_FALLBACK_KEY = '*';

export function normalizeTaskRouteKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function parseTaskRouteKey(taskKind: string, taskSubtype?: string | null): string[] {
  const kind = normalizeTaskRouteKey(taskKind);
  const subtype = normalizeTaskRouteKey(String(taskSubtype || ''));
  const keys: string[] = [];
  if (kind && subtype && subtype !== 'general' && subtype !== 'unknown') {
    keys.push(`${kind}/${subtype}`);
  }
  if (kind) {
    keys.push(kind);
  }
  keys.push(TASK_ROUTE_FALLBACK_KEY);
  return keys;
}

export function isTaskRouteEffort(value: unknown): value is TaskRouteEffort {
  return TASK_ROUTE_EFFORTS.includes(value as TaskRouteEffort);
}

export function isTaskRouteRole(value: unknown): value is TaskRouteRole {
  return TASK_ROUTE_ROLES.includes(value as TaskRouteRole);
}

export function normalizeTaskRouteBinding(raw: unknown): TaskRouteBinding | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Record<string, unknown>;
  const provider = String(entry.provider || '').trim().toLowerCase();
  if (!provider) return null;
  const model = String(entry.model || '').trim();
  const effortRaw = entry.effort;
  const effort = effortRaw == null || effortRaw === '' ? null : String(effortRaw).trim().toLowerCase();
  if (effort !== null && !isTaskRouteEffort(effort)) return null;
  const roleRaw = entry.role;
  const role = roleRaw == null || roleRaw === '' ? null : String(roleRaw).trim().toLowerCase();
  if (role !== null && !isTaskRouteRole(role)) return null;
  return {
    provider,
    model,
    effort: effort as TaskRouteEffort | null,
    role: role as TaskRouteRole | null,
  };
}

export function createEmptyTaskRouteTable(now = new Date().toISOString()): TaskRouteTable {
  return {
    version: 1,
    routes: {},
    updatedAt: now,
    source: null,
  };
}
