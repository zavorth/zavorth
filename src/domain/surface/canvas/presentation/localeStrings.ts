/**
 * CanvasLocaleStrings — typed locale contract for the canvas presentation
 * layer. The Studio injects translations from the Locales catalog via the
 * `locale` prop. The domain exports ONLY the contract — no hardcoded
 * English defaults (those live in the composition root per DDD).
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

/** English defaults for the composition root (NOT exported from the domain barrel). */
export const CANVAS_LOCALE_DEFAULTS: CanvasLocaleStrings = {
  regenerate: 'Regenerate',
  generate: 'Generate',
  promptPlaceholder: 'Describe the panel you want to generate...',
  emptyState: 'No canvas generated yet. Send a prompt to start.',
  integrityIntact: 'Intact',
  integritySalvaged: (count) => `${count} recovered node(s)`,
  generating: 'Generating...',
  generationError: 'Generation error',
};

/** Merges user-provided locale strings over the English composition-root defaults. */
export function resolveCanvasLocale(
  locale?: Partial<CanvasLocaleStrings>,
): CanvasLocaleStrings {
  return { ...CANVAS_LOCALE_DEFAULTS, ...locale };
}
