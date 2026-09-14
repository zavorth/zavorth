export type DashboardCorrelation = {
  eventId: string;
  sessionId: string;
  runId: string;
  traceId: string;
  receiptId: string;
  parentId: string;
};

export function normalizeCorrelation(value: Record<string, unknown> = {}): DashboardCorrelation {
  const nested = isRecord(value.correlation) ? value.correlation : {};
  return {
    eventId: read(value, nested, ['eventId', 'event_id', 'id']),
    sessionId: read(value, nested, ['sessionId', 'session_id']),
    runId: read(value, nested, ['runId', 'run_id', 'agentRunId', 'agent_run_id']),
    traceId: read(value, nested, ['traceId', 'trace_id']),
    receiptId: read(value, nested, ['receiptId', 'receipt_id']),
    parentId: read(value, nested, ['parentId', 'parent_id', 'causationId', 'causation_id']),
  };
}

function read(primary: Record<string, unknown>, secondary: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = primary[key] ?? secondary[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
