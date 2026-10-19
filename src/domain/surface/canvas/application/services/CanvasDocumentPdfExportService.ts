import type {
  CanvasDocumentPdfExportRequest,
  CanvasDocumentPdfExportResult,
  ICanvasDocumentPdfExportPort,
} from '../../../contracts/CanvasDocumentPdfExportContract.js';
import type { CanvasNode } from '../../domain/CanvasNodeSchemas.js';

export interface CanvasDocumentPdfExportServiceRuntime {
  now?: () => Date;
}

export class CanvasDocumentPdfExportService implements ICanvasDocumentPdfExportPort {
  private readonly now: () => Date;

  constructor(runtime: CanvasDocumentPdfExportServiceRuntime = {}) {
    this.now = runtime.now || (() => new Date());
  }

  public async exportToPdf(request: CanvasDocumentPdfExportRequest): Promise<CanvasDocumentPdfExportResult> {
    return this.exportToPdfSync(request);
  }

  public exportToPdfSync(request: CanvasDocumentPdfExportRequest): CanvasDocumentPdfExportResult {
    const linesToRender: string[] = [];
    const title = request.title || request.document?.title || 'Sovereign Studio Document';
    linesToRender.push(title.toUpperCase());
    linesToRender.push('');

    if (request.author) {
      linesToRender.push(`Author: ${request.author}`);
    }
    linesToRender.push(`Exported: ${this.now().toISOString()}`);
    linesToRender.push('----------------------------------------');
    linesToRender.push('');

    if (request.document?.nodes) {
      extractLinesFromNodes(request.document.nodes, linesToRender);
    } else if (request.nodes) {
      extractLinesFromNodes(request.nodes, linesToRender);
    }

    if (request.markdownText) {
      const mdLines = request.markdownText.split(/\r?\n/).map((line: string) => line.trim()).filter(Boolean);
      linesToRender.push(...mdLines);
    }

    // Split into pages (up to 40 lines per page)
    const linesPerPage = 38;
    const pages: string[][] = [];
    let current: string[] = [];

    for (const line of linesToRender) {
      current.push(line);
      if (current.length >= linesPerPage) {
        pages.push(current);
        current = [];
      }
    }
    if (current.length > 0 || pages.length === 0) {
      pages.push(current);
    }

    const pdfBuffer = assemblePdf(title, pages);
    const sanitizedTitle = title.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    const fileName = `${sanitizedTitle || 'document'}.pdf`;

    return {
      fileName,
      pdfBytes: pdfBuffer,
      pageCount: pages.length,
      byteLength: pdfBuffer.length,
      exportedAt: this.now().toISOString(),
    };
  }
}

function extractLinesFromNodes(nodes: readonly CanvasNode[], output: string[]): void {
  for (const node of nodes) {
    switch (node.type) {
      case 'card':
        output.push(`[CARD] ${node.title}`);
        output.push(node.body);
        output.push('');
        break;
      case 'metric':
        output.push(`[METRIC] ${node.label}: ${node.value} ${node.unit || ''} ${node.delta ? `(${node.delta})` : ''}`);
        output.push('');
        break;
      case 'flow':
        output.push(`[FLOW] ${node.title}`);
        node.steps.forEach((step: { label: string; status?: string }, idx: number) => {
          output.push(`  ${idx + 1}. ${step.label} (${step.status || 'pending'})`);
        });
        output.push('');
        break;
      case 'ticker':
        output.push(`[TICKER] ${node.items.map((item: { label: string; value: string }) => `${item.label}: ${item.value}`).join(' | ')}`);
        output.push('');
        break;
      case 'container':
        output.push(`--- Container (${node.layout || 'stack'}) ---`);
        extractLinesFromNodes(node.children, output);
        output.push('-----------------------------');
        output.push('');
        break;
    }
  }
}

function assemblePdf(docTitle: string, pages: string[][]): Buffer {
  const objects: string[] = [];

  // Object 1: Catalog
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');

  // Object 2: Pages
  const pageObjectIds: number[] = [];
  let nextObjId = 4; // 1: Catalog, 2: Pages, 3: Font, then each page + contents

  for (let i = 0; i < pages.length; i++) {
    pageObjectIds.push(nextObjId);
    nextObjId += 2; // page object and contents object
  }

  const kidsRef = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRef}] /Count ${pages.length} >>\nendobj`);

  // Object 3: Standard Type1 Font
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj');

  // Generate each page and contents object
  let currentObjId = 4;
  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pageLines = pages[pIdx];
    const contentsObjId = currentObjId + 1;

    // Page object
    objects.push(
      `${currentObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentsObjId} 0 R >>\nendobj`,
    );

    // Build text stream
    const streamCommands: string[] = ['BT', '/F1 10 Tf', '50 740 Td', '14 TL'];

    for (const rawLine of pageLines) {
      const escaped = escapePdfString(rawLine.slice(0, 100));
      streamCommands.push(`(${escaped}) '`);
    }

    streamCommands.push('ET');
    const streamContent = streamCommands.join('\n');
    const streamBytes = Buffer.from(streamContent, 'utf8');

    // Contents object
    objects.push(
      `${contentsObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj`,
    );

    currentObjId += 2;
  }

  // Build xref and trailer
  let byteOffset = 0;
  const header = '%PDF-1.4\n%âãÏÓ\n';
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
