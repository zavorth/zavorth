/**
 * Voice dictation vocabulary policy — the project terms that reach the
 * recognizer.
 *
 * A project knows its own proper nouns: the product name, the internal
 * modules, the identifiers that show up in every sentence. Spelling them out
 * to the recognizer is what turns a raw recording into usable text. The
 * vocabulary belongs to the scope of the project, so it never reaches the
 * transcription of another project.
 */

import type { VoiceDictationVocabularyEntry } from '../../../../contracts/voice/VoiceDictationContract.js';

export type VoiceDictationVocabularyOptions = {
  /** How many terms the prompt may carry. */
  maxTerms?: number;
};

const DEFAULT_MAX_TERMS = 64;

export const buildVoiceDictationPrompt = (
  vocabulary: readonly VoiceDictationVocabularyEntry[],
  options: VoiceDictationVocabularyOptions = {},
): string | null => {
  const maxTerms = Math.max(1, Number(options.maxTerms ?? DEFAULT_MAX_TERMS));
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const entry of vocabulary ?? []) {
    const term = String(entry?.term ?? '').trim();
    if (!term) {
      continue;
    }
    const key = term.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    terms.push(term);
    if (terms.length >= maxTerms) {
      break;
    }
  }

  if (terms.length === 0) {
    return null;
  }

  return `Project vocabulary: ${terms.join(', ')}`;
};
