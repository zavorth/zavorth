/**
 * The import-ready renderers — local-first hands to Slides and Canva.
 *
 * Google Slides and Canva both import PPTX decks. While the tree carries no
 * cloud credentials, these renderers are honest local adapters: they render
 * the same branded deck through the PPTX renderer and bundle it with the
 * import instructions for their target service. When a direct API client
 * arrives, it registers under the same format id and nothing else changes —
 * that is the plug-in seam doing its job.
 */

import JSZip from 'jszip';
import {
  designExportFileStem,
  extractDesignExportLines,
  type DesignExportArtifact,
  type DesignExportRenderer,
  type DesignExportRequest,
} from '../../contracts/DesignExportContract.js';

interface ImportTargetIdentity {
  readonly format: string;
  readonly label: string;
  readonly description: string;
  readonly fileSuffix: string;
  readonly instructions: string;
}

interface ImportReadyRuntime {
  now?: () => Date;
}

interface ImportReadyDependencies {
  readonly deckRenderer: DesignExportRenderer;
}

async function renderImportReadyDeck(
  identity: ImportTargetIdentity,
  deckRenderer: DesignExportRenderer,
  request: DesignExportRequest,
  now: () => Date,
): Promise<DesignExportArtifact> {
  const extraction = extractDesignExportLines(request);
  if (!extraction.ok) {
    throw new Error(extraction.issues.join(' '));
  }
  const deck = await deckRenderer.render(request);

  const zip = new JSZip();
  zip.file('deck.pptx', deck.bytes);
  zip.file(
    'IMPORT_INSTRUCTIONS.txt',
    [
      `Importing "${request.title}" into the target service:`,
      '',
      identity.instructions,
      '',
      'The deck is a standard PowerPoint file; the target service keeps the text editable.',
      '',
      'Fonts: the deck uses the Inter typeface (free, from https://rsms.me/inter/).',
      'If the text shows up in a different font on your machine, installing Inter',
      'makes it identical - the deck works either way.',
    ].join('\n'),
  );
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });

  return {
    format: identity.format,
    fileName: `${designExportFileStem(request.title)}-${identity.fileSuffix}.zip`,
    mimeType: 'application/zip',
    bytes,
    byteLength: bytes.length,
    exportedAt: now().toISOString(),
  };
}

export class ImportReadyGoogleSlidesDesignExportRenderer implements DesignExportRenderer {
  public readonly format = 'google-slides';
  public readonly label = 'Google Slides (import-ready)';
  public readonly description =
    'A branded PPTX bundle with the steps to import it into Google Slides - no cloud credentials involved.';

  private readonly deckRenderer: DesignExportRenderer;
  private readonly now: () => Date;

  public constructor(dependencies: ImportReadyDependencies, runtime: ImportReadyRuntime = {}) {
    this.deckRenderer = dependencies.deckRenderer;
    this.now = runtime.now ?? (() => new Date());
  }

  public render(request: DesignExportRequest): Promise<DesignExportArtifact> {
    return renderImportReadyDeck(
      {
        format: this.format,
        label: this.label,
        description: this.description,
        fileSuffix: 'google-slides',
        instructions:
          '1. Open https://drive.google.com and upload deck.pptx.\n2. Double-click the uploaded file; Drive opens it with Google Slides.\n3. Or, inside Google Slides: File > Import slides > upload deck.pptx.',
      },
      this.deckRenderer,
      request,
      this.now,
    );
  }
}

export class ImportReadyCanvaDesignExportRenderer implements DesignExportRenderer {
  public readonly format = 'canva';
  public readonly label = 'Canva (import-ready)';
  public readonly description =
    'A branded PPTX bundle with the steps to import it into Canva - no cloud credentials involved.';

  private readonly deckRenderer: DesignExportRenderer;
  private readonly now: () => Date;

  public constructor(dependencies: ImportReadyDependencies, runtime: ImportReadyRuntime = {}) {
    this.deckRenderer = dependencies.deckRenderer;
    this.now = runtime.now ?? (() => new Date());
  }

  public render(request: DesignExportRequest): Promise<DesignExportArtifact> {
    return renderImportReadyDeck(
      {
        format: this.format,
        label: this.label,
        description: this.description,
        fileSuffix: 'canva',
        instructions:
          '1. Open https://www.canva.com and create (or open) a design.\n2. On the left editor panel choose Uploads > Import file.\n3. Upload deck.pptx; the slides arrive as editable pages.',
      },
      this.deckRenderer,
      request,
      this.now,
    );
  }
}
