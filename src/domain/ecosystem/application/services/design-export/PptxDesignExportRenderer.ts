/**
 * The PPTX renderer — the deck the studio item becomes.
 *
 * A real PowerPoint file built by the battle-tested open generator
 * (pptxgenjs) behind the design export seam: the contract knows a format,
 * the renderer knows the library, and swapping either touches nothing else.
 * The deck is born on-brand — background, text and accent come from the
 * brand notebook the whole surface already renders from, so an export can
 * never drift from the identity on screen.
 *
 * Pages mirror the PDF engine's pagination (38 display lines per page), so
 * every format of the same request carries the same content shape.
 */

import PptxGenJS from 'pptxgenjs';
import {
  DESIGN_EXPORT_FORMAT_PPTX,
  designExportFileStem,
  extractDesignExportLines,
  paginateDesignExportLines,
  type DesignExportArtifact,
  type DesignExportRenderer,
  type DesignExportRequest,
} from '../../contracts/DesignExportContract.js';
import {
  resolveDesignTokenSet,
  type ResolvedDesignToken,
} from '../../contracts/DesignTokenContract.js';
import { ZAVORTH_BRAND_DESIGN_SYSTEM } from '../../contracts/ZavorthBrandDesignSystem.js';

export interface PptxDesignExportRendererRuntime {
  now?: () => Date;
}

const BRAND_COLOR_TOKENS = {
  background: 'zv-color-bg',
  text: 'zv-color-text',
  accent: 'zv-color-primary',
} as const;

function brandColor(
  resolution: readonly ResolvedDesignToken[],
  tokenName: keyof typeof BRAND_COLOR_TOKENS,
  fallback: string,
): string {
  const token = resolution.find((candidate) => candidate.name === tokenName);
  const value = token && token.kind === 'color' ? String(token.value) : fallback;
  return value.replace(/^#/, '');
}

export class PptxDesignExportRenderer implements DesignExportRenderer {
  public readonly format = DESIGN_EXPORT_FORMAT_PPTX;
  public readonly label = 'PowerPoint (PPTX)';
  public readonly description = 'An editable deck, one slide per page, styled with the brand notebook.';

  private readonly now: () => Date;

  public constructor(runtime: PptxDesignExportRendererRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
  }

  public async render(request: DesignExportRequest): Promise<DesignExportArtifact> {
    const extraction = extractDesignExportLines(request);
    if (!extraction.ok) {
      throw new Error(extraction.issues.join(' '));
    }
    const pages = paginateDesignExportLines(extraction.lines);
    const tokenResolution = resolveDesignTokenSet(ZAVORTH_BRAND_DESIGN_SYSTEM.tokens);
    const resolvedTokens = tokenResolution.ok ? tokenResolution.tokens : [];
    const brand = {
      background: brandColor(resolvedTokens, 'background', '0b0c10'),
      text: brandColor(resolvedTokens, 'text', 'f8fafc'),
      accent: brandColor(resolvedTokens, 'accent', '6366f1'),
    };

    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    pptx.title = request.title;
    if (request.author) {
      pptx.author = request.author;
    }

    if (request.snapshotDataUrl) {
      const snapshotSlide = pptx.addSlide();
      snapshotSlide.background = { color: brand.background };
      snapshotSlide.addImage({
        data: request.snapshotDataUrl,
        x: 0.5,
        y: 0.5,
        w: 9,
        h: 4.6,
      });
    }

    pages.forEach((pageLines, pageIndex) => {
      const slide = pptx.addSlide();
      slide.background = { color: brand.background };

      const [firstLine, ...restLines] = pageLines;
      if (pageIndex === 0 && firstLine) {
        slide.addText(firstLine, {
          x: 0.5,
          y: 0.4,
          w: 9,
          h: 0.9,
          color: brand.accent,
          fontSize: 28,
          bold: true,
        });
        if (restLines.length > 0) {
          slide.addText(restLines.join('\n'), {
            x: 0.5,
            y: 1.5,
            w: 9,
            h: 4,
            color: brand.text,
            fontSize: 12,
            valign: 'top' as const,
          });
        }
        return;
      }

      slide.addText(pageLines.join('\n'), {
        x: 0.5,
        y: 0.5,
        w: 9,
        h: 4.6,
        color: brand.text,
        fontSize: 12,
        valign: 'top' as const,
      });
    });

    const written = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
    return {
      format: this.format,
      fileName: `${designExportFileStem(request.title)}.pptx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      bytes: Buffer.from(written),
      byteLength: written.length,
      exportedAt: this.now().toISOString(),
    };
  }
}
