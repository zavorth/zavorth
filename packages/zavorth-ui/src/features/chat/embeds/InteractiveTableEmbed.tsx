import React, { useMemo, useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import {
  buildVisualizeTablePrompt,
  compareTableCells,
  serializeTableToCsv,
  serializeTableToMarkdown,
  type TableChartIntentInput,
} from './richEmbedParsers';

export interface InteractiveTableEmbedProps {
  readonly title?: string | undefined;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly alignments?: readonly ('left' | 'center' | 'right' | null)[] | undefined;
  readonly renderCell?: ((cell: string, rowIndex: number, colIndex: number) => React.ReactNode) | undefined;
  readonly renderHeader?: ((header: string, colIndex: number) => React.ReactNode) | undefined;
  readonly onVisualizeAsChart?: ((prompt: string, spec: TableChartIntentInput) => void) | undefined;
}

type SortDirection = 'asc' | 'desc' | null;

function alignmentClass(alignment: 'left' | 'center' | 'right' | null | undefined): string {
  if (alignment === 'center') return 'text-center';
  if (alignment === 'right') return 'text-right';
  return 'text-left';
}

/** Editorial data table with quiet inline sort, optional filter, and unobtrusive CSV/JSON copy. */
export const InteractiveTableEmbed: React.FC<InteractiveTableEmbedProps> = ({
  title,
  headers,
  rows,
  alignments,
  renderCell,
  renderHeader,
  onVisualizeAsChart,
}) => {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);
  const [copiedKind, setCopiedKind] = useState<'csv' | 'json' | 'md' | null>(null);

  const toggleSort = (colIdx: number) => {
    if (sortCol !== colIdx) {
      setSortCol(colIdx);
      setSortDir('asc');
      return;
    }
    if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
      setSortDir(null);
    }
  };

  const processedRows = useMemo(() => {
    const trimmedQuery = query.trim().toLowerCase();
    const indexed = rows.map((cells, originalIndex) => ({ cells, originalIndex }));
    const filtered = trimmedQuery
      ? indexed.filter((entry) =>
          entry.cells.some((cell) => cell.toLowerCase().includes(trimmedQuery)),
        )
      : indexed;

    if (sortCol === null || sortDir === null) {
      return filtered;
    }
    const factor = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const left = a.cells[sortCol] ?? '';
      const right = b.cells[sortCol] ?? '';
      return compareTableCells(left, right) * factor;
    });
  }, [rows, query, sortCol, sortDir]);

  const copyPayload = (kind: 'csv' | 'json' | 'md') => {
    const visibleRows = processedRows.map((entry) => entry.cells);
    const text =
      kind === 'csv'
        ? serializeTableToCsv(headers, visibleRows)
        : kind === 'md'
          ? serializeTableToMarkdown(headers, visibleRows)
          : JSON.stringify(
              visibleRows.map((row) =>
                Object.fromEntries(headers.map((header, idx) => [header, row[idx] ?? ''])),
              ),
              null,
              2,
            );
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedKind(kind);
    setTimeout(() => setCopiedKind(null), 1500);
  };

  const handleVisualize = () => {
    if (!onVisualizeAsChart) return;
    const spec: TableChartIntentInput = {
      title,
      headers,
      rows: processedRows.map((entry) => entry.cells),
    };
    onVisualizeAsChart(buildVisualizeTablePrompt(spec), spec);
  };

  const handleDownloadCsv = () => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const csv = serializeTableToCsv(
      headers,
      processedRows.map((entry) => entry.cells),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(title ?? 'table').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      data-testid="rich-embed-interactive-table"
      className="group/table relative my-4 w-full"
    >
      <div
        className={`mb-1.5 flex items-center justify-between gap-2 text-[11px] transition-opacity ${
          title || query
            ? 'opacity-100'
            : 'opacity-0 group-hover/table:opacity-100 focus-within:opacity-100'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {title && <span className="font-medium text-zv-primary truncate">{title}</span>}
          <span className="text-zv-muted tabular-nums">
            {t('chat.embed.tableRowsCount', {
              shown: processedRows.length,
              total: rows.length,
            })}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {rows.length > 5 && (
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('chat.embed.tableFilterPlaceholder')}
              data-testid="table-embed-filter"
              className="w-32 rounded-md bg-zv-canvas/60 border border-zv-line/60 px-2 py-0.5 text-[11px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
            />
          )}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid="table-embed-copy-csv"
              onClick={() => copyPayload('csv')}
              className="rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {copiedKind === 'csv' ? t('action.copied') : t('chat.embed.tableCopyCsv')}
            </button>
            <button
              type="button"
              data-testid="table-embed-copy-json"
              onClick={() => copyPayload('json')}
              className="rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {copiedKind === 'json' ? t('action.copied') : t('chat.embed.tableCopyJson')}
            </button>
            <button
              type="button"
              data-testid="table-embed-copy-md"
              onClick={() => copyPayload('md')}
              className="rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {copiedKind === 'md' ? t('action.copied') : 'MD'}
            </button>
            {onVisualizeAsChart && rows.length > 0 && (
              <button
                type="button"
                data-testid="table-embed-visualize-chart"
                onClick={handleVisualize}
                title={t('chat.embed.preview')}
                aria-label={t('chat.embed.preview')}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-zv-muted hover:text-zv-accent hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <Icon name="chrome.chart-bar" size={12} />
              </button>
            )}
            <button
              type="button"
              data-testid="table-embed-export-csv"
              onClick={handleDownloadCsv}
              title={t('chat.embed.tableExportCsv')}
              aria-label={t('chat.embed.tableExportCsv')}
              className="rounded p-1 text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <Icon name="chrome.download" size={12} />
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-zv-line/60">
              {headers.map((header, hIdx) => {
                const isSorted = sortCol === hIdx && sortDir !== null;
                return (
                  <th
                    key={hIdx}
                    className={`py-2.5 pr-4 first:pl-0 font-semibold text-zv-primary select-none ${alignmentClass(
                      alignments?.[hIdx],
                    )}`}
                  >
                    <button
                      type="button"
                      data-testid={`table-embed-sort-${hIdx}`}
                      onClick={() => toggleSort(hIdx)}
                      className="inline-flex items-center gap-1 font-semibold text-zv-primary hover:opacity-80 transition-opacity cursor-pointer"
                    >
                      <span>{renderHeader ? renderHeader(header, hIdx) : header}</span>
                      {isSorted && (
                        <span className="text-[10px] font-mono text-zv-accent">
                          {sortDir === 'asc' ? '↑' : '↓'}
                        </span>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {processedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={headers.length}
                  className="py-5 text-center text-[12px] text-zv-muted"
                >
                  {t('chat.embed.tableEmpty')}
                </td>
              </tr>
            ) : (
              processedRows.map(({ cells, originalIndex }) => (
                <tr
                  key={originalIndex}
                  className="border-b border-zv-line-subtle/45 last:border-b-0 hover:bg-zv-hover/25 transition-colors"
                >
                  {cells.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`py-2.5 pr-4 first:pl-0 text-zv-secondary tabular-nums ${alignmentClass(
                        alignments?.[cIdx],
                      )}`}
                    >
                      {renderCell ? renderCell(cell, originalIndex, cIdx) : cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
