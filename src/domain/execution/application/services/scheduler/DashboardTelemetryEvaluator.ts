import fs from 'node:fs';
import path from 'node:path';

export type DashboardTelemetrySourceId =
  | 'model-usage'
  | 'workspace-plugins'
  | 'artifacts-summary'
  | 'sessions-activity'
  | 'custom-readonly';

export type DashboardWidgetKind =
  | 'kpi'
  | 'stats'
  | 'goal'
  | 'bars'
  | 'rank'
  | 'line'
  | 'days'
  | 'status'
  | 'funnel'
  | 'share'
  | 'list'
  | 'text';

export interface EvaluatedWidgetDatum {
  readonly label: string;
  readonly value: number;
  readonly formatted?: string;
  readonly status?: 'ok' | 'warn' | 'error' | 'neutral';
}

export interface EvaluatedWidgetSpec {
  readonly id: string;
  readonly kind: DashboardWidgetKind;
  readonly title: string;
  readonly value?: string;
  readonly delta?: string;
  readonly current?: number;
  readonly target?: number;
  readonly note?: string;
  readonly body?: string;
  readonly data?: readonly EvaluatedWidgetDatum[];
  readonly updatedAt: number;
}

export interface DashboardTelemetryInput {
  readonly id?: string;
  readonly kind: DashboardWidgetKind;
  readonly title: string;
  readonly source?: DashboardTelemetrySourceId;
  readonly prompt?: string;
  readonly workspaceRoot: string;
  readonly dataDir: string;
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function collectPluginCounts(workspaceRoot: string, stateDir: string): {
  readonly total: number;
  readonly enabled: number;
  readonly disabled: number;
} {
  const pluginsDir = path.join(workspaceRoot, 'plugins');
  if (!fs.existsSync(pluginsDir)) return { total: 0, enabled: 0, disabled: 0 };
  const toggles = readJsonSafe<Record<string, boolean>>(path.join(stateDir, 'plugin-toggles.json'), {});
  let total = 0;
  let enabled = 0;
  let disabled = 0;
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    total += 1;
    if (toggles[entry.name] === false) disabled += 1;
    else enabled += 1;
  }
  return { total, enabled, disabled };
}

function collectArtifactCounts(workspaceRoot: string, dataDir: string): {
  readonly total: number;
  readonly documents: number;
  readonly images: number;
  readonly other: number;
} {
  const dirs = [path.join(dataDir, 'artifacts'), path.join(workspaceRoot, 'data', 'artifacts')];
  const seen = new Set<string>();
  let documents = 0;
  let images = 0;
  let other = 0;
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(dir, entry.name);
      if (seen.has(full)) continue;
      seen.add(full);
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.md' || ext === '.txt' || ext === '.pdf') documents += 1;
      else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.svg') images += 1;
      else other += 1;
    }
  }
  return { total: seen.size, documents, images, other };
}

function collectModelUsage(dataDir: string, stateDir: string): readonly EvaluatedWidgetDatum[] {
  const usageFile = path.join(stateDir, 'usage-metrics.json');
  const rawUsage = readJsonSafe<Record<string, number>>(usageFile, {});
  const counts = new Map<string, number>();

  for (const [model, value] of Object.entries(rawUsage)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      counts.set(model, (counts.get(model) ?? 0) + value);
    }
  }

  const proxyFile = path.join(dataDir, 'proxy-capture.json');
  const exchanges = readJsonSafe<Array<{ readonly model?: string; readonly provider?: string }>>(proxyFile, []);
  for (const ex of exchanges) {
    const key = (ex.model || ex.provider || '').trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, value]) => ({
      label: label.slice(0, 32),
      value,
      formatted: String(value),
      status: 'ok' as const,
    }));
}

function collectSessionCounts(stateDir: string): {
  readonly total: number;
  readonly byStatus: readonly EvaluatedWidgetDatum[];
} {
  const sessions = readJsonSafe<Array<{ readonly status?: string }>>(
    path.join(stateDir, 'sessions-index.json'),
    [],
  );
  const buckets = new Map<string, number>();
  for (const s of sessions) {
    const key = (s.status || 'ready').trim();
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const byStatus = Array.from(buckets.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, value]) => ({
      label,
      value,
      formatted: String(value),
      status: (label === 'failed' ? 'error' : label === 'working' ? 'warn' : 'ok') as 'ok' | 'warn' | 'error',
    }));
  return { total: sessions.length, byStatus };
}

/**
 * Evaluates a typed dashboard widget strictly against real local workspace
 * telemetry. Never invents fake placeholder numbers when no telemetry exists.
 */
