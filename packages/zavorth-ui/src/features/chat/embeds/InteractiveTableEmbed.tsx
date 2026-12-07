import React, { useMemo, useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import { compareTableCells, serializeTableToCsv } from './richEmbedParsers';

export interface InteractiveTableEmbedProps {
  readonly title?: string | undefined;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly alignments?: readonly ('left' | 'center' | 'right' | null)[] | undefined;
  readonly renderCell?: ((cell: string, rowIndex: number, colIndex: number) => React.ReactNode) | undefined;
  readonly renderHeader?: ((header: string, colIndex: number) => React.ReactNode) | undefined;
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
}) => {
  const t = useTranslator();
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);
  const [copiedKind, setCopiedKind] = useState<'csv' | 'json' | null>(null);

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

  const copyPayload = (kind: 'csv' | 'json') => {
    const visibleRows = processedRows.map((entry) => entry.cells);
    const text =
      kind === 'csv'
        ? serializeTableToCsv(headers, visibleRows)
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
      className="group/table my-3 rounded-2xl border border-zv-line/60 bg-zv-surface/25 overflow-hidden"
    >
      <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] border-b border-zv-line/40">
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
          {rows.length > 3 && (
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('chat.embed.tableFilterPlaceholder')}
              data-testid="table-embed-filter"
              className="w-32 rounded-md bg-zv-canvas/60 border border-zv-line/60 px-2 py-0.5 text-[11px] text-zv-primary outline-none focus:border-zv-accent transition-colors"
            />
          )}
          <div className="flex items-center gap-0.5 opacity-70 group-hover/table:opacity-100 transition-opacity">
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
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-zv-line/50">
              {headers.map((header, hIdx) => {
                const isSorted = sortCol === hIdx && sortDir !== null;
                return (
                  <th
                    key={hIdx}
                    className={`px-3.5 py-2 font-medium text-zv-muted select-none ${alignmentClass(
                      alignments?.[hIdx],
                    )}`}
                  >
                    <button
                      type="button"
                      data-testid={`table-embed-sort-${hIdx}`}
                      onClick={() => toggleSort(hIdx)}
                      className="inline-flex items-center gap-1 font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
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
                  className="px-3.5 py-5 text-center text-[12px] text-zv-muted"
                >
                  {t('chat.embed.tableEmpty')}
                </td>
              </tr>
            ) : (
              processedRows.map(({ cells, originalIndex }) => (
                <tr
                  key={originalIndex}
                  className="border-b border-zv-line-subtle/45 last:border-b-0 hover:bg-zv-hover/30 transition-colors"
                >
                  {cells.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3.5 py-2 text-zv-primary/90 tabular-nums ${alignmentClass(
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
