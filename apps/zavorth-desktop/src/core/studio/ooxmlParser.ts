/**
 * Local-first, zero-dependency universal document parser for Zavorth Studio.
 *
 * Produces 3 format-agnostic canonical models:
 * - CanonicalRichDocument: .docx, .odt, .rtf (headings, rich inline runs, lists, embedded images, tables)
 * - CanonicalSlideDeck: .pptx, .odp (slides with titles, bullets, embedded images)
 * - CanonicalWorkbook: .xlsx, .ods, .csv, .tsv (multi-sheet grids)
 */

export interface ParsedSpreadsheetSheet {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

export interface ParsedSpreadsheetWorkbook {
  readonly sheets: readonly ParsedSpreadsheetSheet[];
}

export interface RichTextRun {
  readonly text: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
}

export interface EmbeddedMediaAsset {
  readonly mimeType: string;
  readonly dataUrl: string;
  readonly alt?: string;
}

export type DocxBlock =
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: 'paragraph'; readonly text: string; readonly runs?: readonly RichTextRun[]; readonly isListItem?: boolean }
  | { readonly kind: 'image'; readonly media: EmbeddedMediaAsset }
  | { readonly kind: 'table'; readonly rows: readonly (readonly string[])[] };

export interface ParsedDocxDocument {
  readonly blocks: readonly DocxBlock[];
}

export interface ParsedPptxSlide {
  readonly index: number;
  readonly title: string;
  readonly lines: readonly string[];
  readonly images?: readonly EmbeddedMediaAsset[];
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

function inferImageMimeType(filePath: string): string | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function buildEmbeddedImageAsset(
  filePath: string,
  bytes: Uint8Array,
  alt?: string,
): EmbeddedMediaAsset | null {
  const mimeType = inferImageMimeType(filePath);
  if (!mimeType || bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
    return null;
  }
  return {
    mimeType,
    dataUrl: `data:${mimeType};base64,${bytesToBase64(bytes)}`,
    ...(alt ? { alt } : {}),
  };
}

function normalizeZipPath(baseDir: string, target: string): string {
  const combined = target.startsWith('/') ? target.slice(1) : `${baseDir}${target}`;
  const segments: string[] = [];
  for (const part of combined.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return segments.join('/');
}

function parseRelationshipTargets(relsXml: string, baseDir: string): Map<string, string> {
  const map = new Map<string, string>();
  const relRe = /<Relationship\b([^>]+)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = relRe.exec(relsXml)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/\bId="([^"]+)"/);
    const targetMatch = attrs.match(/\bTarget="([^"]+)"/);
    if (idMatch?.[1] && targetMatch?.[1]) {
      map.set(idMatch[1], normalizeZipPath(baseDir, targetMatch[1]));
    }
  }
  return map;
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

export async function unzipOoxmlEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, Uint8Array>();

  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP/OOXML/OpenDocument archive: End of Central Directory not found.');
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

function extractDocxRichRuns(paragraphXml: string): RichTextRun[] {
  const runs: RichTextRun[] = [];
  const runRe = /<w:r\b[\s\S]*?<\/w:r>/g;
  let match: RegExpExecArray | null;
  while ((match = runRe.exec(paragraphXml)) !== null) {
    const rXml = match[0];
    const textParts: string[] = [];
    const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(rXml)) !== null) {
      textParts.push(decodeXmlEntities(tMatch[1]));
    }
    const text = textParts.join('');
    if (!text) continue;
    const bold = /<w:b(?:\s+w:val="(?:true|1)")?\s*\/?>/i.test(rXml) && !/<w:b\s+w:val="(?:false|0)"/i.test(rXml);
    const italic = /<w:i(?:\s+w:val="(?:true|1)")?\s*\/?>/i.test(rXml) && !/<w:i\s+w:val="(?:false|0)"/i.test(rXml);
    const underline = /<w:u\b/i.test(rXml) && !/<w:u\s+w:val="none"/i.test(rXml);
    runs.push({
      text,
      ...(bold ? { bold: true } : {}),
      ...(italic ? { italic: true } : {}),
      ...(underline ? { underline: true } : {}),
    });
  }
  return runs;
}

