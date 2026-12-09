import { z } from 'zod';

export const SLIDE_CANVAS_WIDTH = 1920;
export const SLIDE_CANVAS_HEIGHT = 1080;

export const SlideElementKindSchema = z.enum(['heading', 'text', 'bullets', 'metric']);
export type SlideElementKind = z.infer<typeof SlideElementKindSchema>;

export const SlideElementSchema = z.object({
  id: z.string().min(1),
  kind: SlideElementKindSchema,
  x: z.number().min(0).max(SLIDE_CANVAS_WIDTH),
  y: z.number().min(0).max(SLIDE_CANVAS_HEIGHT),
  width: z.number().min(40).max(SLIDE_CANVAS_WIDTH),
  height: z.number().min(24).max(SLIDE_CANVAS_HEIGHT),
  text: z.string(),
  items: z.array(z.string()).optional(),
  metricLabel: z.string().optional(),
});

export const SlidePageSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  notes: z.string().optional(),
  elements: z.array(SlideElementSchema),
});

export const SlideDeckSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  width: z.literal(SLIDE_CANVAS_WIDTH),
  height: z.literal(SLIDE_CANVAS_HEIGHT),
  slides: z.array(SlidePageSchema).min(1),
  updatedAt: z.number(),
});

export type SlideElement = z.infer<typeof SlideElementSchema>;
export type SlidePage = z.infer<typeof SlidePageSchema>;
export type SlideDeck = z.infer<typeof SlideDeckSchema>;

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Compiles semantic HTML `<section>` slide markup into native editable
 * `SlideDeck` elements positioned cleanly on a 1920x1080 virtual canvas.
 */
export function compileHtmlToSlideDeck(
  rawHtml: string,
  deckTitle = 'Untitled Presentation',
  deckId = `deck_${Date.now()}`,
): SlideDeck {
  const sectionMatches = Array.from(rawHtml.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi));
  const rawSlides = sectionMatches.length > 0 ? sectionMatches.map((m) => m[1] ?? '') : [rawHtml];

  const slides: SlidePage[] = rawSlides.map((sectionHtml, idx) => {
    const elements: SlideElement[] = [];
    let cursorY = 120;

    const hMatch = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/i.exec(sectionHtml);
    const headingText = hMatch ? stripHtmlTags(hMatch[1] ?? '') : `Slide ${idx + 1}`;
    elements.push({
      id: `s${idx + 1}-heading`,
      kind: 'heading',
      x: 120,
      y: cursorY,
      width: 1680,
      height: 110,
      text: headingText,
    });
    cursorY += 150;

    for (const pMatch of sectionHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
      const pText = stripHtmlTags(pMatch[1] ?? '');
      if (!pText) continue;
      elements.push({
        id: `s${idx + 1}-text-${elements.length}`,
        kind: 'text',
        x: 120,
        y: Math.min(cursorY, 860),
        width: 1680,
        height: 110,
        text: pText,
      });
      cursorY += 130;
    }

    const liItems = Array.from(sectionHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi))
      .map((m) => stripHtmlTags(m[1] ?? ''))
      .filter(Boolean);
    if (liItems.length > 0) {
      elements.push({
        id: `s${idx + 1}-bullets`,
        kind: 'bullets',
        x: 120,
        y: Math.min(cursorY, 720),
        width: 1680,
        height: Math.min(360, liItems.length * 64 + 40),
        text: liItems.join('\n'),
        items: liItems,
      });
    }

    return {
      id: `slide-${idx + 1}`,
      title: headingText,
      elements,
    };
  });

  return SlideDeckSchema.parse({
    id: deckId,
    title: deckTitle,
    width: SLIDE_CANVAS_WIDTH,
    height: SLIDE_CANVAS_HEIGHT,
    slides,
    updatedAt: Date.now(),
  });
}

/**
 * Exports a `SlideDeck` into vector print-ready HTML suitable for PDF printing
 * (`16in x 9in` page geometry).
 */
export function exportSlideDeckToPrintHtml(deck: SlideDeck): string {
  const pages = deck.slides
    .map(
      (slide) => `
    <section class="zv-print-slide">
      ${slide.elements
        .map((el) => {
          if (el.kind === 'heading') {
            return `<h1>${escapeXml(el.text)}</h1>`;
          }
          if (el.kind === 'bullets' && el.items && el.items.length > 0) {
            return `<ul>${el.items.map((item) => `<li>${escapeXml(item)}</li>`).join('')}</ul>`;
          }
          return `<p>${escapeXml(el.text)}</p>`;
        })
        .join('\n')}
    </section>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeXml(deck.title)}</title>
  <style>
    @page { size: 16in 9in; margin: 0; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #111827; }
    .zv-print-slide { width: 16in; height: 9in; padding: 1in; box-sizing: border-box; page-break-after: always; display: flex; flex-direction: column; gap: 0.35in; }
    h1 { font-size: 44pt; margin: 0; letter-spacing: -0.02em; }
    p, li { font-size: 22pt; line-height: 1.45; margin: 0; }
    ul { padding-left: 0.45in; display: flex; flex-direction: column; gap: 0.2in; }
  </style>
</head>
<body>${pages}</body>
</html>`;
}

/**
 * Exports a single `SlidePage` into valid PowerPoint OOXML (`p:sld`) slide XML
 * with EMU coordinates (1 px @ 1920x1080 = 6350 EMU for 16:9 widescreen).
 */
export function exportSlidePageToPptxXml(slide: SlidePage): string {
  const EMU_PER_PX = 6350;
  const shapes = slide.elements
    .map((el, idx) => {
      const x = Math.round(el.x * EMU_PER_PX);
      const y = Math.round(el.y * EMU_PER_PX);
      const cx = Math.round(el.width * EMU_PER_PX);
      const cy = Math.round(el.height * EMU_PER_PX);
      const fontSize = el.kind === 'heading' ? 3600 : 2000;
      const lines = el.kind === 'bullets' && el.items ? el.items : [el.text];
      const paragraphs = lines
        .map(
          (line) =>
            `<a:p><a:r><a:rPr lang="en-US" sz="${fontSize}"${el.kind === 'heading' ? ' b="1"' : ''}/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`,
        )
        .join('');

      return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${idx + 2}" name="${escapeXml(el.id)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
  <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${paragraphs}</p:txBody>
</p:sp>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld>
</p:sld>`;
}
