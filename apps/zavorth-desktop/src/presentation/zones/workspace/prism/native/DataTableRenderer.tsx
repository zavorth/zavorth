import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconChevronDown, IconChevronUp, IconSearch, IconX } from '@tabler/icons-react';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  asTrimmedString,
  isRecord,
  parseTableColumns,
  parseTableRows,
} from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

const DEFAULT_PAGE_SIZE = 8;

function cellAlignment(align: 'left' | 'center' | 'right'): string {
  if (align === 'right') return 'text-right';
  if (align === 'center') return 'text-center';
  return 'text-left';
}

export const DataTableRenderer: React.FC<NativeRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const rows = useMemo(() => parseTableRows(report.rows), [report.rows]);
  const columns = useMemo(
    () => parseTableColumns(report.columns, rows),
    [report.columns, rows],
  );
  const searchable = report.searchable === true || rows.length > DEFAULT_PAGE_SIZE;
  const pagination = isRecord(report.pagination) ? report.pagination : undefined;
  const pageSize =
    pagination && typeof pagination.pageSize === 'number' && pagination.pageSize > 0
      ? Math.floor(pagination.pageSize)
      : DEFAULT_PAGE_SIZE;

  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortAscending, setSortAscending] = useState(true);
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let list = query
      ? rows.filter((row) =>
          Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(query)),
        )
      : [...rows];

    if (sortKey) {
      list = list.sort((left, right) => {
        const leftValue = left[sortKey];
        const rightValue = right[sortKey];
        if (typeof leftValue === 'number' && typeof rightValue === 'number') {
          return sortAscending ? leftValue - rightValue : rightValue - leftValue;
        }
        const leftText = String(leftValue ?? '').toLowerCase();
        const rightText = String(rightValue ?? '').toLowerCase();
        return sortAscending
          ? leftText.localeCompare(rightText)
          : rightText.localeCompare(leftText);
      });
    }
    return list;
  }, [rows, searchQuery, sortKey, sortAscending]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleSort = (key: string): void => {
    if (sortKey === key) {
      setSortAscending((previous) => !previous);
      return;
    }
    setSortKey(key);
    setSortAscending(true);
  };

  const handleRowClick = (row: Record<string, unknown>): void => {
    setDesktopWidgetState(widget.id, { selectedRow: row });
    const label =
      asTrimmedString(row.name) ??
      asTrimmedString(row.title) ??
      asTrimmedString(row.component) ??
      asTrimmedString(row.id) ??
      `#${rows.indexOf(row) + 1}`;
    onSendIntent(t('prism.widget.intent.rowSelected', { label }));
  };

  return (
    <div className="flex flex-col gap-2 px-4 py-3.5" data-testid="native-prism-data-table">
      <div className="flex items-center justify-between gap-2 pr-8">
        <div className="truncate text-[13px] font-medium text-zv-primary">{widget.title}</div>
        {searchable && (
          <div className="flex items-center gap-1.5 rounded-lg border border-zv-line-subtle/70 bg-transparent px-2 py-1">
            <IconSearch size={11} className="shrink-0 text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="w-24 bg-transparent text-[11.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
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
                <IconX size={11} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead className="border-b border-zv-line/70">
            <tr>
              {columns.map((column) => {
                const isSorted = sortKey === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      isSorted ? (sortAscending ? 'ascending' : 'descending') : 'none'
                    }
                    onClick={() => handleSort(column.key)}
                    className={`cursor-pointer select-none px-3 py-2 font-semibold text-zv-primary transition-colors hover:bg-zv-hover/50 ${cellAlignment(column.align)}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{column.label}</span>
                      {isSorted &&
                        (sortAscending ? (
                          <IconChevronUp size={11} className="text-zv-primary" />
                        ) : (
                          <IconChevronDown size={11} className="text-zv-primary" />
                        ))}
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
              visibleRows.map((row, rowIndex) => (
                <tr
                  key={
                    typeof row.id === 'string' || typeof row.id === 'number'
                      ? String(row.id)
                      : rowIndex
                  }
                  onClick={() => handleRowClick(row)}
                  className="cursor-pointer border-b border-zv-line-subtle/60 transition-colors last:border-b-0 hover:bg-zv-hover/60"
                >
                  {columns.map((column) => {
                    const value = row[column.key];
                    const alignment = cellAlignment(column.align);
                    if (column.format === 'badge') {
                      return (
                        <td key={column.key} className={`px-3 py-2 ${alignment}`}>
                          <span className="inline-block rounded-full border border-zv-line-subtle bg-zv-overlay px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zv-secondary">
                            {String(value ?? '')}
                          </span>
                        </td>
                      );
                    }
                    return (
                      <td
                        key={column.key}
                        className={`px-3 py-2 text-zv-secondary ${
                          column.format === 'number' ? 'font-mono text-zv-primary' : ''
                        } ${alignment}`}
                      >
                        {String(value ?? '')}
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
              onClick={() => setPage((previous) => Math.max(1, previous - 1))}
              className="cursor-pointer rounded-lg border border-zv-line-subtle bg-zv-overlay px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover disabled:cursor-default disabled:opacity-40"
            >
              {t('action.back')}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((previous) => Math.min(totalPages, previous + 1))}
              className="cursor-pointer rounded-lg border border-zv-line-subtle bg-zv-overlay px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover disabled:cursor-default disabled:opacity-40"
            >
              {t('action.forward')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