export async function parseDocxBinary(bytes: Uint8Array): Promise<ParsedDocxDocument> {
  const entries = await unzipOoxmlEntries(bytes);
  const decoder = new TextDecoder('utf-8');
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }

  const relsBytes = entries.get('word/_rels/document.xml.rels');
  const relMap = relsBytes
    ? parseRelationshipTargets(decoder.decode(relsBytes), 'word/')
    : new Map<string, string>();

  const xml = decoder.decode(docBytes);
  const blocks: DocxBlock[] = [];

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

    // Check for embedded images (<a:blip r:embed="rIdX"/>)
    const embedMatches = chunk.matchAll(/r:embed="([^"]+)"/g);
    for (const embedMatch of embedMatches) {
      const relId = embedMatch[1];
      const targetPath = relMap.get(relId);
      const mediaBytes = targetPath ? entries.get(targetPath) : undefined;
      if (targetPath && mediaBytes) {
        const media = buildEmbeddedImageAsset(targetPath, mediaBytes);
        if (media) {
          blocks.push({ kind: 'image', media });
        }
      }
    }

    const richRuns = extractDocxRichRuns(chunk);
    const text = richRuns.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const headingMatch = chunk.match(/w:pStyle\s+w:val="Heading([1-3])"/i);
    if (headingMatch?.[1]) {
      const level = Number(headingMatch[1]) as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text });
    } else {
      const isListItem = /<w:numPr\b/i.test(chunk);
      const hasStyling = richRuns.some((r) => r.bold || r.italic || r.underline);
      blocks.push({
        kind: 'paragraph',
        text,
        ...(hasStyling ? { runs: richRuns } : {}),
        ...(isListItem ? { isListItem: true } : {}),
      });
    }
  }

  return { blocks };
}

export async function parseOdtBinary(bytes: Uint8Array): Promise<ParsedDocxDocument> {
  const entries = await unzipOoxmlEntries(bytes);
  const decoder = new TextDecoder('utf-8');
  const contentBytes = entries.get('content.xml');
  if (!contentBytes) {
    throw new Error('Invalid ODT archive: missing content.xml');
  }
  const xml = decoder.decode(contentBytes);
  const blocks: DocxBlock[] = [];

  const tokenRe = /<table:table\b[\s\S]*?<\/table:table>|<text:h\b[\s\S]*?<\/text:h>|<text:p\b[\s\S]*?<\/text:p>/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(xml)) !== null) {
    const chunk = match[0];
    if (chunk.startsWith('<table:table')) {
      const rows: string[][] = [];
      const rowRe = /<table:table-row\b[\s\S]*?<\/table:table-row>/g;
      let rMatch: RegExpExecArray | null;
      while ((rMatch = rowRe.exec(chunk)) !== null) {
        const cells: string[] = [];
        const cellRe = /<table:table-cell\b[\s\S]*?<\/table:table-cell>/g;
        let cMatch: RegExpExecArray | null;
        while ((cMatch = cellRe.exec(rMatch[0])) !== null) {
          cells.push(decodeXmlEntities(cMatch[0].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
        }
        if (cells.some((c) => c.length > 0)) rows.push(cells);
      }
      if (rows.length > 0) blocks.push({ kind: 'table', rows });
      continue;
    }

    const imageMatches = chunk.matchAll(/xlink:href="([^"]+)"/g);
    for (const imgMatch of imageMatches) {
      const targetPath = imgMatch[1].replace(/^\.\//, '');
      const mediaBytes = entries.get(targetPath);
      if (mediaBytes) {
        const media = buildEmbeddedImageAsset(targetPath, mediaBytes);
        if (media) blocks.push({ kind: 'image', media });
      }
    }

    const plainText = decodeXmlEntities(chunk.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!plainText) continue;

    if (chunk.startsWith('<text:h')) {
      const levelMatch = chunk.match(/text:outline-level="([1-3])"/);
      const level = (levelMatch?.[1] ? Number(levelMatch[1]) : 1) as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text: plainText });
    } else {
      blocks.push({ kind: 'paragraph', text: plainText });
    }
  }

  return { blocks };
}

export function parseRtfText(rawRtf: string): ParsedDocxDocument {
  const cleaned = rawRtf
    .replace(/\{\\\*\\[^}]*\}/g, '')
    .replace(/\\par\b/g, '\n')
    .replace(/\\line\b/g, '\n')
    .replace(/\\tab\b/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r/g, '');

  const blocks: DocxBlock[] = cleaned
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((text) => ({ kind: 'paragraph', text }));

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
  const slides: ParsedPptxSlide[] = slideEntries.map(([slidePath, slideBytes], idx) => {
    const xml = decoder.decode(slideBytes);
    const lines: string[] = [];
    const pRe = /<a:p\b[\s\S]*?<\/a:p>/g;
    let match: RegExpExecArray | null;
    while ((match = pRe.exec(xml)) !== null) {
      const text = extractXmlTextRuns(match[0], 'a:t');
      if (text) lines.push(text);
    }

    const slideFile = slidePath.split('/').pop() ?? '';
    const relsBytes = entries.get(`ppt/slides/_rels/${slideFile}.rels`);
    const images: EmbeddedMediaAsset[] = [];
    if (relsBytes) {
      const relMap = parseRelationshipTargets(decoder.decode(relsBytes), 'ppt/slides/');
      const embedMatches = xml.matchAll(/r:embed="([^"]+)"/g);
      const seenPaths = new Set<string>();
      for (const embedMatch of embedMatches) {
        const targetPath = relMap.get(embedMatch[1]);
        if (!targetPath || seenPaths.has(targetPath)) continue;
        seenPaths.add(targetPath);
        const mediaBytes = entries.get(targetPath);
        if (mediaBytes) {
          const media = buildEmbeddedImageAsset(targetPath, mediaBytes);
          if (media) images.push(media);
        }
      }
    }

    const [firstLine, ...rest] = lines;
    return {
      index: idx + 1,
      title: firstLine || `Slide ${idx + 1}`,
      lines: rest,
      ...(images.length > 0 ? { images } : {}),
    };
  });

  return { slides };
}

