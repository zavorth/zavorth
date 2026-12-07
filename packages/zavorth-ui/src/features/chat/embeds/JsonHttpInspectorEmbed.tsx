import React, { useMemo, useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import type { HttpInspectorSpec } from './richEmbedParsers';

const MAX_INSPECTOR_DEPTH = 12;
const MAX_VISIBLE_ENTRIES = 120;

interface InspectorNodeProps {
  readonly label?: string | undefined;
  readonly path: string;
  readonly value: unknown;
  readonly depth: number;
  readonly filterQuery: string;
  readonly onCopyPath: (path: string) => void;
}

function matchesFilter(label: string | undefined, value: unknown, query: string): boolean {
  if (!query) return true;
  if (label && label.toLowerCase().includes(query)) return true;
  if (value === null || typeof value !== 'object') {
    return String(value).toLowerCase().includes(query);
  }
  try {
    return JSON.stringify(value).toLowerCase().includes(query);
  } catch {
    return false;
  }
}

const InspectorTreeNode: React.FC<InspectorNodeProps> = ({
  label,
  path,
  value,
  depth,
  filterQuery,
  onCopyPath,
}) => {
  const [open, setOpen] = useState(depth < 2 || filterQuery.length > 0);

  if (!matchesFilter(label, value, filterQuery)) {
    return null;
  }

  const isObject = typeof value === 'object' && value !== null;
  const isArray = Array.isArray(value);

  if (!isObject || depth >= MAX_INSPECTOR_DEPTH) {
    const primitiveClass =
      typeof value === 'string'
        ? 'text-zv-success'
        : typeof value === 'number'
          ? 'text-zv-accent'
          : typeof value === 'boolean'
            ? 'text-zv-primary font-medium'
            : 'text-zv-muted';
    const rendered =
      typeof value === 'string'
        ? `"${value}"`
        : isObject
          ? '[Max Depth]'
          : String(value);

    return (
      <div className="group/node flex items-baseline justify-between gap-2 py-0.5 font-mono text-[11.5px] leading-[20px] hover:bg-zv-hover/35 rounded px-1.5">
        <div className="min-w-0 flex items-baseline gap-1.5">
          {label !== undefined && (
            <span className="text-zv-muted shrink-0">{label}:</span>
          )}
          <span className={`${primitiveClass} break-all`}>{rendered}</span>
        </div>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={path}
          aria-label={path}
          className="opacity-0 group-hover/node:opacity-100 p-0.5 text-zv-muted hover:text-zv-primary transition-opacity cursor-pointer shrink-0"
        >
          <Icon name="chrome.copy" size={11} />
        </button>
      </div>
    );
  }

  const rawEntries = isArray
    ? value.map((item, idx): readonly [string, unknown, string] => [
        String(idx),
        item,
        `${path}[${idx}]`,
      ])
    : Object.entries(value as Record<string, unknown>).map(
        ([k, v]): readonly [string, unknown, string] => [k, v, `${path}.${k}`],
      );
  const visibleEntries = rawEntries.slice(0, MAX_VISIBLE_ENTRIES);
  const omittedCount = rawEntries.length - visibleEntries.length;

  return (
    <div className="font-mono text-[11.5px] leading-[20px]">
      <div className="group/node flex items-center justify-between gap-2 px-1.5 rounded hover:bg-zv-hover/35">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 py-0.5 text-left text-zv-muted hover:text-zv-primary cursor-pointer"
        >
          <Icon name={open ? 'chrome.chevron-down' : 'chrome.chevron-right'} size={11} />
          {label !== undefined && (
            <span className="text-zv-secondary">{label}:</span>
          )}
          <span>{isArray ? '[' : '{'}</span>
          {!open && (
            <span className="text-[10.5px] text-zv-muted">
              {rawEntries.length} {isArray ? ']' : '}'}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          title={path}
          aria-label={path}
          className="opacity-0 group-hover/node:opacity-100 p-0.5 text-zv-muted hover:text-zv-primary transition-opacity cursor-pointer shrink-0"
        >
          <Icon name="chrome.copy" size={11} />
        </button>
      </div>

      {open && (
        <div className="pl-3.5 border-l border-zv-line/40 ml-2.5">
          {visibleEntries.map(([childKey, childVal, childPath]) => (
            <InspectorTreeNode
              key={childPath}
              label={childKey}
              path={childPath}
              value={childVal}
              depth={depth + 1}
              filterQuery={filterQuery}
              onCopyPath={onCopyPath}
            />
          ))}
          {omittedCount > 0 && (
            <div className="text-[10.5px] text-zv-muted py-0.5">
              … +{omittedCount} more
            </div>
          )}
          <div className="text-zv-muted/70 py-0.5">{isArray ? ']' : '}'}</div>
        </div>
      )}
    </div>
  );
};

export interface JsonHttpInspectorEmbedProps {
  readonly spec: HttpInspectorSpec;
}

/** Clean structured JSON & HTTP inspector with quiet tabs and hover JSONPath copy. */
export const JsonHttpInspectorEmbed: React.FC<JsonHttpInspectorEmbedProps> = ({ spec }) => {
  const t = useTranslator();
  const [tab, setTab] = useState<'body' | 'headers'>('body');
  const [filter, setFilter] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const normalizedFilter = useMemo(() => filter.trim().toLowerCase(), [filter]);
  const hasHeaders = Boolean(spec.headers && Object.keys(spec.headers).length > 0);
  const statusTone =
    spec.status === undefined
      ? 'text-zv-secondary'
      : spec.status >= 200 && spec.status < 300
        ? 'text-zv-success'
        : 'text-zv-danger';

  const handleCopyPath = (path: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(path);
    }
    setCopiedPath(path);
    setTimeout(() => setCopiedPath(null), 1500);
  };

  return (
    <div
      data-testid="rich-embed-http-inspector"
      className="my-3 rounded-2xl border border-zv-line/60 bg-zv-code/85 overflow-hidden"
    >
      <div className="px-3.5 py-2 border-b border-zv-line/45 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 font-mono">
          {spec.method && (
            <span className="text-zv-accent font-semibold">{spec.method}</span>
          )}
          {spec.status !== undefined && (
            <span className={`font-semibold tabular-nums ${statusTone}`}>{spec.status}</span>
          )}
          <span className="text-zv-primary/90 truncate">
            {spec.url ?? t('chat.embed.httpTitle')}
          </span>
          {spec.durationMs !== undefined && (
            <span className="text-[10.5px] text-zv-muted tabular-nums shrink-0">
              {spec.durationMs}ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {copiedPath && (
            <span className="text-[10.5px] font-mono text-zv-success">
              {copiedPath}
            </span>
          )}
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('chat.embed.httpFilterPlaceholder')}
            data-testid="http-inspector-filter"
            className="w-32 rounded-md bg-zv-canvas/60 border border-zv-line/60 px-2 py-0.5 text-[11px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
          />
          {hasHeaders && (
            <div className="inline-flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setTab('body')}
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  tab === 'body' ? 'text-zv-primary font-medium bg-zv-hover/70' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.httpBody')}
              </button>
              <button
                type="button"
                onClick={() => setTab('headers')}
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  tab === 'headers' ? 'text-zv-primary font-medium bg-zv-hover/70' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.httpHeaders')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="p-3 max-h-[320px] overflow-auto">
        {tab === 'headers' && spec.headers ? (
          <div className="space-y-1 font-mono text-[11.5px]">
            {Object.entries(spec.headers).map(([key, val]) => (
              <div key={key} className="flex items-baseline gap-2">
                <span className="text-zv-muted shrink-0">{key}:</span>
                <span className="text-zv-code-plain break-all">{val}</span>
              </div>
            ))}
          </div>
        ) : (
          <InspectorTreeNode
            path="$"
            value={spec.body}
            depth={0}
            filterQuery={normalizedFilter}
            onCopyPath={handleCopyPath}
          />
        )}
      </div>
    </div>
  );
};
