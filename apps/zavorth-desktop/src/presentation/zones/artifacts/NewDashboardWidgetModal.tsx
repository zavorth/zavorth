import React, { useState } from 'react';
import {
  IconChartBar,
  IconListDetails,
  IconNumber,
  IconPlayerPlay,
  IconTargetArrow,
  IconX,
} from '@tabler/icons-react';
import {
  TypedWidgetCard,
  useTranslator,
  type WidgetSpec,
  type WidgetSpecKind,
} from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { upsertDesktopWidget } from '@/core/prism/widgetsStore';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface NewDashboardWidgetModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

interface WidgetTestApiResponse {
  readonly ok: boolean;
  readonly spec?: WidgetSpec;
}

type WidgetFamilyId = 'metric' | 'chart' | 'goal' | 'list';
type WidgetDataSourceId =
  | 'workspace-plugins'
  | 'model-usage'
  | 'artifacts-summary'
  | 'sessions-activity'
  | 'custom-readonly';

const WIDGET_DATA_SOURCES: readonly {
  readonly id: WidgetDataSourceId;
  readonly labelKey?: 'settings.panel.plugins.title' | 'blocoC.artifacts.title';
  readonly fallbackLabel: string;
  readonly defaultTitle: string;
  readonly hint: string;
}[] = [
  {
    id: 'workspace-plugins',
    labelKey: 'settings.panel.plugins.title',
    fallbackLabel: 'Workspace Plugins & Extensions',
    defaultTitle: 'Workspace Plugins',
    hint: 'Counts enabled vs disabled plugins in your local workspace.',
  },
  {
    id: 'model-usage',
    fallbackLabel: 'Model Usage (Local Telemetry)',
    defaultTitle: 'Model Usage',
    hint: 'Aggregates real recorded API calls by model from local telemetry.',
  },
  {
    id: 'artifacts-summary',
    labelKey: 'blocoC.artifacts.title',
    fallbackLabel: 'Workspace Artifacts',
    defaultTitle: 'Workspace Artifacts',
    hint: 'Counts documents, images, and files indexed in your workspace.',
  },
  {
    id: 'sessions-activity',
    fallbackLabel: 'Sessions Activity',
    defaultTitle: 'Active Sessions',
    hint: 'Groups indexed conversations by live status (ready, working, failed).',
  },
  {
    id: 'custom-readonly',
    fallbackLabel: 'Custom Read-Only Prompt',
    defaultTitle: 'Custom Monitor',
    hint: 'Runs a strictly read-only summary from your instruction below.',
  },
];

const WIDGET_KIND_HINTS: Record<WidgetSpecKind, string> = {
  kpi: 'Single headline number with optional delta badge.',
  stats: 'Compact multi-stat breakdown row.',
  status: 'Checklist of items with live status indicators.',
  bars: 'Horizontal bars comparing values side by side.',
  line: 'Trend sparkline tracking changes over time.',
  days: '7-day activity intensity strip.',
  funnel: 'Step-by-step drop-off stages.',
  share: 'Proportional share split across categories.',
  goal: 'Progress bar measuring current value against a target.',
  list: 'Clean ranked key-value rows.',
  rank: 'Ordered leaderboard from highest to lowest.',
  text: 'Concise read-only text summary note.',
};

const WIDGET_FAMILIES: readonly {
  readonly id: WidgetFamilyId;
  readonly defaultKind: WidgetSpecKind;
  readonly variants: readonly WidgetSpecKind[];
}[] = [
  { id: 'metric', defaultKind: 'kpi', variants: ['kpi', 'stats', 'status'] },
  { id: 'chart', defaultKind: 'bars', variants: ['bars', 'line', 'days', 'funnel', 'share'] },
  { id: 'goal', defaultKind: 'goal', variants: ['goal'] },
  { id: 'list', defaultKind: 'list', variants: ['list', 'rank', 'text'] },
];

