import type { CanvasDocument, CanvasNode } from '../canvas/domain/CanvasNodeSchemas.js';

export interface CanvasDocumentPdfExportRequest {
  readonly title: string;
  readonly canvasId?: string;
  readonly document?: CanvasDocument;
  readonly nodes?: readonly CanvasNode[];
  readonly markdownText?: string;
  readonly author?: string;
}

export interface CanvasDocumentPdfExportResult {
  readonly fileName: string;
  readonly pdfBytes: Buffer;
  readonly pageCount: number;
  readonly byteLength: number;
  readonly exportedAt: string;
}

export interface ICanvasDocumentPdfExportPort {
  exportToPdf(request: CanvasDocumentPdfExportRequest): Promise<CanvasDocumentPdfExportResult>;
  exportToPdfSync(request: CanvasDocumentPdfExportRequest): CanvasDocumentPdfExportResult;
}
