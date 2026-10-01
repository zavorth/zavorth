/**
 * ChannelTableFormatAdapter — Adapts Markdown tables for messaging surfaces
 * lacking native tabular rendering support.
 *
 * Fully vendor-agnostic: operates via generic target capability classification.
 */

export interface AdaptMarkdownTableOptions {
  /** Explicit override to preserve native markdown tables. */
  readonly preserveNativeTables?: boolean;
}

const NATIVE_TABLE_TARGETS = new Set(['desktop', 'web', 'terminal', 'cli', 'rich-app']);

export function adaptMarkdownTables(
  text: string,
  targetPlatform: string,
  options?: AdaptMarkdownTableOptions,
): string {
  if (options?.preserveNativeTables) {
    return text;
  }

  const platform = String(targetPlatform || '').trim().toLowerCase();
  if (NATIVE_TABLE_TARGETS.has(platform)) {
    return text;
  }

  const lines = text.split(/\r?\n/);
  const resultLines: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    // Check if line looks like a markdown table row (starts and ends with |)
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableCells(line);
      i += 2; // skip header and separator row

      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }

      // Format as structured hierarchical list
      const formattedList = formatTableAsList(headers, rows);
      resultLines.push(formattedList);
    } else {
      resultLines.push(line);
      i++;
    }
  }

  return resultLines.join('\n');
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return false;
  const inner = trimmed.slice(1, -1);
  return /^[\s\-:|]+$/.test(inner);
}

function parseTableCells(line: string): string[] {
  const inner = line.trim().slice(1, -1);
  return inner.split('|').map((cell) => cell.trim());
}

function formatTableAsList(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return '';

  const formattedRows = rows.map((row) => {
    // If 2 columns, format simply as "• Key: Value"
    if (headers.length === 2 && row.length >= 2) {
      return `• ${row[0]}: ${row[1]}`;
    }

    // Multiple columns: "• Header1: Val1 | Header2: Val2"
    const pairs = row.map((cell, idx) => {
      const header = headers[idx] || `Col ${idx + 1}`;
      return `${header}: ${cell}`;
    });
    return `• ${pairs.join(' | ')}`;
  });

  return formattedRows.join('\n');
}