export function evaluateRealDashboardWidget(input: DashboardTelemetryInput): EvaluatedWidgetSpec {
  const stateDir = path.join(input.dataDir, 'desktop-state');
  const id = input.id ?? `widget_${Date.now()}`;
  const source: DashboardTelemetrySourceId = input.source ?? 'workspace-plugins';
  const now = Date.now();

  if (source === 'model-usage') {
    const items = collectModelUsage(input.dataDir, stateDir);
    const totalCalls = items.reduce((acc, item) => acc + item.value, 0);
    return {
      id,
      kind: input.kind,
      title: input.title,
      value: input.kind === 'kpi' ? String(totalCalls) : undefined,
      current: input.kind === 'goal' ? totalCalls : undefined,
      target: input.kind === 'goal' ? Math.max(100, totalCalls) : undefined,
      body: input.kind === 'text' ? `Recorded calls across ${items.length} model(s): ${totalCalls}.` : undefined,
      note: items.length > 0
        ? `Live local telemetry: ${totalCalls} recorded call(s).`
        : 'No recorded model calls yet — updates automatically as you use Zavorth.',
      data: items,
      updatedAt: now,
    };
  }

  if (source === 'artifacts-summary') {
    const counts = collectArtifactCounts(input.workspaceRoot, input.dataDir);
    const data: EvaluatedWidgetDatum[] = [
      { label: 'Documents', value: counts.documents, formatted: String(counts.documents), status: 'ok' },
      { label: 'Images', value: counts.images, formatted: String(counts.images), status: 'ok' },
      { label: 'Files', value: counts.other, formatted: String(counts.other), status: 'neutral' },
    ];
    return {
      id,
      kind: input.kind,
      title: input.title,
      value: input.kind === 'kpi' ? String(counts.total) : undefined,
      current: input.kind === 'goal' ? counts.total : undefined,
      target: input.kind === 'goal' ? Math.max(10, counts.total) : undefined,
      body: input.kind === 'text' ? `${counts.total} workspace artifacts indexed.` : undefined,
      note: `Live workspace index: ${counts.total} artifact(s).`,
      data,
      updatedAt: now,
    };
  }

  if (source === 'sessions-activity') {
    const sessions = collectSessionCounts(stateDir);
    return {
      id,
      kind: input.kind,
      title: input.title,
      value: input.kind === 'kpi' ? String(sessions.total) : undefined,
      current: input.kind === 'goal' ? sessions.total : undefined,
      target: input.kind === 'goal' ? Math.max(10, sessions.total) : undefined,
      body: input.kind === 'text' ? `${sessions.total} indexed session(s).` : undefined,
      note: sessions.total > 0
        ? `Live session index: ${sessions.total} session(s).`
        : 'No indexed sessions yet.',
      data: sessions.byStatus,
      updatedAt: now,
    };
  }

  const plugins = collectPluginCounts(input.workspaceRoot, stateDir);
  const pluginData: EvaluatedWidgetDatum[] = [
    { label: 'Enabled', value: plugins.enabled, formatted: String(plugins.enabled), status: 'ok' },
    { label: 'Disabled', value: plugins.disabled, formatted: String(plugins.disabled), status: 'neutral' },
  ];

  if (source === 'custom-readonly') {
    const artifacts = collectArtifactCounts(input.workspaceRoot, input.dataDir);
    const sessions = collectSessionCounts(stateDir);
    const overviewData: EvaluatedWidgetDatum[] = [
      { label: 'Plugins', value: plugins.enabled, formatted: String(plugins.enabled), status: 'ok' },
      { label: 'Artifacts', value: artifacts.total, formatted: String(artifacts.total), status: 'ok' },
      { label: 'Sessions', value: sessions.total, formatted: String(sessions.total), status: 'neutral' },
    ];
    return {
      id,
      kind: input.kind,
      title: input.title,
      value: input.kind === 'kpi' ? String(plugins.enabled + artifacts.total) : undefined,
      current: input.kind === 'goal' ? plugins.enabled : undefined,
      target: input.kind === 'goal' ? Math.max(1, plugins.total) : undefined,
      body: input.kind === 'text'
        ? (input.prompt?.trim() || `${plugins.enabled} enabled plugins, ${artifacts.total} artifacts, ${sessions.total} sessions.`)
        : undefined,
      note: input.prompt?.trim()
        ? `Read-only prompt bound (${plugins.enabled} plugins, ${artifacts.total} artifacts).`
        : 'Read-only workspace snapshot.',
      data: overviewData,
      updatedAt: now,
    };
  }

  return {
    id,
    kind: input.kind,
    title: input.title,
    value: input.kind === 'kpi' ? `${plugins.enabled}/${plugins.total}` : undefined,
    current: input.kind === 'goal' ? plugins.enabled : undefined,
    target: input.kind === 'goal' ? Math.max(1, plugins.total) : undefined,
    body: input.kind === 'text' ? `${plugins.enabled} of ${plugins.total} workspace plugins enabled.` : undefined,
    note: `Live workspace plugins: ${plugins.enabled} enabled, ${plugins.disabled} disabled.`,
    data: pluginData,
    updatedAt: now,
  };
}
