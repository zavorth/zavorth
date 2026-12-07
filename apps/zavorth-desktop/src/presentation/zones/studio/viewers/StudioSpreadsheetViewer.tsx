import React, { useEffect, useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconTable,
  IconSearch,
  IconDownload,
  IconArrowUp,
  IconArrowDown,
  IconAlertCircle,
} from '@tabler/icons-react';
import {
  parseCsvRows,
  parseOdsBinary,
  parseXlsxBinary,
  type ParsedSpreadsheetSheet,
} from '@/core/studio/ooxmlParser';

export interface StudioSpreadsheetViewerProps {
  readonly fileName: string;
  readonly content?: string | undefined;
  readonly binaryData?: Uint8Array | undefined;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export const StudioSpreadsheetViewer: React.FC<StudioSpreadsheetViewerProps> = ({
  fileName,
  content = '',
  binaryData,
}) => {
  const t = useTranslator();
  const [sheets, setSheets] = useState<readonly ParsedSpreadsheetSheet[]>([]);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setErrorMessage(null);
    setActiveSheetIndex(0);
    setSortCol(null);

    const lower = fileName.toLowerCase();
    const isXlsx = lower.endsWith('.xlsx');
    const isOds = lower.endsWith('.ods');
    if ((isXlsx || isOds) && binaryData && binaryData.length > 0) {
      const parser = isOds ? parseOdsBinary(binaryData) : parseXlsxBinary(binaryData);
      void parser
        .then((workbook) => {
          if (!cancelled) setSheets(workbook.sheets);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setSheets([]);
            setErrorMessage(err instanceof Error ? err.message : 'Unable to parse spreadsheet workbook.');
          }
        });
      return () => {
        cancelled = true;
      };
    }

    const rows = parseCsvRows(content);
    setSheets([{ name: fileName.replace(/\.(csv|tsv|xlsx|ods)$/i, '') || 'Sheet 1', rows }]);
    return () => {
      cancelled = true;
    };
  }, [fileName, content, binaryData]);

  const activeSheet = sheets[activeSheetIndex] ?? sheets[0];
  const headerRow = activeSheet?.rows[0] ?? [];
  const dataRows = useMemo(() => activeSheet?.rows.slice(1) ?? [], [activeSheet]);

  const colCount = useMemo(() => {
    const maxCols = Math.max(headerRow.length, ...dataRows.map((r) => r.length), 0);
    return maxCols;
  }, [headerRow, dataRows]);

  const filteredAndSortedRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? dataRows.filter((row) => row.some((cell) => cell.toLowerCase().includes(query)))
      : dataRows;

    if (sortCol === null) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortCol] ?? '';
      const bv = b[sortCol] ?? '';
      const an = Number(av);
      const bn = Number(bv);
      if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
        return sortAsc ? an - bn : bn - an;
      }
      return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [dataRows, searchQuery, sortCol, sortAsc]);

  const handleToggleSort = (colIdx: number) => {
    if (sortCol === colIdx) {
      if (sortAsc) {
        setSortAsc(false);
      } else {
        setSortCol(null);
        setSortAsc(true);
      }
    } else {
      setSortCol(colIdx);
      setSortAsc(true);
    }
  };

  const handleExportCsv = () => {
    if (!activeSheet) return;
    const csv = activeSheet.rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSheet.name || 'sheet'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div data-testid="studio-spreadsheet-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas text-zv-primary">
      <header className="h-9 px-3 bg-zv-sunken/50 border-b border-zv-line flex items-center justify-between gap-2 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <IconTable size={14} className="text-zv-success shrink-0" />
          <span className="truncate font-medium text-zv-primary">{fileName}</span>
          <span className="text-[10px] font-mono text-zv-muted shrink-0">
            {`${filteredAndSortedRows.length}x${colCount}`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 bg-zv-raised px-2 py-0.5 rounded-md border border-zv-line">
            <IconSearch size={12} className="text-zv-muted shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('rooms.tables.filterRows')}
              className="bg-transparent border-0 outline-none text-[11px] text-zv-primary w-28 placeholder:text-zv-muted"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!activeSheet || activeSheet.rows.length === 0}
            className="h-6 px-2 rounded-md bg-zv-raised border border-zv-line text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
            title={t('blocoC.usage.exportCsv')}
          >
            <IconDownload size={12} />
            <span>{t('chat.embed.tableCopyCsv')}</span>
          </button>
        </div>
      </header>

      {errorMessage ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-zv-muted">
          <IconAlertCircle size={22} />
          <p className="text-[12.5px] text-zv-primary font-medium">{errorMessage}</p>
        </div>
      ) : colCount === 0 ? (
        <div className="flex-1 flex items-center justify-center text-[12px] text-zv-muted">
          Empty spreadsheet
        </div>
      ) : (
        <div className="flex-1 overflow-auto scrollbar-thin">
          <table className="w-full border-collapse text-[12px] text-left">
            <thead className="sticky top-0 z-10 bg-zv-sunken border-b border-zv-line">
              <tr>
                <th className="w-10 px-2 py-1.5 text-[10px] font-mono text-zv-muted text-right border-r border-zv-line/60 select-none">
                  #
                </th>
                {Array.from({ length: colCount }, (_, colIdx) => (
                  <th
                    key={colIdx}
                    onClick={() => handleToggleSort(colIdx)}
                    className="px-3 py-1.5 font-medium text-zv-primary border-r border-zv-line/60 last:border-r-0 cursor-pointer hover:bg-zv-hover/60 transition-colors whitespace-nowrap select-none"
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>{headerRow[colIdx] || `Col ${colIdx + 1}`}</span>
                      {sortCol === colIdx &&
                        (sortAsc ? <IconArrowUp size={11} /> : <IconArrowDown size={11} />)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zv-line/50">
              {filteredAndSortedRows.map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-zv-hover/40 transition-colors">
                  <td className="px-2 py-1.5 text-[10px] font-mono text-zv-muted text-right border-r border-zv-line/60 select-none">
                    {rowIdx + 1}
                  </td>
                  {Array.from({ length: colCount }, (_, colIdx) => (
                    <td
                      key={colIdx}
                      className="px-3 py-1.5 text-zv-secondary border-r border-zv-line/40 last:border-r-0 max-w-[260px] truncate select-text"
                      title={row[colIdx] ?? ''}
                    >
                      {row[colIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sheets.length > 1 && (
        <footer className="h-8 px-2 bg-zv-sunken/60 border-t border-zv-line flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0 select-none">
          {sheets.map((sheet, idx) => (
            <button
              key={`${sheet.name}-${idx}`}
              type="button"
              onClick={() => setActiveSheetIndex(idx)}
              className={`h-6 px-2.5 rounded-md text-[11px] transition-colors cursor-pointer shrink-0 ${
                idx === activeSheetIndex
                  ? 'bg-zv-raised text-zv-primary font-medium border border-zv-line'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
              }`}
            >
              {sheet.name}
            </button>
          ))}
        </footer>
      )}
    </div>
  );
};
