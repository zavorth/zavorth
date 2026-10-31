import type {
  CanonicalDocumentDefinition,
  DocumentFormat,
  DocumentGeneratorOptions,
  GeneratedDocumentResult,
  IDocumentFormatGenerator,
} from '../../contracts/UniversalDocumentContracts.js';

/**
 * Pure TypeScript PDF-1.4 Native Document Generator.
 * Assembles fully compliant PDF documents without external binaries or C++ dependencies.
 */
export class PdfDocumentGenerator implements IDocumentFormatGenerator {
  public readonly supportedFormats: readonly DocumentFormat[] = ['pdf'];

  public async generate(
    document: CanonicalDocumentDefinition,
    _format: DocumentFormat,
    _options?: DocumentGeneratorOptions,
  ): Promise<GeneratedDocumentResult> {
    const timestamp = new Date().toISOString();
    const cleanTitle = document.title || 'Untitled Document';
    const sanitizedFileName = cleanTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

    const rawLines: string[] = [];

    // Header
    rawLines.push(cleanTitle.toUpperCase());
    rawLines.push('');
    if (document.description) {
      rawLines.push(document.description);
      rawLines.push('');
    }
    const metaParts: string[] = [];
    if (document.author) metaParts.push(`Author: ${document.author}`);
    metaParts.push(`Generated: ${timestamp.slice(0, 10)}`);
    rawLines.push(metaParts.join(' | '));
    rawLines.push('--------------------------------------------------------------------------------');
    rawLines.push('');

    // Process sections
    if (document.sections) {
      for (const section of document.sections) {
        if (section.heading) {
          rawLines.push('');
          const prefix = section.level === 1 ? '## ' : section.level === 3 ? '#### ' : '### ';
          rawLines.push(`${prefix}${section.heading}`);
          rawLines.push('');
        }

        if (section.paragraphs) {
          for (const p of section.paragraphs) {
            const wrapped = wrapText(p, 80);
            rawLines.push(...wrapped);
            rawLines.push('');
          }
        }

        if (section.bulletPoints) {
          for (const bp of section.bulletPoints) {
            const wrapped = wrapText(`* ${bp}`, 78);
            rawLines.push(...wrapped);
          }
          if (section.bulletPoints.length > 0) rawLines.push('');
        }

        if (section.codeBlocks) {
          for (const cb of section.codeBlocks) {
            rawLines.push(`[CODE ${cb.language || 'text'}]`);
            const cbLines = cb.code.split(/\r?\n/).map((l) => `  ${l}`);
            rawLines.push(...cbLines);
            rawLines.push('');
          }
        }

        if (section.tables) {
          for (const table of section.tables) {
            if (table.headers.length > 0) {
              const tableLines = formatAsciiTable(table.headers, table.rows);
              rawLines.push(...tableLines);
              rawLines.push('');
            }
          }
        }
      }
    }

    // Paginate: 40 lines per page
    const linesPerPage = 38;
    const pages: string[][] = [];
    let curPage: string[] = [];

    for (const line of rawLines) {
      curPage.push(line);
      if (curPage.length >= linesPerPage) {
        pages.push(curPage);
        curPage = [];
      }
    }
    if (curPage.length > 0 || pages.length === 0) {
      pages.push(curPage);
    }

    const pdfBuffer = assemblePdfDocument(cleanTitle, pages);

    return {
      format: 'pdf',
      fileName: `${sanitizedFileName}.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
      byteLength: pdfBuffer.length,
      metadata: {
        pageCount: pages.length,
        sectionCount: document.sections?.length ?? 0,
        generatedAt: timestamp,
      },
    };
  }
}

function wrapText(text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      currentLine = word;
    } else if (currentLine.length + 1 + word.length <= maxWidth) {
      currentLine += ` ${word}`;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [''];
}

function formatAsciiTable(headers: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const colWidths: number[] = headers.map((h) => Math.max(h.length, 4));

  for (const row of rows) {
    for (let c = 0; c < headers.length; c++) {
      const cell = row[c] ?? '';
      if (cell.length > colWidths[c]) {
        colWidths[c] = Math.min(cell.length, 25);
      }
    }
  }

  const divider = '+' + colWidths.map((w) => '-'.repeat(w + 2)).join('+') + '+';
  const headerLine = '| ' + headers.map((h, i) => h.padEnd(colWidths[i]).slice(0, colWidths[i])).join(' | ') + ' |';

  const output: string[] = [divider, headerLine, divider];

  for (const row of rows) {
    const rowLine = '| ' + colWidths.map((w, i) => (row[i] ?? '').padEnd(w).slice(0, w)).join(' | ') + ' |';
    output.push(rowLine);
  }

  output.push(divider);
  return output;
}

function assemblePdfDocument(_title: string, pages: string[][]): Buffer {
  const objects: string[] = [];

  // 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');

  // 2: Pages
  const pageObjectIds: number[] = [];
  let nextObjId = 4;

  for (let i = 0; i < pages.length; i++) {
    pageObjectIds.push(nextObjId);
    nextObjId += 2;
  }

  const kidsRef = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRef}] /Count ${pages.length} >>\nendobj`);

  // 3: Font
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj');

  // Build each page
  let currentObjId = 4;
  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pageLines = pages[pIdx];
    const contentsObjId = currentObjId + 1;

    objects.push(
      `${currentObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentsObjId} 0 R >>\nendobj`,
    );

    const streamCommands: string[] = ['BT', '/F1 9 Tf', '40 750 Td', '13 TL'];

    for (const rawLine of pageLines) {
      const escaped = escapePdfString(rawLine.slice(0, 95));
      streamCommands.push(`(${escaped}) '`);
    }

    // Page footer
    const footerText = `Page ${pIdx + 1} of ${pages.length} | Zavorth Sovereign Document`;
    streamCommands.push('ET');
    streamCommands.push('BT', '/F1 8 Tf', '40 30 Td');
    streamCommands.push(`(${escapePdfString(footerText)}) Tj`);
    streamCommands.push('ET');

    const streamContent = streamCommands.join('\n');
    const streamBytes = Buffer.from(streamContent, 'latin1');

    objects.push(
      `${contentsObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj`,
    );

    currentObjId += 2;
  }

  // Cross-reference table and trailer
  let byteOffset = 0;
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  byteOffset += Buffer.byteLength(header, 'latin1');

  const xrefEntries: string[] = ['0000000000 65535 f '];
  const objBuffers: Buffer[] = [];

  for (const objStr of objects) {
    const objBuf = Buffer.from(objStr + '\n', 'latin1');
    const paddedOffset = String(byteOffset).padStart(10, '0');
    xrefEntries.push(`${paddedOffset} 00000 n `);
    objBuffers.push(objBuf);
    byteOffset += objBuf.length;
  }

  const startxref = byteOffset;
  const xrefTable = `xref\n0 ${objects.length + 1}\n${xrefEntries.join('\n')}\n`;
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;

  return Buffer.concat([
    Buffer.from(header, 'latin1'),
    ...objBuffers,
    Buffer.from(xrefTable, 'latin1'),
    Buffer.from(trailer, 'latin1'),
  ]);
}

function escapePdfString(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}
