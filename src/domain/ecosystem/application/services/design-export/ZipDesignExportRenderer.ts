/**
 * The bundle renderer — the whole hand-off in one archive.
 *
 * A request rendered once, carried in every artifact the operator needs:
 * the PDF for reading, the deck for presenting, the brand tokens as CSS for
 * whoever receives the design, and a manifest that says what each file is.
 * The renderer composes the other two through the same registry seam the
 * panel uses - it owns no rendering of its own.
 */

import JSZip from 'jszip';
import {
  DESIGN_EXPORT_FORMAT_ZIP,
  designExportFileStem,
  extractDesignExportLines,
  type DesignExportArtifact,
  type DesignExportRenderer,
  type DesignExportRequest,
} from '../../contracts/DesignExportContract.js';
import {
  resolveDesignTokenSet,
  serializeDesignTokensAsCss,
} from '../../contracts/DesignTokenContract.js';
import { ZAVORTH_BRAND_DESIGN_SYSTEM } from '../../contracts/ZavorthBrandDesignSystem.js';

export interface ZipDesignExportRendererDependencies {
  readonly pdfRenderer: DesignExportRenderer;
  readonly pptxRenderer: DesignExportRenderer;
}

export interface ZipDesignExportRendererRuntime {
  now?: () => Date;
}

export class ZipDesignExportRenderer implements DesignExportRenderer {
  public readonly format = DESIGN_EXPORT_FORMAT_ZIP;
  public readonly label = 'Bundle (ZIP)';
  public readonly description =
    'PDF, the branded deck, the brand tokens as CSS and a manifest, in one archive.';

  private readonly pdfRenderer: DesignExportRenderer;
  private readonly pptxRenderer: DesignExportRenderer;
  private readonly now: () => Date;

  public constructor(
    dependencies: ZipDesignExportRendererDependencies,
    runtime: ZipDesignExportRendererRuntime = {},
  ) {
    this.pdfRenderer = dependencies.pdfRenderer;
    this.pptxRenderer = dependencies.pptxRenderer;
    this.now = runtime.now ?? (() => new Date());
  }

  public async render(request: DesignExportRequest): Promise<DesignExportArtifact> {
    const extraction = extractDesignExportLines(request);
    if (!extraction.ok) {
      throw new Error(extraction.issues.join(' '));
    }
    const exportedAt = this.now().toISOString();

    const pdf = await this.pdfRenderer.render(request);
    const deck = await this.pptxRenderer.render(request);

    const tokenResolution = resolveDesignTokenSet(ZAVORTH_BRAND_DESIGN_SYSTEM.tokens);
    const tokensCss = tokenResolution.ok
      ? `:root {\n${serializeDesignTokensAsCss(tokenResolution.tokens).split('\n').map((line) => `  ${line}`).join('\n')}\n}\n`
      : '/* The brand notebook did not resolve; no tokens are included. */\n';

    const zip = new JSZip();
    zip.file(pdf.fileName, pdf.bytes);
    zip.file(deck.fileName, deck.bytes);
    zip.file('brand-tokens.css', tokensCss);
    const manifestFiles: Array<{ name: string; format: string; byteLength: number }> = [
      { name: pdf.fileName, format: pdf.format, byteLength: pdf.byteLength },
      { name: deck.fileName, format: deck.format, byteLength: deck.byteLength },
      { name: 'brand-tokens.css', format: 'css', byteLength: Buffer.byteLength(tokensCss) },
    ];
    if (request.snapshotDataUrl) {
      const snapshotBytes = Buffer.from(request.snapshotDataUrl.split(',')[1] ?? '', 'base64');
      zip.file('snapshot.png', snapshotBytes);
      manifestFiles.push({ name: 'snapshot.png', format: 'png', byteLength: snapshotBytes.length });
    }
    const fontsNote =
      'Fonts: the deck (deck files in this bundle) uses the Inter typeface - free, from https://rsms.me/inter/.\n' +
      'If the text shows up in a different font on your machine, installing Inter makes it identical.\n' +
      'Everything works either way; this note is only about looking exactly like the studio.\n';
    zip.file('FONTS.txt', fontsNote);
    manifestFiles.push({ name: 'FONTS.txt', format: 'txt', byteLength: Buffer.byteLength(fontsNote) });
    zip.file(
      'manifest.json',
      JSON.stringify(
        {
          title: request.title,
          exportedAt,
          brand: ZAVORTH_BRAND_DESIGN_SYSTEM.id,
          files: manifestFiles,
        },
        null,
        2,
      ),
    );

    const bytes = await zip.generateAsync({ type: 'nodebuffer' });
    return {
      format: this.format,
      fileName: `${designExportFileStem(request.title)}-bundle.zip`,
      mimeType: 'application/zip',
      bytes,
      byteLength: bytes.length,
      exportedAt,
    };
  }
}
