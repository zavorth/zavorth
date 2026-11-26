import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconMapPin,
  IconMinus,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';

const NATIVE_PRISM_TEMPLATES = new Set<string>([
  'interactive-choice',
  'single-choice',
  'multi-choice',
  'metric-card',
  'data-table',
  'timeline-view',
  'interactive-form',
  'chart-view',
  'streaming-chart',
  'map-view',
]);

export function isNativePrismTemplate(template?: string): boolean {
  if (!template) return false;
  return NATIVE_PRISM_TEMPLATES.has(template);
}

export interface NativePrismWidgetProps {
  readonly widget: DesktopWidgetSpec;
  readonly onIntent?: (prompt: string) => void;
}

interface ChoiceOption {
  readonly id: string;
  readonly title: string;
  readonly sub?: string;
}

interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly format?: string;
  readonly align?: 'left' | 'center' | 'right';
}

interface TimelineItem {
  readonly id: string;
  readonly title: string;
  readonly status?: string;
  readonly timestamp?: string;
  readonly description?: string;
  readonly actor?: string;
}

interface ChartDatum {
  readonly label: string;
  readonly value: number;
}

interface FormField {
  readonly name: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly type?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function parseChoiceOptions(raw: unknown): ChoiceOption[] {
  if (!Array.isArray(raw)) return [];
  const parsed: ChoiceOption[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (isRecord(item) && typeof item.title === 'string') {
      const id = typeof item.id === 'string' && item.id.trim() ? item.id : String(i + 1);
      const sub = typeof item.sub === 'string' ? item.sub : undefined;
      parsed.push({ id, title: item.title, sub });
    }
  }
  return parsed;
}

function parseTableColumns(rawColumns: unknown, rows: readonly Record<string, unknown>[]): TableColumn[] {
  if (Array.isArray(rawColumns) && rawColumns.length > 0) {
    const parsed: TableColumn[] = [];
    for (const col of rawColumns) {
      if (isRecord(col) && typeof col.key === 'string') {
        const align =
          col.align === 'center' || col.align === 'right' || col.align === 'left'
            ? col.align
            : 'left';
        parsed.push({
          key: col.key,
          label: typeof col.label === 'string' ? col.label : col.key,
          format: typeof col.format === 'string' ? col.format : undefined,
          align,
        });
      }
    }
    if (parsed.length > 0) return parsed;
  }

  if (rows.length > 0) {
    return Object.keys(rows[0]).map((key) => ({
      key,
      label: key,
      align: 'left',
    }));
  }

  return [];
}

function parseTableRows(rawRows: unknown): Record<string, unknown>[] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows.filter(isRecord);
}

function parseTimelineItems(rawItems: unknown): TimelineItem[] {
  if (!Array.isArray(rawItems)) return [];
  const parsed: TimelineItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i];
    if (isRecord(item) && typeof item.title === 'string') {
      parsed.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id : `step-${i + 1}`,
        title: item.title,
        status: typeof item.status === 'string' ? item.status : undefined,
        timestamp: typeof item.timestamp === 'string' ? item.timestamp : undefined,
        description: typeof item.description === 'string' ? item.description : undefined,
        actor: typeof item.actor === 'string' ? item.actor : undefined,
      });
    }
  }
  return parsed;
}

function parseChartData(report: Record<string, unknown>): ChartDatum[] {
  const candidates = report.data ?? report.series ?? report.bars ?? report.points;
  if (Array.isArray(candidates) && candidates.length > 0) {
    const parsed: ChartDatum[] = [];
    const labels = toStringArray(report.labels);
    for (let i = 0; i < candidates.length; i += 1) {
      const entry = candidates[i];
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        parsed.push({ label: labels[i] ?? String(i + 1), value: entry });
      } else if (isRecord(entry) && typeof entry.value === 'number' && Number.isFinite(entry.value)) {
        const label =
          typeof entry.label === 'string'
            ? entry.label
            : typeof entry.name === 'string'
              ? entry.name
              : labels[i] ?? String(i + 1);
        parsed.push({ label, value: entry.value });
      }
    }
    if (parsed.length > 0) return parsed;
  }

  return [
    { label: '1', value: 40 },
    { label: '2', value: 65 },
    { label: '3', value: 85 },
    { label: '4', value: 55 },
    { label: '5', value: 95 },
  ];
}

