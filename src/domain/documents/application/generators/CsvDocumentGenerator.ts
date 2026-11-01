import type {
  CanonicalDocumentDefinition,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

export class CsvDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['csv', 'tsv'];

  public async generate(
    document: CanonicalDocumentDefinition,
    format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Document';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    const delimiter = format === 'tsv' ? '\t' : ',';

    // Find table or sheet data
    const allRows: string[][] = [];

    if (document.sheets && document.sheets.length > 0) {
      const sheet = document.sheets[0];
      if (sheet.headers && sheet.headers.length > 0) {
        allRows.push([...sheet.headers]);
      }
      for (const row of sheet.rows) {
        if (row) {
          allRows.push(row.map((val: string | number | boolean | null) => (val === null || val === undefined ? '' : String(val))));
        }
      }
    } else if (document.sections) {
      for (const section of document.sections) {
        if (section.tables && section.tables.length > 0) {
          for (const table of section.tables) {
            if (table.headers.length > 0) {
              allRows.push([...table.headers]);
            }
            for (const r of table.rows) {
              allRows.push([...r]);
            }
          }
        }
      }
    }

    // Fallback if no tables: output paragraphs as lines
    if (allRows.length === 0 && document.sections) {
      allRows.push(['Section', 'Content']);
      for (const section of document.sections) {
        const h = section.heading || 'Default';
        if (section.paragraphs) {
          for (const p of section.paragraphs) {
            allRows.push([h, p]);
          }
        }
      }
    }

    const encoded = allRows
      .map((row) => row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter))
      .join('\r\n');

    const buffer = Buffer.from(encoded, 'utf-8');
    const ext = format === 'tsv' ? 'tsv' : 'csv';
    const mimeType = format === 'tsv' ? 'text/tab-separated-values' : 'text/csv';

    return {
      format,
      fileName: `${sanitizedFileName}.${ext}`,
      mimeType,
      buffer,
      byteLength: buffer.length,
      metadata: {
        sectionCount: document.sections?.length ?? 0,
        sheetCount: document.sheets?.length ?? 1,
        generatedAt: timestamp,
      },
    };
  }
}

function escapeCsvCell(value: string, delimiter: string): string {
  const needsQuotes =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r');

  if (!needsQuotes) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}
