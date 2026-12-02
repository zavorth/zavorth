import { asRecordArray, asTrimmedString } from './primitives';

export type TableColumnFormat = 'text' | 'number' | 'badge' | 'date' | 'currency';

/** One column of a data table. */
export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly format?: TableColumnFormat;
  readonly align: 'left' | 'center' | 'right';
}

const COLUMN_FORMATS = new Set<TableColumnFormat>(['text', 'number', 'badge', 'date', 'currency']);

function parseAlign(value: unknown): TableColumn['align'] {
  return value === 'center' || value === 'right' ? value : 'left';
}

function parseFormat(value: unknown): TableColumnFormat | undefined {
  return typeof value === 'string' && COLUMN_FORMATS.has(value as TableColumnFormat)
    ? (value as TableColumnFormat)
    : undefined;
}

/**
 * Reads the columns of a data table.
 *
 * When the model omits the column list but provides rows, the keys of the
 * first row are the only honest column description available. Labels are the
 * keys themselves; the renderer never invents a humanized name.
 */
export function parseTableColumns(
  rawColumns: unknown,
  rows: readonly Record<string, unknown>[],
): TableColumn[] {
  if (Array.isArray(rawColumns)) {
    const columns: TableColumn[] = [];
    for (const rawColumn of rawColumns) {
      if (typeof rawColumn !== 'object' || rawColumn === null || Array.isArray(rawColumn)) continue;
      const column = rawColumn as Record<string, unknown>;
      const key = asTrimmedString(column.key);
      if (!key) continue;
      columns.push({
        key,
        label: asTrimmedString(column.label) ?? key,
        format: parseFormat(column.format),
        align: parseAlign(column.align),
      });
    }
    if (columns.length > 0) return columns;
  }

  const firstRow = rows[0];
  if (!firstRow) return [];
  return Object.keys(firstRow).map((key) => ({ key, label: key, align: 'left' }));
}

/** Reads the rows of a data table, dropping entries that are not objects. */
export function parseTableRows(raw: unknown): Record<string, unknown>[] {
  return asRecordArray(raw);
}
