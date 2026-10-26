import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { logger } from '../../logger.js';
import { resolveLocaleTag, type SupportedLocale } from './localeContracts.js';
import type { TranslationProviderBridge } from './ZavorthOnDemandTranslationService.js';

export interface LocaleIdentification {
  readonly tag: string;
  readonly supported: boolean;
  readonly canonical: SupportedLocale | null;
}

export interface AiLocaleIdentifierOptions {
  readonly cacheDir?: string;
  readonly bridge?: TranslationProviderBridge;
}

const RAW_TAG_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;
const TAG_EXTRACTION_PATTERN = /\b([a-z]{2,3}(?:-[a-z0-9]{2,8})?)\b/gi;

export function looksLikeRawLocaleTag(text: string): boolean {
  const trimmed = text.trim();
  return RAW_TAG_PATTERN.test(trimmed);
}

function isKnownLanguageTag(tag: string): boolean {
  try {
    const display = new Intl.DisplayNames(['en'], { type: 'language' }).of(tag);
    if (typeof display !== 'string' || !display) {
      return false;
    }
    return display.toLowerCase() !== tag.toLowerCase();
  } catch {
    return false;
  }
}

function cacheFilePath(cacheDir: string, text: string): string {
  const digest = createHash('sha256').update(text.trim().toLowerCase(), 'utf8').digest('hex');
  return path.join(cacheDir, 'name-cache', `${digest}.json`);
}

function readCachedIdentification(cacheDir: string, text: string): string | null {
  try {
    const filePath = cacheFilePath(cacheDir, text);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      if (typeof record.tag === 'string' && record.tag.trim()) {
        return record.tag;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedIdentification(cacheDir: string, text: string, tag: string): void {
  try {
    const filePath = cacheFilePath(cacheDir, text);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({ tag }), 'utf8');
  } catch (error: unknown) {
    logger.debug('[AiLocaleIdentifier] identification cache write skipped', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const ENGLISH_STOPWORD_TAGS = new Set([
  'the', 'is', 'in', 'no', 'so', 'at', 'of', 'or', 'if', 'it', 'an', 'be',
  'do', 'up', 'we', 'us', 'my', 'he', 'on', 'to', 'by', 'as', 'and', 'for',
  'not', 'this', 'that', 'you',
]);

function identifyLocaleFromAnswer(answer: string): string | null {
  const trimmed = answer.trim().toLowerCase();
  if (RAW_TAG_PATTERN.test(trimmed) && isKnownLanguageTag(trimmed)) {
    return trimmed;
  }
  const matches = trimmed.match(TAG_EXTRACTION_PATTERN) ?? [];
  for (const candidate of matches) {
    const tag = candidate.toLowerCase();
    if (ENGLISH_STOPWORD_TAGS.has(tag)) {
      continue;
    }
    if (isKnownLanguageTag(tag)) {
      return tag;
    }
  }
  return null;
}

/**
 * Last-resort locale identification for free-form language names the
 * deterministic ladder cannot resolve (tags, regional aliases, colloquial
 * keys, CLDR endonyms). The provider bridge is consulted once per distinct
 * input text; the answer must name a language the runtime's Unicode data
 * actually knows, so invented codes never pass. The disk cache makes the
 * lookup free from the second call onward.
 */
export async function identifyLocaleTag(
  text: string,
  options: AiLocaleIdentifierOptions = {},
): Promise<LocaleIdentification | null> {
  const bridge = options.bridge;
  if (!bridge) {
    return null;
  }
  const cacheDir = options.cacheDir ?? path.join(os.homedir(), '.zavorth', 'locales');

  const cached = readCachedIdentification(cacheDir, text);
  if (cached) {
    const canonical = resolveLocaleTag(cached);
    return {
      tag: cached,
      supported: canonical !== null,
      canonical,
    };
  }

  try {
    const prompt = [
      'Identify the human language the following text refers to.',
      'Reply with ONLY the ISO 639 language code in lowercase (for example "pt", "sw", "ja"), or "unknown" if you cannot identify it.',
      `TEXT: ${text.trim()}`,
    ].join('\n');
    const answer = (await bridge.completePrompt(prompt)).trim();
    if (/^unknown$/i.test(answer)) {
      return null;
    }
    const tag = identifyLocaleFromAnswer(answer);
    if (!tag) {
      return null;
    }
    writeCachedIdentification(cacheDir, text, tag);
    const canonical = resolveLocaleTag(tag);
    return {
      tag,
      supported: canonical !== null,
      canonical,
    };
  } catch (error: unknown) {
    logger.warn('[AiLocaleIdentifier] free-form locale identification failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