function parseFormFields(rawFields: unknown): FormField[] {
  if (!Array.isArray(rawFields)) return [];
  const parsed: FormField[] = [];
  for (let i = 0; i < rawFields.length; i += 1) {
    const field = rawFields[i];
    if (isRecord(field) && typeof field.name === 'string' && field.name.trim()) {
      parsed.push({
        name: field.name.trim(),
        label: typeof field.label === 'string' ? field.label : undefined,
        placeholder: typeof field.placeholder === 'string' ? field.placeholder : undefined,
        type: typeof field.type === 'string' ? field.type : 'text',
      });
    }
  }
  return parsed;
}

interface ChoiceRendererProps {
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
}

const ChoiceRenderer: React.FC<ChoiceRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const question =
    typeof report.question === 'string' && report.question.trim() ? report.question : widget.title;
  const description = typeof report.description === 'string' ? report.description : undefined;
  const options = useMemo(() => parseChoiceOptions(report.options), [report.options]);
  const isMulti = widget.template !== 'single-choice' && report.multiSelect !== false;

  const stateSelected = toStringArray(isRecord(widget.state) ? widget.state.selected : undefined);
  const defaultSelected = toStringArray(report.defaultSelected);

  const [selected, setSelected] = useState<string[]>(() =>
    stateSelected.length > 0 ? stateSelected : defaultSelected,
  );

  useEffect(() => {
    if (isRecord(widget.state) && Array.isArray(widget.state.selected)) {
      setSelected(toStringArray(widget.state.selected));
    }
  }, [widget.state]);

  const handleToggleOption = (optionId: string) => {
    const next = isMulti
      ? selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : [...selected, optionId]
      : [optionId];
    setSelected(next);
    setDesktopWidgetState(widget.id, { selected: next });
  };

  const handleDone = () => {
    onSendIntent(
      selected.length > 0 ? `Confirmed choice: ${selected.join(', ')}` : 'Confirmed choice',
    );
  };

  const handleSkip = () => {
    onSendIntent('Skipped options confirmation');
  };

  return (
    <div className="flex flex-col gap-2.5 p-4 text-zv-primary">
      <div className="pr-24">
        <div className="text-[14px] font-semibold tracking-tight text-zv-primary">{question}</div>
        {description && <div className="mt-0.5 text-[12px] text-zv-muted">{description}</div>}
      </div>

      {options.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {options.map((opt, idx) => {
            const isSelected = selected.includes(opt.id);
            const badgeText = opt.id.length > 0 && opt.id.length <= 2 ? opt.id : String(idx + 1);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleToggleOption(opt.id)}
                className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-zv-line bg-zv-overlay/85 text-zv-primary'
                    : 'border-zv-line-subtle/60 bg-transparent text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
                }`}
              >
                <span
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold transition-colors ${
                    isSelected
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'border border-zv-line-subtle bg-zv-sunken text-zv-muted'
                  }`}
                >
                  {badgeText}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-snug text-zv-primary">
                    {opt.title}
                  </span>
                  {opt.sub && (
                    <span className="mt-0.5 block text-[11px] leading-snug text-zv-muted">
                      {opt.sub}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-zv-line-subtle/70 pt-2.5">
        <button
          type="button"
          onClick={handleSkip}
          className="rounded-full px-3 py-1 text-[12px] font-medium text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
        >
          {t('team.skip')}
        </button>
        <button
          type="button"
          onClick={handleDone}
          className="rounded-full bg-zv-primary px-4 py-1 text-[12px] font-semibold text-zv-canvas transition-opacity hover:opacity-90 cursor-pointer"
        >
          {t('action.done')}
        </button>
      </div>
    </div>
  );
};

const MetricCardRenderer: React.FC<{ readonly widget: DesktopWidgetSpec }> = ({ widget }) => {
  const report = isRecord(widget.report) ? widget.report : {};
  const rawValue = report.value ?? report.metric;
  const value =
    typeof rawValue === 'string' || typeof rawValue === 'number' ? String(rawValue) : '—';
  const label =
    typeof report.label === 'string'
      ? report.label
      : typeof report.subtitle === 'string'
        ? report.subtitle
        : undefined;
  const delta = typeof report.delta === 'string' ? report.delta : undefined;
  const trend = typeof report.trend === 'string' ? report.trend.toLowerCase() : undefined;

  const isDown = trend === 'down' || (delta ? delta.trim().startsWith('-') : false);
  const isFlat = trend === 'flat';

  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-6 text-center">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
        {widget.title}
      </div>
      <div className="font-mono text-3xl font-bold tracking-tight text-zv-primary">{value}</div>
      {delta && (
        <div className="inline-flex items-center gap-1 rounded-full border border-zv-line-subtle bg-zv-overlay px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary">
          {isFlat ? (
            <IconMinus size={12} className="text-zv-muted" />
          ) : isDown ? (
            <IconArrowDownRight size={12} className="text-zv-warning" />
          ) : (
            <IconArrowUpRight size={12} className="text-zv-success" />
          )}
          <span>{delta}</span>
        </div>
      )}
      {label && <div className="text-[12px] text-zv-muted">{label}</div>}
    </div>
  );
};

const DataTableRenderer: React.FC<ChoiceRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const rows = useMemo(() => parseTableRows(report.rows), [report.rows]);
  const columns = useMemo(
    () => parseTableColumns(report.columns, rows),
    [report.columns, rows],
  );
  const searchable = report.searchable !== false;
  const paginationConfig = isRecord(report.pagination) ? report.pagination : undefined;
  const pageSize =
    paginationConfig && typeof paginationConfig.pageSize === 'number' && paginationConfig.pageSize > 0
      ? Math.floor(paginationConfig.pageSize)
      : 6;

  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let list = query
      ? rows.filter((row) =>
          Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(query)),
        )
      : [...rows];

    if (sortKey) {
      list = list.sort((a, b) => {
        const vA = a[sortKey];
        const vB = b[sortKey];
        if (typeof vA === 'number' && typeof vB === 'number') {
          return sortAsc ? vA - vB : vB - vA;
        }
        const sA = String(vA ?? '').toLowerCase();
        const sB = String(vB ?? '').toLowerCase();
        return sortAsc ? sA.localeCompare(sB) : sB.localeCompare(sA);
      });
    }
    return list;
  }, [rows, searchQuery, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const handleRowClick = (row: Record<string, unknown>) => {
    setDesktopWidgetState(widget.id, { selectedRow: row });
    const label = row.name ?? row.title ?? row.component ?? row.id ?? 'record';
    onSendIntent(`Selected item: ${String(label)}`);
  };

  return (
    <div className="flex flex-col gap-2.5 p-4">
      <div className="flex items-center justify-between gap-2 pr-20">
        <div className="truncate text-[13px] font-semibold text-zv-primary">{widget.title}</div>
        {searchable && (
          <div className="flex items-center gap-1.5 rounded-lg border border-zv-line-subtle bg-zv-sunken/70 px-2.5 py-1">
            <IconSearch size={12} className="shrink-0 text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="w-32 bg-transparent text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t('action.clearSearch')}
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                className="text-zv-muted hover:text-zv-primary cursor-pointer"
              >
                <IconX size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-zv-line-subtle bg-zv-sunken/40">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead className="border-b border-zv-line-subtle bg-zv-overlay/60">
            <tr>
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const alignClass =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';
                return (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key)}
                    className={`cursor-pointer select-none px-3 py-2 font-semibold text-zv-primary transition-colors hover:bg-zv-hover/50 ${alignClass}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{col.label}</span>
                      {isSorted &&
                        (sortAsc ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />)}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, columns.length)}
                  className="px-3 py-6 text-center text-[12px] text-zv-muted"
                >
                  {t('common.empty')}
                </td>
              </tr>
            ) : (
              visibleRows.map((row, rowIdx) => (
                <tr
                  key={typeof row.id === 'string' || typeof row.id === 'number' ? String(row.id) : rowIdx}
                  onClick={() => handleRowClick(row)}
                  className="border-b border-zv-line-subtle/60 last:border-b-0 transition-colors hover:bg-zv-hover/60 cursor-pointer"
                >
                  {columns.map((col) => {
                    const val = row[col.key];
                    const alignClass =
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left';

                    if (col.format === 'badge') {
                      return (
                        <td key={col.key} className={`px-3 py-2 ${alignClass}`}>
                          <span className="inline-block rounded-full border border-zv-line-subtle bg-zv-overlay px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zv-secondary">
                            {String(val ?? '')}
                          </span>
                        </td>
                      );
                    }

                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-2 text-zv-secondary ${
                          col.format === 'number' ? 'font-mono text-zv-primary' : ''
                        } ${alignClass}`}
                      >
                        {String(val ?? '')}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-0.5 text-[11px] text-zv-muted">
          <span className="font-mono">
            {safePage} / {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-zv-line-subtle bg-zv-overlay px-2.5 py-1 text-[11px] font-medium text-zv-primary disabled:opacity-40 hover:bg-zv-hover cursor-pointer disabled:cursor-default"
            >
              {t('action.back')}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-zv-line-subtle bg-zv-overlay px-2.5 py-1 text-[11px] font-medium text-zv-primary disabled:opacity-40 hover:bg-zv-hover cursor-pointer disabled:cursor-default"
            >
              {t('action.forward')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const TimelineRenderer: React.FC<ChoiceRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const items = useMemo(() => parseTimelineItems(report.items), [report.items]);

  const handleSelectItem = (item: TimelineItem) => {
    setDesktopWidgetState(widget.id, { activeMilestone: item.id });
    onSendIntent(`Inspecting milestone: ${item.title}`);
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>

      {items.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">{t('common.empty')}</div>
      ) : (
        <div className="flex flex-col">
          {items.map((item, idx) => {
            const isLast = idx === items.length - 1;
            const status = (item.status ?? 'pending').toLowerCase();
            const isCompleted = status === 'completed' || status === 'done';
            const isInProgress = status === 'in_progress' || status === 'active';
            const isFailed = status === 'failed' || status === 'error';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectItem(item)}
                className="group flex min-h-11 gap-3 text-left cursor-pointer"
              >
                <div className="flex w-5 shrink-0 flex-col items-center">
                  <span
                    className={`mt-0.5 flex size-4 items-center justify-center rounded-full text-[9px] font-bold transition-colors ${
                      isCompleted
                        ? 'bg-zv-primary text-zv-canvas'
                        : isInProgress
                          ? 'border-2 border-zv-primary bg-zv-overlay text-zv-primary'
                          : isFailed
                            ? 'border border-zv-line bg-zv-sunken text-zv-warning'
                            : 'border border-zv-line-subtle bg-zv-sunken text-zv-muted'
                    }`}
                  >
                    {isCompleted ? (
                      <IconCheck size={10} stroke={2.5} />
                    ) : isFailed ? (
                      <IconX size={10} stroke={2.5} />
                    ) : isInProgress ? (
                      <span className="size-1.5 rounded-full bg-zv-primary" />
                    ) : null}
                  </span>
                  {!isLast && (
                    <span
                      className={`my-1 w-px flex-1 ${
                        isCompleted ? 'bg-zv-primary/50' : 'bg-zv-line-subtle'
                      }`}
                    />
                  )}
                </div>

                <div className={`min-w-0 flex-1 ${isLast ? 'pb-0' : 'pb-3.5'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-zv-primary group-hover:underline">
                      {item.title}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {item.actor && (
                        <span className="rounded bg-zv-overlay px-1.5 py-0.5 text-[10px] font-semibold text-zv-secondary border border-zv-line-subtle">
                          {item.actor}
                        </span>
                      )}
                      {item.timestamp && (
                        <span className="font-mono text-[11px] text-zv-muted">
                          {item.timestamp}
                        </span>
                      )}
                    </span>
                  </div>
                  {item.description && (
                    <div className="mt-0.5 text-[12px] text-zv-muted">{item.description}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const InteractiveFormRenderer: React.FC<ChoiceRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const fields = useMemo(() => parseFormFields(report.fields), [report.fields]);
  const singlePlaceholder =
    typeof report.placeholder === 'string' && report.placeholder.trim()
      ? report.placeholder
      : t('composer.clarify.customPlaceholder');

  const [values, setValues] = useState<Record<string, string>>({});

  const effectiveFields: FormField[] =
    fields.length > 0 ? fields : [{ name: 'input', placeholder: singlePlaceholder, type: 'text' }];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entries = effectiveFields
      .map((f) => ({ name: f.name, value: (values[f.name] ?? '').trim() }))
      .filter((item) => item.value.length > 0);
    if (entries.length === 0) return;

    setDesktopWidgetState(widget.id, { submitted: values });
    if (entries.length === 1 && effectiveFields.length === 1) {
      onSendIntent(entries[0].value);
    } else {
      onSendIntent(entries.map((item) => `${item.name}: ${item.value}`).join(', '));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
      <div className="pr-24 text-[13px] font-semibold text-zv-primary">{widget.title}</div>

      <div className="flex flex-col gap-2">
        {effectiveFields.map((field) => (
          <div key={field.name} className="flex flex-col gap-1">
            {field.label && (
              <label className="text-[11px] font-medium text-zv-secondary">{field.label}</label>
            )}
            <input
              type={field.type ?? 'text'}
              value={values[field.name] ?? ''}
              onChange={(e) =>
                setValues((prev) => ({
                  ...prev,
                  [field.name]: e.target.value,
                }))
              }
              placeholder={field.placeholder ?? singlePlaceholder}
              className="w-full rounded-xl border border-zv-line-subtle bg-zv-sunken/70 px-3 py-2 text-[13px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line focus:outline-none"
            />
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="rounded-full bg-zv-primary px-4 py-1.5 text-[12px] font-semibold text-zv-canvas transition-opacity hover:opacity-90 cursor-pointer"
        >
          {t('composer.clarify.submit')}
        </button>
      </div>
    </form>
  );
};

const ChartViewRenderer: React.FC<{ readonly widget: DesktopWidgetSpec }> = ({ widget }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const data = useMemo(() => parseChartData(report), [report]);
  const maxVal = useMemo(() => Math.max(1, ...data.map((d) => d.value)), [data]);

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2 pr-24">
        <div className="truncate text-[13px] font-semibold text-zv-primary">{widget.title}</div>
        <span className="rounded-full border border-zv-line-subtle bg-zv-overlay px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zv-secondary">
          {t('common.active')}
        </span>
      </div>

      <div className="flex h-36 items-end gap-2 border-b border-zv-line-subtle px-1 pt-4 pb-1">
        {data.map((bar, idx) => {
          const heightPct = Math.max(6, Math.round((bar.value / maxVal) * 100));
          return (
            <div key={`${bar.label}-${idx}`} className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="font-mono text-[10px] text-zv-muted opacity-0 transition-opacity group-hover:opacity-100">
                {bar.value}
              </span>
              <div
                style={{ height: `${heightPct}%` }}
                title={`${bar.label}: ${bar.value}`}
                className="w-full rounded-t-md bg-zv-primary/80 transition-all group-hover:bg-zv-primary"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        {data.map((bar, idx) => (
          <span
            key={`${bar.label}-lbl-${idx}`}
            className="flex-1 truncate text-center text-[11px] text-zv-muted"
          >
            {bar.label}
          </span>
        ))}
      </div>
    </div>
  );
};

interface MapMarkerItem {
  readonly id: string;
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  readonly description?: string;
}

function repairMapReport(report: Record<string, unknown>): {
  readonly region: string;
  readonly markers: readonly MapMarkerItem[];
} {
  const region =
    typeof report.region === 'string' && report.region.trim()
      ? report.region.trim()
      : typeof report.location === 'string' && report.location.trim()
        ? report.location.trim()
        : '';

  const rawList = Array.isArray(report.markers)
    ? report.markers
    : Array.isArray(report.locations)
      ? report.locations
      : Array.isArray(report.points)
        ? report.points
        : [];

  const markers: MapMarkerItem[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const label =
      typeof r.label === 'string' && r.label.trim()
        ? r.label.trim()
        : typeof r.title === 'string' && r.title.trim()
          ? r.title.trim()
          : typeof r.name === 'string' && r.name.trim()
            ? r.name.trim()
            : `Pin ${i + 1}`;
    const lat = typeof r.lat === 'number' ? r.lat : typeof r.latitude === 'number' ? r.latitude : 0;
    const lng = typeof r.lng === 'number' ? r.lng : typeof r.longitude === 'number' ? r.longitude : 0;
    const description =
      typeof r.description === 'string' && r.description.trim()
        ? r.description.trim()
        : typeof r.detail === 'string' && r.detail.trim()
          ? r.detail.trim()
          : undefined;
    markers.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `pin-${i + 1}`,
      label,
      lat,
      lng,
      ...(description ? { description } : {}),
    });
  }
  return { region, markers };
}

const MapViewRenderer: React.FC<{
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
}> = ({ widget, onSendIntent }) => {
  const report = (widget.report ?? {}) as Record<string, unknown>;
  const { region, markers } = useMemo(() => repairMapReport(report), [report]);
  const initialId =
    typeof widget.state?.selectedMarkerId === 'string'
      ? widget.state.selectedMarkerId
      : markers[0]?.id ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(initialId);

  const selectedMarker = markers.find((m) => m.id === selectedId) ?? markers[0] ?? null;

  const handleSelect = (marker: MapMarkerItem) => {
    setSelectedId(marker.id);
    setDesktopWidgetState(widget.id, { selectedMarkerId: marker.id });
    onSendIntent(`${marker.label} (${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)})`);
  };

  return (
    <div className="flex flex-col gap-3" data-testid="native-prism-map-view">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-[13.5px] font-semibold text-zv-primary truncate">{widget.title}</h4>
          {region && <p className="text-[11.5px] text-zv-muted truncate">{region}</p>}
        </div>
        <span className="px-2 py-0.5 rounded-full bg-zv-sunken border border-zv-line text-[11px] text-zv-secondary shrink-0">
          {markers.length}
        </span>
      </div>

      {markers.length > 0 && (
        <div className="grid grid-cols-1 gap-1.5">
          {markers.map((marker) => {
            const isSelected = selectedMarker?.id === marker.id;
            return (
              <button
                key={marker.id}
                type="button"
                onClick={() => handleSelect(marker)}
                className={`w-full text-left px-3 py-2 rounded-xl border transition-colors flex items-start gap-2.5 cursor-pointer ${
                  isSelected
                    ? 'bg-zv-overlay border-zv-primary/40 text-zv-primary'
                    : 'bg-zv-sunken/50 border-zv-line/60 hover:bg-zv-hover text-zv-secondary'
                }`}
                data-testid={`map-marker-${marker.id}`}
              >
                <IconMapPin
                  size={14}
                  className={`mt-0.5 shrink-0 ${isSelected ? 'text-zv-primary' : 'text-zv-muted'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium truncate">{marker.label}</span>
                    <span className="text-[11px] font-mono text-zv-muted shrink-0">
                      {marker.lat.toFixed(3)}, {marker.lng.toFixed(3)}
                    </span>
                  </div>
                  {marker.description && (
                    <p className="text-[11.5px] text-zv-muted mt-0.5 line-clamp-2">
                      {marker.description}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const NativePrismWidget: React.FC<NativePrismWidgetProps> = ({ widget, onIntent }) => {
  const sendIntent = useCallback(
    (prompt: string) => {
      if (onIntent) {
        onIntent(prompt);
      } else {
        window.dispatchEvent(new CustomEvent('zavorth:composer:prompt', { detail: prompt }));
      }
    },
    [onIntent],
  );

  switch (widget.template) {
    case 'interactive-choice':
    case 'single-choice':
    case 'multi-choice':
      return <ChoiceRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'metric-card':
      return <MetricCardRenderer widget={widget} />;
    case 'data-table':
      return <DataTableRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'timeline-view':
      return <TimelineRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'interactive-form':
      return <InteractiveFormRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'chart-view':
    case 'streaming-chart':
      return <ChartViewRenderer widget={widget} />;
    case 'map-view':
      return <MapViewRenderer widget={widget} onSendIntent={sendIntent} />;
    default:
      return null;
  }
};
