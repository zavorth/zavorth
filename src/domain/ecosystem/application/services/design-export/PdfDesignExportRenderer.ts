/**
 * The PDF renderer — the existing export port dressed for the registry.
 *
 * The canvas already owns a deterministic, dependency-free PDF service; this
 * renderer adds no rendering of its own. It adapts the design export request
 * onto the port's request shape and the port's result onto the chain's
 * artifact — the composition the master plan demands: shared capabilities
 * are never duplicated behind a new format id.
 */

import type {
  ICanvasDocumentPdfExportPort,
  CanvasDocumentPdfExportRequest,
} from '../../../../surface/contracts/CanvasDocumentPdfExportContract.js';
import {
  DESIGN_EXPORT_FORMAT_PDF,
  designExportFileStem,
  extractDesignExportLines,
  type DesignExportArtifact,
  type DesignExportRenderer,
  type DesignExportRequest,
} from '../../contracts/DesignExportContract.js';

export interface PdfDesignExportRendererRuntime {
  now?: () => Date;
}

export class PdfDesignExportRenderer implements DesignExportRenderer {
  public readonly format = DESIGN_EXPORT_FORMAT_PDF;
  public readonly label = 'PDF';
  public readonly description = 'A paginated text document, rendered by the canvas PDF engine.';

  private readonly port: ICanvasDocumentPdfExportPort;

  public constructor(port: ICanvasDocumentPdfExportPort) {
    this.port = port;
  }

  public async render(request: DesignExportRequest): Promise<DesignExportArtifact> {
    // The chain refuses a contentless request uniformly, in every format -
    // the PDF engine itself would happily render a title-only page.
    const extraction = extractDesignExportLines(request);
    if (!extraction.ok) {
      throw new Error(extraction.issues.join(' '));
    }

    const portRequest: CanvasDocumentPdfExportRequest = {
      title: request.title,
      canvasId: request.document?.canvasId,
      document: request.document,
      nodes: request.nodes,
      markdownText: request.markdownText,
      author: request.author,
    };
    const result = await this.port.exportToPdf(portRequest);
    return {
      format: this.format,
      fileName: result.fileName || `${designExportFileStem(request.title)}.pdf`,
      mimeType: 'application/pdf',
      bytes: result.pdfBytes,
      byteLength: result.byteLength,
      exportedAt: result.exportedAt,
    };
  }
}
