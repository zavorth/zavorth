export interface ExtractedSessionTable {
  readonly id: string;
  readonly messageId: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/** Extracts GFM pipe tables from real conversation messages. */
export function extractMarkdownTablesFromMessages(
  messages: readonly { readonly id: string; readonly content: string }[],
): ExtractedSessionTable[] {
  const tables: ExtractedSessionTable[] = [];
  for (const msg of messages) {
    const lines = msg.content.split(/\r?\n/);
    let i = 0;
    while (i < lines.length - 1) {
      const headerLine = lines[i]?.trim() ?? '';
      const sepLine = lines[i + 1]?.trim() ?? '';
      const isPipeHeader = headerLine.includes('|');
      const isSep = /^\|?[\s:-]+\|[\s|:-]+$/.test(sepLine);
      if (isPipeHeader && isSep) {
        const parseRow = (raw: string): string[] =>
          raw
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim());
        const headers = parseRow(headerLine);
        const rows: string[][] = [];
        let j = i + 2;
        while (j < lines.length && (lines[j]?.trim() ?? '').includes('|')) {
          rows.push(parseRow(lines[j]!.trim()));
          j += 1;
        }
        if (headers.length > 0 && rows.length > 0) {
          tables.push({
            id: `tbl-${msg.id}-${tables.length + 1}`,
            messageId: msg.id,
            headers,
            rows,
          });
        }
        i = j;
      } else {
        i += 1;
      }
    }
  }
  return tables;
}

export function tableToCsv(table: ExtractedSessionTable): string {
  const escape = (cell: string) =>
    /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  return [
    table.headers.map(escape).join(','),
    ...table.rows.map((r) => r.map(escape).join(',')),
  ].join('\n');
}
