/**
 * The default export chain, assembled in one place.
 *
 * Composition root discipline: this is the only module that knows which
 * concrete renderers exist and how they compose. The panel asks the registry,
 * never a renderer directly, so adding, removing or swapping a format is a
 * change here - or in whatever replaces here - and nothing downstream moves.
 */

import { DesignExportRendererRegistry } from '../../contracts/DesignExportContract.js';
import { CanvasDocumentPdfExportService } from '../../../../surface/canvas/application/services/CanvasDocumentPdfExportService.js';
import { PdfDesignExportRenderer } from './PdfDesignExportRenderer.js';
import { PptxDesignExportRenderer } from './PptxDesignExportRenderer.js';
import {
  ImportReadyCanvaDesignExportRenderer,
  ImportReadyGoogleSlidesDesignExportRenderer,
} from './ImportReadyDeckExportRenderers.js';
import { ZipDesignExportRenderer } from './ZipDesignExportRenderer.js';

export function createDefaultDesignExportRendererRegistry(): DesignExportRendererRegistry {
  const registry = new DesignExportRendererRegistry();

  const pdfRenderer = new PdfDesignExportRenderer(new CanvasDocumentPdfExportService());
  const pptxRenderer = new PptxDesignExportRenderer();

  registry.register(pdfRenderer);
  registry.register(pptxRenderer);
  registry.register(
    new ImportReadyGoogleSlidesDesignExportRenderer({ deckRenderer: pptxRenderer }),
  );
  registry.register(new ImportReadyCanvaDesignExportRenderer({ deckRenderer: pptxRenderer }));
  registry.register(new ZipDesignExportRenderer({ pdfRenderer, pptxRenderer }));

  return registry;
}
