export type LiveState = 'live' | 'stale' | 'protected' | 'unavailable' | 'empty';

export type HealthCheck = {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error' | 'unknown';
  detail: string;
  source: string;
};

export type HealthSnapshot = {
  generatedAt: string;
  state: LiveState;
  overall: 'ready' | 'degraded' | 'blocked' | 'unknown';
  safeToOperate: boolean;
  checks: HealthCheck[];
};

export function readObject(payload: unknown, keys: string[]): Record<string, unknown> {
  if (isRecord(payload)) {
    for (const key of keys) {
      if (isRecord(payload[key])) return payload[key];
    }
    return payload;
  }
  return {};
}

export function readArray(payload: unknown, keys: string[]): Array<Record<string, unknown>> {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of keys) {
    const value = payload[key];
    if (Array.isArray(value)) return value.filter(isRecord);
    if (isRecord(value)) {
      const nested = readArray(value, keys);
      if (nested.length > 0) return nested;
    }
  }
  for (const key of ['data', 'snapshot', 'result']) {
    const nested = readArray(payload[key], keys);
    if (nested.length > 0) return nested;
  }
  return [];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readText(record: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return fallback;
}

export function readBoolean(record: Record<string, unknown>, keys: string[]): boolean | null {
  for (const key of keys) {
    if (typeof record[key] === 'boolean') return record[key] as boolean;
  }
  return null;
}

export function buildHealthSnapshot(input: {
  generatedAt?: string | null;
  runtime?: Record<string, unknown> | null;
  channels?: unknown;
  scheduledTasks?: unknown;
  receipts?: unknown;
  realtime?: { connected: boolean; lastEventAt: string | null; lastError: string | null };
}): HealthSnapshot {
  const runtime = input.runtime || {};
  const channels = readArray(input.channels, ['entries', 'channels']);
  const jobs = readArray(input.scheduledTasks, ['tasks', 'jobs', 'scheduledTasks']);
  const receipts = readArray(input.receipts, ['receipts', 'entries', 'items']);
  const live = readBoolean(runtime, ['live', 'ready']) === true && readBoolean(runtime, ['authRequired']) !== true;
  const protectedRuntime = readBoolean(runtime, ['authRequired']) === true;
  const latestEvent = input.realtime?.lastEventAt ? Date.parse(input.realtime.lastEventAt) : Number.NaN;
  const realtimeStale = live && Number.isFinite(latestEvent) && Date.now() - latestEvent > 30_000;
  const checks: HealthCheck[] = [
    { id: 'runtime', label: 'Runtime', status: live ? 'ok' : protectedRuntime ? 'warn' : 'unknown', detail: live ? 'Live runtime available.' : protectedRuntime ? 'Authentication required.' : 'Runtime state unavailable.', source: 'zavorthControl' },
    { id: 'realtime', label: 'Realtime', status: input.realtime?.connected ? 'ok' : input.realtime?.lastError ? 'error' : 'unknown', detail: input.realtime?.connected ? 'Event stream connected.' : input.realtime?.lastError || 'Event stream not connected.', source: '/api/web/events' },
    { id: 'channels', label: 'Channels', status: channels.length > 0 ? 'ok' : 'unknown', detail: channels.length > 0 ? `${channels.length} channel entries published.` : 'No channel snapshot published.', source: '/api/web/channels' },
    { id: 'scheduled-tasks', label: 'Scheduled work', status: jobs.length > 0 ? 'ok' : 'unknown', detail: jobs.length > 0 ? `${jobs.length} scheduled task entries published.` : 'No scheduled task snapshot published.', source: '/api/scheduled-tasks' },
    { id: 'receipts', label: 'Receipts', status: receipts.length > 0 ? 'ok' : 'unknown', detail: receipts.length > 0 ? `${receipts.length} receipts published.` : 'No receipt entries published.', source: '/api/v1/receipts' },
  ];
  const errors = checks.filter((check) => check.status === 'error').length;
  const blocked = protectedRuntime;
  return {
    generatedAt: input.generatedAt || new Date().toISOString(),
    state: blocked ? 'protected' : realtimeStale ? 'stale' : live ? 'live' : input.runtime ? 'stale' : 'unavailable',
    overall: errors > 0 || realtimeStale ? 'degraded' : blocked ? 'blocked' : live ? 'ready' : 'unknown',
    safeToOperate: live && !realtimeStale && errors === 0,
    checks,
  };
}