export async function parseOdpBinary(bytes: Uint8Array): Promise<ParsedPptxDeck> {
  const entries = await unzipOoxmlEntries(bytes);
  const decoder = new TextDecoder('utf-8');
  const contentBytes = entries.get('content.xml');
  if (!contentBytes) {
    throw new Error('Invalid ODP archive: missing content.xml');
  }
  const xml = decoder.decode(contentBytes);
  const slides: ParsedPptxSlide[] = [];
  const pageRe = /<draw:page\b[\s\S]*?<\/draw:page>/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pageRe.exec(xml)) !== null) {
    index += 1;
    const pageXml = match[0];
    const lines: string[] = [];
    const pRe = /<text:p\b[\s\S]*?<\/text:p>/g;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRe.exec(pageXml)) !== null) {
      const text = decodeXmlEntities(pMatch[0].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (text) lines.push(text);
    }

    const images: EmbeddedMediaAsset[] = [];
    const imgMatches = pageXml.matchAll(/xlink:href="([^"]+)"/g);
    for (const imgMatch of imgMatches) {
      const targetPath = imgMatch[1].replace(/^\.\//, '');
      const mediaBytes = entries.get(targetPath);
      if (mediaBytes) {
        const media = buildEmbeddedImageAsset(targetPath, mediaBytes);
        if (media) images.push(media);
      }
    }

    const [firstLine, ...rest] = lines;
    slides.push({
      index,
      title: firstLine || `Slide ${index}`,
      lines: rest,
      ...(images.length > 0 ? { images } : {}),
    });
  }

  if (slides.length === 0) {
    throw new Error('Invalid ODP archive: no draw:page slides found.');
  }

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

export async function parseOdsBinary(bytes: Uint8Array): Promise<ParsedSpreadsheetWorkbook> {
  const entries = await unzipOoxmlEntries(bytes);
  const decoder = new TextDecoder('utf-8');
  const contentBytes = entries.get('content.xml');
  if (!contentBytes) {
    throw new Error('Invalid ODS archive: missing content.xml');
  }
  const xml = decoder.decode(contentBytes);
  const sheets: ParsedSpreadsheetSheet[] = [];
  const tableRe = /<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g;
  let tMatch: RegExpExecArray | null;
  let sheetIndex = 0;

  while ((tMatch = tableRe.exec(xml)) !== null) {
    sheetIndex += 1;
    const attrs = tMatch[1];
    const body = tMatch[2];
    const nameMatch = attrs.match(/table:name="([^"]+)"/);
    const name = nameMatch?.[1] ? decodeXmlEntities(nameMatch[1]) : `Sheet ${sheetIndex}`;

    const rows: string[][] = [];
    const rowRe = /<table:table-row\b[\s\S]*?<\/table:table-row>/g;
    let rMatch: RegExpExecArray | null;
    while ((rMatch = rowRe.exec(body)) !== null) {
      const cells: string[] = [];
      const cellRe = /<table:table-cell\b([^>]*)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/g;
      let cMatch: RegExpExecArray | null;
      while ((cMatch = cellRe.exec(rMatch[0])) !== null) {
        const cellAttrs = cMatch[1] ?? '';
        const cellInner = cMatch[2] ?? '';
        const repeatMatch = cellAttrs.match(/table:number-columns-repeated="(\d+)"/);
        const repeat = Math.min(Number(repeatMatch?.[1] ?? 1), 32);
        const text = decodeXmlEntities(cellInner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        for (let r = 0; r < repeat; r += 1) {
          cells.push(text);
        }
      }
      while (cells.length > 0 && cells[cells.length - 1] === '') {
        cells.pop();
      }
      if (cells.length > 0) rows.push(cells);
    }

    if (rows.length > 0) {
      sheets.push({ name, rows });
    }
  }

  if (sheets.length === 0) {
    throw new Error('Invalid ODS archive: no spreadsheet tables found.');
  }

  return { sheets };
}
