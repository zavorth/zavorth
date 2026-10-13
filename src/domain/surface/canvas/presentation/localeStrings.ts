/**
 * CanvasLocaleStrings — typed locale strings for the canvas presentation
 * layer. The Studio injects translations from the Locales catalog via the
 * `locale` prop; English-first defaults are used when no translation is
 * provided (fallback contract per /clean-code).
 */

export interface CanvasLocaleStrings {
  regenerate: string;
  generate: string;
  promptPlaceholder: string;
  emptyState: string;
  integrityIntact: string;
  integritySalvaged: (count: number) => string;
  generating: string;
  generationError: string;
}

export const ENGLISH_CANVAS_LOCALE: CanvasLocaleStrings = {
  regenerate: 'Regenerate',
  generate: 'Generate',
  promptPlaceholder: 'Describe the panel you want to generate...',
  emptyState: 'No canvas generated yet. Send a prompt to start.',
  integrityIntact: 'Intact',
  integritySalvaged: (count) => `${count} recovered node(s)`,
  generating: 'Generating...',
  generationError: 'Generation error',
};

/** Merges user-provided locale strings over the English defaults. */
export function resolveCanvasLocale(
  locale?: Partial<CanvasLocaleStrings>,
): CanvasLocaleStrings {
  return { ...ENGLISH_CANVAS_LOCALE, ...locale };
}
