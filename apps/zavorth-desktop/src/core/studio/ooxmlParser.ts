/**
 * Local-first, zero-dependency parser for CSV/TSV and OOXML Office documents (.docx, .pptx, .xlsx).
 * Uses standard Web `DecompressionStream('deflate-raw')` for ZIP inflation.
 */

export interface ParsedSpreadsheetSheet {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

export interface ParsedSpreadsheetWorkbook {
  readonly sheets: readonly ParsedSpreadsheetSheet[];
}

export type DocxBlock =
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'table'; readonly rows: readonly (readonly string[])[] };

export interface ParsedDocxDocument {
  readonly blocks: readonly DocxBlock[];
}

export interface ParsedPptxSlide {
  readonly index: number;
  readonly title: string;
  readonly lines: readonly string[];
}

export interface ParsedPptxDeck {
  readonly slides: readonly ParsedPptxSlide[];
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

export function detectCsvDelimiter(text: string): ',' | '\t' | ';' {
  const sample = text.split(/\r?\n/).slice(0, 5).join('\n');
  const tabs = (sample.match(/\t/g) ?? []).length;
  const semis = (sample.match(/;/g) ?? []).length;
  const commas = (sample.match(/,/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas && semis > 0) return ';';
  return ',';
}

/**
 * RFC-4180 compliant CSV/TSV parser supporting quoted fields, escaped quotes, and embedded newlines.
 */
export function parseCsvRows(text: string, explicitDelimiter?: ',' | '\t' | ';'): readonly (readonly string[])[] {
  if (!text.trim()) return [];
  const delimiter = explicitDelimiter ?? detectCsvDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    void writer.write(compressed.slice());
    void writer.close();
    const chunks: Uint8Array[] = [];
    const reader = ds.readable.getReader();
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }
  throw new Error('DecompressionStream is unavailable in this runtime.');
}

/**
 * Extracts entries from a standard ZIP/OOXML archive using the End-of-Central-Directory record.
 */
export async function unzipOoxmlEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, Uint8Array>();

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid OOXML/ZIP archive: End of Central Directory not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < totalEntries; i += 1) {
    if (cdOffset + 46 > bytes.byteLength || view.getUint32(cdOffset, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localHeaderOffset + 30 > bytes.byteLength || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      continue;
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, rawSlice);
    } else if (method === 8) {
      const inflated = await inflateRawBytes(rawSlice);
      entries.set(name, inflated);
    }
  }

  return entries;
}

function extractXmlTextRuns(xmlFragment: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'g');
  const parts: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xmlFragment)) !== null) {
    parts.push(decodeXmlEntities(match[1]));
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export async function parseDocxBinary(bytes: Uint8Array): Promise<ParsedDocxDocument> {
  const entries = await unzipOoxmlEntries(bytes);
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }
  const xml = new TextDecoder('utf-8').decode(docBytes);
  const blocks: DocxBlock[] = [];

  // Extract top-level paragraphs and tables in document order
  const tokenRe = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    const chunk = match[0];
    if (chunk.startsWith('<w:tbl')) {
      const rows: string[][] = [];
      const trRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRe.exec(chunk)) !== null) {
        const cells: string[] = [];
        const tcRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        let tcMatch: RegExpExecArray | null;
        while ((tcMatch = tcRe.exec(trMatch[0])) !== null) {
          cells.push(extractXmlTextRuns(tcMatch[0], 'w:t'));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        blocks.push({ kind: 'table', rows });
      }
      continue;
    }

    const text = extractXmlTextRuns(chunk, 'w:t');
    if (!text) continue;
    const headingMatch = chunk.match(/w:pStyle\s+w:val="Heading([1-3])"/i);
    if (headingMatch?.[1]) {
      const level = Number(headingMatch[1]) as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text });
    } else {
      blocks.push({ kind: 'paragraph', text });
    }
  }

  return { blocks };
}