export const NewDashboardWidgetModal: React.FC<NewDashboardWidgetModalProps> = ({
  open,
  onClose,
}) => {
  const t = useTranslator();
  const [source, setSource] = useState<WidgetDataSourceId>('workspace-plugins');
  const [title, setTitle] = useState('Workspace Plugins');
  const [titleTouched, setTitleTouched] = useState(false);
  const [family, setFamily] = useState<WidgetFamilyId>('chart');
  const [kind, setKind] = useState<WidgetSpecKind>('bars');
  const [prompt, setPrompt] = useState('');
  const [testing, setTesting] = useState(false);
  const [testedSpec, setTestedSpec] = useState<WidgetSpec | null>(null);

  if (!open) return null;

  const activeFamily = WIDGET_FAMILIES.find((f) => f.id === family) ?? WIDGET_FAMILIES[0]!;
  const activeSource = WIDGET_DATA_SOURCES.find((s) => s.id === source) ?? WIDGET_DATA_SOURCES[0]!;

  const previewSpec: WidgetSpec = testedSpec ?? {
    id: 'draft-preview',
    kind,
    title: title.trim() || activeSource.defaultTitle,
    value: kind === 'kpi' ? '—' : kind === 'goal' ? '0%' : undefined,
    current: kind === 'goal' ? 0 : undefined,
    target: kind === 'goal' ? 100 : undefined,
    note: prompt.trim() ? prompt.trim().slice(0, 90) : activeSource.hint,
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await fetchGatewayHttpJson<WidgetTestApiResponse>('/api/dashboards/widgets/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          source,
          title: title.trim() || activeSource.defaultTitle,
          prompt: prompt.trim(),
        }),
      });
      if (res.ok && res.data?.spec) {
        setTestedSpec(res.data.spec);
      }
    } catch (error) { rendererLogger.debug('Gateway offline: leave preview honest without inventing fake data', error); } finally {
      setTesting(false);
    }
  };

  const handleConfirm = async () => {
    const finalSpec: WidgetSpec = testedSpec ?? {
      id: `widget-${Date.now()}`,
      kind,
      title: title.trim() || 'Dashboard',
      updatedAt: Date.now(),
    };
    const record = {
      id: finalSpec.id,
      title: finalSpec.title,
      template: `typed:${finalSpec.kind}`,
      state: { widgetSpec: finalSpec },
      updatedAt: Date.now(),
    };
    upsertDesktopWidget(record);
    try {
      await fetchGatewayHttpJson('/api/dashboards/widgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
    } catch (error) { rendererLogger.debug('Gateway offline: local store already updated', error); }
    onClose();
  };

  const renderFamilyIcon = (id: WidgetFamilyId) => {
    if (id === 'metric') return <IconNumber size={15} stroke={1.8} />;
    if (id === 'chart') return <IconChartBar size={15} stroke={1.8} />;
    if (id === 'goal') return <IconTargetArrow size={15} stroke={1.8} />;
    return <IconListDetails size={15} stroke={1.8} />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="new-dashboard-widget-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zv-line bg-zv-raised shadow-zv-xl overflow-hidden flex flex-col">
        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zv-line-subtle">
          <h3 className="text-[14px] font-semibold tracking-tight text-zv-primary">
            {t('blocoC.artifacts.filterDashboards')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('action.close')}
            className="rounded-lg p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
          >
            <IconX size={15} />
          </button>
        </div>

        {/* 2-Column Split Studio: Clean Form Left + Live Preview Stage Right */}
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-zv-line-subtle">
          <div className="p-5 flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-medium text-zv-secondary">
                {t('schedule.modal.name')}
              </label>
              <input
                type="text"
                data-testid="new-widget-title-input"
                value={title}
                maxLength={36}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleTouched(true);
                  setTestedSpec(null);
                }}
                placeholder={t('schedule.modal.name')}
                className="rounded-xl border border-zv-line bg-zv-sunken/70 px-3 py-2 text-[12.5px] text-zv-primary outline-none focus:border-zv-line-strong transition-colors"
              />
            </div>

            {/* Real Local Data Source Selector */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-zv-secondary">
                Data Source
              </label>
              <select
                data-testid="new-widget-source-select"
                value={source}
                onChange={(e) => {
                  const nextId = e.target.value as WidgetDataSourceId;
                  setSource(nextId);
                  setTestedSpec(null);
                  const found = WIDGET_DATA_SOURCES.find((s) => s.id === nextId);
                  if (found && !titleTouched) {
                    setTitle(found.defaultTitle);
                  }
                }}
                className="rounded-xl border border-zv-line bg-zv-sunken/70 px-3 py-2 text-[12px] text-zv-primary outline-none focus:border-zv-line-strong transition-colors"
              >
                {WIDGET_DATA_SOURCES.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.labelKey ? t(src.labelKey) : src.fallbackLabel}
                  </option>
                ))}
              </select>
              <span className="text-[10.5px] text-zv-muted leading-snug">
                {activeSource.hint}
              </span>
            </div>

            {/* 4 Clean Visual Families */}
            <div className="grid grid-cols-4 gap-1.5" data-testid="new-widget-family-picker">
              {WIDGET_FAMILIES.map((f) => {
                const active = family === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`new-widget-family-${f.id}`}
                    onClick={() => {
                      setFamily(f.id);
                      setKind(f.defaultKind);
                      setTestedSpec(null);
                    }}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-medium capitalize transition-all cursor-pointer ${
                      active
                        ? 'border-zv-line-strong bg-zv-canvas text-zv-primary shadow-zv-sm'
                        : 'border-transparent bg-zv-sunken/70 text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {renderFamilyIcon(f.id)}
                    <span>{f.id}</span>
                  </button>
                );
              })}
            </div>

            {/* Subtle variant strip only when family has > 1 style */}
            {activeFamily.variants.length > 1 && (
              <div className="flex items-center gap-1 flex-wrap" data-testid="new-widget-kind-picker">
                {activeFamily.variants.map((v) => (
                  <button
                    key={v}
                    type="button"
                    data-testid={`new-widget-kind-${v}`}
                    onClick={() => {
                      setKind(v);
                      setTestedSpec(null);
                    }}
                    className={`rounded-lg px-2 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                      kind === v
                        ? 'bg-zv-primary text-zv-canvas'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
            <p className="text-[10.5px] text-zv-muted leading-snug -mt-1.5" data-testid="new-widget-kind-hint">
              {WIDGET_KIND_HINTS[kind]}
            </p>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-medium text-zv-secondary">
                {t('schedule.modal.prompt')}
              </label>
              <textarea
                rows={3}
                data-testid="new-widget-prompt-input"
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setTestedSpec(null);
                }}
                placeholder={t('schedule.modal.promptPlaceholder')}
                className="rounded-xl border border-zv-line bg-zv-sunken/70 px-3 py-2 text-[12px] text-zv-primary outline-none focus:border-zv-line-strong resize-none transition-colors"
              />
            </div>
          </div>

          {/* Right: Live Preview Stage */}
          <div className="p-5 bg-zv-sunken/45 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between text-[11px] text-zv-muted">
              <span className="font-medium">{t('chat.embed.preview')}</span>
              <button
                type="button"
                data-testid="new-widget-test-btn"
                disabled={testing}
                onClick={() => void handleTest()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-50 cursor-pointer transition-colors"
              >
                <IconPlayerPlay size={11} />
                <span>{t('action.testNow')}</span>
              </button>
            </div>

            <div className="my-auto">
              <TypedWidgetCard spec={previewSpec} updating={testing} />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zv-line-subtle">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-1.5 text-[12px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="button"
                data-testid="new-widget-save-btn"
                onClick={handleConfirm}
                style={{
                  background: 'var(--zv-alias-surface-inverse)',
                  color: 'var(--zv-alias-text-inverse)',
                }}
                className="rounded-lg px-4 py-1.5 text-[12px] font-medium hover:opacity-90 cursor-pointer"
              >
                {t('action.save')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
