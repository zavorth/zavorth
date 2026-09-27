import { identifyLocaleTag } from './aiLocaleIdentifier.js';
import type { SupportedLocale } from './localeContracts.js';
import type { TranslationProviderBridge } from './ZavorthOnDemandTranslationService.js';

export interface MessageLocaleOptions {
  readonly bridge?: TranslationProviderBridge;
  readonly cacheDir?: string;
}

const SCRIPT_RANGES: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly minRatio: number;
  readonly locale: SupportedLocale;
}> = [
  { pattern: /[\u3040-\u309f\u30a0-\u30ff]/g, minRatio: 0.15, locale: 'ja' },
  { pattern: /[\uac00-\ud7af\u1100-\u11ff]/g, minRatio: 0.2, locale: 'ko' },
  { pattern: /[\u0590-\u05ff]/g, minRatio: 0.15, locale: 'he' },
  { pattern: /[\u0e00-\u0e7f]/g, minRatio: 0.2, locale: 'th' },
  { pattern: /[\u0370-\u03ff]/g, minRatio: 0.15, locale: 'el' },
  { pattern: /[\u0980-\u09ff]/g, minRatio: 0.15, locale: 'bn' },
  { pattern: /[\u0400-\u04ff]/g, minRatio: 0.15, locale: 'ru' },
  { pattern: /[\u0600-\u06ff]/g, minRatio: 0.15, locale: 'ar' },
];

function scriptRatio(text: string, pattern: RegExp): number {
  const stripped = text.replace(/\s/g, '');
  if (!stripped) {
    return 0;
  }
  const matches = stripped.match(pattern);
  return (matches?.length ?? 0) / stripped.length;
}

/**
 * Detects the language a user message is written in. Script-block analysis
 * resolves the unambiguous scripts deterministically (Japanese kana, Korean
 * hangul, Hebrew, Thai, Greek, Bengali, Cyrillic, Arabic); everything else
 * (notably Latin-script languages such as Portuguese, Spanish, or German)
 * falls through to the cached AI identifier. The conversation itself is
 * never translated — the detection feeds UI strings and session context.
 */
export async function detectMessageLocale(
  text: string,
  options: MessageLocaleOptions = {},
): Promise<SupportedLocale | null> {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }

  for (const entry of SCRIPT_RANGES) {
    if (scriptRatio(trimmed, entry.pattern) >= entry.minRatio) {
      return entry.locale;
    }
  }

  if (!options.bridge) {
    return null;
  }
  const identified = await identifyLocaleTag(trimmed, {
    bridge: options.bridge,
    cacheDir: options.cacheDir,
  });
  return identified?.canonical ?? null;
}