export async function parsePptxBinary(bytes: Uint8Array): Promise<ParsedPptxDeck> {
  const entries = await unzipOoxmlEntries(bytes);
  const slideEntries = Array.from(entries.entries())
    .filter(([name]) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort(([a], [b]) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  if (slideEntries.length === 0) {
    throw new Error('Invalid PPTX archive: no slides found.');
  }

  const decoder = new TextDecoder('utf-8');
  const slides: ParsedPptxSlide[] = slideEntries.map(([, slideBytes], idx) => {
    const xml = decoder.decode(slideBytes);
    const lines: string[] = [];
    const pRe = /<a:p\b[\s\S]*?<\/a:p>/g;
    let match: RegExpExecArray | null;
    while ((match = pRe.exec(xml)) !== null) {
      const text = extractXmlTextRuns(match[0], 'a:t');
      if (text) lines.push(text);
    }
    const [firstLine, ...rest] = lines;
    return {
      index: idx + 1,
      title: firstLine || `Slide ${idx + 1}`,
      lines: rest,
    };
  });

  return { slides };
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

export async function parseXlsxBinary(bytes: Uint8Array): Promise<ParsedSpreadsheetWorkbook> {
  const entries = await unzipOoxmlEntries(bytes);
  const decoder = new TextDecoder('utf-8');

  const sharedStrings: string[] = [];
  const sharedBytes = entries.get('xl/sharedStrings.xml');
  if (sharedBytes) {
    const sharedXml = decoder.decode(sharedBytes);
    const siRe = /<si\b[\s\S]*?<\/si>/g;
    let siMatch: RegExpExecArray | null;
    while ((siMatch = siRe.exec(sharedXml)) !== null) {
      sharedStrings.push(extractXmlTextRuns(siMatch[0], 't'));
    }
  }

  const sheetNames: string[] = [];
  const workbookBytes = entries.get('xl/workbook.xml');
  if (workbookBytes) {
    const wbXml = decoder.decode(workbookBytes);
    const sheetRe = /<sheet\b[^>]*name="([^"]+)"/g;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = sheetRe.exec(wbXml)) !== null) {
      sheetNames.push(decodeXmlEntities(sMatch[1]));
    }
  }

  const worksheetEntries = Array.from(entries.entries())
    .filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort(([a], [b]) => {
      const numA = Number(a.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  if (worksheetEntries.length === 0) {
    throw new Error('Invalid XLSX archive: no worksheets found.');
  }

  const sheets: ParsedSpreadsheetSheet[] = worksheetEntries.map(([, sheetBytes], idx) => {
    const xml = decoder.decode(sheetBytes);
    const rows: string[][] = [];
    const rowRe = /<row\b[\s\S]*?<\/row>/g;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRe.exec(xml)) !== null) {
      const rowCells: string[] = [];
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRe.exec(rowMatch[0])) !== null) {
        const attrs = cellMatch[1];
        const inner = cellMatch[2];
        const refMatch = attrs.match(/\br="([A-Z]+)\d+"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const colIdx = refMatch?.[1] ? columnLettersToIndex(refMatch[1].toUpperCase()) : rowCells.length;

        let value = '';
        if (typeMatch?.[1] === 's') {
          const vMatch = inner.match(/<v>(\d+)<\/v>/);
          value = vMatch?.[1] ? sharedStrings[Number(vMatch[1])] ?? '' : '';
        } else if (typeMatch?.[1] === 'inlineStr') {
          value = extractXmlTextRuns(inner, 't');
        } else {
          const vMatch = inner.match(/<v>([^<]*)<\/v>/);
          value = vMatch?.[1] ? decodeXmlEntities(vMatch[1]) : '';
        }

        while (rowCells.length <= colIdx) rowCells.push('');
        rowCells[colIdx] = value;
      }
      if (rowCells.some((cell) => cell.length > 0)) {
        rows.push(rowCells);
      }
    }

    return {
      name: sheetNames[idx] || `Sheet ${idx + 1}`,
      rows,
    };
  });

  return { sheets };
}
