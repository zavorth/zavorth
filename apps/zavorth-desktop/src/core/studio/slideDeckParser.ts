import type { SlideViewerElement, SlideViewerPage } from '@zavorth/ui';

export interface ParsedSlideDeck {
  readonly title: string;
  readonly slides: readonly SlideViewerPage[];
}

const VALID_ELEMENT_KINDS = new Set<SlideViewerElement['kind']>([
  'heading',
  'text',
  'bullets',
  'metric',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses and validates a JSON slide deck document for native rendering in Zavorth Studio.
 * Returns null if the JSON is not a valid slide deck structure.
 */
export function parseSlideDeckDocument(rawContent: string): ParsedSlideDeck | null {
  const trimmed = rawContent.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.slides) || parsed.slides.length === 0) {
    return null;
  }

  const title =
    typeof parsed.title === 'string' && parsed.title.trim().length > 0
      ? parsed.title.trim()
      : 'Presentation';

  const slides: SlideViewerPage[] = [];
  for (let i = 0; i < parsed.slides.length; i += 1) {
    const rawSlide = parsed.slides[i];
    if (!isRecord(rawSlide) || !Array.isArray(rawSlide.elements)) return null;

    const elements: SlideViewerElement[] = [];
    for (let j = 0; j < rawSlide.elements.length; j += 1) {
      const rawEl = rawSlide.elements[j];
      if (!isRecord(rawEl)) continue;
      const kind =
        typeof rawEl.kind === 'string' &&
        VALID_ELEMENT_KINDS.has(rawEl.kind as SlideViewerElement['kind'])
          ? (rawEl.kind as SlideViewerElement['kind'])
          : 'text';
      const text = typeof rawEl.text === 'string' ? rawEl.text : '';
      const items = Array.isArray(rawEl.items)
        ? rawEl.items.filter((item): item is string => typeof item === 'string')
        : undefined;
      elements.push({
        id:
          typeof rawEl.id === 'string' && rawEl.id.trim().length > 0
            ? rawEl.id.trim()
            : `el-${i + 1}-${j + 1}`,
        kind,
        text,
        ...(items ? { items } : {}),
      });
    }

    slides.push({
      id:
        typeof rawSlide.id === 'string' && rawSlide.id.trim().length > 0
          ? rawSlide.id.trim()
          : `slide-${i + 1}`,
      title:
        typeof rawSlide.title === 'string' && rawSlide.title.trim().length > 0
          ? rawSlide.title.trim()
          : `Slide ${i + 1}`,
      elements,
    });
  }

  return slides.length > 0 ? { title, slides } : null;
}

/** Returns an updated serialized slide deck JSON string after an inline element edit. */
export function updateSlideDeckElementJson(
  deck: ParsedSlideDeck,
  slideId: string,
  elementId: string,
  nextText: string,
): string {
  const updatedSlides = deck.slides.map((slide) =>
    slide.id !== slideId
      ? slide
      : {
          ...slide,
          elements: slide.elements.map((el) =>
            el.id === elementId ? { ...el, text: nextText } : el,
          ),
        },
  );
  return JSON.stringify({ title: deck.title, slides: updatedSlides }, null, 2);
}
