import { paintCliTone } from './ZavorthCliVisualTheme.js';

export const ZAVORTH_CLI_BRAND_NAME = 'Zavorth';

export const AEGIS_CLI_ASCII_ART = [
  '\u2584\u2584   \u2584\u2584  \u2584\u2584\u2584\u2584  \u2584\u2584   \u2584\u2584 \u2584\u2584\u2584\u2584  \u2584\u2584\u2584\u2584',
  '\u2588\u2580\u2588  \u2588\u2580\u2588 \u2588  \u2588\u2580\u2588 \u2588\u2580\u2588  \u2588\u2580\u2588 \u2588  \u2588\u2580\u2588',
  '     ',
  'Local-first governed agent OS',
] as const;

/**
 * @deprecated Legacy alias to ensure zero breakages across consumers. Use AEGIS_CLI_ASCII_ART.
 */
export const ZAVORTH_CLI_FOX_MASCOT = AEGIS_CLI_ASCII_ART;

export const ZAVORTH_CLI_MASCOT_WIDTH = 38;

export function formatZavorthMascotLine(
  _mascotLine: string,
  content: string,
): string {
  return content;
}

export function formatZavorthMascotBlock(contentLines: string[]): string[] {
  return contentLines.map((line, index) =>
    index === 0 ? paintCliTone(line || ZAVORTH_CLI_BRAND_NAME, 'brand') : line);
}
