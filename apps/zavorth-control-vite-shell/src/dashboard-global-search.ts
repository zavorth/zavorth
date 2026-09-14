export type GlobalSearchItem = {
  id: string;
  kind: 'session' | 'receipt' | 'channel' | 'scheduled-task' | 'memory' | 'approval' | 'activity';
  title: string;
  detail: string;
  sector: string;
};

export function buildGlobalSearchIndex(state: Record<string, unknown>): GlobalSearchItem[] {
  const items: GlobalSearchItem[] = [];
  const snapshot = isRecord(state.zavorthControl) && isRecord(state.zavorthControl.snapshot) ? state.zavorthControl.snapshot : {};
  for (const run of arrayOf(snapshot.runs)) {
    items.push({ id: stringOf(run.id, run.runId, 'run'), kind: 'session', title: stringOf(run.title, run.name, run.id, 'Session'), detail: `${stringOf(run.status, 'unknown')} · ${stringOf(run.channel, run.source, 'Web')}`, sector: 'sessions' });
  }
  for (const receipt of arrayOf(state.receipts, 'cards', 'receipts', 'entries', 'items')) {
    items.push({ id: stringOf(receipt.id, 'receipt'), kind: 'receipt', title: stringOf(receipt.title, receipt.headline, receipt.id, 'Receipt'), detail: stringOf(receipt.integrity?.state, receipt.status, receipt.outcome, 'Recorded'), sector: 'instances' });
  }
  for (const channel of arrayOf(state.channelMesh, 'entries', 'channels')) {
    items.push({ id: stringOf(channel.id, 'channel'), kind: 'channel', title: stringOf(channel.label, channel.name, channel.id, 'Channel'), detail: stringOf(channel.readiness, channel.status, 'unknown'), sector: 'channels' });
  }
  for (const job of arrayOf(state.scheduledTasks, 'tasks', 'jobs', 'scheduledTasks')) {
    items.push({ id: stringOf(job.id, job.jobId, 'job'), kind: 'scheduled-task', title: stringOf(job.title, job.name, job.id, 'Scheduled task'), detail: stringOf(job.status, job.nextRunAt, 'unknown'), sector: 'cron' });
  }
  for (const fact of arrayOf(state.memoryFacts, 'facts')) {
    items.push({ id: stringOf(fact.id, fact.key, 'memory'), kind: 'memory', title: stringOf(fact.key, fact.id, 'Memory fact'), detail: stringOf(fact.content, fact.type, 'memory'), sector: 'nodes' });
  }
  for (const approval of arrayOf(snapshot.approvals, 'approvals')) {
    items.push({ id: stringOf(approval.id, approval.approvalId, 'approval'), kind: 'approval', title: stringOf(approval.title, approval.kind, approval.id, 'Approval'), detail: stringOf(approval.status, approval.reason, 'pending'), sector: 'sales-os' });
  }
  for (const event of arrayOf(state.activity, 'events', 'eventsV1')) {
    items.push({ id: stringOf(event.id, 'event'), kind: 'activity', title: stringOf(event.title, event.eventName, event.type, 'Activity'), detail: stringOf(event.detail, event.status, 'event'), sector: 'overview' });
  }
  return items;
}

export function searchGlobalItems(items: GlobalSearchItem[], query: string): GlobalSearchItem[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return items.slice(0, 50);
  return items.filter((item) => tokens.every((token) => `${item.id} ${item.kind} ${item.title} ${item.detail}`.toLowerCase().includes(token))).slice(0, 50);
}

type LooseRecord = Record<string, unknown>;

function isRecord(value: unknown): value is LooseRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function arrayOf(record: unknown, ...keys: string[]): LooseRecord[] {
  if (Array.isArray(record)) return record.filter(isRecord);
  if (!isRecord(record)) return [];
  for (const key of keys) {
    if (Array.isArray(record[key])) return record[key].filter(isRecord);
    if (isRecord(record[key])) {
      const nested = arrayOf(record[key], ...keys);
      if (nested.length > 0) return nested;
    }
  }
  for (const envelope of ['data', 'snapshot', 'result', 'payload']) {
    const nested = arrayOf(record[envelope], ...keys);
    if (nested.length > 0) return nested;
  }
  return [];
}

function stringOf(...values: unknown[]): string {
  return values.map((value) => String(value ?? '').trim()).find(Boolean) || '';
}
