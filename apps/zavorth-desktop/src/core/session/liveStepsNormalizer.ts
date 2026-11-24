import type {
  SessionLiveSteps,
  SessionStepItem,
  SessionStepStatus,
} from './sessionSliceStore';

function normalizeStepStatus(raw: unknown): SessionStepStatus {
  if (raw === 'completed' || raw === 'done') return 'completed';
  if (raw === 'in_progress' || raw === 'running' || raw === 'active') return 'in_progress';
  if (raw === 'failed' || raw === 'error') return 'failed';
  if (raw === 'skipped') return 'skipped';
  return 'pending';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normalizeSessionLiveSteps(
  rawPayload: unknown,
  previous: SessionLiveSteps | null | undefined,
  now = Date.now(),
): SessionLiveSteps | null {
  const record = asRecord(rawPayload);
  const rawList = Array.isArray(rawPayload)
    ? rawPayload
    : Array.isArray(record.steps)
      ? record.steps
      : Array.isArray(record.todos)
        ? record.todos
        : null;

  if (!rawList) return previous ?? null;

  const steps: SessionStepItem[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const item = asRecord(rawList[i]);
    const titleRaw = item.title ?? item.label ?? item.content ?? item.text;
    const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
    if (!title) continue;

    const id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim()
        : `step-${i + 1}`;
    const detail =
      typeof item.detail === 'string' && item.detail.trim().length > 0
        ? item.detail.trim()
        : undefined;

    steps.push({
      id,
      title,
      status: normalizeStepStatus(item.status),
      ...(detail ? { detail } : {}),
    });
  }

  if (steps.length === 0) return null;

  const allTerminal = steps.every(
    (s) => s.status === 'completed' || s.status === 'failed' || s.status === 'skipped',
  );
  const wasAllTerminal =
    previous &&
    previous.steps.length > 0 &&
    previous.steps.every(
      (s) => s.status === 'completed' || s.status === 'failed' || s.status === 'skipped',
    );

  // Start a fresh timer if there was no prior list or a new non-terminal run begins after a completed one.
  const startedAt =
    previous && (!wasAllTerminal || allTerminal)
      ? previous.startedAt
      : now;

  const completedAt = allTerminal
    ? previous?.completedAt ?? now
    : null;

  const summary =
    typeof record.summary === 'string' && record.summary.trim().length > 0
      ? record.summary.trim()
      : undefined;

  return {
    steps,
    ...(summary ? { summary } : {}),
    startedAt,
    completedAt,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : now,
  };
}
