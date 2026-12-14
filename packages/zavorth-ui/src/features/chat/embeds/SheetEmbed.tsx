import React, { useMemo, useState } from 'react';
import { useTranslator } from '../../../i18n';
import {
  buildSheetValuesPrompt,
  type SheetEmbedSpec,
} from './richEmbedParsers';

export interface SheetEmbedProps {
  readonly spec: SheetEmbedSpec;
  /** Sends the edited values back into the conversation as intent. */
  readonly onSendValues?: ((prompt: string) => void) | undefined;
}

function parseNumericCell(value: string): number | null {
  const cleaned = value.trim().replace(/[$€£R\s]/g, '').replace(/,/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Editable sheet for `zv-sheet` payloads: declared columns can be edited
 * inline, declared sum columns recompute live, and the operator (or the
 * host, when no send handler exists) keeps the values in the transcript.
 */
export const SheetEmbed: React.FC<SheetEmbedProps> = ({ spec, onSendValues }) => {
  const t = useTranslator();
  const [rows, setRows] = useState<readonly (readonly string[])[]>(spec.rows);
  const editable = useMemo(() => new Set(spec.editableColumns), [spec.editableColumns]);

  const sums = useMemo(() => {
    const result = new Map<number, number>();
    for (const col of spec.sumColumns) {
      let total = 0;
      for (const row of rows) {
        const parsed = parseNumericCell(row[col] ?? '');
        if (parsed !== null) total += parsed;
      }
      result.set(col, total);
    }
    return result;
  }, [rows, spec.sumColumns]);

  const setCell = (rowIndex: number, colIndex: number, value: string): void => {
    setRows((prev) => prev.map((row, idx) => (idx === rowIndex ? row.map((cell, c) => (c === colIndex ? value : cell)) : row)));
  };

  return (
    <div
      data-testid="rich-embed-sheet"
      className="my-3 overflow-hidden rounded-xl border border-zv-line/55 bg-zv-raised/35"
    >
      {spec.title && (
        <div className="border-b border-zv-line/45 px-3 py-2 text-[12.5px] font-medium text-zv-primary">
          {spec.title}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-zv-line/45 bg-zv-sunken/40">
              {spec.columns.map((header, colIndex) => (
                <th key={colIndex} className="px-2.5 py-1.5 text-left font-medium text-zv-secondary">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-zv-line/30 last:border-b-0">
                {spec.columns.map((_, colIndex) => {
                  const value = row[colIndex] ?? '';
                  const isEditable = editable.has(colIndex);
                  return (
                    <td key={colIndex} className="px-1.5 py-1">
                      {isEditable ? (
                        <input
                          type="text"
                          value={value}
                          aria-label={`${spec.columns[colIndex]} ${rowIndex + 1}`}
                          onChange={(event) => setCell(rowIndex, colIndex, event.target.value)}
                          className="w-full min-w-16 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-zv-primary outline-none transition-colors hover:border-zv-line focus:border-zv-line-strong focus:bg-zv-canvas"
                        />
                      ) : (
                        <span className="px-1.5 text-zv-secondary">{value}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {spec.sumColumns.length > 0 && (
            <tfoot>
              <tr className="border-t border-zv-line/60 bg-zv-sunken/40 font-medium text-zv-primary">
                {spec.columns.map((_, colIndex) => (
                  <td key={colIndex} className="px-2.5 py-1.5 tabular-nums">
                    {sums.has(colIndex) ? sums.get(colIndex) : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {onSendValues && (
        <div className="flex justify-end border-t border-zv-line/45 px-3 py-2">
          <button
            type="button"
            data-testid="sheet-send-values"
            onClick={() => onSendValues(buildSheetValuesPrompt(spec, rows))}
            className="rounded-full bg-zv-primary px-4 py-1 text-[12px] font-semibold text-zv-canvas transition-opacity hover:opacity-90 cursor-pointer"
          >
            {t('action.done')}
          </button>
        </div>
      )}
    </div>
  );
};
